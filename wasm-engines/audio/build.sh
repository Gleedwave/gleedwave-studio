#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST="$HERE/dist"
mkdir -p "$DIST"

echo "[gleedwave-audio-dsp] Building wasm32-unknown-unknown --release..."
(cd "$HERE" && cargo build --target wasm32-unknown-unknown --release)

RAW_WASM="$HERE/target/wasm32-unknown-unknown/release/gleedwave_audio_dsp.wasm"
OPT_WASM="$DIST/gleedwave-audio-dsp.opt.wasm"

WASM_OPT_BIN="${WASM_OPT:-$(command -v wasm-opt || find "$HOME/.cache/trunk" -name wasm-opt -type f 2>/dev/null | head -n 1 || true)}"
if [ -n "$WASM_OPT_BIN" ] && [ -x "$WASM_OPT_BIN" ]; then
  echo "[gleedwave-audio-dsp] Optimizing with $WASM_OPT_BIN -Oz..."
  "$WASM_OPT_BIN" -Oz \
    --enable-bulk-memory \
    --enable-nontrapping-float-to-int \
    --enable-sign-ext \
    --enable-mutable-globals \
    "$RAW_WASM" -o "$OPT_WASM"
else
  cp "$RAW_WASM" "$OPT_WASM"
fi

HASH="$(sha256sum "$OPT_WASM" | cut -c1-16)"
rm -f "$DIST"/gleedwave-audio-dsp-*.wasm "$DIST/gleedwave-dsp-worklet.js"
FINAL_WASM="$DIST/gleedwave-audio-dsp-${HASH}.wasm"
mv "$OPT_WASM" "$FINAL_WASM"
cp "$HERE/worklet/gleedwave-dsp-worklet.js" "$DIST/gleedwave-dsp-worklet.js"

RAW_BYTES=$(stat -c%s "$FINAL_WASM")
GZ_BYTES=$(gzip -c "$FINAL_WASM" | wc -c)
echo "[gleedwave-audio-dsp] Built:"
echo "  $(basename "$FINAL_WASM"): raw=${RAW_BYTES} B ($(awk "BEGIN {printf \"%.2f\", $RAW_BYTES / 1048576}") MiB) | gzip=${GZ_BYTES} B ($(awk "BEGIN {printf \"%.2f\", $GZ_BYTES / 1048576}") MiB)"
echo "  gleedwave-dsp-worklet.js: $(stat -c%s "$DIST/gleedwave-dsp-worklet.js") B"
