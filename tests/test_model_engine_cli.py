"""Managed switches must check GPU access and require visible completions."""

import json
import os
import subprocess
from pathlib import Path

import pytest


SCRIPT = Path(__file__).resolve().parents[1] / "deploy/linux/bin/model-engine"
# Source only definitions; never run the CLI dispatcher or change host services.
DEFINITIONS = SCRIPT.read_text().split('\nmkdir -p "$config_dir"\n')[0]


@pytest.mark.parametrize("failure_at", [1, 2, None])
def test_switch_reports_gpu_failure_without_starting_model(tmp_path, failure_at):
    """Capture stdout diagnostics and check the driver before stopping services."""
    profile = tmp_path / "test.env"
    profile.write_text(
        "LLAMA_MODEL_PATH=/model-trials/test/model.gguf\n"
        "LLAMA_MMPROJ_PATH=/model-trials/test/mmproj.gguf\n"
        "LLAMA_SERVED_MODEL_NAME=test\n"
    )
    checkpoints = tmp_path / "model-trials/test"
    checkpoints.mkdir(parents=True)
    (checkpoints / "model.gguf").touch()
    (checkpoints / "mmproj.gguf").touch()
    calls = tmp_path / "gpu-calls"
    calls.write_text("0")
    result = subprocess.run(
        ["bash", "-c", DEFINITIONS + '''
llama_profiles="$HOME"
active_engine() { echo vllm; }
active_profile_path() { :; }
activate_profile() { :; }
wait_for_model() { return 0; }
smoke_test() { return 0; }
systemctl() { echo "systemctl $*"; }
nvidia-smi() {
    local count
    count=$(cat "$HOME/gpu-calls")
    count=$((count + 1))
    echo "$count" > "$HOME/gpu-calls"
    if [[ "$count" == "$FAILURE_AT" ]]; then
        echo 'Failed to initialize NVML: Driver/library version mismatch'
        return 18
    fi
    echo 196
}
switch_to_llama test
'''],
        env={**os.environ, "HOME": str(tmp_path), "FAILURE_AT": str(failure_at)},
        capture_output=True,
        text=True,
    )
    if failure_at is None:
        assert result.returncode == 0, result.stderr
        assert "systemctl --user start llama-cpp.service" in result.stdout
        assert "identity and completion checks passed" in result.stdout
    else:
        assert result.returncode != 0
        assert "GPU check failed: Failed to initialize NVML" in result.stderr
        assert "Driver/library version mismatch" in result.stderr
        assert "systemctl --user start" not in result.stdout
    assert ("systemctl --user stop" in result.stdout) is (failure_at != 1)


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


def test_every_profile_runtime_is_known_to_the_switcher_and_launcher():
    """A profile naming a runtime either script rejects could never start."""
    launcher = SCRIPT.with_name("llama-cpp-server").read_text()
    switcher = SCRIPT.read_text()
    profiles = SCRIPT.parents[1] / "systemd/llama-cpp-profiles"
    runtimes = {
        line.partition("=")[2]
        for profile in profiles.glob("*.env")
        for line in profile.read_text().splitlines()
        if line.startswith("LLAMA_RUNTIME=")
    }
    assert "docker-b13043" in runtimes
    for runtime in runtimes:
        assert f"    {runtime})\n" in launcher
        assert f"{runtime})" in switcher
