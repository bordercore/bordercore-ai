export const voiceModes = {
  nova: "Nova",
  dictation: "Browser Dictation",
  conversation: "Voice Conversation",
  custom: "Custom",
};

export const novaActivations = {
  manual: "Manual",
  wake: "Wake word",
  continuous: "Continuous",
};
export type NovaActivation = keyof typeof novaActivations;

export type VoiceMode = keyof typeof voiceModes;
export interface VoiceSettings {
  microphone: "browser" | "voice-pe";
  speak: boolean;
  vad: boolean;
}

export interface VoicePreferences {
  mode: VoiceMode;
  activation: NovaActivation;
  custom: VoiceSettings;
}

const presets: Record<Exclude<VoiceMode, "custom">, VoiceSettings> = {
  nova: { microphone: "voice-pe", speak: false, vad: true },
  dictation: { microphone: "browser", speak: false, vad: true },
  conversation: { microphone: "browser", speak: true, vad: true },
};

export function voiceSettings({
  mode,
  custom,
}: Pick<VoicePreferences, "mode" | "custom">): VoiceSettings {
  return mode === "custom" ? custom : presets[mode];
}

const storageKey = "voicePreferences";

export function loadVoicePreferences(defaultSpeak: boolean): VoicePreferences {
  const fallback: VoicePreferences = {
    mode: "nova",
    activation: "manual",
    custom: { microphone: "browser", speak: defaultSpeak, vad: false },
  };
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
    if (typeof saved?.mode !== "string" || !Object.hasOwn(voiceModes, saved.mode)) return fallback;
    const custom = saved.custom;
    if (
      (custom?.microphone === "browser" || custom?.microphone === "voice-pe") &&
      typeof custom.speak === "boolean" &&
      typeof custom.vad === "boolean"
    ) {
      fallback.custom = { microphone: custom.microphone, speak: custom.speak, vad: custom.vad };
    }
    const activation =
      saved.activation === "wake" || saved.activation === "continuous"
        ? saved.activation
        : "manual";
    return { mode: saved.mode, activation, custom: fallback.custom };
  } catch {
    return fallback;
  }
}

export function saveVoicePreferences({ mode, activation, custom }: VoicePreferences) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify({ mode, activation, custom }));
  } catch {
    // The selection still works for this tab if browser storage is disabled.
  }
}
