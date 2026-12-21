"""Video upload validation, real sampling, and native vLLM request contracts."""

import base64
import io
import json
import shutil
import subprocess
from unittest.mock import patch

import httpx
import pytest
from openai import OpenAI

from modules.chatbot import ChatBot
from modules.video import MAX_VIDEO_BYTES, prepare_video

MODEL = "Qwen3-VL-8B-Instruct-AWQ-vLLM"
MODEL_INFO = {
    "vendor": "openai", "vllm_profile": "Qwen3-VL-8B-Instruct-AWQ",
    "video_input": True, "qwen_vision": True, "api_key": "not-needed",
    "base_url": "http://127.0.0.1:8001/v1",
}
APP_SETTINGS = {
    "flask_secret_key": "test-secret", "model_name": MODEL,
    "tts_host": "", "tts_voice": "voice.wav",
}


@pytest.fixture
def client():
    with (
        patch.multiple("settings", create=True, **APP_SETTINGS),
        patch("modules.model_manager.ModelManager.load"),
        patch.dict("modules.chatbot.model_info", {MODEL: MODEL_INFO}),
    ):
        from webapp.app import app
        with app.test_client() as client:
            yield client


def chat_data(**extra):
    return {
        "model": MODEL,
        "message": json.dumps([{"role": "user", "content": "What changes?"}]),
        **extra,
    }


def test_video_reaches_native_api_with_sampling_bounds(client):
    captured = []

    def respond(request):
        captured.append(json.loads(request.content))
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, text=(
            'data: {"choices":[{"index":0,"delta":{"content":"A change."}}]}\n\n'
            'data: [DONE]\n\n'
        ))

    with (
        httpx.Client(transport=httpx.MockTransport(respond)) as http_client,
        patch("modules.chatbot.OpenAI", side_effect=lambda **kw: OpenAI(http_client=http_client, **kw)),
        patch("webapp.app.prepare_video", return_value=("data:video/mp4;base64," + "Y2xpcA==" * 1024, 12.0)),
        patch.object(ChatBot, "_handle_tool_calls_in_response", return_value=None),
    ):
        response = client.post("/chat", data=chat_data(
            video=(io.BytesIO(b"clip"), "clip.mp4"), wolfram_alpha="true",
            message=json.dumps([
                {"role": "system", "content": "Describe visible events."},
                {"role": "user", "content": "What happens first?"},
                {"role": "assistant", "content": "A person enters."},
                {"role": "user", "content": "What changes next?"},
            ]),
        ))
        assert response.status_code == 200
        assert response.get_data(as_text=True) == "A change."

    body, = captured
    assert len(body["messages"]) == 4
    assert body["messages"][2]["content"] == "A person enters."
    assert body["messages"][-1]["content"][0] == {
        "type": "video_url", "video_url": {"url": "data:video/mp4;base64," + "Y2xpcA==" * 1024},
    }
    assert "12.00 seconds" in body["messages"][-1]["content"][1]["text"]
    assert body["media_io_kwargs"] == {"video": {"max_frames": 16}}
    assert body["mm_processor_kwargs"] == {"do_sample_frames": False, "do_resize": False}
    assert body["max_tokens"] == 1024


@pytest.mark.parametrize("extra,error", [
    ({"model": "text-only"}, "Select Qwen3"),
    ({"image": "data:image/png;base64,abc"}, "one image or one video"),
    ({"message": "[]"}, "user text prompt"),
])
def test_video_route_rejects_invalid_requests_before_processing(client, extra, error):
    with patch("webapp.app.prepare_video") as prepare:
        response = client.post("/chat", data=chat_data(
            video=(io.BytesIO(b"clip"), "clip.mp4"), **extra,
        ))
    assert response.status_code == 400
    assert error in response.json["error"]
    prepare.assert_not_called()


def test_video_rejects_urls_and_surfaces_decode_errors(client):
    response = client.post("/chat", data=chat_data(video="https://example.com/video.mp4"))
    assert response.status_code == 400
    with patch("webapp.app.prepare_video", side_effect=ValueError("Video must be two minutes or shorter.")):
        response = client.post("/chat", data=chat_data(video=(io.BytesIO(b"bad"), "clip.mp4")))
    assert response.status_code == 400
    assert "two minutes" in response.json["error"]


@pytest.mark.parametrize("name,data,error", [
    ("clip.mp4", b"", "empty"),
    ("clip.m3u8", b"playlist", "Choose an MP4"),
    ("clip.mp4", b"x" * (MAX_VIDEO_BYTES + 1), "50 MB"),
])
def test_video_rejects_invalid_files(name, data, error):
    with pytest.raises(ValueError, match=error):
        prepare_video(io.BytesIO(data), name)


@pytest.mark.parametrize("duration", ["nan", "inf", "0", "121"])
def test_video_rejects_invalid_duration_before_transcoding(duration):
    metadata = {"streams": [{"width": 640, "height": 480}], "format": {"duration": duration}}
    with patch("modules.video.subprocess.run") as run:
        run.return_value.stdout = json.dumps(metadata)
        with pytest.raises(ValueError):
            prepare_video(io.BytesIO(b"clip"), "clip.mp4")
        assert run.call_count == 1


@pytest.mark.skipif(not shutil.which("ffmpeg") or not shutil.which("ffprobe"), reason="ffmpeg required")
def test_real_video_sampling_preserves_timeline_and_removes_audio(tmp_path):
    source = tmp_path / "source.mp4"
    subprocess.run([
        "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24",
        "-f", "lavfi", "-i", "sine=frequency=440", "-t", "4", "-c:v", "libx264",
        "-threads", "2", "-pix_fmt", "yuv420p", "-c:a", "aac", str(source),
    ], check=True, timeout=20)
    with source.open("rb") as stream:
        data_url, duration = prepare_video(stream, "source.mp4")
    assert duration == pytest.approx(4, abs=0.1)
    sampled = tmp_path / "sampled.mp4"
    sampled.write_bytes(base64.b64decode(data_url.split(",", 1)[1]))
    metadata = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(sampled),
    ]))
    video, = metadata["streams"]
    assert video["codec_type"] == "video"
    assert 1 <= int(video["nb_frames"]) <= 16
    assert max(video["width"], video["height"]) <= 448
    assert video["width"] % 32 == video["height"] % 32 == 0
    assert float(metadata["format"]["duration"]) == pytest.approx(duration, abs=0.3)
    # Corrupt uploads return a controlled error rather than an ffmpeg traceback.
    with pytest.raises(ValueError, match="Unable to read"):
        prepare_video(io.BytesIO(b"not a video"), "bad.mp4")
