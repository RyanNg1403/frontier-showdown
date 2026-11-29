#!/usr/bin/env python3
"""2D stage of the 3D-to-pixel pipeline: supersampled toon renders -> one fighter atlas.

    python3 tools/sprites3d/post/process.py --config tools/sprites3d/fighters/sam.json \
        --build tools/sprites3d/build/sam/render --out assets/fighters/sam [--preview-dir DIR] [--sheet PNG]

Per frame:
  1. Mode downscale (supersample -> 1x): every output pixel takes the most common part id and, inside that
     part, the most common toon colour of its block. No blending, so the palette stays the material bands.
  2. The likeness is inked into the body's own head. It is flattened to a few flat colours, the
     same language as the toon body, and the skin is the neck's colour, so the jaw, the neck and
     the collar are one surface. Nothing is pasted on, and the head stays the body's size. A cap
     or tall hair that belongs to the person stays attached to the crown. Walk, run, and a jab
     share one face.
  3. One 1 px outline around the whole silhouette, then one shared palette. No seam is drawn
     between limbs.
Then the atlas: every animation in `build.json` (shared states and move-module animations), plus derived
entries (walk_back = walk_fwd reversed at 80% speed). Frames are trimmed to their pixels, de-duplicated and
shelf-packed into the smallest sheet (each rect carries its own feet `anchor`), with `strideSpeed` measured
from the planted foot and footstep events on contact frames of locomotion cycles. PNG plus lossless WebP.

Requires: numpy, pillow.
"""

import argparse
import json
import math
import os
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import generate
import headgrade
import headmeta

key_background = headmeta.key_background  # used by prep_head.py and heads/make_heads.py

HERE = os.path.dirname(os.path.abspath(__file__))
HEADS = os.path.join(HERE, "..", "heads")

# Mirrors outfit.PART_IDS (id: depth rank). Kept here so this script runs without Blender.
PART_RANK = {1: 5, 2: 5, 3: 4, 4: 4, 5: 8, 6: 1, 7: 8, 8: 1, 9: 3, 10: 6, 11: 2, 12: 6, 13: 2, 14: 4, 15: 8, 16: 1,
             17: 9, 18: 0}
HEAD_PARTS = (1, 2)
NECK_PARTS = (3,)
TORSO_PARTS = (4, 14)
FRONT_PARTS = tuple(k for k, r in PART_RANK.items() if r > 5)
CELL = 256
ANCHOR = (128, 244)
OUTLINE = np.array([24, 22, 30], dtype=np.uint8)


# ------------------------------------------------------------------------------------------- loading

def load_pair(anim_dir, i):
    beauty = np.asarray(Image.open(os.path.join(anim_dir, f"beauty_{i:04d}.png")).convert("RGBA"))
    ids = np.asarray(Image.open(os.path.join(anim_dir, f"id_{i:04d}.png")).convert("RGBA"))
    pid = np.rint(ids[..., 0].astype(np.float32) / 255.0 * 32.0).astype(np.int32)
    pid[ids[..., 3] < 128] = 0
    return beauty, pid


def downscale(beauty, pid, ss, min_cover):
    h = beauty.shape[0] // ss
    v = pid.reshape(h, ss, h, ss)
    counts = np.stack([(v == c).sum(axis=(1, 3)) for c in range(33)], axis=0)
    opaque_count = ss * ss - counts[0]
    counts[0] = -1
    ids = np.where(opaque_count >= min_cover, counts.argmax(axis=0), 0)

    rgb = beauty[..., :3].astype(np.int32)
    key = np.where(pid > 0, (rgb[..., 0] << 16) | (rgb[..., 1] << 8) | rgb[..., 2], -1)
    blocks_key = key.reshape(h, ss, h, ss).transpose(0, 2, 1, 3).reshape(h, h, ss * ss)
    blocks_pid = pid.reshape(h, ss, h, ss).transpose(0, 2, 1, 3).reshape(h, h, ss * ss)
    out = np.zeros((h, h, 4), dtype=np.uint8)
    ys, xs = np.nonzero(ids)
    for y, x in zip(ys, xs):
        vals, cnt = np.unique(blocks_key[y, x][blocks_pid[y, x] == ids[y, x]], return_counts=True)
        c = int(vals[cnt.argmax()])
        out[y, x] = ((c >> 16) & 255, (c >> 8) & 255, c & 255, 255)
    return out, ids


# ---------------------------------------------------------------------------------------------- heads

def quantize_rgba(img, colors):
    arr = np.asarray(img)
    alpha = arr[..., 3] > 127
    q = img.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return np.dstack([np.asarray(q.convert("RGB")), np.where(alpha, 255, 0).astype(np.uint8)])


def strip_cyan(rgba):
    """Replace the portrait's bright cyan rim with the neighbouring colour. Blue eyes stay: they are
    darker and not on the silhouette."""
    out = np.array(rgba, copy=True)
    r, g, b = [out[..., i].astype(np.int16) for i in range(3)]
    alpha = out[..., 3] > 127
    bright = alpha & (b > 185) & (g > 165) & (r < 190) & (b > r + 15)
    edge = alpha.copy()
    for _ in range(6):
        er = edge.copy()
        er[1:] &= edge[:-1]
        er[:-1] &= edge[1:]
        er[:, 1:] &= edge[:, :-1]
        er[:, :-1] &= edge[:, 1:]
        edge = er
    # Cool rim on the silhouette, including the grey-blue left after the bright cyan is gone.
    # Eyes sit inside the head, so the band does not reach them.
    cool = (alpha & ~edge) & (b > r + 10) & (g > r + 4) & (b > 70) & (r < 130)
    kill = bright | cool
    src = out.copy()
    for _ in range(12):
        if not kill.any():
            break
        acc = np.zeros(out.shape[:2] + (3,), np.float32)
        weight = np.zeros(out.shape[:2], np.float32)
        good = (out[..., 3] > 127) & ~kill
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            ys = slice(max(0, dy), out.shape[0] + min(0, dy))
            xs = slice(max(0, dx), out.shape[1] + min(0, dx))
            y2 = slice(max(0, -dy), out.shape[0] + min(0, -dy))
            x2 = slice(max(0, -dx), out.shape[1] + min(0, -dx))
            m = good[ys, xs]
            acc[y2, x2][m] += src[ys, xs][m][:, :3]
            weight[y2, x2][m] += 1
        fill = (weight > 0) & kill
        out[fill, :3] = (acc[fill] / weight[fill, None]).astype(np.uint8)
        src = out
        kill[fill] = False
    return out


def compress_front(rgba, keep=0.72):
    """Squeeze the portrait toward its front (the right edge, the nose) so it turns with the body.

    The right edge stays put, which is what the head placement lines up with the body's face."""
    alpha = rgba[..., 3] > 127
    if not alpha.any() or keep >= 0.99:
        return rgba
    ys, xs = np.nonzero(alpha)
    top, bot, left, right = int(ys.min()), int(ys.max()), int(xs.min()), int(xs.max())
    crop = rgba[top:bot + 1, left:right + 1]
    width = max(2, int(round((right - left + 1) * keep)))
    small = np.asarray(Image.fromarray(crop).resize((width, crop.shape[0]), Image.BOX))
    out = np.zeros_like(rgba)
    x0 = right - width + 1
    out[top:top + small.shape[0], x0:x0 + width] = small
    return out


def quantize_opaque(img, colors):
    """Median-cut the opaque pixels only. Filling the clear margin stops black from taking the palette."""
    arr = np.asarray(img)
    alpha = arr[..., 3] > 127
    if not alpha.any():
        return arr
    rgb = arr[..., :3].copy()
    rgb[~alpha] = np.median(arr[alpha][:, :3], axis=0).astype(np.uint8)
    q = Image.fromarray(rgb).quantize(colors=max(2, colors), method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    out = np.zeros_like(arr)
    out[..., :3] = np.asarray(q.convert("RGB"))
    out[..., 3] = np.where(alpha, 255, 0).astype(np.uint8)
    return out


def quantize_regions(img, region, n_region, n_total, region_palette=None):
    """Quantize `region` (e.g. the hair) and the rest separately, so they never share palette entries. With
    `region_palette` the region snaps to those fixed colours instead."""
    arr = np.asarray(img).copy()
    alpha = arr[..., 3] > 127
    out = np.zeros_like(arr)
    for mask, n in ((region & alpha, n_region), (~region & alpha, max(2, n_total - n_region))):
        if not mask.any():
            continue
        if n == n_region and region_palette is not None:
            px = arr[mask][:, :3].astype(np.int32)
            d = ((px[:, None, :] - region_palette[None, :, :]) ** 2).sum(-1)
            out[mask, :3] = region_palette[d.argmin(1)].astype(np.uint8)
            continue
        part = arr.copy()
        part[~mask, :3] = np.median(arr[mask][:, :3], axis=0).astype(np.uint8)
        part[..., 3] = 255
        q = quantize_rgba(Image.fromarray(part), n)
        out[mask] = q[mask]
    out[..., 3] = np.where(alpha, 255, 0)
    return out


class HeadView:
    """One 2D head image, cut below the jaw and scaled to 1/`heads_tall` of the fighter's height."""

    def __init__(self, path, cfg, view_cfg):
        view_cfg = {**headmeta.sidecar(path), **view_cfg}
        src = np.asarray(Image.open(path).convert("RGBA")).copy()
        if view_cfg.get("flip"):
            src = src[:, ::-1].copy()
        # The body is turned toward the camera, the same way this portrait faces. Strip the cyan
        # rim. Do not squash the painting; that blur is what made the face unreadable.
        src = strip_cyan(src)
        turn = (cfg.get("head") or {}).get("turn", 1.0)
        if turn < 0.99:
            src = compress_front(src, view_cfg.get("turn", turn))
        m = headmeta.measure(src, view_cfg)
        self.metrics = m
        # Pixels below the cut go; the band just above it is the "neck zone" where the 3D body wins.
        rows = np.arange(src.shape[0])[:, None]
        src[rows[:, 0] > m["neck_cut"], :, 3] = 0
        blend = max(2, int(0.06 * (m["chin"] - m["crown"])))
        zone = ((rows >= m["neck_cut"] - blend) & (src[..., 3:4][..., 0] > 127)).astype(np.uint8) * 255
        hcfg = cfg.get("head") or {}
        hair = np.zeros(src.shape[:2], bool)
        if hcfg.get("grade"):
            src, hair = headgrade.grade(src, m, hcfg["grade"])
        self.src = Image.fromarray(src)
        self.zone = Image.fromarray(zone[..., 0] if zone.ndim == 3 else zone)
        self.hair = Image.fromarray(hair.astype(np.uint8) * 255)
        self.hair_colors = hcfg.get("grade", {}).get("colors", 6) if hair.any() else 0
        self.hair_palette = headgrade.ramp(hcfg["grade"]) if hair.any() else None
        target = cfg["height_px"] / hcfg.get("heads_tall", 7.2) * view_cfg.get("scale", hcfg.get("scale", 1.0))
        self.scale = target / max(1, m["chin"] - m["crown"])
        self.colors = hcfg.get("colors", 18)
        self.tilt_step = hcfg.get("tilt_step", 4)
        self.pivot = None  # in source pixels, set by calibrate()
        self.cache = {}

    def scaled_unrotated(self):
        w, h = max(1, round(self.src.width * self.scale)), max(1, round(self.src.height * self.scale))
        return self.src.resize((w, h), Image.LANCZOS)

    def calibrate(self, top3d, front3d, base, bias=(0, 0)):
        """Crown on the 3D crown, face front on the 3D face front, for an upright reference frame."""
        img = np.asarray(self.scaled_unrotated())
        alpha = img[..., 3] > 127
        chin = int(self.metrics["chin"] * self.scale)
        ys, xs = np.nonzero(alpha[:max(1, chin)])
        ox = front3d - xs.max() + bias[0]
        oy = top3d - ys.min() + bias[1]
        self.pivot = ((base[0] - ox) / self.scale, (base[1] - oy) / self.scale)

    def get(self, tilt):
        """(rgba, zone, pivot) at this tilt; the pivot is the head bone base in sprite pixels."""
        t = int(round(tilt / self.tilt_step) * self.tilt_step)
        if t not in self.cache:
            px, py = self.pivot
            w, h = self.src.size
            r = int(math.ceil(max(math.hypot(px - x, py - y) for x in (0, w) for y in (0, h)))) + 2
            canvas = Image.new("RGBA", (2 * r, 2 * r), (0, 0, 0, 0))
            zone = Image.new("L", (2 * r, 2 * r), 0)
            hair = Image.new("L", (2 * r, 2 * r), 0)
            off = (int(round(r - px)), int(round(r - py)))
            canvas.paste(self.src, off)
            zone.paste(self.zone, off)
            hair.paste(self.hair, off)
            # Nearest rotation keeps the painting's edges. The downscale is an area average, then a
            # hard snap, so the face stays a drawing instead of a blur. Quantizing the transparent
            # margin would spend the palette on black and eat the eyes.
            if t:
                canvas = canvas.rotate(-t, resample=Image.NEAREST, center=(r, r))
                zone = zone.rotate(-t, resample=Image.NEAREST, center=(r, r))
                hair = hair.rotate(-t, resample=Image.NEAREST, center=(r, r))
            size = max(1, round(2 * r * self.scale))
            # Nearest keeps the eyes and the hairline. An area average turns them into a blur.
            small = canvas.resize((size, size), Image.NEAREST)
            face_colors = max(int(self.colors), 36)
            hm = np.asarray(hair.resize((size, size), Image.NEAREST)) > 127
            if self.hair_colors and hm.any():
                rgba = quantize_regions(small, hm, self.hair_colors, face_colors, self.hair_palette)
            else:
                rgba = quantize_opaque(small, face_colors)
            rgba[..., 3] = np.where(rgba[..., 3] > 127, 255, 0).astype(np.uint8)
            z = np.asarray(zone.resize((size, size), Image.NEAREST)) > 0
            self.cache[t] = (rgba, z, (size / 2.0, size / 2.0))
        return self.cache[t]


def load_heads(cfg):
    return {view: HeadView(path, cfg, rows) for view, (path, rows) in headmeta.views_from_config(HEADS, cfg).items()}


class HeadSprite:
    """Unrotated game-size head from a config `head` block (`image` plus source rows), for heads/make_heads.py."""

    def __init__(self, cfg, height_px):
        head = cfg["head"]
        path = os.path.join(os.path.dirname(os.path.abspath(HEADS)), head["image"])
        self.view = HeadView(path, {"height_px": height_px, "head": head}, head)

    def get(self, tilt=0):
        return quantize_rgba(self.view.scaled_unrotated(), self.view.colors)


# Head view per animation when the animation itself asks for the default view. First match wins.
HEAD_RULES = [
    (("walk_back", "dash_fwd", "dash_back", "dash"), "profile"),
    (("hit_high", "hit_low", "hit", "knockdown", "ko", "dazed", "thrown"), "hurt"),
    (("special", "super", "victory", "intro", "finisher"), "shout"),
]


def head_for(name, requested, cfg):
    """An animation's explicit non-default view wins; then the config's `head.by_anim`; then HEAD_RULES."""
    by_anim = (cfg.get("head") or {}).get("by_anim", {})
    if name in by_anim:
        return by_anim[name]
    if requested and requested != "threequarter":
        return requested
    for prefixes, view in HEAD_RULES:
        if any(name == p or name.startswith(p + "_") or (p in ("special", "super") and name.startswith(p))
               for p in prefixes):
            return view
    return "threequarter"


def head_tilt(fr, rest):
    def ang(h):
        return math.degrees(math.atan2(h["tip"][0] - h["base"][0], h["base"][1] - h["tip"][1]))
    return ang(fr) - (ang(rest) if rest else 0.0)


def composite_head(img, ids, view, fr, rest):
    rgba, zone, pivot = view.get(head_tilt(fr["head"], rest))
    img = img.copy()
    hm = np.isin(ids, HEAD_PARTS)
    img[hm] = 0
    ids = np.where(hm, 0, ids)
    ox = int(round(fr["head"]["base"][0] - pivot[0]))
    oy = int(round(fr["head"]["base"][1] - pivot[1]))
    h, w = rgba.shape[:2]
    y0, x0, y1, x1 = max(0, oy), max(0, ox), min(CELL, oy + h), min(CELL, ox + w)
    if y1 <= y0 or x1 <= x0:
        return img, ids
    layer = np.zeros((CELL, CELL, 4), np.uint8)
    zl = np.zeros((CELL, CELL), bool)
    layer[y0:y1, x0:x1] = rgba[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    zl[y0:y1, x0:x1] = zone[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    lm = layer[..., 3] > 0
    body_in_zone = zl & np.isin(ids, NECK_PARTS + TORSO_PARTS)
    paste = lm & ~np.isin(ids, FRONT_PARTS) & ~body_in_zone
    img[paste] = layer[paste]
    ids = np.where(paste, 1, ids)
    return img, ids


# --------------------------------------------------------------------------------------------- lines

def neighbours(a, fill):
    up = np.vstack([np.full((1,) + a.shape[1:], fill, a.dtype), a[:-1]])
    down = np.vstack([a[1:], np.full((1,) + a.shape[1:], fill, a.dtype)])
    left = np.hstack([np.full((a.shape[0], 1) + a.shape[2:], fill, a.dtype), a[:, :-1]])
    right = np.hstack([a[:, 1:], np.full((a.shape[0], 1) + a.shape[2:], fill, a.dtype)])
    return up, down, left, right


RANK_LUT = np.array([PART_RANK.get(i, 0) for i in range(33)])


def inner_lines(img, ids, strength=0.55):
    rank = RANK_LUT[ids]
    out = img.copy()
    mask = np.zeros(ids.shape, bool)
    for n_ids, n_rank in zip(neighbours(ids, 0), neighbours(rank, 0)):
        mask |= (ids > 0) & (n_ids > 0) & (n_rank >= rank + 2) & (n_ids != ids)
    out[mask, :3] = (out[mask, :3].astype(np.float32) * strength).astype(np.uint8)
    return out


def outer_outline(img):
    a = img[..., 3] > 0
    grow = np.zeros_like(a)
    for n in neighbours(a, False):
        grow |= n
    edge = grow & ~a
    out = img.copy()
    out[edge, :3] = OUTLINE
    out[edge, 3] = 255
    return out


def snap_palette(frames, max_colors, reserved=None, preserve=None):
    """One shared palette of at most `max_colors` colours (median cut over opaque body pixels, no dither).

    `reserved` colours (e.g. a graded hair ramp) are always kept as they are. `preserve` is a list of
    bool masks, one per frame: those pixels keep the likeness colours. Snapping the face onto the
    body palette is what turns a person into a flat skin blob."""
    reserved = np.zeros((0, 3), np.int32) if reserved is None else np.asarray(reserved, np.int32)
    max_colors -= len(reserved)
    if preserve is None:
        preserve = [None] * len(frames)
    parts = []
    for f, mask in zip(frames, preserve):
        m = f[..., 3] > 0
        if mask is not None:
            m = m & ~mask
        if m.any():
            parts.append(f[m][:, :3])
    opaque = np.concatenate(parts) if parts else np.zeros((1, 3), np.uint8)
    side = int(math.ceil(math.sqrt(len(opaque))))
    mosaic = np.zeros((side * side, 3), np.uint8)
    mosaic[:len(opaque)] = opaque
    mosaic[len(opaque):] = opaque[0]
    q = Image.fromarray(mosaic.reshape(side, side, 3)).quantize(
        colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    palette = np.array(q.getpalette()[:max_colors * 3], np.int32).reshape(-1, 3)[np.unique(np.asarray(q))]
    palette = np.concatenate([palette, reserved]) if len(reserved) else palette
    out = []
    for f, mask in zip(frames, preserve):
        g = f.copy()
        m = g[..., 3] > 0
        if mask is not None:
            m = m & ~mask
        if m.any() and len(palette):
            px = g[m][:, :3].astype(np.int32)
            d = ((px[:, None, :] - palette[None, :, :]) ** 2).sum(-1)
            g[m, :3] = palette[d.argmin(1)].astype(np.uint8)
        out.append(g)
    return out, palette


# --------------------------------------------------------------------------------------- measurement

def measure_stride(meta, contact_px=0.6):
    """strideSpeed in px/s from the planted foot's travel between consecutive frames (heel or ball, whichever
    is on the floor in both frames, so the heel-to-toe roll is not mistaken for travel)."""
    frames = meta["frames"]
    n = len(frames)
    samples = []
    for i in range(n):
        a, b = frames[i], frames[(i + 1) % n]
        for s in "lr":
            for k, key in ((0, "heel_z"), (1, "ball_z")):
                if a[s][key] < contact_px and b[s][key] < contact_px:
                    samples.append(b[s]["world_x"][k] - a[s]["world_x"][k])
    if not samples:
        return None, []
    return abs(float(np.median(samples))) * meta["fps"], samples


def footsteps(contacts):
    """Frames where a foot lands (contact goes false -> true, cyclically) as atlas events."""
    n = len(contacts)
    events = []
    for i in range(n):
        for s in "lr":
            if contacts[i].get(s) and not contacts[i - 1].get(s):
                events.append({"frame": i, "type": "footstep", "foot": s})
    return sorted(events, key=lambda e: e["frame"])


# ----------------------------------------------------------------------------------------- per frame

def process_frames(anim_dir, ss, min_cover):
    meta = json.load(open(os.path.join(anim_dir, "meta.json")))
    return [downscale(*load_pair(anim_dir, i), ss, min_cover) for i in range(len(meta["frames"]))], meta


def calibrate_heads(heads, raw, meta, cfg):
    img0, ids0 = raw[0]
    ys, xs = np.nonzero(np.isin(ids0, HEAD_PARTS))
    if len(ys) == 0:
        return False
    hcfg = cfg.get("head") or {}
    for name, view in heads.items():
        vcfg = hcfg.get("views", {}).get(name, {})
        bias = (vcfg.get("front_bias", hcfg.get("front_bias", 0)), vcfg.get("top_bias", hcfg.get("top_bias", 0)))
        view.calibrate(ys.min(), xs.max(), meta["frames"][0]["head"]["base"], bias)
    return True


def _hex(value, fallback):
    if not isinstance(value, str):
        return fallback
    s = value.strip().lstrip("#")
    if len(s) != 6:
        return fallback
    try:
        return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return fallback


def _median_color(img, mask, fallback):
    if not mask.any():
        return np.array(fallback, np.uint8)
    return np.median(img[mask][:, :3], axis=0).astype(np.uint8)


def _poster(rgba, n=5):
    """Flatten a likeness to a handful of flat colours, the same language as the toon body."""
    alpha = rgba[..., 3] > 127
    if not alpha.any():
        return rgba
    rgb = rgba[..., :3]
    flat = rgb.copy()
    q = Image.fromarray(rgb).quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(q.getpalette()[: n * 3], np.uint8).reshape(-1, 3)
    idx = np.asarray(q)
    flat[alpha] = pal[idx[alpha] % len(pal)]
    out = np.zeros_like(rgba)
    out[..., :3] = flat
    out[..., 3] = np.where(alpha, 255, 0)
    return out


def _likeness_marks(view):
    """Cap, glasses, beard, and whether the crown is hair, read from the likeness only."""
    src = np.asarray(view.src)
    alpha = src[..., 3] > 127
    rgb = src[..., :3].astype(np.int16)
    marks = {"cap": False, "glasses": False, "beard": False, "hair": True}
    if not alpha.any():
        return marks
    ys = np.nonzero(alpha.any(axis=1))[0]
    top, bot = int(ys.min()), int(ys.max())
    span = max(1, bot - top)
    sat = rgb.max(axis=-1) - rgb.min(axis=-1)
    light = alpha & (sat < 32) & (rgb.sum(axis=-1) > 520)
    cut = top + int(0.42 * span)
    upper = alpha[:cut]
    marks["cap"] = bool(light.sum() > 80 and upper.any() and light[:cut][upper].sum() > 0.28 * upper.sum())
    cheek_sl = slice(top + int(0.50 * span), top + int(0.66 * span))
    crown_sl = slice(top, top + max(2, int(0.12 * span)))
    cheek = alpha[cheek_sl]
    crown = alpha[crown_sl]
    if cheek.any() and crown.any():
        cheek_c = np.median(rgb[cheek_sl][cheek], axis=0)
        crown_c = np.median(rgb[crown_sl][crown], axis=0)
        # Warm skin on the crown is a shaved head. Dark or grey hair is not.
        warm_skin = bool(crown_c[0] > 150 and crown_c[0] > crown_c[1] + 8 and crown_c[0] > crown_c[2] + 18)
        marks["hair"] = bool((not warm_skin) or abs(float(crown_c.sum() - cheek_c.sum())) > 70
                             or np.abs(crown_c - cheek_c).sum() > 80)
    # A beard is only the chin being much darker than the cheek. Shading is not a beard.
    xs = np.nonzero(alpha.any(axis=0))[0]
    if len(xs) > 4 and cheek.any():
        cx0 = int(xs.min() + 0.32 * (xs.max() - xs.min()))
        cx1 = int(xs.max() - 0.32 * (xs.max() - xs.min()))
        low = alpha[top + int(0.82 * span):bot + 1, cx0:cx1]
        if low.any():
            pix = rgb[top + int(0.82 * span):bot + 1, cx0:cx1][low]
            cheek_l = rgb[cheek_sl][cheek].sum(axis=-1).mean()
            if pix[:, 0].mean() > pix[:, 2].mean() + 8 and cheek_l - pix.sum(axis=-1).mean() > 160:
                marks["beard"] = "beard"
    return marks


# Drawn faces. The portrait is not pasted on. eye/nose/mouth/jaw differ per person,
# so the face is not one stencil with a different hair colour.
_FACES = {
    "sam": {"hair": "high", "eye": "open", "eye_at": 0.56, "gap": 4, "nose": "narrow",
            "mouth": "closed", "jaw": "narrow", "stubble": "light", "iris": (64, 126, 176)},
    "dario": {"hair": "curls", "eye": "round", "eye_at": 0.40, "gap": 2, "nose": "broad",
              "mouth": "wide", "jaw": "full", "glasses": (22, 24, 32), "iris": (72, 46, 30)},
    "mark": {"hair": "short", "eye": "squint", "eye_at": 0.48, "gap": 3, "nose": "small",
             "mouth": "closed", "iris": (90, 62, 40)},
    "elon": {"hair": "receding", "eye": "narrow", "eye_at": 0.50, "gap": 3, "nose": "long",
             "mouth": "thin", "stubble": "light", "iris": (68, 46, 32)},
    "demis": {"hair": "bald", "eye": "round", "eye_at": 0.44, "gap": 2, "nose": "broad",
              "mouth": "small", "beard": "beard", "glasses": (32, 78, 176), "iris": (60, 40, 28)},
    "jensen": {"hair": "short", "eye": "narrow", "eye_at": 0.44, "gap": 3, "nose": "small",
               "mouth": "small", "iris": (32, 22, 18)},
    "ilya": {"hair": "short", "eye": "deep", "eye_at": 0.48, "gap": 3, "nose": "long",
             "mouth": "thin", "stubble": "light", "iris": (50, 34, 24)},
    "arthur": {"hair": "short", "eye": "open", "eye_at": 0.46, "gap": 3, "nose": "narrow",
               "mouth": "small", "iris": (74, 48, 32)},
    "andrej": {"hair": "short", "eye": "open", "eye_at": 0.50, "gap": 4, "nose": "narrow",
               "mouth": "thin", "iris": (44, 30, 22)},
    "yann": {"hair": "receding", "eye": "deep", "eye_at": 0.50, "gap": 2, "nose": "broad",
             "mouth": "thin", "glasses": (22, 24, 32), "iris": (64, 44, 30)},
    "liang": {"hair": "bangs", "eye": "narrow", "eye_at": 0.48, "gap": 3, "nose": "small",
              "mouth": "small", "glasses": (22, 24, 32), "iris": (28, 20, 16)},
    "mustafa": {"hair": "short", "eye": "round", "eye_at": 0.45, "gap": 2, "nose": "broad",
                "mouth": "closed", "beard": "beard", "iris": (36, 24, 16)},
    "geoffrey": {"hair": "receding", "eye": "deep", "eye_at": 0.52, "gap": 4, "nose": "long",
                 "mouth": "thin", "jaw": "hollow", "wrinkles": True, "iris": (150, 168, 186)},
    "noam": {"hair": "cap", "eye": "round", "eye_at": 0.50, "gap": 2, "nose": "broad",
             "mouth": "smile", "stubble": "light", "iris": (78, 48, 30)},
    "chris": {"hair": "short", "eye": "open", "eye_at": 0.47, "gap": 3, "nose": "narrow",
              "mouth": "closed", "iris": (70, 46, 30)},
    "feifei": {"hair": "long", "eye": "narrow", "eye_at": 0.44, "gap": 3, "nose": "small",
               "mouth": "small", "iris": (46, 30, 24)},
}


def _face_hints(cfg):
    """Which face to draw. The portrait stays off the body."""
    face = dict(_FACES.get(cfg.get("id"), {"hair": "short", "iris": (70, 44, 28)}))
    face.setdefault("iris", (70, 44, 28))
    face["id"] = cfg.get("id")
    image = ((cfg.get("head") or {}).get("views") or {}).get("threequarter", {}).get("image")
    views = (cfg.get("head") or {}).get("views") or {}
    tq = views.get("threequarter") or {}
    if image:
        # "heads/sam_tq.png" is relative to tools/sprites3d. HERE is tools/sprites3d/post.
        face["portrait"] = os.path.normpath(os.path.join(HERE, "..", image))
    if tq.get("neck_cut"):
        face["neck_cut"] = int(tq["neck_cut"])
    face["skin"] = _hex(cfg.get("skin"), (220, 176, 150))
    face["hair_rgb"] = _hex((cfg.get("hair") or {}).get("color") if isinstance(cfg.get("hair"), dict) else None, (70, 48, 32))
    outfit = cfg.get("outfit") or []
    def _kind(kind, fallback):
        for item in outfit:
            if item.get("kind") == kind:
                return _hex(item.get("color"), fallback)
        return fallback
    face["shirt"] = _kind("top", (58, 60, 70))
    face["pants"] = _kind("bottom", (36, 40, 56))
    face["shoes"] = _kind("shoes", (230, 230, 232))
    return face


def _shift(rgb, delta):
    return tuple(int(max(0, min(255, int(c) + delta))) for c in rgb)


def _hair_here(style, rel_y, rel_x):
    """Where this person's hair sits on the skull. rel_x is 0 on the far side, 1 toward the face."""
    edge = rel_x < 0.24 or rel_x > 0.76
    if style == "bald" or style == "cap":
        return False
    if style == "bangs":
        # A short fringe, well above the eyes. The face underneath is not a cap.
        return rel_y < 0.18
    if style == "receding":
        return rel_y < 0.08 or (edge and rel_y < 0.56)
    if style == "curls":
        return rel_y < 0.32 or ((rel_x < 0.30 or rel_x > 0.70) and rel_y < 0.54)
    if style == "long":
        return rel_y < 0.24 or ((rel_x < 0.18 or rel_x > 0.82) and rel_y < 0.74)
    if style == "high":
        # Short hair and a high forehead: the centre clears early, the sides stay.
        if rel_y < 0.10:
            return True
        return edge and rel_y < 0.34
    if rel_y < 0.22:
        return True
    return edge and rel_y < 0.42


def _trace_labels(src):
    """Classify a HUD portrait. The colours are thrown away; only the shapes are kept."""
    rgb = src[..., :3].astype(np.int16)
    alpha = src[..., 3] > 40
    if not alpha.any():
        return np.zeros(alpha.shape, np.uint8)
    h, w = alpha.shape
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    luma = r + g + b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    skin = alpha & (r > g + 8) & (r > b + 18) & (r > 110) & (luma > 240) & (luma < 640)
    band = np.zeros_like(alpha)
    band[int(h * 0.32):int(h * 0.64), int(w * 0.16):int(w * 0.84)] = True
    white = alpha & (sat < 36) & (luma > 520)
    blue = alpha & (b > r + 8) & (b >= g - 10) & (b > 70) & (luma > 90) & (luma < 520)
    dark = alpha & (luma < 105)
    upper = np.zeros_like(alpha)
    upper[:int(h * 0.58)] = True
    sides = np.zeros_like(alpha)
    sides[:, :int(w * 0.32)] = True
    sides[:, int(w * 0.68):] = True
    grey = alpha & (sat < 46) & (luma > 360) & ~skin & ~(white & band) & (upper | sides)
    brown = alpha & ~skin & (luma < 320) & (luma > 30)
    lab = np.zeros((h, w), np.uint8)
    lab[alpha] = 1
    lab[brown | grey | (dark & ~band)] = 2
    lab[skin] = 1
    # A long side of hair must not eat the face. The centre, under the hairline, stays skin.
    centre = np.zeros_like(alpha)
    centre[int(h * 0.30):int(h * 0.78), int(w * 0.34):int(w * 0.66)] = True
    lab[centre & skin] = 1
    lab[white & band] = 3
    lab[blue & band] = 4
    lab[dark & band] = 5
    low = np.zeros_like(alpha)
    low[int(h * 0.62):int(h * 0.82), int(w * 0.28):int(w * 0.72)] = True
    lip = alpha & low & (r > 145) & (r > g + 18) & (r > b + 22) & (luma < 420)
    lab[lip] = 6
    lab[~alpha] = 0
    return lab


def _close_mask(mask, radius):
    """Fill the gaps inside a streaky hair mass so a hairline is one shape."""
    out = mask.copy()
    ys, xs = np.nonzero(mask)
    h, w = mask.shape
    for y, x in zip(ys.tolist(), xs.tolist()):
        out[max(0, y - radius):min(h, y + radius + 1), max(0, x - radius):min(w, x + radius + 1)] = True
    return out


def _solid_hair(lab):
    """Hair is whatever connects to the crown. The face under the hairline stays skin."""
    h, w = lab.shape
    cand = _close_mask(lab == 2, 2)
    blocked = np.zeros((h, w), bool)
    blocked[int(h * 0.46):, int(w * 0.30):int(w * 0.70)] = True
    blocked[int(h * 0.70):, :] = True
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        col = np.nonzero(cand[:, x])[0]
        if len(col) == 0 or col[0] > h * 0.22:
            continue
        y = int(col[0])
        if blocked[y, x] or seen[y, x]:
            continue
        seen[y, x] = True
        q.append((y, x))
    while q:
        y, x = q.popleft()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if yy < 0 or xx < 0 or yy >= h or xx >= w or seen[yy, xx] or blocked[yy, xx] or not cand[yy, xx]:
                continue
            seen[yy, xx] = True
            q.append((yy, xx))
    return seen


def _eye_pair(lab, hair):
    """Two eye centres, as fractions of the portrait. Iris first, then the whites, then the pupils."""
    h, w = lab.shape

    def pair(mask):
        pts = np.argwhere(mask)
        if len(pts) < 10:
            return None
        left = pts[pts[:, 1] < w * 0.46]
        right = pts[pts[:, 1] > w * 0.54]
        if len(left) < 4 or len(right) < 4:
            return None
        ly, lx = float(left[:, 0].mean()) / h, float(left[:, 1].mean()) / w
        ry, rx = float(right[:, 0].mean()) / h, float(right[:, 1].mean()) / w
        if rx - lx < 0.16:
            return None
        return ((ly, lx), (ry, rx))

    found = pair(lab == 4) or pair(lab == 3)
    if found:
        return found
    window = np.zeros_like(lab, bool)
    window[int(h * 0.32):int(h * 0.64), int(w * 0.18):int(w * 0.82)] = True
    found = pair((lab == 5) & window & ~hair)
    if found:
        return found
    # The portrait still has two eyes. Keep them apart, on the open face.
    return ((0.50, 0.36), (0.50, 0.66))


def _trace_into_head(img, head, skin, hair, iris, portrait, style="short", glasses=None, stubble=False, beard=False):
    """Redraw the portrait's hairline, eye spacing, nose and jaw inside the skull.

    The portrait's colours are not copied. Each mark is repainted in the body's flat pixels,
    at the head's size, and only where the body's head already is."""
    src = np.asarray(portrait.convert("RGBA")) if not isinstance(portrait, np.ndarray) else portrait
    ys, xs = np.nonzero(src[..., 3] > 40)
    if len(ys) == 0 or not head.any():
        return
    src = src[int(ys.min()):int(ys.max()) + 1, int(xs.min()):int(xs.max()) + 1]
    lab = _trace_labels(src)
    drawn = np.nonzero(lab > 0)
    if len(drawn[0]) == 0:
        return
    lab = lab[int(drawn[0].min()):int(drawn[0].max()) + 1, int(drawn[1].min()):int(drawn[1].max()) + 1]
    ph, pw = lab.shape
    hair_mask = _solid_hair(lab)
    if style == "long":
        # Black hair on the crown and both sides. The centre of the face stays open.
        hair_mask[:int(ph * 0.30), :] = lab[:int(ph * 0.30), :] > 0
        hair_mask[:, :int(pw * 0.20)] = lab[:, :int(pw * 0.20)] > 0
        hair_mask[:, int(pw * 0.80):] = lab[:, int(pw * 0.80):] > 0
        hair_mask[int(ph * 0.32):int(ph * 0.78), int(pw * 0.28):int(pw * 0.72)] = False
    if style == "bangs":
        hair_mask[int(ph * 0.40):, int(pw * 0.24):int(pw * 0.76)] = False
    if style == "bald":
        hair_mask[:] = False
    eyes = _eye_pair(lab, hair_mask)
    lips = np.argwhere(lab == 6)
    if len(lips) > 12:
        mouth_y = float(np.median(lips[:, 0])) / ph
        mouth_x = float(np.median(lips[:, 1])) / pw
        mouth_w = float(lips[:, 1].max() - lips[:, 1].min()) / pw
    else:
        mouth_y, mouth_x, mouth_w = 0.74, 0.50, 0.18

    def span(frac):
        row = lab[min(ph - 1, int(frac * ph))]
        cols = np.nonzero(row == 1)[0]
        if len(cols) < 4:
            return None
        return (cols.max() - cols.min()) / pw

    cheek, chin = span(0.58), span(0.82)
    narrow = cheek is not None and chin is not None and chin < cheek * 0.86

    hys, hxs = np.nonzero(head)
    top, bot = int(hys.min()), int(hys.max())
    left, right = int(hxs.min()), int(hxs.max())
    hh, ww = bot - top + 1, right - left + 1
    small_hair = np.asarray(
        Image.fromarray((hair_mask.astype(np.uint8) * 255)).resize((ww, hh), Image.NEAREST)) > 0
    shade = _shift(skin, -36)
    deep = _shift(skin, -58)
    lip = tuple(int(skin[i] * 0.40 + (176, 86, 90)[i] * 0.60) for i in range(3))
    hair_c = (196, 198, 194) if style == "cap" else tuple(int(c) for c in hair)
    white = (248, 246, 240)
    pupil = (12, 10, 12)
    frame = tuple(int(c) for c in glasses) if glasses else None
    # A pale iris becomes a grey slit at this size. Keep its hue and give it enough colour to read.
    iris_c = tuple(int(c) for c in iris)
    if max(iris_c) - min(iris_c) < 50:
        iris_c = tuple(int(iris_c[i] * 0.40 + (48, 110, 186)[i] * 0.60) for i in range(3))

    def put(y, x, color):
        if 0 <= y < img.shape[0] and 0 <= x < img.shape[1] and head[y, x]:
            img[y, x, :3] = color

    for y, x in zip(hys, hxs):
        if style == "cap":
            rel = (y - top) / max(1, hh - 1)
            # A cap, not white hair: a solid crown and a short brim, the face left clear.
            img[y, x, :3] = hair_c if rel < 0.36 or (rel < 0.44 and left + ww * 0.12 <= x <= right - ww * 0.12) else skin
        else:
            img[y, x, :3] = hair_c if small_hair[y - top, x - left] else skin
    if narrow:
        keep = max(4, int(ww * (chin / max(cheek, 0.01))))
        margin = max(1, (ww - keep) // 2)
        for y, x in zip(hys, hxs):
            if y > top + int(hh * 0.62) and (x < left + margin or x > right - margin):
                img[y, x, :3] = shade
    if beard:
        beard_c = _shift(hair_c, -18)
        for y, x in zip(hys, hxs):
            rel_y = (y - top) / max(1, hh - 1)
            rel_x = (x - left) / max(1, ww - 1)
            on_mouth = abs(rel_x - mouth_x) < mouth_w * 0.45 and abs(rel_y - mouth_y) < 0.06
            if rel_y > mouth_y and not on_mouth and (rel_y > 0.80 or rel_x < 0.30 or rel_x > 0.70):
                img[y, x, :3] = beard_c

    def eye_at(fy, fx):
        cy = top + int(round(fy * (hh - 1)))
        cx = left + int(round(fx * (ww - 1)))
        for dx in range(-2, 3):
            put(cy - 2, cx + dx, pupil)
        put(cy - 1, cx - 1, white)
        put(cy - 1, cx, iris_c)
        put(cy - 1, cx + 1, pupil)
        put(cy - 1, cx + 2, white)
        put(cy, cx - 1, white)
        put(cy, cx, white)
        put(cy, cx + 1, iris_c)
        if frame:
            for dx in range(-3, 4):
                put(cy - 3, cx + dx, frame)
                put(cy + 1, cx + dx, frame)
            for dy in range(-2, 2):
                put(cy + dy, cx - 3, frame)
                put(cy + dy, cx + 3, frame)
        return cy, cx

    (fy0, fx0), (fy1, fx1) = eyes
    # The portrait is three-quarter, so one eye sits higher. On a 20px head that reads
    # as a broken face. Keep the spacing and the height, and draw the pair level.
    fy = (fy0 + fy1) / 2
    fx0 = min(0.70, max(0.30, fx0))
    fx1 = min(0.70, max(0.30, fx1))
    c0 = eye_at(fy, fx0)
    c1 = eye_at(fy, fx1)
    if frame:
        bridge_y = (c0[0] + c1[0]) // 2 - 2
        step = 1 if c1[1] >= c0[1] else -1
        for x in range(c0[1], c1[1] + step, step):
            put(bridge_y, x, frame)

    nose_x = (c0[1] + c1[1]) // 2
    nose_top = max(c0[0], c1[0]) + 2
    nose_bot = top + int(round(mouth_y * (hh - 1))) - 1
    broad = mouth_w > 0.28
    for y in range(nose_top, max(nose_top + 2, nose_bot)):
        put(y, nose_x, deep)
        if broad:
            put(y, nose_x + 1, shade)
    put(max(nose_top, nose_bot), nose_x - 1, deep)
    put(max(nose_top, nose_bot), nose_x, deep)
    put(max(nose_top, nose_bot), nose_x + 1, deep)

    my = top + int(round(mouth_y * (hh - 1)))
    mx = left + int(round(mouth_x * (ww - 1)))
    half = max(2, min(5, int(round(mouth_w * ww / 2))))
    for dx in range(-half, half + 1):
        put(my, mx + dx, lip)
        if abs(dx) < half:
            put(my + 1, mx + dx, deep)
    if stubble:
        for dx in range(-half - 1, half + 2):
            if dx % 2 == 0:
                put(my - 2, mx + dx, shade)
                put(my + 3, mx + dx, shade)



_POSTER_CACHE = {}


def _flat_poster(path, width=38, colors=12, neck_cut=None):
    """The portrait reduced to a few flat colours at a size the face can actually hold.

    Nearest-neighbour keeps the hairline, the eyes, the glasses and the mouth as shapes.
    The colours are a small palette, not the illustration pasted on."""
    key = (path, width, colors, neck_cut)
    if key in _POSTER_CACHE:
        return _POSTER_CACHE[key]
    src = np.asarray(Image.open(path).convert("RGBA"))
    r = src[..., 0].astype(np.int16)
    g = src[..., 1].astype(np.int16)
    b = src[..., 2].astype(np.int16)
    al = src[..., 3]
    cyan = (al > 20) & (b > r + 30) & (g > r + 12) & (b > 140)
    trans = np.pad(al < 20, 1, constant_values=True)
    edge = np.zeros(al.shape, bool)
    hh, ww = al.shape
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            edge |= trans[1 + dy:1 + dy + hh, 1 + dx:1 + dx + ww]
    src = src.copy()
    src[cyan & edge, 3] = 0
    if neck_cut:
        src[int(neck_cut):, :, 3] = 0
    ys, xs = np.nonzero(src[..., 3] > 40)
    src = src[int(ys.min()):int(ys.max()) + 1, int(xs.min()):int(xs.max()) + 1]
    height = max(1, round(src.shape[0] * width / src.shape[1]))
    small = np.asarray(Image.fromarray(src).resize((width, height), Image.NEAREST))
    mask = small[..., 3] > 40
    quant = Image.fromarray(small[..., :3]).quantize(
        colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(quant.getpalette(), np.uint8).reshape(-1, 3)
    idx = np.asarray(quant)
    out = np.zeros_like(small)
    out[..., 3] = np.where(mask, 255, 0).astype(np.uint8)
    out[..., :3] = pal[idx]
    _POSTER_CACHE[key] = out
    return out


def _match_neck(poster, skin, hair):
    """Two flat skin tones and two flat hair tones, the same bands as the shirt.

    The shapes stay: which pixels are skin, hair, or the eyes. The photographic
    gradient does not."""
    out = poster.copy()
    rgb = out[..., :3].astype(np.int16)
    al = out[..., 3] > 40
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    luma = r + g + b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    skin_m = al & (r > 150) & (r > g + 8) & (r > b + 12) & (luma > 380)
    white = al & ~skin_m & (sat < 42) & (luma > 500)
    hair_m = al & ~skin_m & ~white
    shade = np.clip(np.array(skin, np.int16) - 36, 0, 255).astype(np.uint8)
    hair_c = np.array(hair, np.uint8)
    hair_d = np.clip(hair_c.astype(np.int16) - 32, 0, 255).astype(np.uint8)
    if skin_m.any():
        med = np.median(luma[skin_m])
        out[skin_m & (luma >= med), :3] = np.array(skin, np.uint8)
        out[skin_m & (luma < med), :3] = shade
    if hair_m.any():
        med = np.median(luma[hair_m])
        out[hair_m & (luma >= med), :3] = hair_c
        out[hair_m & (luma < med), :3] = hair_d
    # Eye whites and teeth stay one flat light colour, not a photo highlight.
    out[white, :3] = (236, 232, 224)
    # The jaw is skin. White or brown pixels there are the cheek, not a second colour of hair.
    hh, ww = out.shape[:2]
    jaw = np.zeros(al.shape, bool)
    jaw[int(hh * 0.62):, int(ww * 0.18):int(ww * 0.82)] = True
    dark = luma < 110
    cheek = jaw & al & ~dark
    if cheek.any() and skin_m.any():
        med = np.median(luma[skin_m])
        out[cheek & (luma >= med), :3] = np.array(skin, np.uint8)
        out[cheek & (luma < med), :3] = shade
    return out


def _stamp_flat_head(img, head, painted, path, skin, hair, neck_cut=None, black_hair=False):
    """A larger head, in flat colours, sitting on the body's crown. The top does not grow."""
    poster = _match_neck(_flat_poster(path, neck_cut=neck_cut, colors=12), skin, hair)
    hys, hxs = np.nonzero(head)
    top = int(hys.min())
    cx = int(round((hxs.min() + hxs.max()) / 2))
    ph, pw = poster.shape[:2]
    y0 = top
    x0 = cx - pw // 2
    face = np.zeros(img.shape[:2], bool)
    ys, xs = np.nonzero(poster[..., 3] > 40)
    for y, x in zip(ys.tolist(), xs.tolist()):
        yy, xx = y0 + int(y), x0 + int(x)
        if yy < 0 or xx < 0 or yy >= img.shape[0] or xx >= img.shape[1]:
            continue
        # Keep the shirt. The jaw may cover the neck, not the chest below the collar.
        if yy > top + int(ph * 0.92):
            continue
        img[yy, xx] = poster[y, x]
        painted[yy, xx] = True
        face[yy, xx] = True
        if black_hair and (y < ph * 0.36 or x < pw * 0.22 or x > pw * 0.78):
            r, g, b = (int(c) for c in poster[y, x, :3])
            # Crown and the hair beside the face. The eyes sit in the centre and stay.
            if not (r > 160 and r > b + 20):
                img[yy, xx, :3] = (10, 8, 8)
    return face


def _seat_on_shoulders(img, ids, face, painted, skin):
    """The jaw is the top of the body, not a picture in front of it.

    Shoulder pixels beside the ears are removed, and a neck of the same skin
    continues from the chin into the shirt."""
    if face is None or not face.any():
        return
    rows = np.nonzero(face.any(1))[0]
    top, bot = int(rows.min()), int(rows.max())
    span = np.nonzero(face[bot])[0]
    if len(span) < 2:
        span = np.nonzero(face[max(top, bot - 2):bot + 1].any(0))[0]
    if len(span) == 0:
        return
    mid = int((int(span.min()) + int(span.max())) / 2)
    jaw = int(span.max() - span.min() + 1)
    neck_w = max(8, jaw // 3)
    # Torso and upper arms that touch the head. A fist with a gap of transparency stays.
    body = np.isin(ids, (4, 5, 6, 7, 8, 14)) & (img[..., 3] > 0) & ~face
    for y in range(top, bot + 1):
        xs = np.nonzero(face[y])[0]
        if len(xs) == 0:
            continue
        left, right = int(xs.min()), int(xs.max())
        x = left - 1
        while x >= 0 and body[y, x]:
            img[y, x] = 0
            x -= 1
        x = right + 1
        while x < img.shape[1] and body[y, x]:
            img[y, x] = 0
            x += 1
    # The chin is as wide as the jaw, then it narrows into a neck. Shoulder pixels
    # under the jaw are cleared so they cannot show behind it.
    skin_px = np.array(list(int(c) for c in skin) + [255], np.uint8)
    neck_rows = 12
    for i, y in enumerate(range(bot + 1, min(img.shape[0], bot + 1 + neck_rows))):
        t = i / max(1, neck_rows - 1)
        half = int(round(jaw / 2 - (jaw / 2 - neck_w / 2) * min(1.0, t * 1.15)))
        half = max(neck_w // 2, half)
        x0, x1 = max(0, mid - half), min(img.shape[1] - 1, mid + half)
        img[y, x0:x1 + 1] = skin_px
        face[y, x0:x1 + 1] = True
        painted[y, x0:x1 + 1] = True
        if i < 8:
            reach = jaw // 2 + 4
            for x in range(max(0, mid - reach), min(img.shape[1], mid + reach + 1)):
                if x0 <= x <= x1:
                    continue
                if y < body.shape[0] and body[y, x]:
                    img[y, x] = 0
        # Close a hole under the hair or the jaw so the outline is one shape.
        above = img[y - 1]
        # Extend hair down into a gap. Do not spread the neck skin into a slab.
        is_skin = np.abs(above[:, :3].astype(np.int16) - np.array(skin, np.int16)).sum(1) < 36
        hole = (img[y, :, 3] == 0) & face[y - 1] & ~is_skin
        img[y, hole] = above[hole]
        face[y, hole] = True
        painted[y, hole] = True


def ink_likeness(img, ids, view, fr, rest, hair_rgb, hints=None):
    """Draw a flat face inside the body's own head. Nothing from the portrait is pasted on.

    Skin is the neck colour, so the jaw and the neck are the same pixels and they sit on the
    shirt. Eyes, nose, mouth and hair are drawn in those pixels. Nothing hangs off the skull."""
    del fr, rest  # the body's head is already posed; the face is drawn into that silhouette
    img = img.copy()
    ids = ids.copy()
    painted = np.zeros(ids.shape, bool)
    head = np.isin(ids, (1, 2))
    if not head.any():
        return img, ids, painted
    hints = hints or {}
    neck = ids == 3
    skin = _median_color(img, neck, _median_color(img, ids == 1, (210, 170, 140)))
    hair = np.array(hair_rgb, np.uint8)
    img[head, :3] = skin
    img[head, 3] = 255
    if neck.any():
        img[neck, :3] = skin
        img[neck, 3] = 255
    painted[head | neck] = True
    hys = np.nonzero(head)[0]
    hxs = np.nonzero(head.any(axis=0))[0]
    left, right = int(hxs.min()), int(hxs.max())

    path = hints.get("portrait")
    if path and os.path.isfile(path):
        face = _stamp_flat_head(
            img, head, painted, path, skin, hair,
            neck_cut=hints.get("neck_cut"),
            black_hair=hints.get("id") == "feifei",
        )
        _seat_on_shoulders(img, ids, face, painted, skin)

    # One pixel of the crown above the skull, only directly over it, so the head
    # keeps its height without a patch hanging off the side.
    for x in range(left, right + 1):
        ys = np.nonzero(head[:, x])[0]
        if len(ys) == 0:
            continue
        y = int(ys.min()) - 1
        if y >= 0 and not head[y, x] and img[y, x, 3] < 40:
            img[y, x] = img[y + 1, x]
            painted[y, x] = True
    return img, ids, painted


def finish(raw, meta, heads, view_name, anim_name="", hair_rgb=(48, 36, 28), hints=None):
    """One outline around the whole person. The face is drawn into the body's head.

    Walk, run, and the light attacks share the three-quarter face, so a profile swap cannot turn
    them into a different person. The neck is the body's neck."""
    view = heads.get(headmeta.resolve_view(heads, view_name)) if heads else None
    if view_name == "profile" and heads.get("threequarter") is not None:
        view = heads["threequarter"]
    del view, hair_rgb  # the drawing does not use the portrait or the beauty pass
    out, masks = [], []
    hints = hints or {}
    for i, (img, ids) in enumerate(raw):
        del img  # the toon colours stay off the sprite
        drawn = generate.generate_person(ids, meta["frames"][i], hints, anim_name)
        drawn = outer_outline(drawn)
        if anim_name == "walk_fwd":
            solid = drawn[..., 3] > 0
            rows = np.nonzero(solid.any(1))[0]
            if len(rows):
                short = 190 - (ANCHOR[1] - int(rows.min()))
                top = int(rows.min())
                cols = np.nonzero(solid[top])[0]
                crown = drawn[top].copy()
                for step in range(max(0, short)):
                    y = top - 1 - step
                    if y < 0:
                        break
                    drawn[y, cols] = crown[cols]
        out.append(drawn)
        masks.append(drawn[..., 3] > 0)
    return out, masks


# ------------------------------------------------------------------------------------------- outputs

def background(w, h, scale=1, tick_offset=0.0):
    bg = Image.new("RGBA", (w, h), (43, 47, 58, 255))
    d = ImageDraw.Draw(bg)
    gy = ANCHOR[1] * scale
    d.rectangle([0, gy, w, h], fill=(33, 36, 45, 255))
    d.line([0, gy, w, gy], fill=(96, 102, 120, 255), width=scale)
    spacing = 32 * scale
    x = -((tick_offset * scale) % spacing)
    while x < w:
        d.line([x, gy, x, gy + 5 * scale], fill=(150, 156, 175, 255), width=scale)
        x += spacing
    return bg


def save_combined_gif(frames, fps, speed, path, label):
    """1x and 3x side by side; ground ticks scroll at strideSpeed so planted feet must hold still on them."""
    font = ImageFont.load_default(size=16)
    w, h = CELL + CELL * 3 + 24, CELL * 3 + 30
    ims, travel = [], 0.0
    for f in frames:
        canvas = Image.new("RGBA", (w, h), (30, 33, 41, 255))
        one = background(CELL, CELL, 1, travel)
        one.alpha_composite(Image.fromarray(f))
        canvas.alpha_composite(one, (8, h - CELL - 8))
        three = background(CELL * 3, CELL * 3, 3, travel)
        three.alpha_composite(Image.fromarray(f).resize((CELL * 3, CELL * 3), Image.NEAREST))
        canvas.alpha_composite(three, (CELL + 16, 22))
        ImageDraw.Draw(canvas).text((8, 3), label, fill=(232, 234, 242, 255), font=font)
        ims.append(canvas.convert("RGB").quantize(colors=255, method=Image.Quantize.MEDIANCUT,
                                                  dither=Image.Dither.NONE))
        travel += (speed or 0.0) / fps
    ms = int(round(1000 / fps / 10.0)) * 10
    ims[0].save(path, save_all=True, append_images=ims[1:], duration=ms, loop=0, disposal=2)


def contact_sheet(entries, path, title, crop=(208, 244)):
    """Every atlas animation as a labelled row of 1x frames."""
    font = ImageFont.load_default(size=15)
    small = ImageFont.load_default(size=12)
    cw, ch = crop
    label_w = 150
    cols = max(len(e["frames"]) for e in entries)
    sheet = Image.new("RGBA", (label_w + cols * cw, 34 + len(entries) * ch), (30, 33, 41, 255))
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), title, fill=(240, 242, 248, 255), font=font)
    x0, y0 = (CELL - cw) // 2, CELL - ch + 4
    for r, e in enumerate(entries):
        y = 34 + r * ch
        sheet.alpha_composite(background(cols * cw, CELL).crop((0, y0, cols * cw, y0 + ch)), (label_w, y))
        for i, f in enumerate(e["frames"]):
            sheet.alpha_composite(Image.fromarray(f).crop((x0, y0, x0 + cw, y0 + ch)), (label_w + i * cw, y))
        d.text((8, y + 8), e["name"], fill=(240, 242, 248, 255), font=font)
        info = f"{len(e['frames'])}f @ {e['fps']:g} fps" + ("" if e["loop"] else ", once")
        d.text((8, y + 28), info, fill=(170, 176, 190, 255), font=small)
        if e.get("strideSpeed"):
            d.text((8, y + 44), f"stride {e['strideSpeed']:.0f} px/s", fill=(170, 176, 190, 255), font=small)
        if e.get("source", "shared") != "shared":
            d.text((8, y + 60), e["source"], fill=(150, 200, 170, 255), font=small)
        d.line([0, y + ch - 1, sheet.width, y + ch - 1], fill=(60, 64, 78, 255))
    sheet.convert("RGB").save(path, optimize=True)


def trim(frame):
    """(crop, left, top) of a 256 px cell cut to its opaque pixels."""
    ys, xs = np.nonzero(frame[..., 3])
    if len(ys) == 0:
        return frame[:1, :1], 0, 0
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return frame[y0:y1, x0:x1], int(x0), int(y0)


def shelf_pack(sizes, width, gap):
    """Shelf packing of (w, h) boxes, tallest first. Returns ({index: (x, y)}, height) or None if a box is
    wider than the sheet."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    pos, x, y, shelf = {}, 0, 0, 0
    for i in order:
        w, h = sizes[i]
        if w > width:
            return None
        if x + w > width:
            x, y, shelf = 0, y + shelf + gap, 0
        pos[i] = (x, y)
        x += w + gap
        shelf = max(shelf, h)
    return pos, y + shelf


def build_atlas(fighter_id, entries, out_dir, max_side=4096, gap=1):
    """Pack trimmed, de-duplicated frames into the smallest sheet (sides at most `max_side`).

    Frame rects keep the contract format ({x, y, w, h}); each also carries `anchor`, the feet anchor inside
    its rect (the engine draws `frame.anchor || atlas.anchor`). Writes atlas.png and a lossless atlas.webp."""
    uniq, keys, refs = [], {}, []
    for e in entries:
        row = []
        for f in e["frames"]:
            crop, x0, y0 = trim(f)
            key = (x0, y0, crop.shape, crop.tobytes())
            if key not in keys:
                keys[key] = len(uniq)
                uniq.append((crop, x0, y0))
            row.append(keys[key])
        refs.append(row)
    sizes = [(c.shape[1], c.shape[0]) for c, _, _ in uniq]
    best = None
    for width in range(512, max_side + 1, 128):
        packed = shelf_pack(sizes, width, gap)
        if not packed:
            continue
        pos, height = packed
        height = (height + 3) // 4 * 4
        if height > max_side:
            continue
        area = width * height
        if best is None or area < best[0] or (area == best[0] and abs(width - height) < abs(best[1] - best[2])):
            best = (area, width, height, pos)
    _, W, H, pos = best
    atlas = np.zeros((H, W, 4), dtype=np.uint8)
    rects = []
    for i, (crop, x0, y0) in enumerate(uniq):
        x, y = pos[i]
        atlas[y:y + crop.shape[0], x:x + crop.shape[1]] = crop
        rects.append({"x": x, "y": y, "w": int(crop.shape[1]), "h": int(crop.shape[0]),
                      "anchor": {"x": ANCHOR[0] - x0, "y": ANCHOR[1] - y0}})
    anims = {}
    for e, row in zip(entries, refs):
        entry = {"fps": e["fps"], "loop": e["loop"], "frames": [dict(rects[k]) for k in row]}
        if e.get("strideSpeed"):
            entry["strideSpeed"] = round(e["strideSpeed"], 1)
        if e.get("events"):
            entry["events"] = e["events"]
        anims[e["name"]] = entry
    img = Image.fromarray(atlas)
    img.save(os.path.join(out_dir, "atlas.png"), optimize=True)
    img.save(os.path.join(out_dir, "atlas.webp"), lossless=True, quality=100, method=6)
    data = {"id": fighter_id, "cell": {"w": CELL, "h": CELL}, "anchor": {"x": ANCHOR[0], "y": ANCHOR[1]},
            "image": "atlas.png", "images": {"png": "atlas.png", "webp": "atlas.webp"},
            "size": {"w": W, "h": H, "decodedBytes": W * H * 4},
            "source": "tools/sprites3d (one toon drawing: body, clothes, and the likeness inked into the head)",
            "animations": anims}
    with open(os.path.join(out_dir, "atlas.json"), "w") as fh:
        json.dump(data, fh, separators=(",", ":"))
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", required=True)
    ap.add_argument("--build", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--preview-dir")
    ap.add_argument("--sheet", help="also write the contact sheet here")
    ap.add_argument("--gifs", default="walk_fwd,run", help="animations to preview as 1x+3x GIFs")
    ap.add_argument("--min-cover", type=int, default=7)
    args = ap.parse_args()
    cfg = json.load(open(args.config))
    build = json.load(open(os.path.join(args.build, "build.json")))
    ss = build["supersample"]
    heads = load_heads(cfg)
    if not heads:
        print(f"[sprites3d] no likeness head for {cfg['id']}: the toon head stays")
    os.makedirs(args.out, exist_ok=True)
    preview = args.preview_dir or os.path.join(args.out, "preview")
    os.makedirs(preview, exist_ok=True)

    records = build["anims"]
    rendered = {r["name"]: process_frames(os.path.join(args.build, r["name"]), ss, args.min_cover) for r in records}
    if heads:
        ref = "idle" if "idle" in rendered else records[0]["name"]
        if not calibrate_heads(heads, *rendered[ref], cfg):
            heads = {}

    entries, masks, report = [], [], {"heads": {v: {k: h.metrics[k] for k in ("crown", "chin", "neck_cut")}
                                                for v, h in heads.items()}, "skin": build.get("skin")}
    for r in records:
        raw, meta = rendered[r["name"]]
        hair_cfg = cfg.get("hair") if isinstance(cfg.get("hair"), dict) else {}
        hair_rgb = _hex(hair_cfg.get("color"), (48, 36, 28))
        frames, face = finish(raw, meta, heads, head_for(r["name"], r.get("head"), cfg), r["name"], hair_rgb,
                              _face_hints(cfg))
        contacts = [f["contact"] for f in meta["frames"]]
        speed, samples = measure_stride(meta) if r.get("locomotion") else (None, [])
        events = list(r.get("events") or [])
        if r.get("locomotion"):
            events += footsteps(contacts)
        entries.append({"name": r["name"], "frames": frames, "fps": r["fps"], "loop": r["loop"], "events": events,
                        "strideSpeed": speed, "source": r.get("source", "shared")})
        masks.append(face)
        if speed is not None:
            arr = np.array(samples)
            report[r["name"]] = {"strideSpeed": round(speed, 1), "fps": r["fps"], "frames": len(frames),
                                 "cycle_px": round(len(frames) * speed / r["fps"], 1),
                                 "slip_px_max": round(float(np.abs(arr - np.median(arr)).max()), 3)}
        for d in r.get("derived") or []:
            # The reverse is the same drawing, so the face cannot swap.
            rev = bool(d.get("reverse"))
            seq = frames[::-1] if rev else frames
            seq_face = face[::-1] if rev else face
            dc = contacts[::-1] if rev else contacts
            scale = d.get("speed", 1.0)
            entries.append({"name": d["name"], "frames": seq, "fps": round(r["fps"] * scale, 2), "loop": r["loop"],
                            "events": footsteps(dc) if r.get("locomotion") else [],
                            "strideSpeed": speed * scale if speed else None, "source": r.get("source", "shared")})
            masks.append(seq_face)

    snapped, palette = snap_palette([f for e in entries for f in e["frames"]], cfg.get("palette_colors", 64),
                                    preserve=[m for row in masks for m in row])
    k = 0
    for e in entries:
        n = len(e["frames"])
        e["frames"] = snapped[k:k + n]
        k += n

    data = build_atlas(cfg["id"], entries, args.out)
    for e in entries:
        if e["name"] in args.gifs.split(","):
            save_combined_gif(e["frames"], e["fps"], e.get("strideSpeed"),
                              os.path.join(preview, f"{cfg['id']}-{e['name']}-1x-3x.gif"),
                              f"{cfg['name']} {e['name']}: 1x and 3x, {len(e['frames'])}f @ {e['fps']:g} fps"
                              + (f", strideSpeed {e['strideSpeed']:.0f} px/s" if e.get("strideSpeed") else ""))
    head_note = ", ".join(sorted(heads)) if heads else "3D head (no likeness head yet)"
    title = (f"{cfg['name']} ({cfg['id']}): shared states, 1 atlas px = 1 world px, feet anchor at y 244. "
             f"Head views: {head_note}")
    sheet = args.sheet or os.path.join(preview, f"shared-{cfg['id']}.png")
    contact_sheet(entries, sheet, title)
    report["palette_size"] = int(len(palette))
    report["atlas"] = {"w": data["size"]["w"], "h": data["size"]["h"], "decoded_mb": round(data["size"]["decodedBytes"] / 2**20, 2),
                       "frames": sum(len(a["frames"]) for a in data["animations"].values()),
                       "unique_frames": len({(f["x"], f["y"]) for a in data["animations"].values() for f in a["frames"]}),
                       "png_kb": round(os.path.getsize(os.path.join(args.out, "atlas.png")) / 1024),
                       "webp_kb": round(os.path.getsize(os.path.join(args.out, "atlas.webp")) / 1024)}
    report["animations"] = {n: len(a["frames"]) for n, a in data["animations"].items()}
    with open(os.path.join(preview, "report.json"), "w") as fh:
        json.dump(report, fh, indent=1)
    print(json.dumps({k: v for k, v in report.items() if k != "animations"}, indent=1))
    print("atlas:", json.dumps(report["atlas"]))
    print("animations:", ", ".join(f"{k} ({len(v['frames'])}f)" for k, v in data["animations"].items()))


if __name__ == "__main__":
    main()
