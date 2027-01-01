#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
out=${1:-../../release/connect}
mkdir -p "$out"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"${CC:-clang}" --target=wasm32 -Os -nostdlib -Wl,--no-entry -Wl,--strip-all \
    -Wall -Wextra -Werror plugin.c -o "$tmp/plugin.wasm"
zip -qj "$tmp/sawnic-connect.ndp" manifest.json "$tmp/plugin.wasm"
cp "$tmp/sawnic-connect.ndp" "$out/"
