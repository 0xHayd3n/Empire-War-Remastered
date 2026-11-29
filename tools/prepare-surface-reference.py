#!/usr/bin/env python3
"""prepare-surface-reference - offline 192px silhouette prep for roster art.

Finishes already-downloaded, licensed
PNG/JPEG/WebP art into a 192x192 RGBA tile for the tactical rosters, using a
curator-specified crop and an optional human-prepared grayscale alpha mask.

The finishing rules mirror the shared browser code in
``public/js/game/surface-portrait-bust.js`` exactly:

``featherCuts``   only ink that reaches the *source crop* boundary is feathered,
                  by walking inward from painted boundary pixels (band =
                  round(min(w, h) * 0.085), smoothstep), never a tile-wide
                  gradient. Boundary ink starts at alpha 0. This runs BEFORE
                  letterboxing so the decision is made in source pixels.
``fadeRows``      a person's bust dissolves over the lower 22% (smoothstep,
                  alpha only) so the waist does not end on a hard plinth. Only
                  ``--kind person``; vehicles and buildings keep every
                  extremity and a solid hem.

No automatic matting: the silhouette must already exist, as source alpha or as
a supplied mask. A flattened photo, an opaque rectangle or an empty mask is
rejected rather than guessed at.

Usage:
  python tools/prepare-surface-reference.py \
    --source art/human.png [--mask art/human-alpha.png] \
    --crop 120 40 260 420 --kind person --out build/human-192.png \
    [--raw-out build/human-192-unfaded.png] [--meta build/human-192.json]

Exit codes: 0 prepared, 2 rejected input (message on stderr).
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

CANVAS = 192          # output tile, square
GUTTER = 2            # empty air around the silhouette, like fittedStill()
HEM_FROM = 0.22       # fadeRows default: lower 22% of the framed bust
ALPHA_FLOOR = 3       # clear stray near-zero alpha so feathering is not seeded by haze
MAX_DECODED_PX = 48_000_000   # source + mask, checked from the header before load()
WORK_MAX_SIDE = 1400          # finishing resolution cap (feather band is proportional)
WORK_MAX_PX = 1_400_000
MIN_CROP_SIDE = 4
MIN_INK_FRACTION = 0.005      # below this the mask is "nearly blank"
MAX_OPAQUE_FRACTION = 0.985   # above this it is an opaque rectangle, not a silhouette
KINDS = ("person", "unit", "building")
PERSON = "person"
FEATHER_BAND = 0.085          # featherCuts band, fraction of min(w, h)
TOOL_VERSION = 1


class PrepError(Exception):
    """Rejected input: the caller must fix the crop, mask or source art."""


# ---------------------------------------------------------------- small maths

def round_half(v: float) -> int:
    """JS Math.round (half up), so both implementations agree on a row index."""
    return int(math.floor(v + 0.5))


def smoothstep(t: float) -> float:
    t = 0.0 if t < 0 else 1.0 if t > 1 else t
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------- decoding

def open_limited(path: Path, label: str, budget: list[int]) -> Image.Image:
    """Open and decode one file, refusing an oversized decode before load()."""
    try:
        im = Image.open(path)
    except FileNotFoundError:
        raise PrepError(f"{label} not found: {path}")
    except Exception as exc:  # noqa: BLE001 - Pillow raises many types
        raise PrepError(f"cannot read {label} {path}: {exc}")
    w, h = im.size
    if w < 1 or h < 1:
        raise PrepError(f"{label} has no pixels: {path}")
    if w * h > MAX_DECODED_PX:
        raise PrepError(
            f"{label} is {w}x{h} ({w * h} px); the decode limit is {MAX_DECODED_PX} px"
        )
    budget[0] -= w * h
    if budget[0] < 0:
        raise PrepError(
            f"{label} plus source exceed the {MAX_DECODED_PX} px decode budget"
        )
    try:
        im.load()
    except Exception as exc:  # noqa: BLE001
        raise PrepError(f"cannot decode {label} {path}: {exc}")
    return im


def has_alpha(im: Image.Image) -> bool:
    return "A" in im.getbands() or "transparency" in im.info


def grayscale_alpha(mask: Image.Image) -> Image.Image:
    """A prepared mask is a grayscale field; if it is RGBA, honour its own alpha too."""
    luma = mask.convert("L")
    if has_alpha(mask):
        luma = ImageChops.multiply(luma, mask.convert("RGBA").getchannel("A"))
    return luma


def resize_rgba(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Uniform resize without colour fringing: premultiply, resize, divide back."""
    if im.size == size:
        return im
    r, g, b, a = im.split()
    a2 = a.resize(size, Image.LANCZOS)
    alpha = a2.tobytes()
    channels = []
    for chan in (r, g, b):
        pm = ImageChops.multiply(chan, a).resize(size, Image.LANCZOS).tobytes()
        out = bytearray(len(alpha))
        for i, ai in enumerate(alpha):
            if ai:
                v = (pm[i] * 255 + ai // 2) // ai
                out[i] = 255 if v > 255 else v
        channels.append(Image.frombytes("L", size, bytes(out)))
    return Image.merge("RGBA", (*channels, a2))


# ---------------------------------------------------- featherCuts / fadeRows

def feather_cuts(alpha: bytearray, w: int, h: int, bottom: bool) -> tuple[bool, int]:
    """Port of surface-portrait-bust.js featherCuts, on a mode-L alpha buffer."""
    band = max(2, round_half(min(w, h) * FEATHER_BAND))
    seen = bytearray(w * h)
    queue: list[int] = []

    def visit(i: int) -> None:
        if not alpha[i] or seen[i]:
            return
        seen[i] = 1
        queue.append(i)

    for x in range(w):
        visit(x)
        if bottom:
            visit((h - 1) * w + x)
    for y in range(h):
        visit(y * w)
        visit(y * w + w - 1)
    if not queue:
        return False, band

    head = 0
    for depth in range(band):
        end = len(queue)
        if head >= end:
            break
        keep = smoothstep(depth / band)
        last = depth + 1 == band
        while head < end:
            i = queue[head]
            head += 1
            alpha[i] = round_half(alpha[i] * keep)
            if last:
                continue
            x, y = i % w, i // w
            for j in range(max(0, y - 1), min(h - 1, y + 1) + 1):
                row = j * w
                for k in range(max(0, x - 1), min(w - 1, x + 1) + 1):
                    visit(row + k)
    return True, band


def hem_lower_rows(im: Image.Image, top: int, height: int, ratio: float = HEM_FROM) -> Image.Image:
    """Port of fadeRows, anchored to the *placed content* of the tile."""
    if height < 2:
        return im
    w, h = im.size
    px = bytearray(im.getchannel("A").tobytes())
    start = top + max(0, min(height - 1, round_half(height * (1 - ratio))))
    span = max(1, top + height - start)
    for y in range(max(0, start), min(h, top + height)):
        t = (y - start + 1) / span
        keep = 1 - t * t * (3 - 2 * t)
        base = y * w
        for x in range(w):
            i = base + x
            if px[i]:
                px[i] = round_half(px[i] * keep)
    im.putalpha(Image.frombytes("L", (w, h), bytes(px)))
    return im


# ------------------------------------------------------------------ the stage

def prepare(args: argparse.Namespace) -> dict:
    CANVAS = getattr(args, 'size', 192)
    GUTTER = max(2, round(CANVAS / 96))
    out_path = Path(args.out)
    if out_path.suffix.lower() != ".png":
        raise PrepError("--out must be a .png path: the tile needs an alpha channel")
    raw_path = Path(args.raw_out) if args.raw_out else None
    if raw_path is not None and raw_path.suffix.lower() != ".png":
        raise PrepError("--raw-out must be a .png path")
    meta_path = Path(args.meta) if args.meta else out_path.with_suffix(".json")

    source_path = Path(args.source)
    budget = [MAX_DECODED_PX]
    src = open_limited(source_path, "source", budget)
    mask = None
    if args.mask:
        mask = open_limited(Path(args.mask), "mask", budget)
        if mask.size != src.size:
            raise PrepError(
                f"mask is {mask.size[0]}x{mask.size[1]} but source is "
                f"{src.size[0]}x{src.size[1]}; they must match"
            )

    # --crop X Y W H, in source pixels. Validate before touching any pixels.
    try:
        cx, cy, cw, ch = (int(v) for v in args.crop)
    except (TypeError, ValueError):
        raise PrepError("--crop needs four integers: X Y W H")
    sw, sh = src.size
    if cw < MIN_CROP_SIDE or ch < MIN_CROP_SIDE:
        raise PrepError(f"--crop is {cw}x{ch}; the minimum side is {MIN_CROP_SIDE} px")
    if cx < 0 or cy < 0 or cx + cw > sw or cy + ch > sh:
        raise PrepError(
            f"--crop {cx},{cy},{cw},{ch} leaves the {sw}x{sh} source"
        )
    if args.kind not in KINDS:
        raise PrepError(f"--kind must be one of {', '.join(KINDS)}")

    # Silhouette: supplied mask, source alpha, or both. Never inferred.
    src_alpha = src.convert("RGBA").getchannel("A") if has_alpha(src) else None
    if mask is not None:
        alpha_full = grayscale_alpha(mask)
        if src_alpha is not None:
            alpha_full = ImageChops.multiply(alpha_full, src_alpha)
    elif src_alpha is not None:
        alpha_full = src_alpha
    else:
        raise PrepError(
            "source has no alpha channel and no --mask was given; "
            "art is not matted automatically"
        )

    box = (cx, cy, cx + cw, cy + ch)
    rgb = src.crop(box).convert("RGB")
    alpha_crop = alpha_full.crop(box)

    # Clear stray haze so feathering is not seeded by compression noise.
    alpha_crop = alpha_crop.point(lambda v: 0 if v <= ALPHA_FLOOR else v)
    hist = alpha_crop.histogram()
    ink = sum(hist[1:])
    opaque = sum(hist[250:])
    area = cw * ch
    ink_fraction = ink / area
    opaque_fraction = opaque / area
    if ink == 0:
        raise PrepError("the crop has no silhouette: the mask is empty here")
    if ink_fraction < MIN_INK_FRACTION:
        raise PrepError(
            f"the mask is nearly blank in this crop ({ink_fraction * 100:.2f}% ink, "
            f"minimum {MIN_INK_FRACTION * 100:.1f}%)"
        )
    if opaque_fraction > MAX_OPAQUE_FRACTION:
        raise PrepError(
            f"the crop is an opaque rectangle ({opaque_fraction * 100:.1f}% at full alpha); "
            "a real silhouette needs transparency in the source or a prepared mask"
        )

    content = rgb.copy()
    content.putalpha(alpha_crop)

    # Finish at a bounded resolution; the feather band is proportional to the
    # silhouette, so a uniform downscale keeps the same visual result.
    work_w, work_h = content.size
    work_scale = min(1.0, WORK_MAX_SIDE / max(work_w, work_h), math.sqrt(WORK_MAX_PX / (work_w * work_h)))
    if work_scale < 1.0:
        content = resize_rgba(
            content,
            (max(1, round_half(work_w * work_scale)), max(1, round_half(work_h * work_scale))),
        )
    ww, wh = content.size

    # Record which source-crop edges carry ink BEFORE feathering clears them.
    feather_bottom = args.kind != PERSON
    alpha = bytearray(content.getchannel("A").tobytes())
    edges = []
    for name, hit in (
        ("top", any(alpha[x] for x in range(ww))),
        ("bottom", feather_bottom and any(alpha[(wh - 1) * ww + x] for x in range(ww))),
        ("left", any(alpha[y * ww] for y in range(wh))),
        ("right", any(alpha[y * ww + ww - 1] for y in range(wh))),
    ):
        if hit:
            edges.append(name)

    # Feather only ink that reaches the source crop boundary, before letterbox.
    feathered, band = feather_cuts(alpha, ww, wh, feather_bottom)
    content.putalpha(Image.frombytes("L", (ww, wh), bytes(alpha)))

    # Letterbox: uniform contain fit, never stretched.
    bbox = None
    if args.kind == PERSON:
        fit_mode, src_w, src_h, off_x, off_y = "frame", ww, wh, 0, 0
    else:
        fit_mode = "ink"
        bbox = Image.frombytes("L", (ww, wh), bytes(alpha)).getbbox()
        if bbox is None:
            raise PrepError("feathering removed the whole silhouette; the crop is too tight")
        off_x, off_y = bbox[0], bbox[1]
        src_w, src_h = bbox[2] - bbox[0], bbox[3] - bbox[1]

    avail = CANVAS - 2 * GUTTER
    scale = min(avail / src_w, avail / src_h)
    pw = max(1, min(avail, round_half(src_w * scale)))
    ph = max(1, min(avail, round_half(src_h * scale)))
    placed = resize_rgba(content.crop((off_x, off_y, off_x + src_w, off_y + src_h)), (pw, ph))
    px0 = (CANVAS - pw) // 2
    py0 = (CANVAS - ph) // 2
    tile = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    tile.paste(placed, (px0, py0), placed)

    if raw_path is not None:
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        tile.save(raw_path, "PNG", optimize=True)

    hem_applied = args.kind == PERSON and ph >= 2
    if hem_applied:
        hem_lower_rows(tile, py0, ph)

    # Zero alpha at the true tile perimeter, whatever the resize touched.
    a = tile.getchannel("A")
    ImageDraw.Draw(a).rectangle((0, 0, CANVAS - 1, CANVAS - 1), outline=0)
    tile.putalpha(a)

    final_alpha = tile.getchannel("A")
    final_hist = final_alpha.histogram()
    perimeter = 0
    for x in range(CANVAS):
        for y in (0, CANVAS - 1):
            perimeter = max(perimeter, final_alpha.getpixel((x, y)))
    for y in range(CANVAS):
        for x in (0, CANVAS - 1):
            perimeter = max(perimeter, final_alpha.getpixel((x, y)))
    if perimeter != 0:
        raise PrepError(f"internal: tile perimeter alpha is {perimeter}, expected 0")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tile.save(out_path, "PNG", optimize=True)

    meta = {
        "tool": "prepare-surface-reference",
        "version": TOOL_VERSION,
        "source": str(source_path),
        "sourceSize": [sw, sh],
        "sourceMode": src.mode,
        "mask": str(args.mask) if args.mask else None,
        "kind": args.kind,
        "crop": {"x": cx, "y": cy, "w": cw, "h": ch},
        "alphaFloor": ALPHA_FLOOR,
        "ink": {
            "coveragePct": round(ink_fraction * 100, 2),
            "opaquePct": round(opaque_fraction * 100, 2),
        },
        "work": {"size": [ww, wh], "scale": round(work_scale, 6)},
        "fit": fit_mode,
        "fitSource": {"x": off_x, "y": off_y, "w": src_w, "h": src_h},
        "canvas": [CANVAS, CANVAS],
        "scale": round(scale, 6),
        "letterbox": {
            "x": px0,
            "y": py0,
            "w": pw,
            "h": ph,
            "padLeft": px0,
            "padRight": CANVAS - pw - px0,
            "padTop": py0,
            "padBottom": CANVAS - ph - py0,
        },
        "feather": {"applied": feathered, "band": band, "edges": edges},
        "hem": {"applied": hem_applied, "from": HEM_FROM} if hem_applied else {"applied": False},
        "perimeterMaxAlpha": perimeter,
        "finalInkCoveragePct": round(sum(final_hist[1:]) / (CANVAS * CANVAS) * 100, 2),
        "out": str(out_path),
        "rawOut": str(raw_path) if raw_path else None,
    }
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    meta["meta"] = str(meta_path)
    return meta


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="prepare-surface-reference.py",
        description="Finish licensed art into a 192x192 transparent roster tile.",
    )
    ap.add_argument("--source", required=True, help="PNG/JPEG/WebP art already downloaded")
    ap.add_argument("--mask", help="optional grayscale alpha mask, same dimensions as source")
    ap.add_argument("--crop", required=True, nargs=4, metavar=("X", "Y", "W", "H"),
                    help="curator crop in source pixels (head-to-waist for people)")
    ap.add_argument("--kind", required=True, choices=KINDS,
                    help="person gets the 22%% lower hem; unit and building keep everything")
    ap.add_argument('--size', type=int, choices=(192,384,512,768), default=192, help='output resolution; 768 for high-detail character art')
    ap.add_argument("--out", required=True, help="transparent RGBA PNG to write")
    ap.add_argument("--raw-out", dest="raw_out", help="optional tile before the hem fade")
    ap.add_argument("--meta", help="optional metadata JSON path (default: --out with .json)")
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        meta = prepare(args)
    except PrepError as exc:
        print(f"prepare-surface-reference: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(meta, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
