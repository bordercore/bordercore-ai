import React from "react";
import Switch from "react-switch";
import { Switches } from "../stores/ChatStoreContext";

import {
  novaActivations,
  NovaActivation,
  voiceModes,
  VoicePreferences,
  VoiceMode,
  voiceSettings,
} from "../utils/voiceMode";

interface OptionsProps {
  voicePrefs: VoicePreferences;
  onVoiceChange: (next: VoicePreferences) => void;
  voiceLocked: boolean;
  switches: Switches;
  onToggle: (key: keyof Switches) => void;
  /** Effort levels the selected model accepts; the selector is hidden when empty. */
  reasoningEfforts: string[];
  /** Selected effort level, or null to use the model's default. */
  reasoningEffort: string | null;
  /** False while the selected model's thinking is switched off. */
  reasoningEffortEnabled: boolean;
  onReasoningEffortChange: (effort: string | null) => void;
  onSensorToggle: () => void;
  hermesEnabled: boolean;
}

export default function Options({
  voicePrefs,
  onVoiceChange,
  voiceLocked,
  switches,
  onToggle,
  reasoningEfforts,
  reasoningEffort,
  reasoningEffortEnabled,
  onReasoningEffortChange,
  onSensorToggle,
  hermesEnabled,
}: OptionsProps) {
  const { mode, custom } = voicePrefs;
  const settings = voiceSettings(voicePrefs);
  const changeCustom = (patch: Partial<typeof custom>) =>
    onVoiceChange({ ...voicePrefs, custom: { ...custom, ...patch } });
  return (
    <div className="options-grid">
      <div className="option-group voice-options">
        <label className="option-group-title" htmlFor="voice-mode">
          Voice mode
        </label>
        <select
          id="voice-mode"
          className="option-select"
          value={mode}
          disabled={voiceLocked}
          onChange={event =>
            onVoiceChange({ ...voicePrefs, mode: event.target.value as VoiceMode })
          }
        >
          {Object.entries(voiceModes).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
        {mode === "nova" && (
          <label className="toggle-item nova-activation">
            <span className="toggle-label">Activation</span>
            <select
              className="option-select"
              value={voicePrefs.activation}
              disabled={voiceLocked}
              onChange={event =>
                onVoiceChange({ ...voicePrefs, activation: event.target.value as NovaActivation })
              }
            >
              {Object.entries(novaActivations).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === "custom" && (
          <fieldset disabled={voiceLocked}>
            <label className="toggle-item">
              <span className="toggle-label">Microphone</span>
              <select
                className="option-select"
                value={custom.microphone}
                onChange={event =>
                  changeCustom({
                    microphone: event.target.value === "voice-pe" ? "voice-pe" : "browser",
                  })
                }
              >
                <option value="browser">Browser</option>
                <option value="voice-pe">Voice PE</option>
              </select>
            </label>
            <ToggleItem
              label="Text to Speech"
              checked={custom.speak}
              disabled={voiceLocked}
              onToggle={() => changeCustom({ speak: !custom.speak })}
              ariaLabel="Enable Text to Speech"
              icon={
                <svg viewBox="0 0 24 24">
                  <path d="M13 4v16l-5-4H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h4l5-4zm6.5 8a3.5 3.5 0 0 0-2.05-3.17l.7-1.87A5.5 5.5 0 0 1 21.5 12a5.5 5.5 0 0 1-3.35 5.03l-.7-1.87A3.5 3.5 0 0 0 19.5 12zm-3-1.8A2 2 0 0 1 17.5 12a2 2 0 0 1-1.05 1.78l-.7-1.86.7-1.72z" />
                </svg>
              }
            />
            <ToggleItem
              label="Pause to send (VAD)"
              checked={custom.vad}
              disabled={voiceLocked}
              onToggle={() => changeCustom({ vad: !custom.vad })}
              ariaLabel="Enable Speech Detection"
              icon={
                <svg viewBox="0 0 24 24">
                  <path d="M3 12h2v6H3v-6Zm4-8h2v14H7V4Zm4 4h2v10h-2V8Zm4 6h2v4h-2v-4Zm4-9h2v13h-2V5Z" />
                </svg>
              }
            />
          </fieldset>
        )}
        <div className="voice-summary">
          {settings.microphone === "voice-pe" ? "Voice PE" : "Browser mic"} ·{" "}
          {settings.speak ? "Spoken replies" : "Text replies"} ·{" "}
          {settings.vad ? "Pause to send" : "Click to send"}
          {mode === "nova" && voicePrefs.activation === "wake" && (
            <p>
              Wake words go to this chat while the tab is visible. Hide the tab for spoken replies.
            </p>
          )}
          {mode === "nova" && voicePrefs.activation === "continuous" && (
            <p>Click Nova to start. Listening continues through silence for up to 10 minutes.</p>
          )}
        </div>
      </div>

      {/* Reasoning */}
      <div className="option-group">
        <div className="option-group-title">Reasoning</div>
        <ToggleItem
          label="Wolfram Alpha"
          checked={switches.wolframAlpha}
          onToggle={() => onToggle("wolframAlpha")}
          ariaLabel="Enable Wolfram Alpha"
          icon={
            <svg viewBox="0 0 24 24">
              <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
            </svg>
          }
        />
        <ToggleItem
          label="Enable Thinking"
          checked={switches.enableThinking}
          onToggle={() => onToggle("enableThinking")}
          ariaLabel="Enable Thinking"
          icon={
            <svg viewBox="0 0 24 24">
              <path d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm9 4a7.7 7.7 0 0 0-.08-1l2-1.55-2-3.46-2.42.7a7.9 7.9 0 0 0-1.7-.99l-.36-2.5H9.56l-.36 2.5c-.6.25-1.17.57-1.7.98L5.08 4.0 3.08 7.5 5 9.05A7.7 7.7 0 0 0 4.92 12c0 .34.03.68.08 1L3.08 14.55l2 3.45 2.42-.7c.52.41 1.1.74 1.7.99l.36 2.5h4.88l.36-2.5c.6-.25 1.17-.58 1.7-.99l2.42.7 2-3.45L20.92 13c.05-.32.08-.66.08-1Z" />
            </svg>
          }
        />
        {reasoningEfforts.length > 0 && (
          <div className="toggle-item">
            <div className="toggle-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M3 18h4v3H3v-3Zm7-6h4v9h-4v-9Zm7-8h4v17h-4V4Z" />
              </svg>
            </div>
            <label className="toggle-label" htmlFor="reasoning-effort">
              Thinking Effort
            </label>
            <select
              id="reasoning-effort"
              className="option-select"
              value={reasoningEffort ?? ""}
              onChange={event => onReasoningEffortChange(event.target.value || null)}
              disabled={!reasoningEffortEnabled}
            >
              <option value="">Default</option>
              {reasoningEfforts.map(effort => (
                <option key={effort} value={effort}>
                  {effort.charAt(0).toUpperCase() + effort.slice(1)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {hermesEnabled && (
        <div className="option-group">
          <div className="option-group-title">Agent</div>
          <ToggleItem
            label="Agent Memory"
            checked={switches.hermesMemory}
            onToggle={() => onToggle("hermesMemory")}
            ariaLabel="Use Hermes memory with the selected model"
            icon={
              <svg viewBox="0 0 24 24">
                <path d="M12 2a5 5 0 0 0-4.9 4H7a4 4 0 0 0-2.4 7.2A4.5 4.5 0 0 0 9 19h2v-7H8v-2h3V6h2v4h3v2h-3v7h2a4.5 4.5 0 0 0 4.4-5.8A4 4 0 0 0 17 6h-.1A5 5 0 0 0 12 2Z" />
              </svg>
            }
          />
        </div>
      )}

      {/* Sensors */}
      <div className="option-group">
        <div className="option-group-title">Sensors</div>
        <ToggleItem
          label="Motion Detection"
          checked={false}
          onToggle={onSensorToggle}
          ariaLabel="Enable Sensor"
          icon={
            <svg viewBox="0 0 24 24">
              <path d="M12 3a9 9 0 0 0-9 9h2a7 7 0 1 1 7 7v2a9 9 0 0 0 0-18Zm0 5a4 4 0 0 0-4 4h2a2 2 0 1 1 2 2v2a4 4 0 0 0 0-8Z" />
            </svg>
          }
        />
      </div>
    </div>
  );
}

interface ToggleItemProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
  ariaLabel: string;
  icon: React.ReactNode;
  disabled?: boolean;
}

function ToggleItem({ label, checked, onToggle, ariaLabel, icon, disabled }: ToggleItemProps) {
  return (
    <div className="toggle-item">
      <div className="toggle-badge" aria-hidden="true">
        {icon}
      </div>
      <div className="toggle-label">{label}</div>
      <Switch
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
        aria-label={ariaLabel}
        onColor="#0a2a30"
        onHandleColor="#00eaff"
        offColor="#0c1230"
        offHandleColor="#3a4060"
        handleDiameter={18}
        uncheckedIcon={false}
        checkedIcon={false}
        boxShadow="0 0 4px rgba(0,234,255,.3)"
        activeBoxShadow="0 0 8px rgba(0,234,255,.6)"
        height={24}
        width={46}
        className="toggle"
      />
    </div>
  );
}
