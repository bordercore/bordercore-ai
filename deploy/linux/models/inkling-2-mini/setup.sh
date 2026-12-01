#!/usr/bin/env bash
# Run on deepvirtual to install the managed Inkling checkpoint and runtime.
set -euo pipefail

model_dir="$HOME/model-trials/Inkling-2-Mini-GGUF"
revision=8078d149286eec7193795413b9e0643da6d11fa1
runtime=b12649-mix-c7059d6
if systemctl --user is-active --quiet llama-cpp.service \
    || systemctl --user is-active --quiet inkling-trial.service; then
    echo 'Unload llama.cpp/Inkling before installing its runtime.' >&2
    exit 1
fi
mkdir -p "$model_dir/evidence"
cd "$model_dir"

download() {
    local name=$1 checksum=$2 url=$3
    if ! printf '%s  %s\n' "$checksum" "$name" | sha256sum --check --status; then
        curl --fail --location --retry 3 --continue-at - --output "$name" "$url"
        printf '%s  %s\n' "$checksum" "$name" | sha256sum --check
    fi
}

download runtime.tar.gz \
    63f031751927fb06894928e18bf46e7f164c555b8807c8ac4e963e6a37c6d42c \
    "https://github.com/unslothai/llama.cpp/releases/download/$runtime/app-$runtime-linux-x64-cuda12-portable.tar.gz"
download Inkling-2-Mini-UD-Q4_K_XL.gguf \
    e64276656f072e9b2197a61723667cbdb71da66a716ffd966e572c21088f3cd3 \
    "https://huggingface.co/unsloth/Inkling-2-Mini-GGUF/resolve/$revision/Inkling-2-Mini-UD-Q4_K_XL.gguf"
download mmproj-F16.gguf \
    3bff75ffeb2d6e0371ba7bd42e30d26a7d98aea681fa44b03b5a20891cfa2c5f \
    "https://huggingface.co/unsloth/Inkling-2-Mini-GGUF/resolve/$revision/mmproj-F16.gguf"

mkdir -p runtime-b12649
tar -xzf runtime.tar.gz -C runtime-b12649
runtime-b12649/llama-server --version
