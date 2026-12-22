#!/usr/bin/env bash
# One-time, explicit download from the publisher. The app itself stays offline.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
folder=.local/models
name=qwen2.5-1.5b-instruct-q4_k_m.gguf
file="$folder/$name"
url="https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/$name"
sha=6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e
umask 077
mkdir -p "$folder"
if [[ -L "$file" || -L "$file.part" ]]; then
    echo '심볼릭 링크에는 저장할 수 없습니다.' >&2
    exit 1
fi
verify() {
    printf '%s  %s\n' "$sha" "$1" | sha256sum --check --status
}
if [[ -f "$file" ]]; then
    verify "$file" || { echo '기존 파일의 해시가 다릅니다. 파일을 보존했습니다.' >&2; exit 1; }
else
    if [[ ! -f "$file.part" ]] || ! verify "$file.part"; then
        echo '한국어 지원 모델 Qwen2.5 1.5B 다운로드 · 약 1.12 GB'
        curl -q -fL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 15 --progress-bar -C - -o "$file.part" "$url"
    fi
    verify "$file.part" || { echo '모델의 SHA-256이 일치하지 않습니다. 연결하지 않았습니다.' >&2; exit 1; }
    mv -n -- "$file.part" "$file"
    verify "$file"
fi
echo '모델 다운로드와 SHA-256 검사 완료'
