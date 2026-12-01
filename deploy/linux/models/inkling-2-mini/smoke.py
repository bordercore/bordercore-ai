"""Exercise managed Inkling with synthetic prompts; retain raw evidence.

Run with BordercoreAI's Python environment on deepvirtual. No tools are executed.
"""

import argparse
import base64
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--long-context", action="store_true",
                        help="Also send a >4K-token prompt; requires the 8K service setting")
    args = parser.parse_args()
    base_url = "http://127.0.0.1:8002"
    model = "Inkling-2-Mini-GGUF-llama.cpp"
    report: dict[str, Any] = {"date": datetime.now(timezone.utc).isoformat(), "checks": {}}

    def record(
        name: str, prompt: str | list[dict[str, Any]], **options: Any
    ) -> dict[str, Any]:
        payload = {
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": 1024,
            "temperature": 0,
            **options,
        }
        started = time.monotonic()
        response = requests.post(
            f"{base_url}/v1/chat/completions", json=payload, timeout=180
        )
        result = {
            "seconds": round(time.monotonic() - started, 3),
            "status": response.status_code,
            "response": response.json(),
        }
        report["checks"][name] = result
        print(name, json.dumps(result), flush=True)
        response.raise_for_status()
        return result

    try:
        response = requests.get(f"{base_url}/v1/models", timeout=10)
        response.raise_for_status()
        report["models"] = response.json()
        assert any(item["id"] == model for item in report["models"]["data"])
        report["gpu_before"] = gpu_memory()
        record("text", "Reply with exactly: ready")
        for enabled in (False, True):
            record(
                f"thinking_{enabled}",
                "What is 17 times 23? Give the answer in one sentence.",
                chat_template_kwargs={"enable_thinking": enabled},
            )
        record("reasoning_low", "What is 17 times 23?", reasoning_effort="low")

        started = time.monotonic()
        chunks = []
        first_token = None
        first_content = None
        with requests.post(
            f"{base_url}/v1/chat/completions",
            json={
                "model": model,
                "messages": [{"role": "user", "content":
                    "Explain how a hash table handles collisions in about 150 words."}],
                "stream": True,
                "stream_options": {"include_usage": True},
                "temperature": 0,
                "max_tokens": 1024,
            },
            stream=True,
            timeout=180,
        ) as response:
            response.raise_for_status()
            done = False
            for line in response.iter_lines(chunk_size=1):
                if not line.startswith(b"data: "):
                    continue
                if line == b"data: [DONE]":
                    done = True
                    break
                chunk = json.loads(line[6:])
                chunks.append(chunk)
                for choice in chunk.get("choices", []):
                    delta = choice.get("delta", {})
                    elapsed = time.monotonic() - started
                    if delta.get("content") or delta.get("reasoning_content"):
                        first_token = first_token or elapsed
                    if delta.get("content"):
                        first_content = first_content or elapsed
        report["checks"]["stream"] = {
            "seconds": round(time.monotonic() - started, 3),
            "first_token_seconds": first_token,
            "first_content_seconds": first_content,
            "done": done,
            "chunks": chunks,
        }
        report["checks"]["stream"]["visible_answer"] = "".join(
            choice.get("delta", {}).get("content") or ""
            for chunk in chunks for choice in chunk.get("choices", [])
        )
        print("stream", {k: v for k, v in report["checks"]["stream"].items()
                         if k != "chunks"}, flush=True)
        logo = Path(__file__).resolve().parents[4] / "logo.jpg"
        image_url = "data:image/jpeg;base64," + base64.b64encode(logo.read_bytes()).decode()
        record("vision", [
            {"type": "image_url", "image_url": {"url": image_url}},
            {"type": "text", "text": "Read the large words in this logo."},
        ])
        tool_result = record(
            "tool_call",
            "Call get_weather for Boston. Do not guess the weather.",
            tools=[{"type": "function", "function": {
                "name": "get_weather", "description": "Get weather for a city.",
                "parameters": {"type": "object", "properties": {
                    "city": {"type": "string"}}, "required": ["city"]},
            }}],
            tool_choice="auto",
        )
        checks = report["checks"]

        def content(name: str) -> str:
            return checks[name]["response"]["choices"][0]["message"].get("content") or ""

        tool_calls = tool_result["response"]["choices"][0]["message"].get("tool_calls", [])
        report["passed"] = {
            "text": content("text").strip() == "ready",
            "arithmetic": all("391" in content(name) for name in
                              ("thinking_False", "thinking_True", "reasoning_low")),
            "stream": done and bool(first_content) and any(
                choice.get("finish_reason") == "stop"
                for chunk in chunks for choice in chunk.get("choices", [])
            ),
            "vision": "BORDERCORE" in content("vision").upper(),
            "tool_call": bool(tool_calls) and
                tool_calls[0]["function"]["name"] == "get_weather" and
                json.loads(tool_calls[0]["function"]["arguments"]).get("city") == "Boston",
        }
        if args.long_context:
            record(
                "long_context",
                "Remember this marker: PINEAPPLE-7319. The following is filler.\n"
                + "oak " * 3000
                + "\nReturn the marker from the start, and nothing else.",
                max_tokens=512,
            )
            report["passed"]["long_context"] = (
                "PINEAPPLE-7319" in content("long_context") and
                checks["long_context"]["response"]["usage"]["prompt_tokens"] > 4096
            )
        print("Passed:", report["passed"], flush=True)
    finally:
        report["gpu_after"] = gpu_memory()
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, indent=2) + "\n")
        print("Evidence:", args.output, flush=True)
    if not all(report["passed"].values()):
        raise SystemExit("One or more smoke checks failed; inspect the evidence.")


def gpu_memory() -> str:
    return subprocess.check_output([
        "nvidia-smi", "--query-gpu=memory.used,memory.free", "--format=csv"
    ], text=True).strip()


if __name__ == "__main__":
    main()
