#!/usr/bin/env bash
# Run on deepvirtual to install the managed Qwen4 35B-A3B checkpoint and runtime.
set -euo pipefail

model_dir="$HOME/model-trials/Qwen4-35B-A3B-GGUF"
revision=400b9113d44de8dfb8541a690aebbeaf8f597d3b
repo="https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/$revision"
# Keep in step with the docker-b13043 runtime in deploy/linux/bin/llama-cpp-server.
image=ghcr.io/ggml-org/llama.cpp:server-cuda@sha256:6bbf1bd33f7f5e12bbeb6d6f08c1df30367bb03727521bc222e286ee083eb5e3

mkdir -p "$model_dir"
cd "$model_dir"

download() {
    local name=$1 checksum=$2 url=$3
    if ! printf '%s  %s\n' "$checksum" "$name" | sha256sum --check --status; then
        curl --fail --location --retry 3 --continue-at - --output "$name" "$url"
        printf '%s  %s\n' "$checksum" "$name" | sha256sum --check
    fi
}

# The second split holds the n-gram embedding table. llama.cpp finds it next
# to the first split by name, so both must keep their published file names.
download Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf \
    9ac1d6d207656af457571f7acd06896f0af1a71c40cd14ea1c99d2c1d2bd1832 \
    "$repo/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
download Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf \
    419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4 \
    "$repo/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf"
download mmproj-F16.gguf \
    3805de49141d2695d7d399ec67766b9f9d9b5f7b00050c1f3e78b3793be77ac6 \
    "$repo/mmproj-F16.gguf"

docker pull "$image"
docker run --rm --entrypoint /app/llama-server "$image" --version
