import { describe, expect, it } from "vitest";
import { isVideoFile, validateVisionFile } from "./visionMedia";

function file(name: string, type: string, size = 1024): File {
  return { name, type, size } as File;
}

describe("video attachments", () => {
  it("recognizes MKV files even when the browser has no MIME type", () => {
    expect(isVideoFile(file("clip.MKV", ""))).toBe(true);
    expect(validateVisionFile(file("clip.MKV", ""), true)).toBeNull();
  });

  it("requires a video-capable model, including after switching models", () => {
    expect(validateVisionFile(file("clip.mp4", "video/mp4"), false)).toContain("Select Qwen3");
    expect(validateVisionFile(file("image.png", "image/png"), false)).toBeNull();
  });

  it("rejects oversized, empty, and unsupported videos before uploading", () => {
    expect(validateVisionFile(file("clip.mp4", "video/mp4", 51 * 1024 * 1024), true)).toContain(
      "50 MB"
    );
    expect(validateVisionFile(file("clip.mp4", "video/mp4", 0), true)).toContain("empty");
    expect(validateVisionFile(file("clip.avi", "video/avi"), true)).toContain("Choose an MP4");
    expect(validateVisionFile(file("notes.txt", "text/plain"), true)).toContain("Choose an image");
  });
});
