"""Join the jaw, the neck and the collar into one surface.

The likeness is a portrait cut off at the chin. On the sprite that cut is a straight colour
change, often with a fringe of the other drawing through the throat. The face stays. The
body's shoulders stay. The jaw's own pixels continue a short way into the collar on a curve,
so the neck, the jaw and the collar read as one surface.
"""

import numpy as np
from PIL import Image

OUTLINE = np.array([24, 22, 30], np.int16)

# Walk, run, and the light attacks. walk_back reuses walk_fwd's rects.
NECK_ANIMS = (
    "walk_fwd", "run",
    "light_punch", "light_kick", "crouch_light", "crouch_light_kick",
)


def _rgb(p):
    return int(p[0]), int(p[1]), int(p[2])


def is_outline(p):
    r, g, b = _rgb(p)
    return abs(r - 24) + abs(g - 22) + abs(b - 30) < 26


def is_skin(p):
    """Jaw and throat colours. Flat grey, white, pink cloth and maroon cloth are not skin."""
    r, g, b = _rgb(p)
    if r < 88 or r > 252:
        return False
    if g > 165 and b > 155:
        return False
    return r > g + 6 and g + 10 >= b and r > b + 18


def is_beard(p):
    r, g, b = _rgb(p)
    return 40 <= r < 115 and r > g + 4 and r > b + 12 and g + 14 >= b


def is_face(p):
    return is_skin(p) or is_beard(p)


def _edge(alpha):
    a = alpha > 20
    edge = np.zeros_like(a)
    edge[1:] |= a[1:] & ~a[:-1]
    edge[:-1] |= a[:-1] & ~a[1:]
    edge[:, 1:] |= a[:, 1:] & ~a[:, :-1]
    edge[:, :-1] |= a[:, :-1] & ~a[:, 1:]
    return edge & a


def prepare_scales(path):
    im = np.asarray(Image.open(path).convert("RGBA"))
    return scales_from_rgba(im)


def scales_from_rgba(im):
    a = im[..., 3] > 127
    ys, xs = np.nonzero(a)
    im = np.ascontiguousarray(im[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    scales = {}
    for h in range(30, 58, 2):
        w = max(1, int(round(im.shape[1] * h / im.shape[0])))
        scales[h] = np.asarray(Image.fromarray(im).resize((w, h), Image.BOX))
    return scales


def align_head(crop, scales, scale=None):
    H, W = crop.shape[:2]
    heights = [scale] if scale else list(scales)
    best = None
    for h in heights:
        sm = scales[h]
        sh, sw = sm.shape[:2]
        if sh >= H - 4 or sw >= W - 2:
            continue
        step = 1 if scale else 2
        for y in range(0, min(18 if scale else 22, H - sh), step):
            for x in range(0, W - sw, step):
                patch = crop[y:y + sh, x:x + sw]
                m = (sm[..., 3] > 170) & (patch[..., 3] > 40)
                if int(m.sum()) < 70:
                    continue
                d = np.abs(sm[..., :3][m].astype(np.int16) - patch[..., :3][m].astype(np.int16)).mean()
                if best is None or d < best[0]:
                    best = (float(d), h, y, x)
    if best is None or scale:
        return best
    _, h, y0, x0 = best
    sm = scales[h]
    sh, sw = sm.shape[:2]
    for y in range(max(0, y0 - 1), min(H - sh, y0 + 2)):
        for x in range(max(0, x0 - 1), min(W - sw, x0 + 2)):
            patch = crop[y:y + sh, x:x + sw]
            m = (sm[..., 3] > 170) & (patch[..., 3] > 40)
            if int(m.sum()) < 70:
                continue
            d = np.abs(sm[..., :3][m].astype(np.int16) - patch[..., :3][m].astype(np.int16)).mean()
            if d < best[0]:
                best = (float(d), h, y, x)
    return best


def weld_frame(crop, scales, scale=None):
    """Continue the jaw into the collar. The silhouette edge is not moved, so anchors stay."""
    if crop.ndim != 3 or crop.shape[2] != 4:
        return crop, scale
    hit = align_head(crop, scales, scale)
    if hit is None or hit[0] > 48:
        hit = align_head(crop, scales, None)
    if hit is None or hit[0] > 54:
        return crop, scale
    _err, h, oy, ox = hit
    head = scales[h]
    hh, hw = head.shape[:2]
    H, W = crop.shape[:2]
    if oy + hh > H or ox + hw > W or hh < 16:
        return crop, h

    out = crop.copy()
    edge = _edge(crop[..., 3])
    # Start at the mouth, so a shadow in the eye is not the chin. The seam is the lowest
    # place the jaw gives way to cloth for several rows, not a one-pixel gap in the face.
    y_top = oy + int(hh * 0.55)
    y_bot = min(H - 2, oy + hh + 14)
    x_lo = max(1, ox + int(hw * 0.12))
    x_hi = min(W - 1, ox + int(hw * 0.92))

    seams = {}
    for x in range(x_lo, x_hi):
        last = None
        for y in range(y_top, y_bot):
            if out[y, x, 3] < 40:
                continue
            if is_face(out[y, x, :3]):
                last = y
                continue
            if edge[y, x] or last is None:
                continue
            # Cloth has to keep going. A freckle or a tooth is not the collar.
            nxt = out[y:y + 3, x]
            cloth = 0
            for p, a in zip(nxt[..., :3], nxt[..., 3]):
                if a < 40 or edge[y, x]:
                    break
                if not is_face(p):
                    cloth += 1
            if cloth >= 3:
                seams[x] = (y, last)
                break

    # The cut that matters is the one at the chin. A gap at the mouth is not the collar.
    chin_y = oy + hh - 2
    seams = {x: v for x, v in seams.items() if abs(v[0] - chin_y) <= 8}
    if len(seams) < 4:
        return out, h
    xs = np.array(sorted(seams))
    tops = np.array([seams[int(x)][0] for x in xs])
    base = int(np.median(tops))
    flat = xs[np.abs(tops - base) <= 2]
    if len(flat) < 4:
        return out, h

    # Width comes from the jaw skin, not from the shoulders that happen to start on the same row.
    jaw = []
    for x in range(int(flat.min()), int(flat.max()) + 1):
        y = min(H - 1, base - 1)
        if is_skin(out[y, x, :3]) or is_beard(out[y, x, :3]):
            jaw.append(x)
    if len(jaw) < 4:
        jaw = list(flat)
    cx = float(np.median(jaw))
    jaw_half = max(4.0, min(11.0, (jaw[-1] - jaw[0]) / 2.0 * 0.72))
    drop = 7 if H >= 165 else 5

    def src_at(x):
        """Jaw colour in this column, or the nearest jaw pixel if this one is cloth or beard."""
        for y in range(base - 1, max(0, base - 8), -1):
            if is_skin(out[y, x, :3]):
                return out[y, x, :3].astype(np.float32)
        return None

    painted = np.zeros((H, W), bool)

    for x in range(int(cx - jaw_half) - 1, int(cx + jaw_half) + 2):
        if x < 1 or x >= W - 1:
            continue
        d = (x - cx) / jaw_half
        if abs(d) > 1:
            continue
        # Starts just inside the jaw and narrows into the collar. The bottom is rounded.
        reach = drop * max(0.0, 1 - d * d) ** 0.65
        here = int(round(reach))
        # A beard already fills the throat. Extend it only a little, or it reads as a spike.
        above = out[max(0, seams[x][1]), x, :3] if x in seams else None
        if above is not None and is_beard(above):
            here = min(here, 3)
        if here < 1:
            continue
        src = src_at(x)
        if src is None or x not in seams:
            continue
        sy = seams[x][0]
        # The chin itself eases into the throat, so the portrait does not stop on a line.
        for back, keep in ((1, 0.45), (2, 0.62), (3, 0.78), (4, 0.90)):
            yy = sy - back
            if yy < 0 or edge[yy, x] or out[yy, x, 3] < 40:
                continue
            if not is_skin(out[yy, x, :3]) and not is_beard(out[yy, x, :3]):
                continue
            cur = out[yy, x, :3].astype(np.float32)
            out[yy, x, :3] = np.clip(cur * keep + src * (1 - keep), 0, 255).astype(np.uint8)
        ty = min(H - 1, sy + here - 1)
        for i, y in enumerate(range(sy, ty + 1)):
            if edge[y, x] or out[y, x, 3] < 40:
                break
            k = 0.97 - 0.05 * i
            # Front of the neck (the right side) is lighter, the sides tuck into shadow.
            side = 0.78 + 0.22 * max(0.0, 1 - abs(d - 0.15))
            out[y, x, :3] = np.clip(src * k * side, 0, 255).astype(np.uint8)
            painted[y, x] = True

    # The side of the throat takes the colour of the collar beside it, over a few
    # pixels, so the two drawings do not meet on a hard edge.
    original = out.copy()
    ys, xs = np.nonzero(painted)
    for y, x in zip(ys, xs):
        for dx in (-1, 1):
            # Walk out to the collar.
            shirt = None
            dist = None
            for step in range(1, 4):
                xx = x + dx * step
                if xx < 0 or xx >= W or edge[y, xx] or original[y, xx, 3] < 40:
                    break
                if painted[y, xx] or is_skin(original[y, xx, :3]):
                    continue
                shirt = original[y, xx, :3].astype(np.float32)
                dist = step
                break
            if shirt is None:
                continue
            # dist 1 is the boundary pixel. Further in, the collar colour fades out.
            mix = {1: 0.48, 2: 0.26, 3: 0.12}.get(dist, 0)
            if mix:
                skin = original[y, x, :3].astype(np.float32)
                out[y, x, :3] = np.clip(skin * (1 - mix) + shirt * mix, 0, 255).astype(np.uint8)
            if dist == 1:
                xx = x + dx
                if 0 <= xx < W and not edge[y, xx]:
                    out[y, xx, :3] = np.clip(shirt * 0.62 + original[y, x, :3].astype(np.float32) * 0.38, 0, 255).astype(np.uint8)
                    xx2 = x + dx * 2
                    if 0 <= xx2 < W and not painted[y, xx2] and original[y, xx2, 3] > 40 and not edge[y, xx2]:
                        far = original[y, xx2, :3].astype(np.float32)
                        out[y, xx2, :3] = np.clip(far * 0.82 + original[y, x, :3].astype(np.float32) * 0.18, 0, 255).astype(np.uint8)
    # Where the body's shoulder was drawn across the cheek, give the cheek back.
    # The colour is the sprite's own skin, taken from the centre of the face, so it is not a
    # second painting. The silhouette edge stays.
    ha = head[..., 3] > 160
    for ly in range(int(hh * 0.50), int(hh * 0.82)):
        y = oy + ly
        if y >= H:
            break
        for lx in range(1, hw - 1):
            if not ha[ly, lx]:
                continue
            x = ox + lx
            if edge[y, x] or out[y, x, 3] < 40 or is_face(out[y, x, :3]):
                continue
            src = head[ly, lx, :3]
            if not is_skin(src):
                continue
            # The nearest skin on this row, so a shoulder drawn across the cheek is replaced
            # with the face already there, not with a new colour.
            donor = None
            for step in range(1, 16):
                for xx in (x + step, x - step):
                    if 0 <= xx < W and is_skin(out[y, xx, :3]):
                        donor = out[y, xx, :3]
                        break
                if donor is not None:
                    break
            if donor is None:
                continue
            out[y, x, :3] = donor

    # Cloth left in the jaw, between skin, is the cut. The mouth is above this band.
    x0, x1 = int(cx - jaw_half), int(cx + jaw_half)
    for y in range(max(0, base - 5), min(H, base + drop)):
        for x in range(x0, x1):
            if edge[y, x] or out[y, x, 3] < 40 or is_face(out[y, x, :3]):
                continue
            if is_skin(out[y, x - 1, :3]) and is_skin(out[y, x + 1, :3]):
                left = out[y, x - 1, :3].astype(np.int16)
                right = out[y, x + 1, :3].astype(np.int16)
                out[y, x, :3] = ((left + right) // 2).astype(np.uint8)
    return out, h


def apply_atlases(root):
    """Weld walk, run and the light attacks in every packed atlas. Anchors stay put."""
    import json
    from pathlib import Path
    root = Path(root)
    ids = ["sam", "dario", "mark", "elon", "demis", "jensen", "ilya", "arthur",
           "andrej", "yann", "liang", "mustafa", "geoffrey", "noam", "chris", "feifei"]
    for fid in ids:
        data = json.loads((root / f"assets/fighters/{fid}/atlas.json").read_text())
        png = root / f"assets/fighters/{fid}/atlas.png"
        im = np.array(Image.open(png).convert("RGBA"))
        scales = prepare_scales(root / f"tools/sprites3d/heads/{fid}_tq.png")
        seen = set()
        scale = None
        order = [a for a in NECK_ANIMS if a in data["animations"]]
        for anim in order:
            for fr in data["animations"][anim]["frames"]:
                key = (fr["x"], fr["y"], fr["w"], fr["h"])
                if key in seen or fr["w"] < 2 or fr["h"] < 2:
                    continue
                seen.add(key)
                x, y, w, h = key
                welded, scale = weld_frame(im[y:y + h, x:x + w], scales, scale)
                im[y:y + h, x:x + w] = welded
        Image.fromarray(im).save(png)
        Image.fromarray(im).save(root / f"assets/fighters/{fid}/atlas.webp", lossless=True, quality=100, method=6)
        print(f"{fid} welded {len(seen)} frames")


if __name__ == "__main__":
    import os
    apply_atlases(os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..")))
