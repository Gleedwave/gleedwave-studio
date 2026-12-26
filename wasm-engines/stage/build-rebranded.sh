#!/usr/bin/env bash
# Rebrands storytold/texturecraft (MIT OR Apache-2.0) for Gleedwave Stage 3D Texture Paint,
# removing all ArtCraft trademarks/links per upstream docs/brand/LICENSE-brand.txt,
# compiles texturecraft-web to WASM via Trunk, and copies the bundle into wasm-engines/stage/dist/.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STUDIO_ROOT="$(cd "$HERE/../.." && pwd)"
SRC_REPO="${TEXTURECRAFT_SRC:-$STUDIO_ROOT/_tmp_sources/texturecraft}"
DIST="$HERE/dist"

export PATH="$STUDIO_ROOT/_tmp_sources/.bin:$PATH"

if [ ! -d "$SRC_REPO/apps/texturecraft-web" ]; then
  echo "error: texturecraft source repo not found at $SRC_REPO" >&2
  echo "Clone storytold/texturecraft into _tmp_sources/texturecraft first." >&2
  exit 1
fi

command -v trunk >/dev/null || { echo "error: trunk (>=0.22.2) not found on PATH" >&2; exit 1; }

echo "[gleedwave-stage-paint] Applying Gleedwave Stage rebranding to $SRC_REPO ..."

python3 - "$SRC_REPO" <<'PY'
import pathlib, sys

root = pathlib.Path(sys.argv[1])

def patch_file(rel: str, replacements: list[tuple[str, str]]) -> None:
    p = root / rel
    if not p.exists():
        return
    text = p.read_text(encoding="utf-8")
    orig = text
    for old, new in replacements:
        text = text.replace(old, new)
    if text != orig:
        p.write_text(text, encoding="utf-8")
        print(f"  patched {rel}")

patch_file("crates/ui-egui/src/os_window.rs", [
    ('"ai.storyteller.texturecraft"', '"ai.gleedwave.stage"'),
    ('"ai.storyteller.texturecraft.nightly-v1"', '"ai.gleedwave.stage.nightly"'),
    ('LaunchIdentity::Stable => "TextureCraft"', 'LaunchIdentity::Stable => "Gleedwave Stage"'),
    ('LaunchIdentity::NightlyV1 => "TextureCraft Nightly"', 'LaunchIdentity::NightlyV1 => "Gleedwave Stage Nightly"'),
])

patch_file("crates/ui-egui/src/windows.rs", [
    ('tr("Join the ArtCraft community on Discord")', 'tr("Gleedwave Studio")'),
    ('"https://discord.gg/artcraft"', '"https://studio.gleedwave.ai/stage"'),
    ('"getartcraft.com/apps/texturecraft"', '"studio.gleedwave.ai/stage"'),
    ('"https://getartcraft.com/apps/texturecraft"', '"https://studio.gleedwave.ai/stage"'),
    ('tr("Made by the ArtCraft team and community.")', 'tr("Gleedwave Studio — based on open-source TextureCraft (MIT OR Apache-2.0).")'),
])

patch_file("crates/ui-egui/src/menus.rs", [
    ('it("Help", "About TextureCraft", "ui.about", None)', 'it("Help", "About Gleedwave Stage", "ui.about", None)'),
    ('"https://discord.gg/artcraft"', '"https://studio.gleedwave.ai"'),
    ('"https://getartcraft.com/apps/texturecraft"', '"https://studio.gleedwave.ai/stage"'),
    ('"https://github.com/storytold/texturecraft#readme"', '"https://studio.gleedwave.ai/stage"'),
    ('"https://github.com/storytold/texturecraft/releases"', '"https://studio.gleedwave.ai/stage"'),
    ('"https://github.com/storytold/texturecraft/issues"', '"https://studio.gleedwave.ai/stage"'),
])

patch_file("crates/ui-egui/src/menus/native.rs", [
    ('"Join the ArtCraft Discord…"', '"Gleedwave Studio…"'),
])

patch_file("crates/ui-egui/src/web_files.rs", [
    ('tr("TextureCraft project")', 'tr("Gleedwave Stage Texture project")'),
])

patch_file("crates/ui-egui/src/log_panel.rs", [
    ('"TextureCraft log, exported "', '"Gleedwave Stage Texture Paint log, exported "'),
])

patch_file("crates/ui-egui/src/lib.rs", [
    ('so TextureCraft runs on WebGL2', 'so Gleedwave Stage runs on WebGL2'),
])

patch_file("apps/texturecraft-web/src/web.rs", [
    ('"TextureCraft failed to start: {e}"', '"Gleedwave Stage Texture Paint failed to start: {e}"'),
    ('"TextureCraft failed to start: {e}. It needs a browser with WebGPU (current Chrome, Edge or Safari) or at least WebGL2."',
     '"Gleedwave Stage Texture Paint failed to start: {e}. It needs a browser with WebGPU (Chrome, Edge, or Safari) or WebGL2."'),
    ('"TextureCraft is no longer running"', '"Gleedwave Stage Texture Paint is no longer running"'),
    ('"TextureCraft: wgpu backend {backend:?}"', '"Gleedwave Stage Paint: wgpu backend {backend:?}"'),
])

# Ensure a full Latin UI face (Ubuntu-Light) sits ahead of Phosphor.ttf when CRAFT_FONTS_DIR
# is not provided; otherwise Phosphor.ttf's empty ASCII ligature glyphs (a-z, -) mask UI text.
fonts_rs = root / "crates/ui-egui/src/fonts.rs"
if fonts_rs.exists() and '"ubuntu-ui"' not in fonts_rs.read_text(encoding="utf-8"):
    patch_file("crates/ui-egui/src/fonts.rs", [
        (
            '    if let Some(bytes) = icon_font() {',
            '    if APP_FACES.is_empty() {\n'
            '        let defaults = craft::ui::fonts::deflated_default_definitions();\n'
            '        if let Some(ubuntu) = defaults.font_data.get("Ubuntu-Light") {\n'
            '            let data = FontData::from_owned((*ubuntu.font).as_ref().to_vec());\n'
            '            fonts = fonts.app_face("ubuntu-ui", data, &[FontRef::proportional(), FontRef::named(SEMIBOLD)]);\n'
            '        }\n'
            '    }\n'
            '    if let Some(bytes) = icon_font() {',
        ),
    ])

# Replace every embedded ArtCraft app icon PNG with the Gleedwave emblem per docs/brand/LICENSE-brand.txt.
from PIL import Image

studio_root = root.parent.parent
emblem_candidates = [
    studio_root / "_tmp_sources/brand-assets/gleedwave-emblem-256.png",
    studio_root / "public/favicon-64.png",
]
emblem_src = next((p for p in emblem_candidates if p.exists()), None)
if emblem_src is not None:
    base_img = Image.open(emblem_src).convert("RGBA")
    icon_targets = [
        (16, "assets/app-icon/hicolor/16x16/apps/ai.storyteller.texturecraft.png"),
        (24, "assets/app-icon/hicolor/24x24/apps/ai.storyteller.texturecraft.png"),
        (32, "assets/app-icon/hicolor/32x32/apps/ai.storyteller.texturecraft.png"),
        (48, "assets/app-icon/hicolor/48x48/apps/ai.storyteller.texturecraft.png"),
        (64, "assets/app-icon/hicolor/64x64/apps/ai.storyteller.texturecraft.png"),
        (128, "assets/app-icon/hicolor/128x128/apps/ai.storyteller.texturecraft.png"),
        (256, "assets/app-icon/hicolor/256x256/apps/ai.storyteller.texturecraft.png"),
        (512, "assets/app-icon/hicolor/512x512/apps/ai.storyteller.texturecraft.png"),
        (16, "assets/app-icon/nightly/16.png"),
        (24, "assets/app-icon/nightly/24.png"),
        (32, "assets/app-icon/nightly/32.png"),
        (48, "assets/app-icon/nightly/48.png"),
        (64, "assets/app-icon/nightly/64.png"),
    ]
    replaced = 0
    for size, rel in icon_targets:
        dst = root / rel
        if dst.exists():
            resized = base_img.resize((size, size), Image.Resampling.LANCZOS)
            resized.save(dst, format="PNG", optimize=True)
            replaced += 1
    print(f"  replaced {replaced} embedded app-icon PNGs with Gleedwave emblem ({emblem_src.name})")
PY

cat > "$SRC_REPO/apps/texturecraft-web/index.html" <<'HTML'
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
  <meta name="color-scheme" content="dark">
  <title>Gleedwave Stage — 3D Texture Paint</title>
  <link data-trunk rel="copy-file" href="../../vendor/egui-phosphor/res/Phosphor.ttf" />
  <link data-trunk rel="copy-file" href="../../assets/hdr/studio_small_09_512.hdr" />
  <link rel="preload" href="Phosphor.ttf" as="fetch" crossorigin />
  <link rel="preload" href="studio_small_09_512.hdr" as="fetch" crossorigin />
  <link data-trunk rel="rust" data-bin="texturecraft-web" data-cargo-profile="wasm-release" data-wasm-opt="z" data-compression-algorithm="gzip" data-compression-level="best" data-weak-refs />
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; overscroll-behavior: none; background: #090d16; }
    #texturecraft_canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none;
      touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
    #texturecraft_loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 12px; padding: 0 16px; text-align: center; color: #94a3b8; font: 14px system-ui, -apple-system, sans-serif; pointer-events: none; background: #090d16; }
    #texturecraft_loading h1 { margin: 0; color: #f8fafc; font-size: 19px; font-weight: 700; letter-spacing: -0.02em; }
    #texturecraft_loading p { margin: 0; max-width: 420px; line-height: 1.5; }
    #texturecraft_loading a { color: #38bdf8; pointer-events: auto; }
    #texturecraft_progress { width: min(280px, 70vw); height: 4px; border: 0; border-radius: 2px; background: #1e293b; color: #2563eb; accent-color: #2563eb; }
    #texturecraft_progress::-webkit-progress-bar { background: #1e293b; border-radius: 2px; }
    #texturecraft_progress::-webkit-progress-value { background: #38bdf8; border-radius: 2px; }
    #texturecraft_progress::-moz-progress-bar { background: #38bdf8; border-radius: 2px; }
    #texturecraft_progress:indeterminate { background: linear-gradient(90deg, #1e293b 0%, #38bdf8 50%, #1e293b 100%) 0 0 / 300% 100%;
      animation: gw-paint-busy 1.4s linear infinite; }
    @keyframes gw-paint-busy { from { background-position: 100% 0; } to { background-position: -50% 0; } }
    #texturecraft_status { font-size: 12px; color: #94a3b8; }
    #texturecraft_stalled { color: #64748b; visibility: hidden; animation: gw-paint-stalled 0s 30s forwards; }
    @keyframes gw-paint-stalled { to { visibility: visible; } }
  </style>
</head>
<body>
  <canvas id="texturecraft_canvas"></canvas>
  <div id="texturecraft_loading" role="status" aria-live="polite">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="44" height="44" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="58" height="58" rx="14" fill="#071126" stroke="#38bdf8" stroke-width="2" />
      <circle cx="32" cy="32" r="19" stroke="#60a5fa" stroke-opacity="0.5" stroke-width="1.2" />
      <path d="M32 13 L49 44 L15 44 Z" fill="#071329" stroke="#60a5fa" stroke-width="1.6" stroke-linejoin="round" />
      <circle cx="32" cy="33" r="4" fill="#fbbf24" />
    </svg>
    <h1>Gleedwave Stage — 3D Texture Paint</h1>
    <progress id="texturecraft_progress" max="1" aria-label="Loading Gleedwave Stage 3D Texture Paint"></progress>
    <p id="texturecraft_status">Loading 3D Texture Paint engine&hellip;</p>
    <p id="texturecraft_stalled">This is taking longer than usual. <a href="">Reload</a> to retry.</p>
  </div>
</body>
</html>
HTML

echo "[gleedwave-stage-paint] Building rebranded texturecraft-web (wasm-release, thin LTO)..."
(cd "$SRC_REPO/apps/texturecraft-web" && CARGO_PROFILE_WASM_RELEASE_LTO=thin trunk build --release)

rm -rf "$DIST"
mkdir -p "$DIST"
cp -R "$SRC_REPO/dist/web/." "$DIST/"
rm -f "$DIST/.trunk-lock"

echo "[gleedwave-stage-paint] Staged dist in $DIST:"
ls -lh "$DIST"
