import React, { useEffect, useCallback, useMemo, useRef, useState, Suspense, lazy } from "react";
import axios from "axios";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronLeft, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import Modal from "./components/Modal";

import { useChatStore, ModelInfo, Switches } from "./stores/ChatStoreContext";
import { doGet, doPost } from "./utils/reactUtils";
import { isFaceId } from "./utils/faceConfigs";
import { convertBase64ToBytes } from "./utils/audio";
import { animateCSS } from "./utils/animateCSS";
import {
  markResponseInterrupted,
  messagesForModel,
  updateResponseContent,
} from "./utils/conversationInterruption";

import Nav from "./components/Nav";
import ChatInput from "./components/ChatInput";
import MessageList from "./components/MessageList";
import ModelSelect from "./components/ModelSelect";
import ThinkingIcon from "./components/ThinkingIcon";
import SentinelOrb from "./components/SentinelOrb";
import NeonPulseReactor from "./components/NeonPulseReactor";
import GpuSignalScanner from "./components/GpuSignalScanner";
import ThermalPowerCore from "./components/ThermalPowerCore";
import NeuralActivityConstellation from "./components/NeuralActivityConstellation";
import VoiceLatencyPanel from "./components/VoiceLatencyPanel";

// Decorative / opt-in visualizations are code-split so initial load
// doesn't pay for them (notably three.js via GpuOrb, ~170 kB gzipped).
const GpuOrb = lazy(() => import("./components/GpuOrb"));
const NexusViz = lazy(() => import("./components/NexusViz"));
const WaveformViz = lazy(() => import("./components/WaveformViz"));
const CyberPortrait = lazy(() => import("./components/CyberPortrait"));
const ProjectedFace = lazy(() => import("./components/ProjectedFace"));
const CursorLines = lazy(() => import("./components/CursorLines"));
const Starfield = lazy(() => import("./components/Starfield"));
const CyberspaceFlythrough = lazy(() => import("./components/CyberspaceFlythrough"));
import Options from "./components/Options";
import FileUpload from "./components/FileUpload";
import ImagePreview from "./components/ImagePreview";
import AudioPlayer from "./components/AudioPlayer";
import PreferencesMenu from "./components/PreferencesMenu";
import BranchNavigator from "./components/BranchNavigator";
import type { TtsHostPreset } from "./components/PreferencesMenu";
import type { ProjectedFaceHandle } from "./components/ProjectedFace";
import ToastContainer from "./components/Toast";

import useStreamingChat from "./hooks/useStreamingChat";
import useAudio from "./hooks/useAudio";
import useTtsCapabilities from "./hooks/useTtsCapabilities";
import useVoicePE from "./hooks/useVoicePE";
import useVAD from "./hooks/useVAD";
import useSensor from "./hooks/useSensor";
import useClipboardPaste from "./hooks/useClipboardPaste";
import useEvent from "./hooks/useEvent";
import useVoiceMetrics from "./hooks/useVoiceMetrics";
import { ActiveSpokenSegment, finishSpokenSegment } from "./utils/spokenHighlight";
import { validateSpeechTranscript } from "./utils/speechTranscript";
import {
  loadVoicePreferences,
  saveVoicePreferences,
  voiceSettings,
  VoicePreferences,
} from "./utils/voiceMode";
import { VadRuntimeState } from "./utils/vadRuntime";
import { suggestedBranchTitle } from "./utils/conversations";
import { isVideoFile, validateVisionFile } from "./utils/visionMedia";

interface ChatAppProps {
  session: any;
  settings: any;
  controlValue: string;
}

export default function ChatApp({ session, settings, controlValue }: ChatAppProps) {
  const store = useChatStore();
  const {
    conversations,
    activeConversation,
    switchConversation,
    createConversation,
    createBranch,
    renameConversation,
    deleteConversation,
    chatHistory,
    setChatHistory,
    mode,
    setMode,
    model,
    setModel,
    modelList,
    setModelList,
    switches,
    setSwitches,
    visualization,
    setVisualization,
    faceQuality,
    setFaceQuality,
    gpuTelemetryVisualization,
    setGpuTelemetryVisualization,
    temperature,
    setTemperature,
    reasoningEffort,
    setReasoningEffort,
    audioSpeed,
    setAudioSpeed,
    ttsHost,
    setTtsHost,
    ttsVoice,
    setTtsVoice,
    asrIdleTimeoutMinutes,
    setAsrIdleTimeoutMinutes,
    vadConfig,
    setVadConfig,
    cursorEffect,
    setCursorEffect,
    cursorDensity,
    setCursorDensity,
    cursorSpeed,
    setCursorSpeed,
    auroraEnabled,
    setAuroraEnabled,
    panelOpacity,
    setPanelOpacity,
    starfieldEnabled,
    setStarfieldEnabled,
    sidebarCollapsed,
    setSidebarCollapsed,
    waitingAnimation,
    setWaitingAnimation,
    prompt,
    setPrompt,
    error,
    setError,
    clipboard,
    setClipboard,
    url,
    setUrl,
    waiting,
    setWaiting,
    notice,
    setNotice,
    uploadedFilename,
    setUploadedFilename,
    visionImage,
    setVisionImage,
    ragFileUploaded,
    setRagFileUploaded,
    ragFileSize,
    setRagFileSize,
    audioFileTranscript,
    setAudioFileTranscript,
    audioFileSize,
    setAudioFileSize,
    audioIsPlayingOrPaused,
    setAudioIsPlayingOrPaused,
    musicInfo,
    setMusicInfo,
    currentSong,
    setCurrentSong,
    sha1sum,
    setSha1sum,
    isDragOver,
    setIsDragOver,
    showMenu,
    setShowMenu,
    isGenerating,
    setIsGenerating,
    nextId,
    filteredChatHistory,
    chatEndpoint,
    inputIsDisabled,
  } = store;

  const [copyIcon, setCopyIcon] = useState("copy");
  const [imageSrc, setImageSrc] = useState("");
  const [showProcessingModal, setShowProcessingModal] = useState(false);
  const [processingMessage, setProcessingMessage] = useState("Processing...");
  const [showUnloadModal, setShowUnloadModal] = useState(false);
  const [showClipboardModal, setShowClipboardModal] = useState(false);
  const [branchPointMessageId, setBranchPointMessageId] = useState<number | null>(null);
  const [branchTitle, setBranchTitle] = useState("");
  const [visibleNotice, setVisibleNotice] = useState("");
  const [activeSpokenSegment, setActiveSpokenSegment] = useState<ActiveSpokenSegment | null>(null);
  const [vadRuntimeState, setVadRuntimeState] = useState<VadRuntimeState>({ status: "off" });
  const [ttsManagedEngine, setTtsManagedEngine] = useState(
    () => window.localStorage.getItem("ttsManagedEngine") || ""
  );
  const [voicePrefs, setVoicePrefs] = useState(() => loadVoicePreferences(Boolean(session.speak)));
  const voice = voiceSettings(voicePrefs);
  const deviceSelected = voice.microphone === "voice-pe";
  // Never persist a live microphone session. Browser VAD owns its own stream.
  const [browserCapture, setBrowserCapture] = useState<"off" | "manual" | "vad">("off");
  const browserVad = browserCapture === "vad";
  const menuRef = useRef<HTMLDivElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const latestAssistantIdRef = useRef<number | null>(null);
  const faceRef = useRef<ProjectedFaceHandle>(null);
  const latestVoiceTurnIdRef = useRef<string | null>(null);
  const blockedAssistantIdsRef = useRef(new Set<number>());

  const sensorDetectModeRef = useRef(true);
  const sensorThreshold = settings.sensor_threshold ?? 100;

  // --- Hooks ---
  const { sendMessage, stopGeneration } = useStreamingChat();
  const voiceMetrics = useVoiceMetrics();

  // Use ref to always call the latest handleSendMessage (avoids stale closures)
  const handleSendMessageRef = useRef(handleSendMessage);
  handleSendMessageRef.current = handleSendMessage;

  const handleSpeechResult = useCallback(
    (text: string, voiceTurnId?: string) => {
      const validation = validateSpeechTranscript(text);
      if (!validation.accepted) {
        voiceMetrics.finish(
          voiceTurnId ?? null,
          "discarded",
          `Transcript rejected: ${validation.reason}`
        );
        setNotice("Speech wasn't clear — please try again");
        window.setTimeout(() => setNotice(""), 2500);
        return false;
      }
      handleSendMessageRef.current(validation.text, voiceTurnId);
      return true;
    },
    [setNotice, voiceMetrics]
  );

  const voicePE = useVoicePE({
    activation: voicePrefs.mode === "nova" ? voicePrefs.activation : "manual",
    scope: JSON.stringify([activeConversation.id, mode, model.name]),
    generating: isGenerating,
    onTranscript(text, lights) {
      if (
        prompt ||
        !model.name ||
        model.loaded === false ||
        inputIsDisabled ||
        isGenerating ||
        (mode === "Audio" && !audioFileTranscript)
      ) {
        setPrompt(previous => (previous ? previous + " " + text : text));
        return "draft";
      }
      if (voicePrefs.mode === "nova" && mode === "Chat") {
        if (lights) return "lights";
        sendMessageToChatbot(text, { nova_voice: true });
      } else {
        handleSpeechResult(text);
      }
      return "sent";
    },
    onLights(text, reply) {
      const questionId = nextId();
      const replyId = nextId();
      setChatHistory(previous => [
        ...previous,
        { id: questionId, role: "user", content: text, localCommand: true },
        { id: replyId, role: "assistant", content: reply, localCommand: true },
      ]);
      setError("");
    },
  });

  const voiceActive = voicePE.active || browserCapture !== "off";
  const voiceLocked = (voiceActive && !voicePE.armed) || isGenerating;
  const audioHook = useAudio({
    onMicrophoneError: () => setBrowserCapture("off"),
    session,
    onSpeechResult: handleSpeechResult,
    onVoiceTurnStart: () => voiceMetrics.beginTurn("manual"),
    onSpeechEnded: voiceMetrics.markSpeechEnded,
    onAsrStarted: voiceMetrics.markAsrStarted,
    onTranscriptionReady: voiceMetrics.markTranscriptionReady,
    onVoiceTurnFailed: turnId => voiceMetrics.finish(turnId, "failed"),
    onFirstTtsSentence: voiceMetrics.markFirstSentence,
    onTtsRequest: voiceMetrics.beginTtsSegment,
    onTtsFirstByte: voiceMetrics.markTtsFirstByte,
    onTtsSegmentComplete: voiceMetrics.completeTtsSegment,
    onFirstAudio: voiceMetrics.markFirstAudio,
    onTtsQueue: voiceMetrics.recordQueue,
    onTtsIdle: turnId => voiceMetrics.finish(turnId, "completed"),
    onTtsSegmentStart: setActiveSpokenSegment,
    onTtsSegmentEnd: (responseId, sequence) =>
      setActiveSpokenSegment(current => finishSpokenSegment(current, responseId, sequence)),
    onTtsHighlightClear: () => setActiveSpokenSegment(null),
    setNotice,
  });
  const interruptTTSPlayback = audioHook.interruptTTSPlayback;
  const handleVoiceBargeIn = useCallback(() => {
    const stoppedAudio = interruptTTSPlayback();
    const stoppedGeneration = stopGeneration("barge-in");
    const assistantId = latestAssistantIdRef.current;
    if ((!stoppedAudio && !stoppedGeneration) || assistantId === null) return;

    blockedAssistantIdsRef.current.add(assistantId);
    voiceMetrics.finish(latestVoiceTurnIdRef.current, "interrupted");
    setChatHistory(previous => markResponseInterrupted(previous, assistantId));
  }, [interruptTTSPlayback, setChatHistory, stopGeneration, voiceMetrics]);
  const fallbackTtsVoices = useMemo(() => session.voice_list || [], [session.voice_list]);
  const ttsCapabilities = useTtsCapabilities(ttsHost, fallbackTtsVoices);

  useEffect(() => {
    const voices = ttsCapabilities.voices;
    if (
      ttsCapabilities.resolvedHost !== ttsHost ||
      ttsCapabilities.readiness !== "ready" ||
      voices.length === 0
    ) {
      return;
    }

    const selectedStem = ttsVoice.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
    if (voices.includes(ttsVoice) || voices.includes(selectedStem)) {
      if (ttsVoice !== selectedStem && voices.includes(selectedStem)) {
        setTtsVoice(selectedStem);
      }
      return;
    }

    setTtsVoice(ttsCapabilities.capabilities?.default_voice || voices[0]);
  }, [
    ttsCapabilities.readiness,
    ttsCapabilities.resolvedHost,
    ttsCapabilities.voices,
    ttsCapabilities.capabilities,
    ttsHost,
    ttsVoice,
    setTtsVoice,
  ]);

  useEffect(() => {
    if (ttsCapabilities.resolvedHost !== ttsHost || !ttsCapabilities.capabilities) return;
    const reportedEngine = ttsCapabilities.capabilities.engine.toLowerCase();
    const preset = (session.tts_host_presets || []).find(
      (candidate: TtsHostPreset) =>
        candidate.host === ttsHost &&
        candidate.managed_engine &&
        reportedEngine.startsWith(candidate.managed_engine)
    );
    if (!preset?.managed_engine || preset.managed_engine === ttsManagedEngine) return;
    setTtsManagedEngine(preset.managed_engine);
    window.localStorage.setItem("ttsManagedEngine", preset.managed_engine);
  }, [
    session.tts_host_presets,
    ttsCapabilities.capabilities,
    ttsCapabilities.resolvedHost,
    ttsHost,
    ttsManagedEngine,
  ]);

  const handleVadRuntimeState = useCallback(
    (state: VadRuntimeState) => {
      setVadRuntimeState(state);
      if (state.status === "starting") {
        setNotice("Starting voice detection…");
        return;
      }
      if (state.status === "ready") {
        setNotice("");
        return;
      }
      if (state.status !== "error") return;
      setBrowserCapture("off");
      setNotice(state.message);
      window.setTimeout(() => setNotice(""), 4000);
    },
    [setNotice]
  );

  const vadHook = useVAD({
    audioMotionRef: audioHook.audioMotionRef,
    micStreamRef: audioHook.micStreamRef,
    connectStream: audioHook.connectStream,
    onSpeechResult: handleSpeechResult,
    onBargeIn: handleVoiceBargeIn,
    onVoiceTurnStart: () => voiceMetrics.beginTurn("vad"),
    onSpeechEnded: voiceMetrics.markSpeechEnded,
    onAsrStarted: voiceMetrics.markAsrStarted,
    onTranscriptionReady: voiceMetrics.markTranscriptionReady,
    onVoiceTurnFailed: turnId => voiceMetrics.finish(turnId, "failed"),
    onVadFrame: voiceMetrics.recordVadFrame,
    onVadConfirmed: voiceMetrics.markVadConfirmed,
    onVadComplete: voiceMetrics.finalizeVad,
    onVadMisfire: turnId =>
      voiceMetrics.finish(
        turnId,
        "misfire",
        `Speech did not reach the ${vadConfig.minSpeechMs} ms minimum`
      ),
    onRuntimeStateChange: handleVadRuntimeState,
    config: vadConfig,
    setNotice,
  });
  const { startVAD, stopVAD } = vadHook;
  const handleListen = audioHook.handleListen;

  const handleSensorData = useCallback(
    (data: any) => {
      if (data.moving_target_energy === sensorThreshold && sensorDetectModeRef.current) {
        sensorDetectModeRef.current = false;
        audioHook.handleListen(true);
        setTimeout(() => {
          sensorDetectModeRef.current = true;
        }, 2000);
      }
    },
    [sensorThreshold, audioHook]
  );

  const sensorHook = useSensor({
    sensorUri: settings.sensor_uri || "",
    onSensorData: handleSensorData,
  });

  const videoEnabled = modelList.some(item => item.model === model.name && item.video_input);

  useEffect(() => {
    if (!visionImage) {
      setImageSrc("");
      return;
    }
    const previewUrl = URL.createObjectURL(visionImage);
    setImageSrc(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [visionImage]);

  const setVisionFile = useCallback(
    (file: File) => {
      const validationError = validateVisionFile(file, videoEnabled);
      if (validationError) {
        setError({ body: validationError, variant: "danger" });
        return;
      }
      setError("");
      setVisionImage(file);
    },
    [setVisionImage, setError, videoEnabled]
  );

  // --- Clipboard paste hook ---
  useClipboardPaste({
    onImage: useCallback(
      (image: File) => {
        if (mode !== "Vision") return false;
        setVisionFile(image);
        return true;
      },
      [mode, setVisionFile]
    ),
    onURL: useCallback(
      (pastedUrl: string) => {
        setUrl(pastedUrl);
        setPrompt("");
        if (mode === "Audio") {
          handleTranscribeAudioUrl(pastedUrl);
        }
      },
      [mode, setPrompt]
    ),
    onLongText: useCallback((text: string, id: number) => {
      setClipboard({ content: text, id });
    }, []),
    onShortText: useCallback(
      (text: string) => {
        setPrompt(prev => prev + text);
      },
      [setPrompt]
    ),
    getNextId: nextId,
  });

  // --- Audio player events ---
  useEvent("ended", handleAudioEnded as EventListener, { id: "player" });
  useEvent("pause", handleAudioPlayerPause as EventListener, { id: "player" });
  useEvent("play", handleAudioPlayerPlay as EventListener, { id: "player" });

  const previousVadConfigRef = useRef(vadConfig);
  useEffect(() => {
    if (previousVadConfigRef.current === vadConfig) return;
    previousVadConfigRef.current = vadConfig;
    if (!browserVad) return;
    const restartTimer = window.setTimeout(() => {
      stopVAD();
      startVAD();
    }, 300);
    return () => window.clearTimeout(restartTimer);
  }, [browserVad, vadConfig, startVAD, stopVAD]);

  // --- Mount effects ---
  useEffect(() => {
    audioHook.createAudioMotionAnalyzer();

    // Click outside to close menu
    function handleDocClick(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node) &&
        hamburgerRef.current &&
        !hamburgerRef.current.contains(event.target as Node)
      ) {
        setShowMenu(false);
      }
    }
    document.addEventListener("click", handleDocClick);

    getModelInfo();
    getModelList();

    setTimeout(() => {
      document.getElementById("prompt")?.focus();
    });

    return () => {
      document.removeEventListener("click", handleDocClick);
    };
  }, []);

  useEffect(() => {
    axios
      .post("/asr/config", { idle_timeout_minutes: asrIdleTimeoutMinutes })
      .catch(err => console.error("Unable to update ASR idle timeout:", err));
  }, [asrIdleTimeoutMinutes]);

  useEffect(() => {
    setVisibleNotice("");
    if (!notice) return;

    const timeoutId = window.setTimeout(() => setVisibleNotice(notice), 500);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  // Managed engines can still be warming up when the page first loads. Keep
  // refreshing their status so an initially disabled prompt becomes usable
  // without requiring the user to reload the whole page.
  useEffect(() => {
    if (model.loaded !== false) return;

    const intervalId = window.setInterval(() => {
      doGet("/info", (response: any) => setModel(response.data), "Error getting model info");
    }, 3000);

    return () => window.clearInterval(intervalId);
  }, [model.loaded, setModel]);

  // --- Helper functions ---
  function getModelAttribute(modelName: string, attribute: string) {
    const result = modelList.find(obj => obj.model === modelName);
    return result ? result[attribute] : "";
  }

  // Effort levels the selected model accepts; empty when it has no effort control.
  const reasoningEfforts: string[] = getModelAttribute(model.name, "reasoning_efforts") || [];
  const activeReasoningEffort =
    reasoningEffort !== null && reasoningEfforts.includes(reasoningEffort) ? reasoningEffort : null;
  // Models without the thinking toggle always reason, so their effort level always applies.
  const reasoningEffortApplies =
    switches.enableThinking || !getModelAttribute(model.name, "thinking");

  function getModelIcon(m: ModelInfo) {
    const capabilities = [];
    if (m.qwen_vision) capabilities.push("\uD83D\uDC41\uFE0F");
    if (m.thinking || m.reasoning_efforts?.length) capabilities.push("\uD83E\uDDE0");
    if (capabilities.length) return capabilities.join(" ");
    if (m.type === "api") return "\u2601\uFE0F";
    return "";
  }

  function removeThinkingField(array: any[]) {
    return array.map(obj => {
      const newObj = { ...obj };
      if ("thinking" in newObj) delete newObj.thinking;
      if ("interrupted" in newObj) delete newObj.interrupted;
      return newObj;
    });
  }

  function getModelInfo() {
    doGet("/info", (response: any) => setModel(response.data), "Error getting model info");
  }

  function getModelList() {
    doGet("/list", (response: any) => setModelList(response.data), "Error getting model list");
  }

  // --- Event handlers ---
  function handleSwitchMode(newMode: string) {
    voicePE.close();
    setMode(newMode);
  }

  function handleChangeModel(modelName: string) {
    voicePE.close();
    const modelType = getModelAttribute(modelName, "type");
    const requiresModelLoad =
      modelType !== "api" ||
      Boolean(getModelAttribute(modelName, "vllm_profile")) ||
      Boolean(getModelAttribute(modelName, "llama_cpp_profile"));
    if (requiresModelLoad) {
      setProcessingMessage("Loading model...");
      setShowProcessingModal(true);
    }
    doPost(
      "/load",
      { model: modelName },
      () => {
        getModelInfo();
        if (requiresModelLoad) {
          setTimeout(() => setShowProcessingModal(false), 500);
        }
      },
      "",
      () => {
        if (requiresModelLoad) {
          setTimeout(() => setShowProcessingModal(false), 500);
        }
      }
    );
  }

  function handleConfirmUnload() {
    setShowUnloadModal(false);
    setProcessingMessage("Unloading local model...");
    setShowProcessingModal(true);
    doPost(
      "/unload",
      {},
      () => {
        getModelInfo();
        setTimeout(() => setShowProcessingModal(false), 500);
      },
      "",
      () => setTimeout(() => setShowProcessingModal(false), 500)
    );
  }

  async function handleTtsPresetChange(preset: TtsHostPreset) {
    const managedEngine = preset.managed_engine || "";
    if (managedEngine) {
      setProcessingMessage(`Starting ${preset.label}...`);
      setShowProcessingModal(true);
      try {
        const response = await axios.post("/tts/engine", { engine: managedEngine });
        if (response.data?.status !== "OK") {
          throw new Error(response.data?.message || "TTS engine switch failed");
        }
      } catch (error) {
        console.error("Unable to switch TTS engine:", error);
        setNotice(error instanceof Error ? error.message : "Unable to switch TTS engine");
        setShowProcessingModal(false);
        return;
      }
    }

    setTtsHost(preset.host);
    setTtsManagedEngine(managedEngine);
    window.localStorage.setItem("ttsManagedEngine", managedEngine);
    ttsCapabilities.refresh();
    setShowProcessingModal(false);
  }

  function handleTtsCapabilitiesRefresh() {
    const preset = (session.tts_host_presets || []).find(
      (candidate: TtsHostPreset) =>
        candidate.host === ttsHost && (candidate.managed_engine || "") === ttsManagedEngine
    );
    if (preset?.managed_engine) {
      void handleTtsPresetChange(preset);
      return;
    }
    ttsCapabilities.refresh();
  }

  function handleNewChat() {
    voicePE.close();
    if (isGenerating) handleStopGeneration();
    audioHook.pauseAudio();
    latestAssistantIdRef.current = null;
    latestVoiceTurnIdRef.current = null;
    blockedAssistantIdsRef.current.clear();
    createConversation();
    setClipboard(null);
    setUrl("");
    setError("");
    setVisionImage(null);
  }

  function resetConversationTransientState() {
    voicePE.close();
    audioHook.pauseAudio();
    latestAssistantIdRef.current = null;
    latestVoiceTurnIdRef.current = null;
    blockedAssistantIdsRef.current.clear();
    setClipboard(null);
    setUrl("");
    setError("");
    setVisionImage(null);
  }

  function handleSwitchConversation(conversationId: string) {
    if (conversationId === activeConversation.id) return;
    if (isGenerating) handleStopGeneration();
    resetConversationTransientState();
    switchConversation(conversationId);
  }

  function openBranchDialog(messageId?: number) {
    if (isGenerating) {
      setNotice("Stop the current response before creating a branch");
      return;
    }
    const branchPoint =
      messageId ??
      [...chatHistory]
        .reverse()
        .find(message => message.role !== "system" && message.content.trim())?.id;
    if (!branchPoint) {
      setNotice("Send a message before creating a branch");
      return;
    }
    setBranchPointMessageId(branchPoint);
    setBranchTitle(suggestedBranchTitle(chatHistory, branchPoint));
  }

  function handleCreateBranch() {
    if (branchPointMessageId === null) return;
    resetConversationTransientState();
    createBranch(branchPointMessageId, branchTitle);
    setBranchPointMessageId(null);
    setBranchTitle("");
  }

  function handleDeleteConversation(conversationId: string) {
    if (isGenerating) handleStopGeneration();
    resetConversationTransientState();
    deleteConversation(conversationId);
  }

  function handleSendMessage(message?: string, voiceTurnId?: string) {
    const msg = message ?? prompt;
    if (mode === "RAG") {
      sendMessageToChatbot(msg, { sha1sum }, false, voiceTurnId);
    } else if (mode === "Audio") {
      if (audioFileTranscript)
        sendMessageToChatbot(msg, { transcript: audioFileTranscript }, false, voiceTurnId);
    } else if (mode === "Vision") {
      handleSendMessageVision(false, voiceTurnId, msg);
    } else {
      sendMessageToChatbot(msg, {}, false, voiceTurnId);
    }
  }

  function handleSendMessageVision(regenerate = false, voiceTurnId?: string, message = prompt) {
    if (!visionImage) return;
    const validationError = validateVisionFile(visionImage, videoEnabled);
    if (validationError) {
      setError({ body: validationError, variant: "danger" });
      return;
    }
    if (isVideoFile(visionImage)) {
      sendMessageToChatbot(message, { video: visionImage }, regenerate, voiceTurnId);
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError({ body: "Unable to read this image.", variant: "danger" });
    reader.onload = function (event) {
      sendMessageToChatbot(
        message,
        { image: event.target!.result as string },
        regenerate,
        voiceTurnId
      );
    };
    reader.readAsDataURL(visionImage);
  }

  function handleRegenerate() {
    if (chatHistory.at(-1)?.localCommand) {
      setNotice("Speak a new lighting command to change the lights.");
      window.setTimeout(() => setNotice(""), 3000);
      return;
    }
    if (mode === "Vision") {
      handleSendMessageVision(true);
    } else {
      sendMessageToChatbot(prompt, {}, true);
    }
  }

  function handleStopGeneration() {
    audioHook.pauseAudio();
    const assistantId = latestAssistantIdRef.current;
    if (assistantId !== null) blockedAssistantIdsRef.current.add(assistantId);
    voiceMetrics.finish(latestVoiceTurnIdRef.current, "cancelled");
    stopGeneration();
  }

  function handleVoicePreferences(next: VoicePreferences) {
    if (voiceLocked) return;
    voicePE.close();
    setVadRuntimeState({ status: "off" });
    const settings = voiceSettings(next);
    if (settings.microphone === "voice-pe") sensorHook.toggleSensor(false);
    if (voice.speak && !settings.speak) audioHook.pauseAudio();
    setVoicePrefs(next);
    saveVoicePreferences(next);
  }

  function toggleVoice() {
    if (deviceSelected) {
      voicePE.toggle(voice.vad);
      return;
    }
    if (browserVad) {
      stopVAD();
      setVadRuntimeState({ status: "off" });
      setNotice("");
      setBrowserCapture("off");
    } else if (voice.vad) {
      setBrowserCapture("vad");
      void startVAD();
    } else {
      const start = browserCapture === "off";
      setBrowserCapture(start ? "manual" : "off");
      handleListen(start);
    }
  }

  function voiceButtonStatus() {
    if (!voiceActive) return "";
    if (deviceSelected) return voicePE.status;
    if (vadRuntimeState.status === "starting") return "Starting…";
    if (activeSpokenSegment) return "Speaking…";
    if (isGenerating) return "Thinking…";
    if (notice === "Waiting for speech to text") return "Transcribing…";
    return "Listening";
  }

  function handleToggleSwitch(key: keyof Switches) {
    setSwitches({ ...switches, [key]: !switches[key] });
  }

  function handleSensorToggle() {
    if (deviceSelected) return setNotice("Select a browser voice mode to use the motion sensor.");
    sensorHook.toggleSensor(true);
  }

  function handleClipboardClick() {
    setShowClipboardModal(true);
  }

  function handleDeleteClipboard() {
    setShowClipboardModal(false);
    setTimeout(() => setClipboard(null), 500);
  }

  function handleCopyText() {
    if (navigator.clipboard && audioFileTranscript) {
      navigator.clipboard.writeText(audioFileTranscript);
      setCopyIcon("check");
      setTimeout(() => setCopyIcon("copy"), 2000);
    }
  }

  function handleTranscribeAudio(event: React.ChangeEvent<HTMLInputElement>) {
    handleTranscribeAudioInternal(event);
  }

  function handleTranscribeAudioUrl(audioUrl: string) {
    handleTranscribeAudioInternal(null, audioUrl);
  }

  function handleTranscribeAudioInternal(
    event: React.ChangeEvent<HTMLInputElement> | null,
    audioUrl: string | null = null
  ) {
    const formData = new FormData();
    let fileData: File | null = null;
    let endpoint: string;

    if (audioUrl) {
      endpoint = "audio/upload/url";
      formData.append("url", audioUrl);
    } else {
      endpoint = "audio/upload/file";
      fileData = event!.target.files![0];
      if (!fileData) return;
      formData.append("file", fileData);
    }

    setShowProcessingModal(true);

    axios.post(endpoint, formData).then(response => {
      setAudioFileTranscript(response.data.text);
      setAudioFileSize(response.data.text.length);
      if (audioUrl) {
        setUploadedFilename(response.data.title);
      } else {
        setUploadedFilename(event!.target.files![0].name);
      }
      setShowProcessingModal(false);
      // Load audio into player
      setAudioIsPlayingOrPaused(true);
      const playerEl = document.getElementById("player") as HTMLAudioElement;
      if (audioUrl) {
        fileData = convertBase64ToBytes(response.data) as any;
      }
      const audioURL = URL.createObjectURL(fileData as any);
      if (playerEl) playerEl.src = audioURL;
    });
  }

  function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    setShowProcessingModal(true);

    const formData = new FormData();
    const fileData = event.target.files?.[0];
    if (!fileData) return;
    setRagFileSize(fileData.size);
    formData.append("file", fileData);

    axios.post("rag/upload", formData).then(response => {
      setRagFileUploaded(true);
      setSha1sum(response.data.sha1sum);
      setUploadedFilename(event.target.files![0].name);
      window.setTimeout(() => {
        setShowProcessingModal(false);
      }, 500);
    });
  }

  function handleFileUploadVision(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setVisionFile(file);
  }

  function handleImageDrop(event: React.DragEvent) {
    event.preventDefault();
    setIsDragOver(false);
    const file = event.dataTransfer.files[0];
    if (mode === "Vision" && file) {
      setVisionFile(file);
    }
  }

  function handleAudioPlayerPlay() {
    if (audioIsPlayingOrPaused) {
      const el = document.getElementById("isPlaying") as HTMLImageElement;
      if (el) el.src = "/static/img/equaliser-animated-green.gif";
    } else {
      setAudioIsPlayingOrPaused(true);
    }
  }

  function handleAudioPlayerPause() {
    const el = document.getElementById("isPlaying") as HTMLImageElement;
    if (el) el.src = "/static/img/equaliser-animated-green-frozen.gif";
  }

  function handleAudioEnded() {
    if (musicInfo && musicInfo.length > 0) {
      const idx = musicInfo.findIndex(x => x === currentSong);
      if (idx < musicInfo.length - 1) {
        playSong(musicInfo[idx + 1]);
      } else {
        setMusicInfo(null);
      }
    }
  }

  function handleSongBackward(event: React.MouseEvent) {
    if (!musicInfo) return;
    const idx = musicInfo.findIndex(x => x === currentSong);
    if (idx > 0) {
      animateCSS(event.currentTarget as HTMLElement, "heartBeat");
      playSong(musicInfo[idx - 1]);
    }
  }

  function handleSongForward(event: React.MouseEvent) {
    if (!musicInfo) return;
    const idx = musicInfo.findIndex(x => x === currentSong);
    if (idx < musicInfo.length - 1) {
      animateCSS(event.currentTarget as HTMLElement, "heartBeat");
      playSong(musicInfo[idx + 1]);
    }
  }

  async function playSong(song: any) {
    setChatHistory(prev => {
      const updated = [...prev];
      updated[updated.length - 1] = {
        ...updated[updated.length - 1],
        content: `Playing **${song.title}** by **${song.artist}**`,
      };
      return updated;
    });

    setAudioIsPlayingOrPaused(true);
    const playerEl = document.getElementById("player") as HTMLAudioElement;
    setCurrentSong(song);
    if (playerEl) {
      playerEl.src = settings.music_uri + song.uuid;
      playerEl.play();
    }

    try {
      const myModule = await import(/* @vite-ignore */ "@optional-module");
      myModule.run(song.uuid);
    } catch {
      // Optional module not available
    }
  }

  // --- Core streaming function ---
  function sendMessageToChatbot(
    message: string,
    args: Record<string, any> = {},
    regenerate = false,
    voiceTurnId: string | null = null
  ) {
    if (mode === "Vision" && !getModelAttribute(model.name, "qwen_vision")) {
      setError({
        body: "Error: you must load a vision model to use this feature.",
        variant: "danger",
      });
      return;
    }

    // Build history synchronously before any state updates to avoid stale closures.
    // React batches setChatHistory, so we must compute the payload from a local copy.
    let currentHistory = chatHistory;

    if (regenerate) {
      if (!error) {
        currentHistory = currentHistory.slice(0, -1);
      }
    } else {
      const id = nextId();
      currentHistory = [...currentHistory, { id, content: message, role: "user" as const }];
    }

    // Build messages from the up-to-date history (including clipboard injection)
    const messagesWithClipboard = clipboard
      ? currentHistory.map(el =>
          el.id === clipboard.id ? { ...el, content: el.content + ": " + clipboard.content } : el
        )
      : currentHistory;
    const messages = removeThinkingField(messagesForModel(messagesWithClipboard));

    // Add empty assistant message for streaming
    const assistantId = nextId();
    latestAssistantIdRef.current = assistantId;
    latestVoiceTurnIdRef.current = voiceTurnId;
    voiceMetrics.markLlmRequested(voiceTurnId);
    const historyWithAssistant = [
      ...currentHistory,
      { id: assistantId, content: "", role: "assistant" as const },
    ];

    // Now update state
    setChatHistory(historyWithAssistant);
    setError("");
    setPrompt("");

    const payload: Record<string, any> = {
      message: JSON.stringify(messages),
      model: model.name,
      audio_speed: audioSpeed,
      speak: voice.speak,
      wolfram_alpha: switches.wolframAlpha,
      enable_thinking: switches.enableThinking,
      hermes_memory: Boolean(settings.hermes_enabled) && switches.hermesMemory,
      visualization,
      url,
      ...args,
    };
    if (temperature !== null) payload.temperature = temperature;
    if (reasoningEffortApplies && activeReasoningEffort !== null) {
      payload.reasoning_effort = activeReasoningEffort;
    }
    if (voiceTurnId) payload.voice_turn_id = voiceTurnId;

    audioHook.startTTSResponse(
      voice.speak,
      ttsHost,
      ttsVoice,
      audioSpeed,
      ttsCapabilities.resolvedHost === ttsHost ? ttsCapabilities.capabilities?.engine || "" : "",
      voiceTurnId,
      assistantId
    );
    let latestVisibleContent = "";

    sendMessage(payload, {
      chatEndpoint,
      controlValue,
      onStreamStart: () => {},
      onStreamChunk: (cleanedContent: string) => {
        if (
          latestAssistantIdRef.current !== assistantId ||
          blockedAssistantIdsRef.current.has(assistantId)
        ) {
          return;
        }
        voiceMetrics.markFirstToken(voiceTurnId);
        // Tell Nova or Sable how much visible text just arrived.
        faceRef.current?.notifyChunk(
          Math.max(0, cleanedContent.length - latestVisibleContent.length)
        );
        latestVisibleContent = cleanedContent;
        audioHook.appendTTSResponse(cleanedContent);
        setChatHistory(prev => updateResponseContent(prev, assistantId, cleanedContent));
      },
      onStreamEnd: (_result: string, buffer: string) => {
        if (
          latestAssistantIdRef.current !== assistantId ||
          blockedAssistantIdsRef.current.has(assistantId)
        ) {
          return;
        }
        // Handle control payloads
        if (
          buffer.slice(0, controlValue.length) === controlValue &&
          buffer.length > controlValue.length
        ) {
          const jsonObject = JSON.parse(buffer.slice(controlValue.length));
          if (jsonObject?.music_info) {
            if (jsonObject.music_info.length > 0) {
              setMusicInfo(jsonObject.music_info);
              playSong(jsonObject.music_info[0]);
            } else {
              setChatHistory(prev => {
                return prev.map(message =>
                  message.id === assistantId ? { ...message, content: "No music found." } : message
                );
              });
            }
          } else if (jsonObject?.content && jsonObject?.lights) {
            latestVisibleContent = jsonObject.content;
            setChatHistory(prev => {
              return prev.map(message =>
                message.id === assistantId ? { ...message, content: jsonObject.content } : message
              );
            });
          }
        }

        audioHook.finishTTSResponse(latestVisibleContent);
        if (voice.speak) voicePE.close();
        else voicePE.resume();
        if (!voice.speak) voiceMetrics.finish(voiceTurnId, "completed");
      },
      onStreamError: (err: Error) => {
        voicePE.close();
        voiceMetrics.finish(voiceTurnId, "failed");
        setError({ body: err.message || "Error communicating with webapp.", variant: "danger" });
        console.error("Error:", err);
      },
      onAbort: (_hasContent: boolean, reason) => {
        voicePE.close();
        voiceMetrics.finish(
          voiceTurnId,
          reason === "barge-in" ? "interrupted" : reason === "manual" ? "cancelled" : "cancelled"
        );
        setChatHistory(prev => {
          if (reason === "barge-in") {
            return markResponseInterrupted(prev, assistantId);
          }
          if (reason === "replaced") return prev;

          return prev.map(message =>
            message.id === assistantId
              ? {
                  ...message,
                  content: message.content.trim()
                    ? `${message.content.trimEnd()}\n\n_Generation stopped._`
                    : "_Generation stopped._",
                }
              : message
          );
        });
      },
      setWaiting,
      setIsGenerating,
    });
  }

  const showRegenerate = chatHistory.length > 2 || !!error;
  const noticeState = visibleNotice.toLowerCase().includes("failed")
    ? "error"
    : visibleNotice.startsWith("Listening")
      ? "listening"
      : "processing";

  useEffect(() => {
    document.documentElement.classList.toggle("cyberspace-active", auroraEnabled);
    return () => document.documentElement.classList.remove("cyberspace-active");
  }, [auroraEnabled]);

  return (
    <>
      <Suspense fallback={null}>
        {auroraEnabled && <CyberspaceFlythrough />}
        {starfieldEnabled && <Starfield />}
        {cursorEffect && <CursorLines density={cursorDensity} speed={cursorSpeed} />}
      </Suspense>

      {/* ─── Top Header Bar ─── */}
      <header className="app-header">
        <div className="app-header-left">
          <div className="header-logo" data-text="BORDERCORE AI" aria-label="Bordercore AI">
            BORDERCORE AI
          </div>
        </div>

        <div className="app-header-right">
          {visibleNotice && (
            <div
              className={`header-status header-status--${noticeState}`}
              role="status"
              aria-live="polite"
            >
              <span className="header-status__beacon" aria-hidden="true"></span>
              <span className="header-status__text">{visibleNotice}</span>
            </div>
          )}
          <Nav active={mode} onModeChange={handleSwitchMode} />
          <button className="hamburger" ref={hamburgerRef} onClick={() => setShowMenu(!showMenu)}>
            <div className="hamburger__line"></div>
            <div className="hamburger__line"></div>
            <div className="hamburger__line"></div>
          </button>
        </div>
      </header>

      {/* ─── Main Two-Panel Layout ─── */}
      <div className={`chatbot-container${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
        {/* Left Panel — Chat */}
        <div className="panel-card chat-panel">
          <div className="chat-panel-header">
            <div className="chat-panel-title">
              <span className="status-dot online"></span>
              <BranchNavigator
                conversations={conversations}
                activeConversation={activeConversation}
                disabled={isGenerating || chatHistory.length <= 1}
                onSwitch={handleSwitchConversation}
                onBranchTip={() => openBranchDialog()}
                onRename={renameConversation}
                onDelete={handleDeleteConversation}
              />
            </div>
            <div className="chat-panel-header-right">
              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                {model.display_name || model.name || "No model loaded"}
              </span>
              <button
                type="button"
                className="sidebar-toggle"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                aria-label={sidebarCollapsed ? "Show controls panel" : "Hide controls panel"}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? "Show controls panel" : "Hide controls panel"}
              >
                <FontAwesomeIcon icon={sidebarCollapsed ? faChevronLeft : faChevronRight} />
              </button>
            </div>
          </div>

          <div
            className={`chat-body${isDragOver ? " drag-over" : ""}`}
            onDragOver={e => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDrop={handleImageDrop}
            onDragEnter={e => e.preventDefault()}
            onDragLeave={e => {
              e.preventDefault();
              setIsDragOver(false);
            }}
          >
            <MessageList
              messages={filteredChatHistory}
              waiting={waiting}
              waitingAnimation={waitingAnimation}
              error={error}
              activeSpokenSegment={activeSpokenSegment}
              onBranch={openBranchDialog}
              branchingDisabled={isGenerating}
            />
            <ImagePreview visionImage={visionImage} imageSrc={imageSrc} />
          </div>

          <FileUpload
            mode={mode}
            url={url}
            uploadedFilename={uploadedFilename}
            audioFileTranscript={audioFileTranscript}
            audioFileSize={audioFileSize}
            ragFileUploaded={ragFileUploaded}
            ragFileSize={ragFileSize}
            visionImage={visionImage}
            videoEnabled={videoEnabled}
            copyIcon={copyIcon}
            onTranscribeAudio={handleTranscribeAudio}
            onFileUploadVision={handleFileUploadVision}
            onFileUpload={handleFileUpload}
            onCopyText={handleCopyText}
          />

          <div className="chat-input-area">
            <ChatInput
              voiceMode={voicePrefs.mode}
              wakeArmed={voicePE.armed}
              voiceStatus={voiceButtonStatus()}
              voiceMessage={deviceSelected && !voicePE.active ? voicePE.status : ""}
              manualVoice={!voice.vad}
              onToggleVoice={toggleVoice}
              onCancelVoice={
                deviceSelected && voicePE.active && !voice.vad ? () => voicePE.close() : undefined
              }
              prompt={prompt}
              onPromptChange={setPrompt}
              onSend={() => handleSendMessage()}
              onRegenerate={handleRegenerate}
              onNewChat={handleNewChat}
              onBranch={() => openBranchDialog()}
              onStopGeneration={handleStopGeneration}
              onClipboardClick={handleClipboardClick}
              inputIsDisabled={inputIsDisabled || model.loaded === false}
              disabledReason={
                model.loaded === false
                  ? "No chat model loaded. Choose a model from the Model menu to enable chat."
                  : undefined
              }
              showRegenerate={showRegenerate}
              isGenerating={isGenerating}
              hasClipboard={!!clipboard}
            />
          </div>
        </div>

        {/* Right Panel — Controls & Diagnostics */}
        <div className="panel-card sidebar-panel">
          <div className="sidebar-section">
            <div className="sidebar-section-title">Model</div>
            <ModelSelect
              value={model.name}
              modelList={modelList}
              getModelIcon={getModelIcon}
              onChange={handleChangeModel}
              loadedLocalModels={model.loaded_local_models || []}
              onUnload={() => setShowUnloadModal(true)}
            />
            <div className="model-runtime-status">
              {model.loaded_local_models?.length
                ? `Active: ${model.loaded_local_models
                    .map(loadedModel => `${loadedModel.display_name} · ${loadedModel.engine}`)
                    .join(", ")}`
                : "No local model loaded — GPU available"}
            </div>
          </div>

          <div className="sidebar-section sidebar-section--viz">
            <div className="thinking-area">
              <Suspense fallback={null}>
                {visualization === "gpuOrb" && <GpuOrb active={isGenerating} size={126} />}
                {visualization === "nexus" && <NexusViz active={isGenerating} size={126} />}
                {visualization === "waveform" && <WaveformViz active={isGenerating} size={126} />}
                {visualization === "cyberPortrait" && (
                  <CyberPortrait active={isGenerating} size={282} />
                )}
                {isFaceId(visualization) && (
                  <ProjectedFace
                    ref={faceRef}
                    face={visualization}
                    active={isGenerating}
                    size={282}
                    quality={faceQuality}
                  />
                )}
              </Suspense>
              {visualization === "thinkingIcon" && (
                <ThinkingIcon active={isGenerating} size={126} />
              )}
              {visualization === "sentinelOrb" && (
                <SentinelOrb working={isGenerating} size={282} tendrils={5} quality="high" />
              )}
            </div>
          </div>

          <div className="sidebar-section" style={{ flex: 1 }}>
            <div className="sidebar-section-title">Controls</div>
            <Options
              voicePrefs={voicePrefs}
              onVoiceChange={handleVoicePreferences}
              voiceLocked={voiceLocked}
              switches={switches}
              onToggle={handleToggleSwitch}
              reasoningEfforts={reasoningEfforts}
              reasoningEffort={activeReasoningEffort}
              reasoningEffortEnabled={reasoningEffortApplies}
              onReasoningEffortChange={setReasoningEffort}
              onSensorToggle={handleSensorToggle}
              hermesEnabled={Boolean(settings.hermes_enabled)}
            />
            {gpuTelemetryVisualization === "neonPulseReactor" && (
              <NeonPulseReactor active={Boolean(model.loaded_local_models?.length)} />
            )}
            {gpuTelemetryVisualization === "gpuSignalScanner" && (
              <GpuSignalScanner active={Boolean(model.loaded_local_models?.length)} />
            )}
            {gpuTelemetryVisualization === "thermalPowerCore" && (
              <ThermalPowerCore active={Boolean(model.loaded_local_models?.length)} />
            )}
            {gpuTelemetryVisualization === "neuralActivityConstellation" && (
              <NeuralActivityConstellation active={Boolean(model.loaded_local_models?.length)} />
            )}
            {!deviceSelected && (
              <VoiceLatencyPanel
                turns={voiceMetrics.turns}
                vadConfig={vadConfig}
                vadEnabled={browserVad}
                vadRuntimeState={vadRuntimeState}
              />
            )}
          </div>
        </div>
      </div>

      {/* ─── Audio Player ─── */}
      <AudioPlayer
        audioIsPlayingOrPaused={audioIsPlayingOrPaused}
        musicInfo={musicInfo}
        currentSong={currentSong}
        uploadedFilename={uploadedFilename}
        onSongBackward={handleSongBackward}
        onSongForward={handleSongForward}
      />

      {/* ─── Preferences Flyout ─── */}
      <div ref={menuRef}>
        <PreferencesMenu
          show={showMenu}
          temperature={temperature}
          onTemperatureChange={setTemperature}
          audioSpeed={audioSpeed}
          onAudioSpeedChange={setAudioSpeed}
          ttsHost={ttsHost}
          ttsManagedEngine={ttsManagedEngine}
          onTtsPresetChange={handleTtsPresetChange}
          ttsHostPresets={session.tts_host_presets || []}
          ttsVoice={ttsVoice}
          onTtsVoiceChange={setTtsVoice}
          ttsCapabilities={ttsCapabilities}
          onRefreshTtsCapabilities={handleTtsCapabilitiesRefresh}
          asrIdleTimeoutMinutes={asrIdleTimeoutMinutes}
          onAsrIdleTimeoutChange={setAsrIdleTimeoutMinutes}
          vadConfig={vadConfig}
          onVadConfigChange={setVadConfig}
          voiceList={ttsCapabilities.voices}
          visualization={visualization}
          onVisualizationChange={setVisualization}
          faceQuality={faceQuality}
          onFaceQualityChange={setFaceQuality}
          gpuTelemetryVisualization={gpuTelemetryVisualization}
          onGpuTelemetryVisualizationChange={setGpuTelemetryVisualization}
          waitingAnimation={waitingAnimation}
          onWaitingAnimationChange={setWaitingAnimation}
          cursorEffect={cursorEffect}
          onCursorEffectChange={setCursorEffect}
          cursorDensity={cursorDensity}
          onCursorDensityChange={setCursorDensity}
          cursorSpeed={cursorSpeed}
          onCursorSpeedChange={setCursorSpeed}
          auroraEnabled={auroraEnabled}
          onAuroraEnabledChange={setAuroraEnabled}
          panelOpacity={panelOpacity}
          onPanelOpacityChange={setPanelOpacity}
          starfieldEnabled={starfieldEnabled}
          onStarfieldEnabledChange={setStarfieldEnabled}
        />
      </div>

      {/* Toast Notifications */}
      <ToastContainer />

      {/* Processing Modal */}
      <Modal isOpen={showProcessingModal} onClose={() => setShowProcessingModal(false)} size="sm">
        <div className="flex items-center justify-center">
          <div>{processingMessage}</div>
          <div
            className="ml-2 h-5 w-5 animate-spin rounded-full border-2 border-bs-secondary border-t-transparent"
            role="status"
          >
            <span className="sr-only">Loading...</span>
          </div>
        </div>
      </Modal>

      {/* Create Conversation Branch */}
      <Modal
        isOpen={branchPointMessageId !== null}
        onClose={() => setBranchPointMessageId(null)}
        size="sm"
      >
        <form
          className="branch-create-form"
          onSubmit={event => {
            event.preventDefault();
            handleCreateBranch();
          }}
        >
          <span className="branch-drawer-kicker">New tangent</span>
          <h2>Create conversation branch</h2>
          <p>
            The new conversation will inherit messages through the selected point. This conversation
            will remain unchanged.
          </p>
          <label htmlFor="branch-title">Branch name</label>
          <input
            id="branch-title"
            value={branchTitle}
            onChange={event => setBranchTitle(event.target.value)}
            autoFocus
            maxLength={80}
          />
          <div className="branch-create-actions">
            <button type="button" onClick={() => setBranchPointMessageId(null)}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={!branchTitle.trim()}>
              Create branch
            </button>
          </div>
        </form>
      </Modal>

      {/* Unload Model Confirmation */}
      <Modal isOpen={showUnloadModal} onClose={() => setShowUnloadModal(false)} size="sm">
        <div className="flex flex-col gap-3">
          <h5 className="text-bs-info">Free GPU memory?</h5>
          <p>
            This will stop{" "}
            {(model.loaded_local_models || [])
              .map(loadedModel => loadedModel.display_name)
              .join(", ") || "the active local model"}
            . Select it again when you want to reload it.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="rounded-md px-3 py-1 text-sm text-bs-secondary hover:bg-white/5"
              onClick={() => setShowUnloadModal(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded-md bg-bs-warning px-3 py-1 text-sm font-medium text-white hover:bg-bs-warning/80"
              onClick={handleConfirmUnload}
            >
              Unload model
            </button>
          </div>
        </div>
      </Modal>

      {/* Clipboard Modal */}
      <Modal isOpen={showClipboardModal} onClose={() => setShowClipboardModal(false)} size="lg">
        <div className="flex flex-col">
          <h5 className="text-bs-info">Pasted content</h5>
          <div>{clipboard?.content}</div>
          <div>
            <button
              type="button"
              className="mt-3 rounded-md bg-bs-primary px-3 py-1 text-sm font-medium text-white hover:bg-bs-primary/80"
              onClick={() => setShowClipboardModal(false)}
            >
              Close
            </button>
            <button
              type="button"
              className="ml-3 mt-3 rounded-md bg-bs-warning px-3 py-1 text-sm font-medium text-white hover:bg-bs-warning/80"
              onClick={handleDeleteClipboard}
            >
              Delete
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
