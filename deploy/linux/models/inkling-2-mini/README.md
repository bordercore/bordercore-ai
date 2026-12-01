# Inkling 2 Mini

Inkling 2 Mini is a supported managed llama.cpp model on deepvirtual's
RTX 3090. Select **Inkling 2 Mini** in BordercoreAI to load it automatically.
The model picker reports loading/readiness and the **Unload local model**
action releases its GPU allocation. Failed switches restore the prior engine
and profile.

## Configuration

| Setting | Value |
| --- | --- |
| Model ID | `Inkling-2-Mini-GGUF-llama.cpp` |
| Managed profile | `Inkling-2-Mini-GGUF` |
| API | `http://127.0.0.1:8002/v1` |
| Service | `llama-cpp.service` |
| Checkpoint | Unsloth `UD-Q4_K_XL`, 17.63 GB, plus F16 vision projector |
| Runtime | Unsloth `b12649-mix-c7059d6`, CUDA 12 portable, pinned SHA-256 |
| Context / concurrency | 8,192 tokens / one request slot |
| GPU | Full layer offload; no speculative draft model |
| Reasoning | Low by default; Minimal, Low, Medium, High, Max in the picker |
| Output limit | 2,048 tokens including reasoning by default |
| Sampling defaults | Temperature 1, top-p 1, top-k 0, min-p 0 |

The model always reasons: there is no thinking on/off toggle. **Default**
effort leaves the server's low setting unchanged. Higher effort can spend the
output budget on reasoning before producing an answer; use low or minimal
for interactive chat. Visible responses can take much longer than raw token
generation suggests. The app displays final answer content, not the separate
reasoning trace. Select **Model default** temperature to use server sampling.

Image input is supported. A structured tool call passed at the serving API;
this is not a claim that every agent/tool workflow has been validated.

## Installation and operation

Run on deepvirtual from `~/dev/bordercoreai`, with llama.cpp unloaded:

```bash
bash deploy/linux/models/inkling-2-mini/setup.sh
systemctl --user daemon-reload
deploy/linux/bin/model-engine switch llama-cpp Inkling-2-Mini-GGUF
```

The installer verifies SHA-256 hashes of the pinned model, projector, and
runtime archive. It refuses to overwrite an active runtime and reuses the
existing trial downloads. The historical
`~/model-trials` directory is also used by the other supported GGUF models;
its name does not make this model experimental.

The shared service runs Inkling's native runtime only for its reviewed
`LLAMA_RUNTIME=inkling-b12649` profile. Qwen and Ministral retain their
existing pinned Docker image. No global runtime upgrade is required.
The native runtime requires the CUDA 12 runtime and cuBLAS libraries already
installed on deepvirtual; it is not a self-contained Docker image.
An absent Inkling runtime is rejected before stopping the current engine.
Startup also requires 20,000 MiB free VRAM and refuses to evict unrelated
workloads such as ComfyUI. A memory-guard failure does not repeatedly restart.
The switcher restores the previous model on startup or completion failure.
As with the other large GGUF profiles, vLLM and Chatterbox cannot run alongside
this service; GPU memory must be considered before starting other workloads.

Use the managed entry in `models_template.yaml` in Git-ignored `models.yaml`.
Restart the backend after configuration changes and refresh the picker.
Effort selection uses OpenAI's `reasoning_effort` request field and is restricted
to the levels declared in model metadata. No hosted provider is used.

```bash
deploy/linux/bin/model-engine status
deploy/linux/bin/model-engine unload
```

To migrate an existing trial, stop `inkling-trial.service`, remove its user
unit symlink, and reload systemd before selecting the managed model. Replace
the old `Inkling-2-Mini-GGUF-trial` configuration entry with the managed one.
The port 8003 endpoint is retired. No trial service needs to be started manually.

## Validation

With Inkling loaded:

```bash
.venv/bin/python deploy/linux/models/inkling-2-mini/smoke.py --long-context \
    --output ~/model-trials/Inkling-2-Mini-GGUF/evidence/managed-smoke.json
```

This checks text, arithmetic, streamed visible output, logo OCR, a synthetic
tool call (without executing any tool), and retrieval from a 6,045-token
prompt. Raw responses and timings are retained. The original trial measured
about 77 generated tokens/second including reasoning and approximately 18 GiB
of model VRAM; see the [trial evidence](../../trials/inkling-2-mini/results.json).
These are smoke checks, not an accuracy benchmark or a guarantee of latency.

Promotion was verified on December 1, 2026; see
[validation.json](validation.json) for the evidence:

- All 162 backend tests passed, including effort forwarding, rejection of
  reasoning-only readiness responses, and the GPU memory guard.
- Managed text, streaming, vision, arithmetic, tool-call, and long-context
  smoke checks passed.
- Switching Inkling → Qwen3.8 llama.cpp → Inkling and Inkling → Qwen3 vLLM →
  Inkling passed. Each return to Inkling reached readiness in seven seconds.
- A deliberately invalid GGUF failed to load and the manager restored Inkling,
  including a successful completion check.
- The app's unload action reduced total GPU memory to 196 MiB; selecting Inkling
  automatically reloaded it in 7.26 seconds and reported it as loaded.
- App requests at all five reasoning-effort levels and with an image passed.

Sources:

- [Pinned model revision](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF/tree/8078d149286eec7193795413b9e0643da6d11fa1)
- [Pinned runtime](https://github.com/unslothai/llama.cpp/releases/tag/b12649-mix-c7059d6)
