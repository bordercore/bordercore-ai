import { afterEach, describe, expect, it, vi } from "vitest";
import { loadVoicePreferences, saveVoicePreferences, voiceSettings } from "./voiceMode";

afterEach(() => vi.unstubAllGlobals());

describe("voice presets", () => {
  const custom = { microphone: "voice-pe" as const, speak: true, vad: false };

  it("keeps microphone choice, speech output and endpoint detection together", () => {
    expect(voiceSettings({ mode: "nova", custom })).toEqual({
      microphone: "voice-pe",
      speak: false,
      vad: true,
    });
    expect(voiceSettings({ mode: "dictation", custom })).toEqual({
      microphone: "browser",
      speak: false,
      vad: true,
    });
    expect(voiceSettings({ mode: "conversation", custom })).toEqual({
      microphone: "browser",
      speak: true,
      vad: true,
    });
    expect(voiceSettings({ mode: "custom", custom })).toEqual(custom);
  });

  it("restores a preset and its independent custom settings without a live session", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key),
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    });
    const preferences = { mode: "conversation" as const, activation: "wake" as const, custom };
    const liveState = { ...preferences, active: true };
    saveVoicePreferences(liveState);
    expect(loadVoicePreferences(false)).toEqual(preferences);
    expect(JSON.parse(storage.get("voicePreferences")!)).toEqual(preferences);
  });

  it.each(["", "null", "broken", '{"mode":"constructor"}', '{"mode":"unknown"}'])(
    "defaults to Nova for invalid saved preferences %s",
    value => {
      vi.stubGlobal("window", { localStorage: { getItem: () => value } });
      expect(loadVoicePreferences(true)).toEqual({
        mode: "nova",
        activation: "manual",
        custom: { microphone: "browser", speak: true, vad: false },
      });
    }
  );

  it("keeps a valid selection and ignores invalid custom controls", () => {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => '{"mode":"custom","custom":{"vad":"true"}}' },
    });
    expect(loadVoicePreferences(false)).toEqual({
      mode: "custom",
      activation: "manual",
      custom: { microphone: "browser", speak: false, vad: false },
    });
  });
});

describe("Nova activation", () => {
  it.each(["manual", "wake", "continuous"])("restores %s when explicitly selected", activation => {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => JSON.stringify({ mode: "nova", activation }) },
    });
    expect(loadVoicePreferences(false).activation).toEqual(activation);
  });
  it.each([undefined, true, "always", "constructor"])(
    "keeps click to start for old or invalid settings %s",
    activation => {
      vi.stubGlobal("window", {
        localStorage: { getItem: () => JSON.stringify({ mode: "nova", activation }) },
      });
      expect(loadVoicePreferences(false).activation).toEqual("manual");
    }
  );
});
