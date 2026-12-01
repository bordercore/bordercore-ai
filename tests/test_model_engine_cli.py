"""Readiness checks must reject reasoning-only or truncated completions."""

import json
import os
import subprocess
from pathlib import Path

import pytest


SCRIPT = Path(__file__).resolve().parents[1] / "deploy/linux/bin/model-engine"
# Source only definitions; never run the CLI dispatcher or change host services.
DEFINITIONS = SCRIPT.read_text().split('\nmkdir -p "$config_dir"\n')[0]


@pytest.mark.parametrize("content,finish,success", [
    ("ready", "stop", True),
    ("", "stop", False),
    (None, "length", False),
    ("ready", "length", False),
])
def test_readiness_requires_a_finished_visible_answer(tmp_path, content, finish, success):
    response = tmp_path / "response.json"
    response.write_text(json.dumps({"choices": [{
        "message": {"content": content, "reasoning_content": "still thinking"},
        "finish_reason": finish,
    }]}))
    result = subprocess.run(
        ["bash", "-c", DEFINITIONS + '''
curl() { cat "$SMOKE_RESPONSE"; }
smoke_test http://127.0.0.1:8002 Inkling-2-Mini-GGUF-llama.cpp
'''],
        env={**os.environ, "SMOKE_RESPONSE": str(response)},
        capture_output=True,
        text=True,
    )
    assert (result.returncode == 0) is success, result.stderr


def test_restore_does_not_claim_success_when_completions_fail(tmp_path):
    profile = tmp_path / "model.env"
    profile.write_text("LLAMA_SERVED_MODEL_NAME=Inkling-2-Mini-GGUF-llama.cpp\n")
    result = subprocess.run(
        ["bash", "-c", DEFINITIONS + '''
activate_profile() { :; }
systemctl() { :; }
wait_for_model() { return 0; }
smoke_test() { return 1; }
restore_llama "$RESTORE_PROFILE"
'''],
        env={**os.environ, "RESTORE_PROFILE": str(profile)},
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0


def test_inkling_refuses_a_crowded_gpu_before_launch(tmp_path):
    """A busy GPU produces the non-restarting exit code without starting a model."""
    nvidia_smi = tmp_path / "nvidia-smi"
    nvidia_smi.write_text("#!/bin/sh\nprintf '19999\\n'\n")
    nvidia_smi.chmod(0o755)
    launcher = SCRIPT.with_name("llama-cpp-server")
    result = subprocess.run(
        ["bash", str(launcher)],
        env={
            **os.environ,
            "PATH": f"{tmp_path}:{os.environ['PATH']}",
            "LLAMA_RUNTIME": "inkling-b12649",
            "LLAMA_SERVED_MODEL_NAME": "Inkling-2-Mini-GGUF-llama.cpp",
            "LLAMA_CONTEXT_SIZE": "8192",
            "LLAMA_PARALLEL": "1",
            "LLAMA_GPU_LAYERS": "999",
        },
        capture_output=True,
        text=True,
    )
    assert result.returncode == 75
    assert "19999" in result.stderr
