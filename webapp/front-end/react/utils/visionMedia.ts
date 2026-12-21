export const VIDEO_ACCEPT = ".mp4,.webm,.mov,.mkv";
export const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.gif";

export function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || /\.(mp4|webm|mov|mkv)$/i.test(file.name);
}

export function validateVisionFile(file: File, videoEnabled: boolean): string | null {
  if (isVideoFile(file)) {
    if (!videoEnabled) return "Select Qwen3 VL 8B Instruct AWQ for video analysis.";
    if (!/\.(mp4|webm|mov|mkv)$/i.test(file.name)) return "Choose an MP4, WebM, MOV, or MKV video.";
    if (file.size > 50 * 1024 * 1024) return "Video must be 50 MB or smaller.";
    if (file.size === 0) return "The video file is empty.";
  } else if (!file.type.startsWith("image/")) {
    return "Choose an image or a supported video file.";
  }
  return null;
}
