"""Prepare bounded local video uploads for Qwen3-VL's native video input."""

import base64
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import IO, Any

MAX_VIDEO_BYTES = 50 * 1024 * 1024
MAX_VIDEO_SECONDS = 120
MAX_VIDEO_FRAMES = 16
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".mkv"}


def video_request_options() -> dict[str, Any]:
    """Keep the decoder bounded and preserve our sampled frames and timestamps."""
    return {
        "max_tokens": 1024,
        "extra_body": {
            "media_io_kwargs": {"video": {"max_frames": MAX_VIDEO_FRAMES}},
            "mm_processor_kwargs": {
                "do_sample_frames": False,
                "do_resize": False,
            },
        },
    }


def prepare_video(stream: IO[bytes], filename: str) -> tuple[str, float]:
    """Validate and sample an upload; remove all temporary files before returning.

    Returns an MP4 data URL and the original duration. Sampling preserves the
    clip's timeline, removes audio, and limits each frame to 448 x 448 pixels.
    Only local container files are decoded; embedded network references cannot
    be fetched by ffmpeg or ffprobe.
    """
    suffix = Path(filename).suffix.lower()
    if suffix not in VIDEO_EXTENSIONS:
        raise ValueError("Choose an MP4, WebM, MOV, or MKV video.")
    data = stream.read(MAX_VIDEO_BYTES + 1)
    if len(data) > MAX_VIDEO_BYTES:
        raise ValueError("Video must be 50 MB or smaller.")
    if not data:
        raise ValueError("The video file is empty.")

    with TemporaryDirectory(prefix="bordercore-video-") as directory:
        source = Path(directory) / f"upload{suffix}"
        output = Path(directory) / "sampled.mp4"
        source.write_bytes(data)
        input_options = [
            "-protocol_whitelist", "file,pipe",
            "-format_whitelist", "mov,matroska,webm",
        ]
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", *input_options,
                 "-select_streams", "v:0", "-show_entries",
                 "format=duration:stream=width,height", "-of", "json", str(source)],
                capture_output=True, check=True, timeout=15,
            )
            metadata = json.loads(probe.stdout)
            duration = float(metadata.get("format", {}).get("duration", 0))
            streams = metadata.get("streams", [])
            if not streams or not math.isfinite(duration) or duration <= 0:
                raise ValueError("The file has no readable video or duration.")
            if duration > MAX_VIDEO_SECONDS:
                raise ValueError("Video must be two minutes or shorter.")
            width, height = streams[0].get("width", 0), streams[0].get("height", 0)
            if min(width, height) <= 0 or max(width, height) > 4096:
                raise ValueError("Video dimensions must be between 1 and 4096 pixels.")
            subprocess.run(
                ["ffmpeg", "-v", "error", "-nostdin", *input_options,
                 "-threads", "2", "-i", str(source), "-map", "0:v:0", "-an",
                 "-vf", f"fps={MAX_VIDEO_FRAMES / duration}:start_time=0,"
                 "scale=448:448:force_original_aspect_ratio=decrease:force_divisible_by=32,"
                 "setsar=1",
                 "-frames:v", str(MAX_VIDEO_FRAMES), "-c:v", "libx264",
                 "-threads", "2", "-filter_threads", "1", "-pix_fmt", "yuv420p",
                 "-preset", "fast", "-crf", "18", "-movflags", "+faststart", str(output)],
                capture_output=True, check=True, timeout=60,
            )
            encoded = base64.b64encode(output.read_bytes()).decode("ascii")
        except FileNotFoundError as error:
            raise RuntimeError("Video analysis requires ffmpeg and ffprobe on the server.") from error
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired,
                json.JSONDecodeError) as error:
            raise ValueError("Unable to read this video. Try a shorter MP4 clip.") from error

    return f"data:video/mp4;base64,{encoded}", duration
