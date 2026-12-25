#!/usr/bin/env python3
"""
Renders crisp 480px-wide WebP cover thumbnails (`thumbs/{id}.webp`) from
Gleedwave Canvas template JSON files (schemaVersion: 2).

Usage:
  python3 scripts/render-thumbs.py <templates_dir> <thumbs_dir> [--width 480]
"""

import json
import math
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


def parse_hex(color, fallback=(248, 250, 252)):
    if not isinstance(color, str):
        return fallback
    s = color.strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        return fallback
    try:
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    except ValueError:
        return fallback


def load_font(size, bold=False):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, max(8, int(size)))
            except OSError:
                pass
    return ImageFont.load_default()


def draw_gradient(img, color_a, color_b, mode="linear"):
    w, h = img.size
    draw = ImageDraw.Draw(img)
    r1, g1, b1 = color_a
    r2, g2, b2 = color_b
    if mode == "solid":
        draw.rectangle([0, 0, w, h], fill=color_a)
        return
    if mode == "radial":
        cx, cy = w / 2.0, h / 2.0
        max_d = math.hypot(cx, cy) or 1.0
        for y in range(0, h, 2):
            t = min(1.0, abs(y - cy) / (h / 2.0 + 1e-6))
            c = (
                int(r1 + (r2 - r1) * t),
                int(g1 + (g2 - g1) * t),
                int(b1 + (b2 - b1) * t),
            )
            draw.line([(0, y), (w, y)], fill=c, width=2)
        return
    for y in range(h):
        t = y / max(1, h - 1)
        c = (
            int(r1 + (r2 - r1) * t),
            int(g1 + (g2 - g1) * t),
            int(b1 + (b2 - b1) * t),
        )
        draw.line([(0, y), (w, y)], fill=c)


def wrap_text(draw, text, font, max_w, max_lines=4):
    lines = []
    for para in str(text).split("\n"):
        words = para.split(" ")
        cur = ""
        for w in words:
            cand = f"{cur} {w}".strip()
            bbox = draw.textbbox((0, 0), cand, font=font)
            if cur and (bbox[2] - bbox[0]) > max_w:
                lines.append(cur)
                cur = w
                if len(lines) >= max_lines:
                    return lines
            else:
                cur = cand
        if cur:
            lines.append(cur)
            if len(lines) >= max_lines:
                return lines
    return lines[:max_lines]


def render_template_webp(json_path: Path, out_path: Path, target_w: int = 480):
    raw = json.loads(json_path.read_text(encoding="utf-8"))
    doc = raw.get("document", raw)
    pages = doc.get("pages", [])
    if not pages:
        return
    page = pages[0]
    pw = max(120, int(page.get("width", 1080)))
    ph = max(120, int(page.get("height", 1080)))

    scale = target_w / float(pw)
    tw = max(240, int(round(pw * scale)))
    th = max(180, min(860, int(round(ph * scale))))
    scale_y = th / float(ph)

    img = Image.new("RGBA", (tw, th), (255, 255, 255, 255))
    bg = page.get("background", {})
    c_a = parse_hex(bg.get("colorA"), (248, 250, 252))
    c_b = parse_hex(bg.get("colorB"), c_a)
    mode = bg.get("mode", "solid")
    draw_gradient(img, c_a, c_b, mode=mode)

    overlay = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    for layer in page.get("layers", []):
        if layer.get("visible") is False:
            continue
        opacity = float(layer.get("opacity", 1.0))
        alpha = max(0, min(255, int(round(opacity * 255))))
        lx = float(layer.get("x", 0)) * scale
        ly = float(layer.get("y", 0)) * scale_y
        lw = max(2.0, float(layer.get("w", 100)) * scale)
        lh = max(2.0, float(layer.get("h", 40)) * scale_y)
        kind = layer.get("kind")

        if kind == "shape":
            fill_rgb = parse_hex(layer.get("fill"), (37, 99, 235))
            fill_rgba = (*fill_rgb, alpha)
            shape_type = layer.get("shapeType", "rect")
            if shape_type == "circle":
                draw.ellipse([lx, ly, lx + lw, ly + lh], fill=fill_rgba)
            elif shape_type in ("line", "dashed-line"):
                sw = max(1, int(round(float(layer.get("strokeWidth", 4)) * scale)))
                stroke_rgb = parse_hex(layer.get("stroke") or layer.get("fill"), fill_rgb)
                draw.line([(lx, ly + lh / 2), (lx + lw, ly + lh / 2)], fill=(*stroke_rgb, alpha), width=sw)
            else:
                rad = min(lw / 2, lh / 2, float(layer.get("radius", 0)) * scale)
                draw.rounded_rectangle([lx, ly, lx + lw, ly + lh], radius=rad, fill=fill_rgba)
        elif kind == "text":
            txt = str(layer.get("text", "")).strip()
            if not txt:
                continue
            fs = max(8, int(round(float(layer.get("fontSize", 32)) * scale)))
            bold = int(layer.get("fontWeight", 600)) >= 600
            font = load_font(fs, bold=bold)
            if layer.get("textBgEnabled"):
                bg_rgb = parse_hex(layer.get("textBgColor"), (15, 23, 42))
                rad = min(lh / 2, float(layer.get("textBgRadius", 8)) * scale)
                draw.rounded_rectangle([lx, ly, lx + lw, ly + lh], radius=rad, fill=(*bg_rgb, alpha))
            ink_rgb = parse_hex(layer.get("color"), (15, 23, 42))
            lines = wrap_text(draw, txt, font, max(20, lw - 4))
            line_h = fs * float(layer.get("lineHeight", 1.18))
            align = layer.get("textAlign", "left")
            cur_y = ly + 2
            for line in lines:
                bbox = draw.textbbox((0, 0), line, font=font)
                line_w = bbox[2] - bbox[0]
                if align == "center":
                    tx = lx + max(0.0, (lw - line_w) / 2.0)
                elif align == "right":
                    tx = lx + max(0.0, lw - line_w)
                else:
                    tx = lx
                draw.text((tx, cur_y), line, fill=(*ink_rgb, alpha), font=font)
                cur_y += line_h

    composed = Image.alpha_composite(img, overlay).convert("RGB")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    composed.save(out_path, "WEBP", quality=82, method=4)


def main():
    if len(sys.argv) < 3:
        print("Usage: render-thumbs.py <templates_dir> <thumbs_dir> [--width 480]")
        sys.exit(1)
    templates_dir = Path(sys.argv[1])
    thumbs_dir = Path(sys.argv[2])
    width = 480
    if "--width" in sys.argv:
        idx = sys.argv.index("--width")
        if idx + 1 < len(sys.argv):
            width = max(400, min(600, int(sys.argv[idx + 1])))

    files = sorted(templates_dir.glob("*.json"))
    count = 0
    for f in files:
        out = thumbs_dir / f"{f.stem}.webp"
        try:
            render_template_webp(f, out, target_w=width)
            count += 1
        except Exception as exc:
            print(f"[warn] failed thumb for {f.name}: {exc}", file=sys.stderr)
    print(f"Rendered {count} WebP thumbnails ({width}px wide) into {thumbs_dir}")


if __name__ == "__main__":
    main()
