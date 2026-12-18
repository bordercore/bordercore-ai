import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faMicrophone,
  faStop,
  faRotateLeft,
  faPlus,
  faCircleStop,
  faPaste,
  faPaperPlane,
  faCodeBranch,
} from "@fortawesome/free-solid-svg-icons";

import { voiceModes, VoiceMode } from "../utils/voiceMode";

interface ChatInputProps {
  voiceMode: VoiceMode;
  wakeArmed: boolean;
  voiceStatus: string;
  voiceMessage: string;
  manualVoice: boolean;
  onToggleVoice: () => void;
  onCancelVoice?: () => void;
  prompt: string;
  onPromptChange: (value: string) => void;
  onSend: () => void;
  onRegenerate: () => void;
  onNewChat: () => void;
  onBranch: () => void;
  onStopGeneration: () => void;
  onClipboardClick: () => void;
  inputIsDisabled: boolean;
  disabledReason?: string;
  showRegenerate: boolean;
  isGenerating: boolean;
  hasClipboard: boolean;
}

export default function ChatInput({
  voiceMode,
  wakeArmed,
  voiceStatus,
  voiceMessage,
  manualVoice,
  onToggleVoice,
  onCancelVoice,
  prompt,
  onPromptChange,
  onSend,
  onRegenerate,
  onNewChat,
  onBranch,
  onStopGeneration,
  onClipboardClick,
  inputIsDisabled,
  disabledReason,
  showRegenerate,
  isGenerating,
  hasClipboard,
}: ChatInputProps) {
  const active = Boolean(voiceStatus);
  const finish = manualVoice && voiceStatus === "Listening";
  const action = finish ? "Finish and send" : active ? "Stop" : "Start";
  const voiceLabel = wakeArmed ? "Pause Nova wake word" : action + " " + voiceModes[voiceMode];
  const shortName = { nova: "Nova", dictation: "Dictate", conversation: "Talk", custom: "Custom" };

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter" && prompt.trim()) {
      event.preventDefault();
      onSend();
    }
  }

  return (
    <form onSubmit={e => e.preventDefault()}>
      <div className="chat-input-wrapper">
        <input
          value={prompt}
          onChange={e => onPromptChange(e.target.value)}
          id="prompt"
          type="text"
          placeholder="Type your message..."
          onKeyDown={handleKeyDown}
          disabled={inputIsDisabled}
          aria-describedby={disabledReason ? "chat-input-disabled-reason" : undefined}
          title={disabledReason}
          autoComplete="off"
        />

        {showRegenerate && (
          <>
            <div className="input-action" onClick={onRegenerate} title="Regenerate Response">
              <FontAwesomeIcon icon={faRotateLeft} />
            </div>
            <div className="input-action" onClick={onNewChat} title="New Chat">
              <FontAwesomeIcon icon={faPlus} />
            </div>
            <div className="input-action" onClick={onBranch} title="Branch Conversation">
              <FontAwesomeIcon icon={faCodeBranch} />
            </div>
          </>
        )}
        {isGenerating && (
          <div className="input-action" onClick={onStopGeneration} title="Stop Response">
            <FontAwesomeIcon icon={faCircleStop} />
          </div>
        )}
        {hasClipboard && (
          <div
            className="input-action animate__animated animate__bounceIn"
            onClick={onClipboardClick}
            title="Clipboard"
          >
            <FontAwesomeIcon icon={faPaste} />
          </div>
        )}
        <button
          type="button"
          className={wakeArmed ? "voice-button wake-armed" : "voice-button"}
          aria-pressed={active}
          aria-label={voiceLabel}
          title={voiceLabel}
          disabled={!active && isGenerating}
          onClick={onToggleVoice}
        >
          <FontAwesomeIcon icon={active && !wakeArmed ? faStop : faMicrophone} />
          <span aria-live="polite">
            {finish ? "Finish & send" : voiceStatus || shortName[voiceMode]}
          </span>
        </button>
        <div
          className="input-action"
          onClick={() => {
            if (prompt.trim() && !inputIsDisabled) onSend();
          }}
          title="Send"
          style={{
            color: prompt.trim() ? "var(--accent-cyan)" : undefined,
            opacity: prompt.trim() ? 1 : 0.4,
          }}
        >
          <FontAwesomeIcon icon={faPaperPlane} />
        </div>
      </div>
      {(voiceMessage || onCancelVoice) && (
        <div className="voice-message" role="status">
          {voiceMessage || voiceStatus}
          {onCancelVoice && (
            <button type="button" onClick={onCancelVoice}>
              Cancel
            </button>
          )}
        </div>
      )}
      {disabledReason && (
        <div id="chat-input-disabled-reason" className="chat-input-disabled-reason" role="status">
          {disabledReason}
        </div>
      )}
    </form>
  );
}
