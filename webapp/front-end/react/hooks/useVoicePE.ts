import { useCallback, useEffect, useRef, useState } from "react";
import { validateSpeechTranscript } from "../utils/speechTranscript";
import type { NovaActivation } from "../utils/voiceMode";

const endpoint = "wss://kokoro-tts.bordercore.com:5012/voice";

interface Options {
  scope: string;
  activation: NovaActivation;
  generating: boolean;
  onTranscript: (text: string, lights: boolean) => "sent" | "draft" | "lights";
  onLights: (text: string, reply: string) => void;
}

type Turn = "wake" | "followup" | "manual" | "vad";

export default function useVoicePE(options: Options) {
  const current = useRef(options);
  current.current = options;
  const [status, setStatus] = useState("");
  const [active, setActive] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const phase = useRef("idle");
  const paused = useRef(false);

  const close = useCallback((message = "") => {
    const ws = socket.current;
    socket.current = null;
    phase.current = "idle";
    ws?.close();
    setActive(false);
    setStatus(message);
  }, []);

  const requestTurn = useCallback((turn: Turn) => {
    const ws = socket.current;
    if (document.hidden || ws?.readyState !== WebSocket.OPEN) return;
    phase.current = "starting";
    setStatus("Starting…");
    ws.send(turn);
  }, []);

  const connect = useCallback(
    (first: Turn) => {
      if (socket.current || document.hidden) return;
      const { scope, activation } = current.current;
      let lightingRequest = "";
      const ws = new WebSocket(endpoint);
      socket.current = ws;
      setActive(true);
      setStatus("Connecting…");
      phase.current = "connecting";
      const valid = () =>
        socket.current === ws &&
        !document.hidden &&
        current.current.scope === scope &&
        current.current.activation === activation;
      ws.onopen = () => {
        if (valid()) requestTurn(first);
      };
      ws.onclose = () => {
        if (valid()) close("Voice PE disconnected. Check the service on Wumpus.");
      };
      ws.onmessage = event => {
        if (!valid()) return;
        const result = JSON.parse(event.data);
        switch (result.type) {
          case "starting":
            phase.current = "starting";
            setStatus("Starting…");
            break;
          case "armed":
            phase.current = "armed";
            setStatus(result.phrases?.length ? `Say “${result.phrases[0]}”` : "Tap Voice PE");
            break;
          case "listening":
            phase.current = "listening";
            setStatus("Listening");
            break;
          case "transcribing":
            phase.current = "transcribing";
            setStatus("Transcribing…");
            break;
          case "transcript": {
            if (phase.current !== "transcribing") return;
            const checked = validateSpeechTranscript(result.text);
            if (!checked.accepted) {
              if (activation === "wake") return requestTurn("wake");
              return close("Speech unclear. Please try again.");
            }
            const action = current.current.onTranscript(checked.text, result.lights === true);
            if (action === "lights") {
              lightingRequest = checked.text;
              phase.current = "lights";
              setStatus("Controlling lights…");
              ws.send("lights");
              return;
            }
            if (action === "draft") return close("Transcript added to your draft.");
            if (first === "manual") return close();
            phase.current = "reply";
            setStatus("Thinking…");
            break;
          }
          case "lights":
            if (phase.current !== "lights" || !lightingRequest) return;
            current.current.onLights(lightingRequest, result.text);
            lightingRequest = "";
            if (first === "manual") return close();
            return requestTurn(activation === "wake" ? "followup" : "vad");
          case "empty":
            if (activation === "wake") return requestTurn("wake");
            if (activation === "continuous") return requestTurn("vad");
            close("No speech detected. Please try again.");
            break;
          case "cancelled":
            if (activation === "wake") return requestTurn("wake");
            close();
            break;
          default:
            close(result.message || "Voice PE unavailable.");
        }
      };
    },
    [close, requestTurn]
  );

  useEffect(() => {
    paused.current = false;
  }, [options.activation]);

  useEffect(() => {
    let timer: number | undefined;
    function release() {
      window.clearTimeout(timer);
      close();
    }
    function syncVisibility() {
      if (document.hidden) return release();
      if (options.activation !== "wake" || paused.current) return;
      // Allow a previous tab or chat to finish releasing its exclusive session.
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!paused.current) connect("wake");
      }, 300);
    }
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("pagehide", release);
    window.addEventListener("pageshow", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("pagehide", release);
      window.removeEventListener("pageshow", syncVisibility);
      release();
    };
  }, [options.scope, options.activation, close, connect]);

  function toggle(vad: boolean) {
    const existing = socket.current;
    if (existing) {
      if (!vad && phase.current === "listening" && existing.readyState === WebSocket.OPEN) {
        phase.current = "finishing";
        setStatus("Finishing…");
        existing.send("finish");
      } else if (options.activation === "wake") {
        paused.current = true;
        close("Wake word paused. Click Nova to resume.");
      } else {
        close();
      }
      return;
    }
    if (options.generating) {
      setStatus("Wait for the current reply to finish.");
      return;
    }
    paused.current = false;
    connect(options.activation === "wake" ? "wake" : vad ? "vad" : "manual");
  }

  // A hidden or replaced chat must never start a follow-up on a new socket.
  function resume() {
    if (phase.current === "reply" && current.current.scope === options.scope) {
      requestTurn(options.activation === "wake" ? "followup" : "vad");
    }
  }
  return { status, active, armed: active && phase.current === "armed", toggle, close, resume };
}
