#!/usr/bin/env python3
"""
Curates 100 high-resolution open-license photographs from Wikimedia Commons
(Featured Pictures & Quality Images), optimizes each into:
  - Full-res editing copy: JPEG, long edge <= 2200px, quality 88 (~250-900 KB)
  - Crisp WebP thumbnail:  WebP, long edge 360px, quality 82 (~15-40 KB)
Uploads all 200 files to Cloudflare R2 under:
  r2://gleedwave-studio/photo/starter-library/<id>.jpg
  r2://gleedwave-studio/photo/starter-library/thumbs/<id>.webp
Writes catalog metadata to src/photo/photoLibrary.json.
Verifies all 200 URLs return HTTP 200 with valid content-types and CORS headers.
"""

import concurrent.futures
import hashlib
import html
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / "src" / "photo" / "photoLibrary.json"
STAGE_DIR = Path("/tmp/gleedwave-photo-starter-library")
FULL_DIR = STAGE_DIR / "full"
THUMB_DIR = STAGE_DIR / "thumbs"

BUCKET = os.environ.get("R2_BUCKET", "gleedwave-studio")
PUBLIC_BASE = "https://templates.gleedwave.ai/photo/starter-library"
USER_AGENT = "GleedwavePhotoStarterLibrary/1.0 (https://studio.gleedwave.ai; contact@gleedwave.ai)"

CATEGORIES = [
    {
        "name": "Portrait",
        "target": 15,
        "slug": "portrait",
        "sources": [
            ("cat", "Category:Featured_pictures_of_people"),
            ("cat", "Category:Quality_images_of_portraits"),
            ("cat", "Category:Quality_images_of_people"),
            ("cat", "Category:Quality_images_of_musicians"),
            ("cat", "Category:Quality_images_of_dancers"),
        ],
        "base_tags": ["portrait", "people", "editorial"],
    },
    {
        "name": "Landscape",
        "target": 15,
        "slug": "landscape",
        "sources": [
            ("cat", "Category:Featured_pictures_of_landscapes"),
            ("cat", "Category:Featured_pictures_of_mountains"),
            ("cat", "Category:Featured_pictures_of_beaches"),
            ("cat", "Category:Featured_pictures_of_waterfalls"),
            ("cat", "Category:Quality_images_of_landscapes"),
        ],
        "base_tags": ["landscape", "scenic", "outdoors"],
    },
    {
        "name": "Street & City",
        "target": 12,
        "slug": "street",
        "sources": [
            ("cat", "Category:Featured_pictures_of_cityscapes"),
            ("cat", "Category:Featured_pictures_of_cities_at_night"),
            ("cat", "Category:Quality_images_of_streets"),
            ("cat", "Category:Quality_images_of_cityscapes"),
            ("cat", "Category:Quality_images_of_night_views"),
        ],
        "base_tags": ["street", "city", "urban"],
    },
    {
        "name": "Nature & Wildlife",
        "target": 12,
        "slug": "nature",
        "sources": [
            ("cat", "Category:Featured_pictures_of_mammals"),
            ("cat", "Category:Featured_pictures_of_birds"),
            ("cat", "Category:Featured_pictures_of_forests"),
            ("cat", "Category:Featured_pictures_of_flowers"),
            ("cat", "Category:Quality_images_of_forests"),
        ],
        "base_tags": ["nature", "wildlife", "outdoors"],
    },
    {
        "name": "Food & Drink",
        "target": 12,
        "slug": "food",
        "sources": [
            ("cat", "Category:Featured_pictures_of_food_and_drink"),
            ("cat", "Category:Quality_images_of_food"),
            ("cat", "Category:Quality_images_of_coffee"),
            ("cat", "Category:Quality_images_of_drinks"),
            ("cat", "Category:Quality_images_of_fruits"),
            ("cat", "Category:Quality_images_of_desserts"),
        ],
        "base_tags": ["food", "culinary", "drink"],
    },
    {
        "name": "Architecture",
        "target": 12,
        "slug": "architecture",
        "sources": [
            ("cat", "Category:Featured_pictures_of_architecture"),
            ("cat", "Category:Featured_pictures_of_interiors"),
            ("cat", "Category:Quality_images_of_interiors"),
            ("cat", "Category:Quality_images_of_modern_architecture"),
            ("cat", "Category:Featured_pictures_of_bridges"),
        ],
        "base_tags": ["architecture", "interior", "building"],
    },
    {
        "name": "Product & Studio",
        "target": 12,
        "slug": "product",
        "sources": [
            ("cat", "Category:Quality_images_of_watches"),
            ("cat", "Category:Quality_images_of_cameras"),
            ("cat", "Category:Quality_images_of_musical_instruments"),
            ("cat", "Category:Quality_images_of_still_life"),
            ("cat", "Category:Quality_images_of_glasses"),
            ("cat", "Category:Quality_images_of_ceramics"),
            ("cat", "Category:Featured_pictures_of_objects"),
        ],
        "base_tags": ["product", "studio", "object"],
    },
    {
        "name": "Abstract & Texture",
        "target": 10,
        "slug": "abstract",
        "sources": [
            ("cat", "Category:Featured_pictures_of_skies"),
            ("cat", "Category:Featured_pictures_of_clouds"),
            ("cat", "Category:Quality_images_of_textures"),
            ("cat", "Category:Quality_images_of_water_surfaces"),
            ("cat", "Category:Quality_images_of_ice"),
            ("cat", "Category:Quality_images_of_sunsets"),
        ],
        "base_tags": ["abstract", "texture", "background"],
    },
]

BAD_TITLE_RE = re.compile(
    r"\b(map|diagram|chart|logo|coat of arms|flag|stamp|coin|banknote|manuscript|"
    r"poster|engraving|lithograph|woodcut|etching|painting|portrait of .* by |"
    r"watercolor|oil on canvas|statue|sculpture|bust|grave|tombstone|cemetery|"
    r"skull|skeleton|mummy|fossil|museum label|plaque|sign|document|page \d|"
    r"newspaper|book cover|screenshot|render|blender|3d model|svg|scan|stereo|"
    r"stereograph|daguerreotype|tintype|albumen|cabinet card|postcard|18\d\d|19[0-5]\d)\b",
    re.IGNORECASE,
)

ALLOWED_LICENSES = [
    ("cc0", "CC0 1.0"),
    ("public domain", "Public Domain"),
    ("pd-", "Public Domain"),
    ("pd", "Public Domain"),
    ("cc by 4.0", "CC BY 4.0"),
    ("cc-by-4.0", "CC BY 4.0"),
    ("cc by 3.0", "CC BY 3.0"),
    ("cc-by-3.0", "CC BY 3.0"),
    ("cc by 2.5", "CC BY 2.5"),
    ("cc by 2.0", "CC BY 2.0"),
    ("cc-by-2.0", "CC BY 2.0"),
    ("cc by-sa 4.0", "CC BY-SA 4.0"),
    ("cc-by-sa-4.0", "CC BY-SA 4.0"),
    ("cc by-sa 3.0", "CC BY-SA 3.0"),
    ("cc-by-sa-3.0", "CC BY-SA 3.0"),
    ("cc by-sa 2.0", "CC BY-SA 2.0"),
]


def normalize_license(raw: str):
    if not raw:
        return None
    low = raw.strip().lower()
    if "nc" in low or "nd" in low or "gfdl" in low and "cc" not in low:
        return None
    for prefix, norm in ALLOWED_LICENSES:
        if low == prefix or low.startswith(prefix):
            return norm
    return None


def strip_html(val: str) -> str:
    if not val:
        return ""
    text = re.sub(r"<[^>]+>", " ", val)
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def clean_title(file_title: str) -> str:
    t = file_title
    if t.startswith("File:"):
        t = t[5:]
    t = re.sub(r"\.[a-zA-Z0-9]{2,5}$", "", t)
    t = t.replace("_", " ")
    # Remove trailing parenthetical camera/date/author noise
    t = re.sub(r"\s*\(\d{4,8}[^)]*\)\s*$", "", t)
    t = re.sub(r"\s*[-–—]\s*(IMG|DSC|DSCF|P10|P11|_MG|DJI)[A-Za-z0-9_-]*$", "", t, flags=re.I)
    t = re.sub(r"\s+\d{8,}$", "", t)
    t = re.sub(r"\s+", " ", t).strip(" -–—,.")
    if len(t) > 64:
        t = t[:61].rsplit(" ", 1)[0].strip(" -–—,.")
    if not t:
        return "Curated Photo"
    return t[0].upper() + t[1:]


def extract_tags(title: str, base_tags: list[str], orientation: str) -> list[str]:
    stop = {
        "the", "and", "for", "with", "from", "into", "over", "near", "under",
        "view", "photo", "image", "picture", "jpg", "jpeg", "png", "file",
        "2010", "2011", "2012", "2013", "2014", "2015", "2016", "2017", "2018",
        "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026",
    }
    words = re.findall(r"[a-zA-Z]{3,}", title.lower())
    tags = list(base_tags)
    tags.append(orientation)
    for w in words:
        if w not in stop and w not in tags:
            tags.append(w)
        if len(tags) >= 8:
            break
    return tags


def api_get_json(params: dict) -> dict:
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            if attempt == 3:
                raise
            time.sleep(0.8 * (attempt + 1))
    return {}


def fetch_category_candidates(cat_title: str, limit: int = 45) -> list[dict]:
    """Fetch file pages + imageinfo + extmetadata from a Wikimedia Commons category."""
    data = api_get_json({
        "action": "query",
        "generator": "categorymembers",
        "gcmtitle": cat_title,
        "gcmtype": "file",
        "gcmlimit": str(min(50, limit)),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "2200",
        "format": "json",
    })
    pages = data.get("query", {}).get("pages", {})
    out = []
    for p in pages.values():
        title = p.get("title", "")
        iis = p.get("imageinfo") or []
        if not iis:
            continue
        ii = iis[0]
        mime = (ii.get("mime") or "").lower()
        if mime not in ("image/jpeg", "image/png"):
            continue
        w = int(ii.get("width") or 0)
        h = int(ii.get("height") or 0)
        if w < 1100 or h < 900 or max(w, h) < 1500:
            continue
        ratio = w / float(h)
        if ratio < 0.45 or ratio > 2.35:
            continue
        meta = ii.get("extmetadata") or {}
        lic_raw = strip_html((meta.get("LicenseShortName") or {}).get("value", ""))
        lic = normalize_license(lic_raw)
        if not lic:
            continue
        desc = strip_html((meta.get("ImageDescription") or {}).get("value", ""))
        if BAD_TITLE_RE.search(title) or BAD_TITLE_RE.search(desc[:180]):
            continue
        artist = strip_html((meta.get("Artist") or {}).get("value", "")) or "Wikimedia Commons Contributor"
        if len(artist) > 60:
            artist = artist[:57].rsplit(" ", 1)[0] + "…"
        download_url = ii.get("thumburl") or ii.get("url")
        if not download_url:
            continue
        source_url = ii.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
        # Prefer CC0 / Public Domain / CC BY first
        priority = 0 if lic in ("CC0 1.0", "Public Domain") else (1 if "SA" not in lic else 2)
        out.append({
            "wiki_title": title,
            "title": clean_title(title),
            "download_url": download_url,
            "orig_url": ii.get("url"),
            "source_url": source_url,
            "license": lic,
            "author": artist,
            "orig_w": w,
            "orig_h": h,
            "priority": priority,
        })
    out.sort(key=lambda x: (x["priority"], x["wiki_title"]))
    return out


def download_and_optimize(candidate: dict, photo_id: str):
    """Download image, optimize full-res JPEG + WebP thumb, return metadata or None."""
    urls = [candidate["download_url"]]
    if candidate.get("orig_url") and candidate["orig_url"] != candidate["download_url"]:
        urls.append(candidate["orig_url"])

    raw_bytes = None
    for url in urls:
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=25) as resp:
                    ct = (resp.headers.get("Content-Type") or "").lower()
                    if not ct.startswith("image/"):
                        break
                    raw_bytes = resp.read()
                    if len(raw_bytes) > 15_000:
                        break
                    raw_bytes = None
            except Exception:
                time.sleep(0.5 * (attempt + 1))
        if raw_bytes:
            break

    if not raw_bytes:
        return None

    try:
        img = Image.open(io.BytesIO(raw_bytes))
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB",):
            img = img.convert("RGB")
    except Exception:
        return None

    w, h = img.size
    if max(w, h) < 1200 or min(w, h) < 800:
        return None

    # Full-res editing copy: long edge <= 2100px
    full_img = img.copy()
    full_img.thumbnail((2100, 2100), Image.Resampling.LANCZOS)
    fw, fh = full_img.size

    # Save JPEG with adaptive quality to stay cleanly in ~200-900 KB
    full_path = FULL_DIR / f"{photo_id}.jpg"
    quality = 88
    buf = io.BytesIO()
    full_img.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
    while buf.tell() > 950_000 and quality > 74:
        quality -= 4
        buf = io.BytesIO()
        full_img.save(buf, format="JPEG", quality=quality, optimize=True, progressive=True)
    full_bytes = buf.getvalue()
    full_path.write_bytes(full_bytes)

    # Thumbnail copy: long edge 360px, crisp WebP
    thumb_img = img.copy()
    thumb_img.thumbnail((360, 360), Image.Resampling.LANCZOS)
    thumb_path = THUMB_DIR / f"{photo_id}.webp"
    tbuf = io.BytesIO()
    thumb_img.save(tbuf, format="WEBP", quality=82, method=4)
    thumb_bytes = tbuf.getvalue()
    thumb_path.write_bytes(thumb_bytes)

    sha = hashlib.sha256(full_bytes).hexdigest()
    ratio = fw / float(fh)
    if ratio > 1.08:
        orientation = "landscape"
    elif ratio < 0.92:
        orientation = "portrait"
    else:
        orientation = "square"

    return {
        "sha": sha,
        "width": fw,
        "height": fh,
        "orientation": orientation,
        "full_path": full_path,
        "thumb_path": thumb_path,
        "full_bytes": len(full_bytes),
        "thumb_bytes": len(thumb_bytes),
    }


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


def upload_to_r2(account_id: str, token: str, key: str, local_path: Path, content_type: str):
    encoded_key = "/".join(urllib.parse.quote(seg, safe="") for seg in key.split("/"))
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/{urllib.parse.quote(BUCKET)}/objects/{encoded_key}"
    data = local_path.read_bytes()
    for attempt in range(6):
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
            with urllib.request.urlopen(req, timeout=40) as resp:
                if 200 <= resp.status < 300:
                    return True
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(3 + attempt * 2)
                continue
            if e.code < 500:
                raise RuntimeError(f"R2 PUT {key} failed HTTP {e.code}: {e.read().decode('utf-8', 'ignore')[:200]}")
            time.sleep(1.5 * (attempt + 1))
        except Exception:
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"R2 PUT {key} failed after retries")


def verify_url(url: str, origin: str = "https://studio.gleedwave.ai"):
    req = urllib.request.Request(url, method="HEAD", headers={"Origin": origin, "User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            ct = (resp.headers.get("Content-Type") or "").lower()
            acao = resp.headers.get("Access-Control-Allow-Origin") or ""
            return resp.status == 200 and ct.startswith("image/") and (acao == origin or acao == "*")
    except Exception:
        return False


def main():
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    if not token:
        print("ERROR: CLOUDFLARE_API_TOKEN is not set", file=sys.stderr)
        sys.exit(1)

    FULL_DIR.mkdir(parents=True, exist_ok=True)
    THUMB_DIR.mkdir(parents=True, exist_ok=True)

    seen_wiki_titles = set()
    seen_shas = set()
    catalog = []
    upload_jobs = []

    print("[photo-r2] Curating 100 high-resolution open-license photos from Wikimedia Commons…", flush=True)

    for cat in CATEGORIES:
        cat_name = cat["name"]
        target = cat["target"]
        slug = cat["slug"]
        picked_for_cat = []

        candidates = []
        for kind, src in cat["sources"]:
            if kind == "cat":
                try:
                    found = fetch_category_candidates(src, limit=45)
                    candidates.extend(found)
                except Exception as e:
                    print(f"  [warn] failed to list {src}: {e}", flush=True)
            if len(candidates) >= target * 4:
                break

        # Deduplicate candidate list by wiki_title
        uniq = []
        for c in candidates:
            if c["wiki_title"] not in seen_wiki_titles:
                uniq.append(c)

        idx = 0
        for c in uniq:
            if len(picked_for_cat) >= target:
                break
            if c["wiki_title"] in seen_wiki_titles:
                continue
            seen_wiki_titles.add(c["wiki_title"])
            photo_num = len(picked_for_cat) + 1
            photo_id = f"{slug}-{photo_num:02d}"
            res = download_and_optimize(c, photo_id)
            if not res:
                continue
            if res["sha"] in seen_shas:
                continue
            seen_shas.add(res["sha"])

            entry = {
                "id": photo_id,
                "title": c["title"],
                "category": cat_name,
                "orientation": res["orientation"],
                "width": res["width"],
                "height": res["height"],
                "tags": extract_tags(c["title"], cat["base_tags"], res["orientation"]),
                "fullUrl": f"{PUBLIC_BASE}/{photo_id}.jpg",
                "thumbUrl": f"{PUBLIC_BASE}/thumbs/{photo_id}.webp",
                "license": c["license"],
                "author": c["author"],
                "sourceUrl": c["source_url"],
            }
            picked_for_cat.append(entry)
            catalog.append(entry)
            upload_jobs.append((f"photo/starter-library/{photo_id}.jpg", res["full_path"], "image/jpeg"))
            upload_jobs.append((f"photo/starter-library/thumbs/{photo_id}.webp", res["thumb_path"], "image/webp"))
            idx += 1

        print(f"  [{cat_name}] staged {len(picked_for_cat)}/{target} photos", flush=True)
        if len(picked_for_cat) < target:
            print(f"  ERROR: Only found {len(picked_for_cat)}/{target} for {cat_name}", file=sys.stderr)
            sys.exit(1)

    assert len(catalog) == 100, f"Expected 100 photos, got {len(catalog)}"
    print(f"[photo-r2] Successfully staged 100 photos ({len(upload_jobs)} files total).", flush=True)

    # Upload all 200 files to R2
    account_id = resolve_cf_account_id(token)
    print(f"[photo-r2] Uploading {len(upload_jobs)} files to r2://{BUCKET}/photo/starter-library/ (account {account_id[:8]}…)…", flush=True)
    uploaded = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        futs = [ex.submit(upload_to_r2, account_id, token, key, lp, ct) for key, lp, ct in upload_jobs]
        for fut in concurrent.futures.as_completed(futs):
            fut.result()
            uploaded += 1
            if uploaded % 40 == 0 or uploaded == len(upload_jobs):
                print(f"  uploaded {uploaded}/{len(upload_jobs)}", flush=True)

    # Write src/photo/photoLibrary.json
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[photo-r2] Wrote {OUT_JSON} ({len(catalog)} entries).", flush=True)

    # Verify all 200 live URLs
    print("[photo-r2] Verifying all 200 public URLs (HTTP 200 + image/* + CORS)…", flush=True)
    all_urls = []
    for item in catalog:
        all_urls.append(item["fullUrl"])
        all_urls.append(item["thumbUrl"])

    ok_count = 0
    failed = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        fut_map = {ex.submit(verify_url, u): u for u in all_urls}
        for fut in concurrent.futures.as_completed(fut_map):
            u = fut_map[fut]
            if fut.result():
                ok_count += 1
            else:
                failed.append(u)

    print(f"[photo-r2] Verified {ok_count}/{len(all_urls)} URLs OK.", flush=True)
    if failed:
        print(f"[photo-r2] FAILED URLs ({len(failed)}): {failed[:5]}", file=sys.stderr)
        sys.exit(1)

    # Also verify localhost:5173 CORS on a sample
    sample_ok = verify_url(catalog[0]["fullUrl"], origin="http://localhost:5173")
    print(f"[photo-r2] localhost:5173 CORS check: {'PASS' if sample_ok else 'FAIL'}", flush=True)
    if not sample_ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
