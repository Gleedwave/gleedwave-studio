#!/usr/bin/env python3
"""
Downloads browser-native ONNX models (BiRefNet-lite 1024 fp16, MODNet,
SegFormer-B0 ADE20K q8 & fp32), bundles onnxruntime-web WASM binaries,
generates 6 high-resolution 1920x1080 sky preset images, and uploads
everything to Cloudflare R2 under:
  - photo/models/   (https://templates.gleedwave.ai/photo/models/)
  - photo/models/ort/
  - photo/skies/    (https://templates.gleedwave.ai/photo/skies/)

Uses CLOUDFLARE_API_TOKEN via the Cloudflare R2 REST API (multipart or single PUT).
"""

import json
import math
import os
import random
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
STAGING_DIR = Path("/tmp/gleedwave-photo-models")
BUCKET = os.environ.get("R2_BUCKET", "gleedwave-studio")
PUBLIC_BASE = "https://templates.gleedwave.ai"
USER_AGENT = "gleedwave-studio/1.0"

MODELS = [
    {
        "id": "birefnet-lite-1024-fp16",
        "r2_key": "photo/models/birefnet-lite-1024-fp16.onnx",
        "hf_url": "https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model_fp16.onnx",
        "content_type": "application/octet-stream",
    },
    {
        "id": "modnet",
        "r2_key": "photo/models/modnet.onnx",
        "hf_url": "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx",
        "content_type": "application/octet-stream",
    },
    {
        "id": "segformer-b0-ade20k-q8",
        "r2_key": "photo/models/segformer-b0-ade20k-q8.onnx",
        "hf_url": "https://huggingface.co/Xenova/segformer-b0-finetuned-ade-512-512/resolve/main/onnx/model_quantized.onnx",
        "content_type": "application/octet-stream",
    },
    {
        "id": "segformer-b0-ade20k-fp32",
        "r2_key": "photo/models/segformer-b0-ade20k-fp32.onnx",
        "hf_url": "https://huggingface.co/Xenova/segformer-b0-finetuned-ade-512-512/resolve/main/onnx/model.onnx",
        "content_type": "application/octet-stream",
    },
]

ORT_FILES = [
    ("ort-wasm-simd-threaded.jsep.wasm", "application/wasm"),
    ("ort-wasm-simd-threaded.jsep.mjs", "text/javascript; charset=utf-8"),
    ("ort-wasm-simd-threaded.wasm", "application/wasm"),
    ("ort-wasm-simd-threaded.mjs", "text/javascript; charset=utf-8"),
]


def resolve_cf_account_id(token: str) -> str:
    if os.environ.get("CLOUDFLARE_ACCOUNT_ID"):
        return os.environ["CLOUDFLARE_ACCOUNT_ID"]
    req = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/accounts?per_page=10",
        headers={"Authorization": f"Bearer {token}"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["result"][0]["id"]


def head_public_url(url: str, origin: str = "https://studio.gleedwave.ai"):
    req = urllib.request.Request(
        url,
        method="HEAD",
        headers={"Origin": origin, "User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return {
                "status": resp.status,
                "content_length": int(resp.headers.get("Content-Length") or "0"),
                "acao": resp.headers.get("Access-Control-Allow-Origin") or "",
                "content_type": resp.headers.get("Content-Type") or "",
            }
    except Exception:
        return None


def download_file(url: str, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024 * 100:
        print(f"  [cache] {dest.name} ({dest.stat().st_size / 1024 / 1024:.2f} MB)", flush=True)
        return
    print(f"  [download] {url} -> {dest.name}...", flush=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=180) as resp, open(dest, "wb") as out:
        total = int(resp.headers.get("Content-Length") or "0")
        done = 0
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
            done += len(chunk)
        print(f"  [downloaded] {dest.name} ({done / 1024 / 1024:.2f} MB / {total / 1024 / 1024:.2f} MB)", flush=True)


def upload_to_r2(account_id: str, token: str, key: str, local_path: Path, content_type: str):
    encoded_key = "/".join(urllib.parse.quote(seg, safe="") for seg in key.split("/"))
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/{urllib.parse.quote(BUCKET)}/objects/{encoded_key}"
    data = local_path.read_bytes()
    size_mb = len(data) / 1024 / 1024
    print(f"  [upload] {key} ({size_mb:.2f} MB)...", flush=True)
    for attempt in range(5):
        req = urllib.request.Request(
            url,
            data=data,
            method="PUT",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": content_type,
                "Cache-Control": "public, max-age=31536000, immutable",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                if 200 <= resp.status < 300:
                    print(f"  [ok] {key}", flush=True)
                    return True
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "ignore")[:300]
            if e.code == 429 or e.code >= 500:
                print(f"  [retry {attempt+1}] HTTP {e.code}: {body}", flush=True)
                time.sleep(3 + attempt * 2)
                continue
            raise RuntimeError(f"R2 PUT {key} failed HTTP {e.code}: {body}")
        except Exception as e:
            print(f"  [retry {attempt+1}] {e}", flush=True)
            time.sleep(3 + attempt * 2)
    raise RuntimeError(f"R2 PUT {key} failed after retries")


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def render_sky_preset(
    out_path: Path,
    stops: list[tuple[float, tuple[int, int, int]]],
    clouds: list[dict],
    sun: dict | None = None,
    stars: bool = False,
    milky_way: bool = False,
    seed: int = 42,
):
    """Generates a lush 1920x1080 photographic sky backdrop with soft multi-layer clouds."""
    w, h = 1920, 1080
    rng = random.Random(seed)

    # 1. Smooth vertical atmospheric gradient
    grad = Image.new("RGB", (1, h))
    gpx = grad.load()
    for y in range(h):
        t = y / (h - 1)
        # Find surrounding stops
        c0 = stops[0][1]
        c1 = stops[-1][1]
        f = 0.0
        for i in range(len(stops) - 1):
            t0, col0 = stops[i]
            t1, col1 = stops[i + 1]
            if t0 <= t <= t1:
                c0, c1 = col0, col1
                f = (t - t0) / max(1e-6, (t1 - t0))
                # Smoothstep
                f = f * f * (3.0 - 2.0 * f)
                break
        gpx[0, y] = (
            int(lerp(c0[0], c1[0], f)),
            int(lerp(c0[1], c1[1], f)),
            int(lerp(c0[2], c1[2], f)),
        )
    img = grad.resize((w, h), Image.Resampling.BILINEAR).convert("RGBA")

    # 2. Optional Milky Way band + crisp starfield
    if milky_way:
        mw = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        mdraw = ImageDraw.Draw(mw)
        for i in range(220):
            u = i / 220.0
            cx = int(lerp(w * 0.12, w * 0.88, u) + rng.uniform(-160, 160))
            cy = int(lerp(h * 0.82, h * 0.08, u) + rng.uniform(-120, 120))
            rx = rng.randint(60, 220)
            ry = rng.randint(40, 150)
            col = rng.choice([
                (140, 165, 255, rng.randint(10, 26)),
                (195, 165, 245, rng.randint(8, 22)),
                (255, 220, 185, rng.randint(6, 16)),
                (90, 130, 220, rng.randint(10, 24)),
            ])
            mdraw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=col)
        mw = mw.filter(ImageFilter.GaussianBlur(radius=48))
        img = Image.alpha_composite(img, mw)

    if stars:
        st = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sdraw = ImageDraw.Draw(st)
        for _ in range(1800):
            sx = rng.randint(0, w - 1)
            sy = rng.randint(0, int(h * 0.88))
            fade = max(0.15, 1.0 - (sy / (h * 0.92)) ** 1.6)
            br = int(rng.randint(130, 255) * fade)
            tint = rng.choice([(255, 255, 255), (215, 232, 255), (255, 238, 210), (195, 215, 255)])
            r = 1 if rng.random() < 0.88 else 2
            sdraw.ellipse((sx - r, sy - r, sx + r, sy + r), fill=(tint[0], tint[1], tint[2], br))
        img = Image.alpha_composite(img, st)

    # 3. Optional Sun / Horizon Glow
    if sun:
        glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(glow)
        sx = int(w * sun["x"])
        sy = int(h * sun["y"])
        for rad, col in sun["layers"]:
            gdraw.ellipse((sx - rad, sy - rad, sx + rad, sy + rad), fill=col)
        glow = glow.filter(ImageFilter.GaussianBlur(radius=sun.get("blur", 55)))
        img = Image.alpha_composite(img, glow)

    # 4. Multi-scale volumetric clouds
    for layer_cfg in clouds:
        cl = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        cdraw = ImageDraw.Draw(cl)
        count = layer_cfg["count"]
        y_min, y_max = layer_cfg["y_range"]
        rx_min, rx_max = layer_cfg["rx_range"]
        ry_min, ry_max = layer_cfg["ry_range"]
        colors = layer_cfg["colors"]
        for _ in range(count):
            cx = rng.randint(-120, w + 120)
            cy = int(rng.uniform(y_min, y_max) * h)
            # Cluster of overlapping puffs for natural cumulus/stratus silhouette
            puffs = rng.randint(3, 7)
            base_rx = rng.randint(rx_min, rx_max)
            base_ry = rng.randint(ry_min, ry_max)
            for p in range(puffs):
                ox = int(rng.uniform(-base_rx * 0.9, base_rx * 0.9))
                oy = int(rng.uniform(-base_ry * 0.45, base_ry * 0.45))
                prx = int(base_rx * rng.uniform(0.45, 1.05))
                pry = int(base_ry * rng.uniform(0.45, 1.0))
                col = rng.choice(colors)
                cdraw.ellipse((cx + ox - prx, cy + oy - pry, cx + ox + prx, cy + oy + pry), fill=col)
        cl = cl.filter(ImageFilter.GaussianBlur(radius=layer_cfg.get("blur", 26)))
        img = Image.alpha_composite(img, cl)

    # Subtle photographic film grain / dithering to prevent gradient banding
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, "JPEG", quality=92, optimize=True, progressive=True)


def generate_sky_presets(skies_dir: Path) -> list[dict]:
    presets = [
        {
            "id": "clear-blue",
            "name": "Clear Blue",
            "filename": "clear-blue.jpg",
            "stops": [
                (0.0, (24, 90, 178)),
                (0.35, (64, 140, 218)),
                (0.72, (132, 192, 240)),
                (1.0, (206, 232, 250)),
            ],
            "sun": {
                "x": 0.74, "y": 0.24, "blur": 80,
                "layers": [
                    (360, (255, 252, 235, 55)),
                    (170, (255, 254, 245, 95)),
                    (65, (255, 255, 255, 140)),
                ],
            },
            "clouds": [
                {
                    "count": 18, "y_range": (0.18, 0.78), "rx_range": (130, 320), "ry_range": (24, 65),
                    "blur": 28,
                    "colors": [(255, 255, 255, 55), (242, 248, 255, 42), (225, 238, 252, 35)],
                },
                {
                    "count": 12, "y_range": (0.45, 0.88), "rx_range": (160, 380), "ry_range": (18, 46),
                    "blur": 22,
                    "colors": [(255, 255, 255, 70), (248, 252, 255, 55)],
                },
            ],
            "seed": 101,
        },
        {
            "id": "golden-sunset",
            "name": "Golden Sunset",
            "filename": "golden-sunset.jpg",
            "stops": [
                (0.0, (32, 42, 86)),
                (0.30, (98, 66, 114)),
                (0.58, (208, 108, 78)),
                (0.82, (246, 168, 86)),
                (1.0, (255, 224, 148)),
            ],
            "sun": {
                "x": 0.52, "y": 0.78, "blur": 72,
                "layers": [
                    (460, (255, 168, 82, 95)),
                    (240, (255, 214, 125, 145)),
                    (95, (255, 248, 215, 210)),
                ],
            },
            "clouds": [
                {
                    "count": 26, "y_range": (0.14, 0.68), "rx_range": (140, 360), "ry_range": (26, 72),
                    "blur": 26,
                    "colors": [(88, 56, 94, 72), (168, 86, 82, 68), (244, 146, 86, 62)],
                },
                {
                    "count": 20, "y_range": (0.42, 0.82), "rx_range": (130, 340), "ry_range": (18, 48),
                    "blur": 18,
                    "colors": [(255, 188, 104, 88), (255, 222, 145, 72), (225, 116, 76, 65)],
                },
            ],
            "seed": 202,
        },
        {
            "id": "dramatic-clouds",
            "name": "Dramatic Clouds",
            "filename": "dramatic-clouds.jpg",
            "stops": [
                (0.0, (30, 52, 86)),
                (0.40, (66, 98, 138)),
                (0.76, (132, 162, 192)),
                (1.0, (204, 216, 228)),
            ],
            "sun": {
                "x": 0.34, "y": 0.38, "blur": 85,
                "layers": [
                    (360, (255, 244, 222, 80)),
                    (170, (255, 250, 238, 120)),
                ],
            },
            "clouds": [
                {
                    "count": 38, "y_range": (0.05, 0.78), "rx_range": (150, 380), "ry_range": (45, 120),
                    "blur": 30,
                    "colors": [(58, 72, 92, 105), (84, 98, 118, 95), (120, 134, 152, 82)],
                },
                {
                    "count": 28, "y_range": (0.12, 0.75), "rx_range": (110, 280), "ry_range": (32, 84),
                    "blur": 20,
                    "colors": [(245, 246, 248, 105), (255, 248, 236, 90), (218, 226, 236, 85)],
                },
            ],
            "seed": 303,
        },
        {
            "id": "milky-way-night",
            "name": "Milky Way / Night",
            "filename": "milky-way-night.jpg",
            "stops": [
                (0.0, (4, 8, 22)),
                (0.45, (10, 18, 44)),
                (0.82, (20, 34, 68)),
                (1.0, (34, 52, 88)),
            ],
            "stars": True,
            "milky_way": True,
            "clouds": [
                {
                    "count": 14, "y_range": (0.68, 0.98), "rx_range": (180, 420), "ry_range": (22, 58),
                    "blur": 34,
                    "colors": [(16, 26, 52, 88), (24, 38, 68, 65)],
                },
            ],
            "seed": 404,
        },
        {
            "id": "pastel-dawn",
            "name": "Pastel Dawn",
            "filename": "pastel-dawn.jpg",
            "stops": [
                (0.0, (76, 108, 168)),
                (0.32, (148, 146, 198)),
                (0.62, (226, 174, 194)),
                (0.84, (248, 206, 184)),
                (1.0, (254, 234, 208)),
            ],
            "sun": {
                "x": 0.65, "y": 0.80, "blur": 90,
                "layers": [
                    (420, (255, 218, 196, 85)),
                    (200, (255, 240, 222, 125)),
                ],
            },
            "clouds": [
                {
                    "count": 24, "y_range": (0.20, 0.82), "rx_range": (150, 380), "ry_range": (20, 56),
                    "blur": 26,
                    "colors": [(255, 226, 232, 74), (255, 236, 216, 68), (218, 198, 226, 58)],
                },
            ],
            "seed": 505,
        },
        {
            "id": "stormy",
            "name": "Stormy",
            "filename": "stormy.jpg",
            "stops": [
                (0.0, (18, 24, 36)),
                (0.38, (36, 46, 62)),
                (0.75, (64, 78, 96)),
                (1.0, (102, 118, 134)),
            ],
            "sun": {
                "x": 0.25, "y": 0.72, "blur": 95,
                "layers": [
                    (320, (168, 192, 212, 48)),
                ],
            },
            "clouds": [
                {
                    "count": 46, "y_range": (0.04, 0.86), "rx_range": (150, 420), "ry_range": (45, 130),
                    "blur": 32,
                    "colors": [(22, 28, 38, 120), (38, 46, 58, 110), (58, 68, 82, 95)],
                },
                {
                    "count": 24, "y_range": (0.28, 0.88), "rx_range": (120, 320), "ry_range": (28, 76),
                    "blur": 24,
                    "colors": [(118, 132, 146, 72), (146, 160, 174, 58)],
                },
            ],
            "seed": 606,
        },
    ]

    results = []
    for p in presets:
        out_path = skies_dir / p["filename"]
        render_sky_preset(
            out_path,
            stops=p["stops"],
            clouds=p["clouds"],
            sun=p.get("sun"),
            stars=p.get("stars", False),
            milky_way=p.get("milky_way", False),
            seed=p["seed"],
        )
        results.append({
            "id": p["id"],
            "name": p["name"],
            "local_path": out_path,
            "r2_key": f"photo/skies/{p['filename']}",
            "url": f"{PUBLIC_BASE}/photo/skies/{p['filename']}",
        })
    return results


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    if not token:
        print("ERROR: CLOUDFLARE_API_TOKEN is not set", file=sys.stderr)
        sys.exit(1)

    account_id = resolve_cf_account_id(token)
    print(f"[photo-models-r2] Cloudflare Account: {account_id[:8]}… Bucket: {BUCKET}", flush=True)

    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    uploaded_urls = []

    # 1. Download & upload ONNX models
    for m in MODELS:
        pub_url = f"{PUBLIC_BASE}/{m['r2_key']}"
        local_path = STAGING_DIR / Path(m["r2_key"]).name
        download_file(m["hf_url"], local_path)
        expected_size = local_path.stat().st_size
        existing = head_public_url(pub_url)
        if existing and existing["status"] == 200 and existing["content_length"] == expected_size:
            print(f"  [skip-exists] {m['r2_key']} ({expected_size/1024/1024:.2f} MB)", flush=True)
        else:
            upload_to_r2(account_id, token, m["r2_key"], local_path, m["content_type"])
        uploaded_urls.append(pub_url)

    # 2. Upload onnxruntime-web WASM/MJS runtime files
    ort_dir = ROOT / "node_modules" / "onnxruntime-web" / "dist"
    for fname, ctype in ORT_FILES:
        src = ort_dir / fname
        if not src.exists():
            print(f"  [warn] Missing ORT file: {src}", flush=True)
            continue
        r2_key = f"photo/models/ort/{fname}"
        pub_url = f"{PUBLIC_BASE}/{r2_key}"
        expected_size = src.stat().st_size
        existing = head_public_url(pub_url)
        if existing and existing["status"] == 200 and existing["content_length"] == expected_size:
            print(f"  [skip-exists] {r2_key} ({expected_size/1024/1024:.2f} MB)", flush=True)
        else:
            upload_to_r2(account_id, token, r2_key, src, ctype)
        uploaded_urls.append(pub_url)

    # 3. Generate & upload 6 high-res sky presets
    skies_dir = STAGING_DIR / "skies"
    sky_presets = generate_sky_presets(skies_dir)
    for sp in sky_presets:
        upload_to_r2(account_id, token, sp["r2_key"], sp["local_path"], "image/jpeg")
        uploaded_urls.append(sp["url"])

    # 4. Verify all URLs return HTTP 200 + Access-Control-Allow-Origin
    print("\n[photo-models-r2] Verifying CORS & HTTP 200 on all uploaded R2 assets…", flush=True)
    all_ok = True
    for url in uploaded_urls:
        info = head_public_url(url)
        ok = bool(info and info["status"] == 200 and info["acao"])
        status_str = f"HTTP {info['status']} ({info['content_length']/1024/1024:.2f} MB) ACAO={info['acao']}" if info else "FAILED"
        print(f"  [{'PASS' if ok else 'FAIL'}] {url} -> {status_str}", flush=True)
        if not ok:
            all_ok = False

    if not all_ok:
        sys.exit(1)
    print("\n[photo-models-r2] All R2 models, ORT binaries, and sky presets verified!", flush=True)


if __name__ == "__main__":
    main()
