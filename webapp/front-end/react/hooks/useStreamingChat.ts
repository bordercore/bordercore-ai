import { useRef, useCallback } from "react";
import { AbortReason, isResponseAbort, ResponseAbortRegistry } from "../utils/responseAbort";

interface StreamingChatOptions {
  chatEndpoint: string;
  controlValue: string;
  onStreamStart: () => void;
  onStreamChunk: (content: string, buffer: string) => void;
  onStreamEnd: (result: string, buffer: string) => void;
  onStreamError: (error: Error) => void;
  onAbort: (hasContent: boolean, reason: AbortReason) => void;
  setWaiting: (waiting: boolean) => void;
  setIsGenerating: (generating: boolean) => void;
}

export default function useStreamingChat() {
  const abortControllerRef = useRef<AbortController | null>(null);
  const abortRegistryRef = useRef(new ResponseAbortRegistry());

  const isGenerating = abortControllerRef.current !== null;

  const sendMessage = useCallback(
    async (payload: Record<string, any>, options: StreamingChatOptions) => {
      const {
        chatEndpoint,
        controlValue,
        onStreamStart,
        onStreamChunk,
        onStreamEnd,
        onStreamError,
        onAbort,
        setWaiting,
        setIsGenerating,
      } = options;

      // Set waiting after a small delay
      const waitingTimeout = setTimeout(() => {
        setWaiting(true);
      }, 500);

      const formData = new FormData();
      for (const key in payload) {
        if (Object.prototype.hasOwnProperty.call(payload, key)) {
          formData.append(key, payload[key]);
        }
      }

      // Abort any existing request
      if (abortControllerRef.current) {
        abortRegistryRef.current.abort(abortControllerRef.current, "replaced");
      }

      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      setIsGenerating(true);

      let start: number | null = null;
      let buffer = "";
      let hasLoggedThinking = false;

      onStreamStart();

      fetch(chatEndpoint, {
        method: "POST",
        headers: {
          Responsetype: "stream",
        },
        body: formData,
        signal: abortController.signal,
      })
        .then(async response => {
          if (!response.ok) {
            const detail = await response.json().catch(() => null);
            throw new Error(
              typeof detail?.error === "string"
                ? detail.error
                : `Request failed (${response.status}). Please try again.`
            );
          }

          const reader = response.body!.getReader();
          const decoder = new TextDecoder("utf-8");

          return new ReadableStream({
            start(controller) {
              function push() {
                reader
                  .read()
                  .then(({ done, value }) => {
                    if (done) {
                      controller.close();
                      return;
                    }

                    clearTimeout(waitingTimeout);
                    setWaiting(false);

                    // Record when first chunk arrives for speed calculation
                    if (start === null) {
                      start = Date.now();
                    }

                    const content = decoder.decode(value, { stream: true });
                    buffer += content;

                    if (buffer.startsWith("ERROR_JSON:")) {
                      try {
                        const parsed = JSON.parse(buffer.slice("ERROR_JSON:".length));
                        console.error("API error:", parsed.error);
                        onStreamChunk(parsed.display, buffer);
                      } catch {
                        onStreamChunk(buffer, buffer);
                      }
                    } else if (!buffer.startsWith(controlValue)) {
                      // Strip thinking blocks from visible output
                      let cleanedContent = buffer;
                      cleanedContent = cleanedContent.replace(
                        /<(?:think|thought|thought_process|redacted_reasoning)\s*>[\s\S]*?<\/(?:think|thought|thought_process|redacted_reasoning)\s*>/gi,
                        ""
                      );
                      cleanedContent = cleanedContent.replace(
                        /<(?:think|thought|thought_process|redacted_reasoning)\s*>[\s\S]*$/gi,
                        ""
                      );

                      onStreamChunk(cleanedContent, buffer);

                      // Log thinking to console once completed
                      if (!hasLoggedThinking) {
                        const thinkMatch = buffer.match(
                          /<(?:think|thought|thought_process|redacted_reasoning)\s*>([\s\S]*?)<\/(?:think|thought|thought_process|redacted_reasoning)\s*>/i
                        );
                        if (thinkMatch) {
                          console.log(
                            "%cAI Thought Process:",
                            "color: #888; font-style: italic; font-weight: bold;"
                          );
                          console.log(thinkMatch[1].trim());
                          hasLoggedThinking = true;
                        }
                      }
                    }

                    controller.enqueue(value);
                    push();
                  })
                  .catch(error => {
                    if (error.name === "AbortError") {
                      controller.error(error);
                      return;
                    }
                    console.error(error);
                    controller.error(error);
                  });
              }
              push();
            },
          });
        })
        .then(stream => {
          return new Response(stream).text();
        })
        .then(result => {
          if (abortController.signal.aborted) {
            throw new DOMException("The request was aborted.", "AbortError");
          }
          const elapsed = Date.now() - start!;
          const wordCount = result.trim().split(/\s+/).length;
          const speed = Math.round(wordCount / (elapsed / 1000));
          console.log(`Speed: ${speed} t/s`);

          onStreamEnd(result, buffer);
        })
        .catch(exception => {
          if (isResponseAbort(exception, abortController.signal)) {
            onAbort(buffer.length > 0, abortRegistryRef.current.reasonFor(abortController));
            return;
          }
          onStreamError(exception);
        })
        .finally(() => {
          clearTimeout(waitingTimeout);
          setWaiting(false);
          if (abortControllerRef.current === abortController) {
            abortControllerRef.current = null;
            setIsGenerating(false);
          }
        });
    },
    []
  );

  const stopGeneration = useCallback((reason: AbortReason = "manual") => {
    if (abortControllerRef.current) {
      abortRegistryRef.current.abort(abortControllerRef.current, reason);
      return true;
    }
    return false;
  }, []);

  return { sendMessage, stopGeneration, isGenerating, abortControllerRef };
}
