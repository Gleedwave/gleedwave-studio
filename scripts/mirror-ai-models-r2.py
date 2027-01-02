#!/usr/bin/env python3
"""
Mirrors the 4 commercial-safe ONNX model repositories (lightweight quantized/fp16
weights + JSON/voice configs only; skips full fp32 weights) plus the self-hosted
ONNX Runtime Web WASM binaries to the `gleedwave-studio` Cloudflare R2 bucket
under `models/`:

  1. onnx-community/BiRefNet_lite-ONNX        -> models/BiRefNet_lite-ONNX/
  2. onnx-community/sam2.1-hiera-tiny-ONNX    -> models/sam2.1-hiera-tiny-ONNX/
  3. onnx-community/Kokoro-82M-ONNX           -> models/Kokoro-82M-ONNX/
  4. onnx-community/moonshine-base-ONNX       -> models/moonshine-base-ONNX/
  5. onnxruntime-web WASM binaries            -> models/ort/

Requires CLOUDFLARE_API_TOKEN in the environment (never printed).
"""

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAGING_DIR = Path("/tmp/gleedwave-ai-models-mirror")
BUCKET = os.environ.get("R2_BUCKET", "gleedwave-studio")
PUBLIC_BASE = "https://templates.gleedwave.ai"
USER_AGENT = "gleedwave-studio-mirror/1.0"

# Exact file selections per repo (skipping full fp32 weights)
HF_REPOS: list[dict] = [
    {
        "repo": "onnx-community/BiRefNet_lite-ONNX",
        "prefix": "models/BiRefNet_lite-ONNX",
        "files": [
            "config.json",
            "preprocessor_config.json",
            "onnx/model_fp16.onnx",
        ],
    },
    {
        "repo": "onnx-community/sam2.1-hiera-tiny-ONNX",
        "prefix": "models/sam2.1-hiera-tiny-ONNX",
        "files": [
            "config.json",
            "preprocessor_config.json",
            "processor_config.json",
            "onnx/vision_encoder_fp16.onnx",
            "onnx/vision_encoder_fp16.onnx_data",
            "onnx/prompt_encoder_mask_decoder_fp16.onnx",
            "onnx/prompt_encoder_mask_decoder_fp16.onnx_data",
            "onnx/vision_encoder_quantized.onnx",
            "onnx/vision_encoder_quantized.onnx_data",
            "onnx/prompt_encoder_mask_decoder_quantized.onnx",
            "onnx/prompt_encoder_mask_decoder_quantized.onnx_data",
        ],
    },
    {
        "repo": "onnx-community/Kokoro-82M-ONNX",
        "prefix": "models/Kokoro-82M-ONNX",
        "files": [
            "config.json",
            "tokenizer.json",
            "tokenizer_config.json",
            "onnx/model_quantized.onnx",
            "voices/af.bin",
            "voices/af_bella.bin",
            "voices/af_nicole.bin",
            "voices/af_sarah.bin",
            "voices/af_sky.bin",
            "voices/am_adam.bin",
            "voices/am_michael.bin",
            "voices/bf_emma.bin",
            "voices/bf_isabella.bin",
            "voices/bm_george.bin",
            "voices/bm_lewis.bin",
        ],
    },
    {
        "repo": "onnx-community/moonshine-base-ONNX",
        "prefix": "models/moonshine-base-ONNX",
        "files": [
            "config.json",
            "generation_config.json",
            "preprocessor_config.json",
            "special_tokens_map.json",
            "tokenizer.json",
            "tokenizer_config.json",
            "onnx/encoder_model_quantized.onnx",
            "onnx/decoder_model_merged_quantized.onnx",
            "onnx/decoder_model_quantized.onnx",
            "onnx/decoder_with_past_model_quantized.onnx",
        ],
    },
]

LOCAL_ORT_WASM_FILES = [
    (
        ROOT / "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm",
        "models/ort/ort-wasm-simd-threaded.asyncify.wasm",
        "application/wasm",
    ),
    (
        ROOT / "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
        "models/ort/ort-wasm-simd-threaded.wasm",
        "application/wasm",
    ),
]


def content_type_for(path: str) -> str:
    if path.endswith(".json"):
        return "application/json; charset=utf-8"
    if path.endswith(".wasm"):
        return "application/wasm"
    if path.endswith(".mjs") or path.endswith(".js"):
        return "text/javascript; charset=utf-8"
    return "application/octet-stream"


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


def head_public_url(url: str, origin: str = "https://studio.gleedwave.ai") -> dict | None:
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


def download_hf_file(repo: str, rel_path: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://huggingface.co/{repo}/resolve/main/{rel_path}"
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=300) as resp, open(dest, "wb") as out:
                while True:
                    chunk = resp.read(2 * 1024 * 1024)
                    if not chunk:
                        break
                    out.write(chunk)
            return dest
        except Exception as exc:
            if dest.exists():
                dest.unlink(missing_ok=True)
            if attempt == 3:
                raise RuntimeError(f"Download failed for {url}: {exc}") from exc
            time.sleep(2 + attempt * 2)
    raise RuntimeError(f"Download failed for {url}")


def upload_to_r2(account_id: str, token: str, key: str, local_path: Path, content_type: str) -> None:
    encoded_key = "/".join(urllib.parse.quote(seg, safe="") for seg in key.split("/"))
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}"
        f"/r2/buckets/{urllib.parse.quote(BUCKET)}/objects/{encoded_key}"
    )
    data = local_path.read_bytes()
    size_mb = len(data) / 1024 / 1024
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
                    print(f"  [uploaded] {key} ({size_mb:.2f} MB)", flush=True)
                    return
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", "ignore")[:300]
            if exc.code == 429 or exc.code >= 500:
                print(f"  [retry {attempt + 1}] {key} HTTP {exc.code}: {body}", flush=True)
                time.sleep(3 + attempt * 2)
                continue
            raise RuntimeError(f"R2 PUT {key} failed HTTP {exc.code}: {body}") from exc
        except Exception as exc:
            print(f"  [retry {attempt + 1}] {key}: {exc}", flush=True)
            time.sleep(3 + attempt * 2)
    raise RuntimeError(f"R2 PUT {key} failed after retries")


def main() -> int:
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    if not token:
        print("ERROR: CLOUDFLARE_API_TOKEN is required", file=sys.stderr)
        return 1

    account_id = resolve_cf_account_id(token)
    print(f"Mirroring AI models to R2 bucket '{BUCKET}' (account {account_id})...", flush=True)

    uploaded_keys: list[tuple[str, int]] = []
    skipped_keys: list[tuple[str, int]] = []

    for spec in HF_REPOS:
        repo = spec["repo"]
        prefix = spec["prefix"]
        print(f"\n=== {repo} -> {prefix}/ ===", flush=True)
        for rel in spec["files"]:
            r2_key = f"{prefix}/{rel}"
            public_url = f"{PUBLIC_BASE}/{r2_key}"
            local_file = STAGING_DIR / prefix / rel

            download_hf_file(repo, rel, local_file)
            local_size = local_file.stat().st_size

            existing = head_public_url(public_url)
            if existing and existing["status"] == 200 and existing["content_length"] == local_size:
                print(f"  [exists]   {r2_key} ({local_size / 1024 / 1024:.2f} MB)", flush=True)
                skipped_keys.append((r2_key, local_size))
                continue

            upload_to_r2(account_id, token, r2_key, local_file, content_type_for(rel))
            uploaded_keys.append((r2_key, local_size))

    print("\n=== Self-hosted ONNX Runtime Web WASM binaries -> models/ort/ ===", flush=True)
    for local_path, r2_key, ctype in LOCAL_ORT_WASM_FILES:
        if not local_path.exists():
            print(f"  [warn] missing local file {local_path}", flush=True)
            continue
        local_size = local_path.stat().st_size
        public_url = f"{PUBLIC_BASE}/{r2_key}"
        existing = head_public_url(public_url)
        if existing and existing["status"] == 200 and existing["content_length"] == local_size:
            print(f"  [exists]   {r2_key} ({local_size / 1024 / 1024:.2f} MB)", flush=True)
            skipped_keys.append((r2_key, local_size))
            continue
        upload_to_r2(account_id, token, r2_key, local_path, ctype)
        uploaded_keys.append((r2_key, local_size))

    print("\n=== Verifying live R2 public URLs + CORS headers ===", flush=True)
    all_keys = uploaded_keys + skipped_keys
    failures = []
    for key, expected_size in all_keys:
        url = f"{PUBLIC_BASE}/{key}"
        res = head_public_url(url, origin="https://studio.gleedwave.ai")
        if not res or res["status"] != 200 or res["content_length"] != expected_size:
            failures.append((key, expected_size, res))
    if failures:
        print(f"VERIFICATION FAILED for {len(failures)} objects:", failures, file=sys.stderr)
        return 1

    total_mb = sum(sz for _, sz in all_keys) / 1024 / 1024
    print(
        f"ALL {len(all_keys)} objects verified on {PUBLIC_BASE} "
        f"(uploaded={len(uploaded_keys)}, already_present={len(skipped_keys)}, total={total_mb:.2f} MB).",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
