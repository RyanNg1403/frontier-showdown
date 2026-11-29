"""One generated drawing of a whole fighter. Nothing is copied from the render.

The part ids are only a pose: where the shoulder, the hip, and the foot are.
Every pixel of the hair, the face, the neck, the shirt, the arms, and the legs
is drawn here, in one palette, at one pixel size.
"""

import os

import numpy as np
from PIL import Image

OUTLINE = np.array([24, 22, 30, 255], np.uint8)
ANCHOR_Y = 244

# Hand-authored heads. Same pixel size as the limbs. Sam's forehead is high
# and his jaw is narrow. Dario's glasses are frames. Geoffrey is long and
# white at the sides. Fei-Fei's hair is black and leaves both eyes clear.
_ART = {
    "sam": """
.......hHhH........
.....hHH...HHh.....
....HH..SSSS..HH...
...H..SSSSSSSS..H..
..H.SSSSSSSSSSSS.H.
.H.SSSSSSSSSSSSSS.H
.HSSSSSSSSSSSSSSSSH
.HSSSSSSSSSSSSSSSSH
.HSSSWbPSSSSSWbPSSH
.HSSSSSSSSSSSSSSSSSH
.HSSSSSnSSSSSSSSSSSH
.HSSSsSSSSSSSSSsSSSH
.HSSSsSMMMMMMSsSSSH
.HSSSSSSSSSSSSSSSSH
..HSSSSSSSSSSSSSSH.
..H.SSSSSSSSSSSSH..
...H.SSSSSSSSSSH...
....H..SSSSSSSH....
.....H..SSSSSH.....
......H.SSSSH......
.......SSSSS.......
........SSSS.......
""",
    "dario": """
..h.hh.h..h.hh.h...
.hHHHHhHHhHHHHhh...
.hHHSSSSSSSSSSHHH..
.HHSSSSSSSSSSSSSSH.
.HSSSSSSSSSSSSSSSSH
.HSKKKKKKKSKKKKKKSH
.HSKW.bP.SKW.bP.SKH
.HSKSSSSSSKSSSSSSKH
.HSKSSSnSSSKSSSSSKH
.HSKKKKKKKSKKKKKKKH
.HSSSSSSMMMMMMSSSSH
.HSSSSSSSSSSSSSSSSSH
.HHSSSSSSSSSSSSSSSHh
.HHSSSSSSSSSSSSSSSHh
..HSSSSSSSSSSSSSSSH.
..HHSSSSSSSSSSSSH...
...HSSSSSSSSSSSH....
....SSSSSSSSSSS.....
.....SSSSSSSSS......
......SSSSSSS.......
.......SSSSS........
""",
    "geoffrey": """
........ww.........
......ww..ww.......
.....w.SSSS.w......
....wSSSSSSSS.w....
...wSSSSSSSSSSSw...
..wSSSSSSSSSSSSSw..
..wSSSSSSSSSSSSSSw.
.wSSSSSSSSSSSSSSSSw
.wSSSWbPSSSSSSWbPSw
.wSSSSSSSSSSSSSSSSw
.wSSSSSnSSSSSSSSSSw
.wSSSSSSSSSSSSSSSSw
.wSSSSSMMMMSSSSSSSw
.wSSSSSSSSSSSSSSSSw
.wwSSSSSSSSSSSSSSSw
..wSSSSSSSSSSSSSSw.
..wSSSSSSSSSSSSSw..
...wSSSSSSSSSSSSw..
....wSSSSSSSSSSw...
.....SSSSSSSSSS....
......SSSSSSSS.....
.......SSSSSS......
........SSSS.......
""",
    "feifei": """
...HHHHHHHHHHHH....
..HHHHHHHHHHHHHH...
.HHHSSSSSSSSSSHHH..
.HHSWWbPSSSWWbPSSHH
.HHSSSSSSSSSSSSSSHH
.HHSSSSnSSSSSSSSSHH
.HHSSSSMMMMSSSSSSHH
.HHSSSSSSSSSSSSSSHH
.HHSSSSSSSSSSSSSSHH
..HSSSSSSSSSSSSSSH.
..HHSSSSSSSSSSSSHH.
.HHHSSSSSSSSSSSSHHH
.HH.SSSSSSSSSSS.HH.
.HH..SSSSSSSSS..HH.
.H....SSSSSSS....H.
""",
}


def _rows(text):
    rows = [ln for ln in text.strip("\n").split("\n")]
    w = max(len(r) for r in rows)
    return [r.ljust(w) for r in rows]


def _disc(img, x, y, r, color):
    r = int(max(1, round(r)))
    x, y = int(round(x)), int(round(y))
    y0, y1 = max(0, y - r), min(img.shape[0] - 1, y + r)
    x0, x1 = max(0, x - r), min(img.shape[1] - 1, x + r)
    if y1 < y0 or x1 < x0:
        return
    yy, xx = np.ogrid[y0:y1 + 1, x0:x1 + 1]
    m = (yy - y) ** 2 + (xx - x) ** 2 <= r * r
    img[y0:y1 + 1, x0:x1 + 1][m] = color


def _capsule(img, a, b, r, color):
    ax, ay = a
    bx, by = b
    steps = max(1, int(np.hypot(bx - ax, by - ay)))
    for i in range(steps + 1):
        t = i / steps
        _disc(img, ax + (bx - ax) * t, ay + (by - ay) * t, r, color)


def _polyline(mask, n=5):
    ys, xs = np.nonzero(mask)
    if len(ys) < 3:
        return []
    pts = np.stack([xs.astype(np.float64), ys.astype(np.float64)], 1)
    centre = pts.mean(0)
    cov = np.cov((pts - centre).T)
    if cov.ndim < 2:
        return [tuple(centre)]
    vals, vecs = np.linalg.eigh(cov)
    axis = vecs[:, int(np.argmax(vals))]
    proj = (pts - centre) @ axis
    span = float(proj.max() - proj.min())
    if span < 1:
        return [tuple(centre)]
    band = max(1.6, span / (n * 1.4))
    out = []
    for t in np.linspace(proj.min(), proj.max(), n):
        sel = np.abs(proj - t) <= band
        if sel.any():
            out.append(tuple(pts[sel].mean(0)))
    return out


def _radius(mask):
    ys, xs = np.nonzero(mask)
    if len(ys) < 3:
        return 4
    length = max(int(ys.max() - ys.min()), int(xs.max() - xs.min()), 1)
    return int(np.clip(round(mask.sum() / length / 2), 3, 16))


def _paint_part(img, mask, color):
    if mask is None or not mask.any():
        return
    line = _polyline(mask, 5)
    if len(line) < 2:
        ys, xs = np.nonzero(mask)
        _disc(img, xs.mean(), ys.mean(), _radius(mask), color)
        return
    r = _radius(mask)
    for a, b in zip(line, line[1:]):
        _capsule(img, a, b, r, color)


def _shoe(img, mask, color):
    """The sole sits on the same ground pixel the pose uses."""
    ys, xs = np.nonzero(mask)
    if len(ys) == 0:
        return
    bottom = min(int(ys.max()), ANCHOR_Y - 2)
    foot = xs[ys >= int(ys.max()) - 2]
    cx = float(np.median(foot if len(foot) else xs))
    r = max(4, min(7, _radius(mask)))
    _disc(img, cx, bottom - r, r, color)
    x0, x1 = int(cx) - r, int(cx) + r + 1
    y0 = max(0, bottom - 1)
    img[y0:bottom + 1, max(0, x0):min(img.shape[1], x1), :3] = color[:3]
    img[y0:bottom + 1, max(0, x0):min(img.shape[1], x1), 3] = 255


def _palette(hints):
    skin = tuple(hints.get("skin") or (220, 176, 150))
    hair = tuple(hints.get("hair_rgb") or (70, 48, 32))
    if hints.get("id") == "feifei":
        hair = (12, 10, 10)
    if hints.get("id") == "geoffrey":
        hair = (228, 224, 216)

    def rgba(rgb, a=255):
        return np.array([int(rgb[0]), int(rgb[1]), int(rgb[2]), a], np.uint8)

    skin_d = tuple(max(0, int(c) - 36) for c in skin)
    return {
        "S": rgba(skin),
        "s": rgba(skin_d),
        "H": rgba(hair),
        "h": rgba(tuple(max(0, int(c) - 32) for c in hair)),
        "w": rgba((228, 224, 216)),
        "W": rgba((244, 240, 232)),
        "b": rgba(hints.get("iris") or (70, 44, 28)),
        "P": rgba((22, 18, 28)),
        "n": rgba(tuple(max(0, int(c) - 22) for c in skin)),
        "M": rgba((146, 74, 70)),
        "K": rgba(hints.get("glasses") or (16, 14, 20)),
        "C": rgba((186, 188, 184)),
        "z": rgba((48, 32, 24)),
        "shirt": rgba(hints.get("shirt") or (58, 60, 70)),
        "pants": rgba(hints.get("pants") or (36, 40, 56)),
        "shoe": rgba(hints.get("shoes") or (230, 230, 232)),
        "skin": rgba(skin),
        "T": rgba((236, 226, 210)),
    }


def _blit(img, art, x0, y0, pal):
    rows = _rows(art)
    h, w = len(rows), len(rows[0])
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == " " or ch not in pal:
                continue
            yy, xx = y0 + y, x0 + x
            if 0 <= yy < img.shape[0] and 0 <= xx < img.shape[1]:
                img[yy, xx] = pal[ch]


def _top(mask):
    ys, xs = np.nonzero(mask)
    if len(ys) == 0:
        return None
    y = int(ys.min())
    row = xs[ys <= y + 2]
    return float(np.median(row)), float(y)


def _fill_poly(img, pts, color):
    pts = [(float(x), float(y)) for x, y in pts if x is not None]
    if len(pts) < 3:
        return
    ys = [p[1] for p in pts]
    y0, y1 = int(max(0, min(ys))), int(min(img.shape[0] - 1, max(ys)))
    for y in range(y0, y1 + 1):
        cuts = []
        for i in range(len(pts)):
            x0, yy0 = pts[i]
            x1, yy1 = pts[(i + 1) % len(pts)]
            if (yy0 <= y < yy1) or (yy1 <= y < yy0):
                cuts.append(x0 + (y - yy0) / (yy1 - yy0) * (x1 - x0))
        cuts.sort()
        for i in range(0, len(cuts) - 1, 2):
            a, b = int(cuts[i]), int(cuts[i + 1])
            a = max(0, a)
            b = min(img.shape[1] - 1, b)
            if b >= a:
                img[y, a:b + 1] = color


def _near(mask, ax, ay):
    """The pixel of this limb closest to a point. That is the shoulder or the hip."""
    ys, xs = np.nonzero(mask)
    if len(ys) == 0:
        return None
    d = (xs - ax) ** 2 + (ys - ay) ** 2
    i = int(np.argmin(d))
    return float(xs[i]), float(ys[i])


def _shirt(img, ids, pal):
    """A shirt whose top corners are the shoulders, so a sleeve can start inside it."""
    torso = np.isin(ids, (4, 14))
    if not torso.any():
        return None
    tys, txs = np.nonzero(torso)
    collar_y = float(tys.min())
    mid = float(np.median(txs))
    # Jackets keep the sleeve on the outer-arm ids. A bare arm is id 5 or 6.
    left = _near(np.isin(ids, (5, 15)), mid, collar_y) or (mid - 16, collar_y)
    right = _near(np.isin(ids, (6, 16)), mid, collar_y) or (mid + 16, collar_y)
    hip_l = _top(ids == 10)
    hip_r = _top(ids == 11)
    ys, xs = np.nonzero(torso)
    hem = float(ys.max())
    mid = float(np.median(xs))
    if hip_l is None:
        hip_l = (mid - 10, hem)
    if hip_r is None:
        hip_r = (mid + 10, hem)
    # Pull the shoulder points out to the arm, and down a little so the seam is thick.
    ls = (left[0] - 2, left[1] + 2)
    rs = (right[0] + 2, right[1] + 2)
    _fill_poly(img, [ls, rs, (hip_r[0] + 4, hem), (hip_l[0] - 4, hem)], pal["shirt"])
    return ls, rs, (hip_l[0], hem), (hip_r[0], hem)


def _attached_arm(img, ids, arm, hand_id, shoulder, pal):
    """The sleeve starts inside the shoulder and the hand sits on the wrist."""
    if arm is None or not arm.any() or shoulder is None:
        return
    line = _polyline(arm, 6)
    ys, xs = np.nonzero(np.isin(ids, (4, 14)))
    mid = float(np.median(xs)) if len(xs) else shoulder[0]
    # Step from the shoulder into the chest so the sleeve and the shirt are one shape.
    start = (shoulder[0] * 0.35 + mid * 0.65, shoulder[1] + 8)
    pts = [start, shoulder] + line
    r = max(6, _radius(arm))
    for a, b in zip(pts, pts[1:]):
        _capsule(img, a, b, r, pal["shirt"])
    end = line[-1] if line else start
    hand = ids == hand_id
    if hand.any():
        hys, hxs = np.nonzero(hand)
        hx, hy = float(np.median(hxs)), float(np.median(hys))
        # Keep the hand on the wrist even if the mask sits a few pixels off.
        hx = end[0] * 0.45 + hx * 0.55
        hy = end[1] * 0.45 + hy * 0.55
    else:
        hx, hy = end
    _disc(img, hx, hy, max(5, r - 1), pal["skin"])


def _attached_leg(img, ids, leg_id, shoe_id, hip, pal):
    leg = ids == leg_id
    if not leg.any():
        return
    line = _polyline(leg, 6)
    start = (hip[0], hip[1] - 12) if hip is not None else line[0]
    pts = [start] + line
    r = max(6, _radius(leg))
    for a, b in zip(pts, pts[1:]):
        _capsule(img, a, b, r, pal["pants"])
    _shoe(img, ids == shoe_id, pal["shoe"])


def _oval(img, cx, cy, rx, ry, color):
    for y in range(int(cy - ry), int(cy + ry) + 1):
        if y < 0 or y >= img.shape[0] or ry == 0:
            continue
        t = (y - cy) / ry
        if abs(t) > 1:
            continue
        half = rx * np.sqrt(max(0, 1 - t * t))
        x0, x1 = int(cx - half), int(cx + half)
        img[y, max(0, x0):min(img.shape[1], x1 + 1)] = color


def _face(img, cx, crown, hints, pal):
    """Eyes with a white, an iris and a pupil. A nose. A mouth. Hair for this person."""
    fid = hints.get("id")
    hair = hints.get("hair") or "short"
    W, H = 30, 34
    if fid == "geoffrey":
        W, H = 26, 36
    canvas = np.zeros((H, W, 4), np.uint8)
    skin, shade = pal["S"], pal["s"]
    for y in range(H):
        t = y / max(1, H - 1)
        if fid == "sam":
            half = 8 + (6 if t < 0.72 else int(6 - (t - 0.72) * 22))
        elif fid == "dario":
            half = 11 if t < 0.78 else int(11 - (t - 0.78) * 18)
        elif fid == "geoffrey":
            half = 7 + (4 if 0.12 < t < 0.8 else 0) - int(max(0, t - 0.75) * 16)
        else:
            half = 10 if t < 0.75 else int(10 - (t - 0.75) * 20)
        half = max(3, half)
        canvas[y, W // 2 - half:W // 2 + half + 1] = skin
        # A shadow on the far cheek, the same step the shirt uses.
        canvas[y, W // 2 - half:W // 2 - half + 2] = shade
    # Hair.
    hair_c, hair_d = pal["H"], pal["h"]
    if fid == "feifei" or hair == "long":
        canvas[:, 0:5] = hair_c
        canvas[:, W - 5:W] = hair_c
        canvas[:7, 4:W - 4] = hair_c
    elif fid == "sam" or hair == "high":
        canvas[0:3, 8:W - 8] = hair_c
        canvas[3:6, 6:W - 6] = hair_c
        canvas[1:4, 7:12] = hair_d
        canvas[2:5, W - 12:W - 6] = hair_d
    elif fid == "dario" or hair == "curls":
        canvas[:7, 3:W - 3] = hair_c
        for x in range(3, W - 3, 4):
            canvas[0:3, x:x + 2] = hair_d
            canvas[6:9, x + 1:x + 3] = hair_c
    elif fid == "geoffrey":
        canvas[0:2, 8:W - 8] = pal["w"]
        canvas[2:H - 8, 1:5] = pal["w"]
        canvas[2:H - 8, W - 5:W - 1] = pal["w"]
    elif hair == "receding":
        canvas[0:4, 9:W - 9] = hair_c
        canvas[4:8, 2:6] = hair_c
        canvas[4:8, W - 6:W - 2] = hair_c
    elif hair == "bald":
        pass
    elif hair == "cap":
        canvas[:8, 3:W - 3] = pal["C"]
        canvas[7:10, 2:W - 2] = pal["C"]
    elif hair == "bangs":
        canvas[:6, 3:W - 3] = hair_c
    else:
        canvas[:6, 4:W - 4] = hair_c
        canvas[6:9, 3:7] = hair_c
        canvas[6:9, W - 7:W - 3] = hair_c
    # Eyes. Not a dot: white, iris, pupil. Placed before the hair so Fei-Fei's
    # side hair can be painted around them.
    eye_y = 12 if fid == "sam" else (14 if fid == "geoffrey" else 11)
    if fid == "feifei":
        eye_y = 10
    for ex in (8, 18):
        canvas[eye_y:eye_y + 4, ex:ex + 6] = pal["W"]
        canvas[eye_y + 1:eye_y + 3, ex + 2:ex + 5] = pal["b"]
        canvas[eye_y + 1:eye_y + 3, ex + 3:ex + 5] = pal["P"]
    if hints.get("glasses") or fid in ("dario", "demis", "yann", "liang"):
        frame = pal["K"]
        for ex in (7, 17):
            canvas[eye_y - 1, ex:ex + 8] = frame
            canvas[eye_y + 4, ex:ex + 8] = frame
            canvas[eye_y - 1:eye_y + 5, ex] = frame
            canvas[eye_y - 1:eye_y + 5, ex + 7] = frame
        canvas[eye_y + 1, 14:18] = frame
    # Nose, a short column, not a pixel.
    nx = W // 2 - 1
    canvas[eye_y + 5:eye_y + 9, nx:nx + 2] = shade
    canvas[eye_y + 8, nx - 1:nx + 3] = shade
    # Mouth, two rows so it is not a dash.
    my = eye_y + 12
    if fid == "geoffrey":
        canvas[my:my + 1, 11:18] = pal["M"]
    elif fid == "dario":
        canvas[my:my + 2, 9:21] = pal["M"]
        canvas[my, 10:20] = pal["s"]
    else:
        canvas[my:my + 2, 10:20] = pal["M"]
        canvas[my, 11:19] = shade
    if hints.get("beard") == "beard" or fid == "demis":
        canvas[my + 2:H - 2, 8:W - 8] = pal["z"]
        canvas[my + 2:my + 4, 12:18] = skin
    # Blit. The crown is the top of this drawing.
    y0 = int(crown)
    x0 = int(cx - W // 2)
    h, w = canvas.shape[:2]
    for y in range(h):
        for x in range(w):
            if canvas[y, x, 3] == 0:
                continue
            yy, xx = y0 + y, x0 + x
            if 0 <= yy < img.shape[0] and 0 <= xx < img.shape[1]:
                img[yy, xx] = canvas[y, x]
    return y0 + h


def _neck(img, cx, chin, collar, pal):
    """Skin from the jaw into the collar. It stops a few pixels into the shirt."""
    if collar is None:
        return
    y1 = min(img.shape[0] - 1, int(collar) + 4)
    for y in range(int(chin), y1 + 1):
        half = 5 if y < collar else 4
        img[y, max(0, cx - half):min(img.shape[1], cx + half + 1)] = pal["skin"]


def _strip_rim(src):
    """The portrait's edge light is cyan. It is not an eye and not hair."""
    r = src[..., 0].astype(np.int16)
    g = src[..., 1].astype(np.int16)
    b = src[..., 2].astype(np.int16)
    h, w = r.shape
    edge = np.zeros((h, w), bool)
    edge[:, int(w * 0.86):] = True
    edge[:, :max(1, int(w * 0.06))] = True
    blueish = (b > r + 12) & (b > 70)
    bright = (b > r + 18) & (g > r + 6) & (b > 130) & (g > 90)
    out = src.copy()
    out[((edge & blueish) | bright) & (src[..., 3] > 10), 3] = 0
    return out


def _crop_opaque(src):
    ys, xs = np.nonzero(src[..., 3] > 40)
    if len(ys) == 0:
        return None
    return src[int(ys.min()):int(ys.max()) + 1, int(xs.min()):int(xs.max()) + 1]


def _largest(mask):
    seen = np.zeros(mask.shape, bool)
    best = []
    h, w = mask.shape
    ys, xs = np.nonzero(mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if seen[y, x]:
            continue
        q = [(y, x)]
        seen[y, x] = True
        pts = []
        while q:
            cy, cx = q.pop()
            pts.append((cy, cx))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        if len(pts) > len(best):
            best = pts
    return best


def _eye_pair(img):
    """Two eye centers as fractions of the cropped portrait. The mouth stays below them."""
    r = img[..., 0].astype(np.int16)
    g = img[..., 1].astype(np.int16)
    b = img[..., 2].astype(np.int16)
    h, w = r.shape
    luma = r.astype(np.int32) + g + b
    vis = img[..., 3] > 40
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    skin = vis & (r > 120) & (r > b + 8) & (luma > 340) & (sat >= 18)
    face = _largest(skin)
    if len(face) < 40:
        return (0.46, 0.36), (0.46, 0.64), (0.68, 0.50)
    fy = np.array([p[0] for p in face])
    fx = np.array([p[1] for p in face])
    y0, y1 = np.percentile(fy, [4, 96])
    x0, x1 = np.percentile(fx, [8, 92])
    # A beard or a pair of glasses can cut the scalp off from the cheeks.
    # The eyes are then at the bottom of that scalp, not in the middle of it.
    if (y1 - y0) / h < 0.48 and y1 / h < 0.62:
        ey0 = y1 - 0.04 * h
        ey1 = y1 + 0.14 * h
        eye_y = y1 + 0.05 * h
    # A bald forehead starts at the top of the picture, so the eyes are lower.
    # Bangs hide the forehead, so the eyes are where the skin starts.
    elif y0 / h > 0.34:
        ey0, ey1 = y0, y0 + 0.40 * (y1 - y0)
        eye_y = y0 + 0.20 * (y1 - y0)
    else:
        ey0 = y0 + 0.28 * (y1 - y0)
        ey1 = y0 + 0.62 * (y1 - y0)
        eye_y = y0 + 0.42 * (y1 - y0)
    band = np.zeros(vis.shape, bool)
    band[int(ey0):max(int(ey0) + 2, int(ey1)), int(x0):int(x1)] = True
    near = skin.copy()
    for _ in range(5):
        grown = near.copy()
        grown[1:] |= near[:-1]
        grown[:-1] |= near[1:]
        grown[:, 1:] |= near[:, :-1]
        grown[:, :-1] |= near[:, 1:]
        near = grown
    cand = band & vis & ((near & ~skin) | ((b > r + 12) & (b > 40) & (luma < 480)))
    cand[:, :int(w * 0.06)] = False
    cand[:, int(w * 0.94):] = False
    mid = (x0 + x1) / 2
    eyes = []
    for lo, hi in ((x0, mid), (mid, x1)):
        side = cand.copy()
        side[:, :int(lo)] = False
        side[:, int(hi):] = False
        if not side.any():
            continue
        yy, xx = np.nonzero(side)
        score = (520 - luma[yy, xx]) + np.maximum(0, b[yy, xx] - r[yy, xx]) * 3
        k = min(120, len(score))
        idx = np.argpartition(-score, k - 1)[:k]
        # The middle of the eye, not the brightest pixel on a glasses rim.
        eyes.append((float(np.median(yy[idx]) / h), float(np.median(xx[idx]) / w)))
    eye_y = float(eye_y / h)
    fallback = (
        (eye_y, float((x0 + 0.32 * (x1 - x0)) / w)),
        (eye_y, float((x0 + 0.68 * (x1 - x0)) / w)),
    )
    good = len(eyes) == 2
    if good:
        (ay, ax), (by, bx) = eyes
        if abs(bx - ax) < 0.10 or abs(bx - ax) > 0.55:
            good = False
        if min(ax, bx) < 0.08 or max(ax, bx) > 0.92:
            good = False
        # Eyes do not sit on the chin. A crop that ends at the lip is the exception.
        if y0 / h <= 0.34 and max(ay, by) > (y0 + 0.72 * (y1 - y0)) / h:
            good = False
    if not good:
        eyes = list(fallback)
    eyes = sorted(eyes, key=lambda e: e[1])
    # Mouth: below the eyes. A portrait cropped at the lip still has the lip under them.
    low = max(eyes[0][0], eyes[1][0])
    lip = vis & (r > g + 28) & (r > b + 22) & (luma > 100) & (luma < 420)
    lip[:int(min(h - 1, max(0, low * h + 2))), :] = False
    lip[:, :int(w * 0.28)] = False
    lip[:, int(w * 0.72):] = False
    ly, lx = np.nonzero(lip)
    if len(ly) > 15:
        mouth = (float(np.clip(ly.mean() / h, low + 0.06, 0.96)), float(lx.mean() / w))
    else:
        mouth = (float(min(0.94, low + 0.16)), float((x0 + x1) / 2 / w))
    return eyes[0], eyes[1], mouth


def _stamp(labels, y, x, lab):
    h, w = labels.shape
    if 0 <= y < h and 0 <= x < w and labels[y, x] != 0:
        labels[y, x] = lab


def _ring(labels, cy, cx, rx, ry, lab):
    for i in range(56):
        t = i / 56 * np.pi * 2
        _stamp(labels, int(round(cy + np.sin(t) * ry)), int(round(cx + np.cos(t) * rx)), lab)


def _portrait_labels(path, neck_cut, width, fid=None, glasses=False, beard=False):
    """The portrait's shapes, not its paint. Hair, skin, eyes, glasses, mouth."""
    src = np.asarray(Image.open(path).convert("RGBA"))
    if neck_cut and src.shape[0] > 0:
        cut = int(neck_cut * src.shape[0] / 1024)
        if 0 < cut < src.shape[0]:
            # Keep hair that hangs past the chin. Drop only the bare neck.
            r = src[..., 0].astype(np.int16)
            g = src[..., 1].astype(np.int16)
            b = src[..., 2].astype(np.int16)
            skin = (r > 140) & (r > g + 8) & (r > b + 12)
            src = src.copy()
            src[cut:, :, 3] = np.where(skin[cut:], 0, src[cut:, :, 3])
    src = _crop_opaque(src)
    if src is None:
        return None
    src = _crop_opaque(_strip_rim(src))
    if src is None:
        return None
    left_eye, right_eye, mouth = _eye_pair(src)
    height = max(1, int(round(src.shape[0] * width / max(1, src.shape[1]))))
    small = np.asarray(Image.fromarray(src).resize((width, height), Image.NEAREST))
    r = small[..., 0].astype(np.int16)
    g = small[..., 1].astype(np.int16)
    b = small[..., 2].astype(np.int16)
    luma = r + g + b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    vis = small[..., 3] > 40
    # Pale skin still has more red than blue. White hair does not.
    skin = vis & (r > 110) & (r > b + 8) & (luma > 280) & ~((sat < 28) & (luma > 560))
    white = vis & ~skin & (sat < 48) & (luma > 520)
    dark = vis & (luma < 200)
    h, w = small.shape[:2]
    labels = np.zeros(vis.shape, np.uint8)
    labels[skin] = 1
    labels[white] = 3
    labels[dark] = 2
    labels[vis & (labels == 0)] = 2
    # Geoffrey's white hair is the crown and the temples, not the cheek.
    if fid == "geoffrey":
        top = np.zeros(vis.shape, bool)
        top[:int(h * 0.34), :] = True
        temples = np.zeros(vis.shape, bool)
        temples[:int(h * 0.62), :int(w * 0.16)] = True
        temples[:int(h * 0.62), int(w * 0.84):] = True
        labels[(labels == 3) & (top | temples)] = 2
        # A shadow on the cheek is skin. White hair does not cross an eye.
        cheek = np.zeros(vis.shape, bool)
        cheek[int(h * 0.40):, int(w * 0.16):int(w * 0.84)] = True
        labels[(labels == 2) & cheek] = 1
    # Two hair tones, from the portrait's own light and dark, so the hair is not one bar.
    hair_px = labels == 2
    if hair_px.any() and fid != "feifei":
        med = np.median(luma[hair_px])
        labels[hair_px & (luma >= med)] = 10
    elif fid == "feifei" and hair_px.any():
        med = np.median(luma[hair_px])
        labels[hair_px & (luma >= med)] = 10
    # Frames first, then the eyes, so a ring does not cover the pupil.
    if glasses or fid in ("dario", "demis", "yann", "liang"):
        for fy, fx in (left_eye, right_eye):
            ey, ex = int(round(fy * h)), int(round(fx * w))
            rx, ry = (4, 3) if fid in ("dario", "demis") else (4, 2)
            _ring(labels, ey, ex, rx, ry, 8)
        bridge_y = int(round((left_eye[0] + right_eye[0]) / 2 * h))
        x_a = int(round(left_eye[1] * w)) + 4
        x_b = int(round(right_eye[1] * w)) - 4
        for x in range(min(x_a, x_b), max(x_a, x_b) + 1):
            _stamp(labels, bridge_y, x, 8)
    # A plus of white with an iris and a pupil. Not a filled square.
    for fy, fx in (left_eye, right_eye):
        ey, ex = int(round(fy * h)), int(round(fx * w))
        _stamp(labels, ey - 1, ex, 3)
        _stamp(labels, ey, ex - 1, 3)
        _stamp(labels, ey, ex, 4)
        _stamp(labels, ey, ex + 1, 7)
        _stamp(labels, ey + 1, ex, 4)
    my, mx = int(round(mouth[0] * h)), int(round(mouth[1] * w))
    half = max(3, w // 8)
    if not beard and fid not in ("demis", "mustafa"):
        for y in range(my - 2, my + 4):
            for x in range(mx - half, mx + half + 1):
                if 0 <= y < h and 0 <= x < w and labels[y, x] in (2, 10):
                    labels[y, x] = 1
    for x in range(mx - half, mx + half + 1):
        _stamp(labels, my, x, 6)
        _stamp(labels, my + 1, x, 6)
    if fid == "sam":
        for x in range(mx - 1, mx + 2):
            _stamp(labels, my, x, 9)
    # A short nose, so the face is not a blank oval between the eyes and the mouth.
    ny = int(round((left_eye[0] + right_eye[0]) / 2 * h))
    ny = min(h - 3, max(ny + 3, (ny + my) // 2))
    nx = int(round((left_eye[1] + right_eye[1]) / 2 * w))
    _stamp(labels, ny, nx, 11)
    _stamp(labels, ny + 1, nx, 11)
    _stamp(labels, ny + 2, nx - 1, 11)
    _stamp(labels, ny + 2, nx, 11)
    _stamp(labels, ny + 2, nx + 1, 11)
    if beard or fid in ("demis", "mustafa"):
        for y in range(my + 2, min(h - 1, my + 7)):
            shrink = (y - (my + 2)) // 2
            for x in range(mx - half + 1 + shrink, mx + half - shrink):
                if 0 <= y < h and 0 <= x < w and labels[y, x] == 1:
                    labels[y, x] = 12
    return labels, small.shape


def _paint_traced_head(img, labels, cx, crown, hints, pal):
    """Flat colours in the portrait's own shapes. The photograph is not copied."""
    h, w = labels.shape
    fid = hints.get("id")
    hair = pal["H"]
    hair_d = pal["h"]
    if fid == "feifei":
        hair = np.array([36, 26, 22, 255], np.uint8)
        hair_d = np.array([8, 6, 6, 255], np.uint8)
    if fid == "geoffrey":
        hair = pal["W"]
        hair_d = pal["w"]
    skin = pal["S"]
    iris = pal["b"]
    # A pale iris disappears into the white of the eye. Keep it a colour you can see.
    if int(iris[0]) > 110 and int(iris[2]) > 140:
        iris = np.array([52, 104, 168, 255], np.uint8)
    table = {
        1: skin,
        2: hair_d,
        3: pal["W"],
        4: iris,
        6: pal["M"],
        7: pal["P"],
        8: pal["K"],
        9: pal["T"],
        10: hair,
        11: pal["s"],
        12: pal["z"],
    }
    y0 = int(crown)
    x0 = int(cx - w // 2)
    chin = y0
    for y in range(h):
        for x in range(w):
            lab = int(labels[y, x])
            if lab == 0:
                continue
            color = table.get(lab)
            if color is None:
                continue
            yy, xx = y0 + y, x0 + x
            if 0 <= yy < img.shape[0] and 0 <= xx < img.shape[1]:
                img[yy, xx] = color
                chin = max(chin, yy)
    return chin, x0, w


def generate_person(ids, fr, hints, anim):
    """The clothed body is the pose, filled flat. The face is drawn from the portrait's shapes."""
    img = np.zeros((256, 256, 4), np.uint8)
    pal = _palette(hints)
    shirt = np.isin(ids, (4, 14, 5, 6, 15, 16))
    pants = np.isin(ids, (9, 10, 11))
    shoes = np.isin(ids, (12, 13))
    hands = np.isin(ids, (7, 8))
    img[shirt] = pal["shirt"]
    img[pants] = pal["pants"]
    img[shoes] = pal["shoe"]
    img[hands] = pal["skin"]
    _close_hem(img, ids, pal)
    # The rig's head comes off. The drawing replaces it.
    img[np.isin(ids, (1, 2, 3))] = 0
    torso = np.isin(ids, (4, 14))
    if not torso.any() or "head" not in fr:
        return img
    tys, txs = np.nonzero(torso)
    collar = int(tys.min())
    span = int(txs.max() - txs.min())
    width = int(np.clip(round(span * 0.92), 30, 40))
    if hints.get("id") == "geoffrey":
        # His shoulders are the wide part. The head sits inside them.
        width = int(np.clip(round(span * 0.66), 24, 26))
    path = hints.get("portrait")
    if not path or not os.path.isfile(path):
        return img
    traced = _portrait_labels(
        path, hints.get("neck_cut"), width, hints.get("id"),
        bool(hints.get("glasses")), hints.get("beard") == "beard",
    )
    if traced is None:
        return img
    labels, _shape = traced
    tip = fr["head"]["tip"]
    crown = int(round(tip[1]))
    cx = int(round(tip[0]))
    if anim == "walk_fwd":
        crown = int(np.clip(crown, ANCHOR_Y - 200, ANCHOR_Y - 190))
    chin, x0, w = _paint_traced_head(img, labels, cx, crown, hints, pal)
    # Neck follows the jaw, and only until it meets the shirt.
    jaw = np.nonzero(img[min(chin, img.shape[0] - 1), :, 3] > 0)[0]
    jaw = jaw[(jaw >= x0) & (jaw < x0 + w)]
    if len(jaw) >= 2:
        half = max(3, int((jaw.max() - jaw.min()) / 5))
        mid = int((jaw.min() + jaw.max()) / 2)
        for y in range(chin, min(img.shape[0], collar + 3)):
            img[y, mid - half:mid + half + 1] = pal["skin"]
    _join_fragments(img)
    return img


def _close_hem(img, ids, pal):
    """The shirt, the hips, and the legs meet as one fill.

    A jacket that hangs down between the thighs, or a waistband that pokes up
    into the shirt, reads as a second piece. The hem is the last row where the
    torso is still its full width.
    """
    torso = np.isin(ids, (4, 14))
    pants = np.isin(ids, (9, 10, 11))
    if not torso.any() or not pants.any():
        return
    widths = torso.sum(1)
    full = int(widths.max())
    if full < 8:
        return
    wide = np.nonzero(widths >= full * 0.72)[0]
    if len(wide) == 0:
        return
    hem = int(wide.max())
    txs = np.nonzero(torso.any(0))[0]
    x0, x1 = int(txs.min()), int(txs.max())
    # The tongue of shirt below that hem, between the hips, is pants.
    dangling = torso.copy()
    dangling[:hem + 1, :] = False
    dangling[:, :x0] = False
    dangling[:, x1 + 1:] = False
    img[dangling] = pal["pants"]
    # Pants that rise above the hem, anywhere under the shirt, are shirt.
    # One edge, not a step that cuts the hip.
    slit = pants.copy()
    slit[hem + 1:, :] = False
    slit[:, :x0] = False
    slit[:, x1 + 1:] = False
    img[slit] = pal["shirt"]
    # A few empty rows between the hem and the waistband still split the body.
    for x in range(x0, x1 + 1):
        shirt_ys = np.nonzero(torso[:hem + 1, x])[0]
        pant_ys = np.nonzero(pants[:, x] | dangling[:, x])[0]
        if len(shirt_ys) == 0 or len(pant_ys) == 0:
            continue
        top = int(pant_ys.min())
        bottom = int(shirt_ys.max())
        if 0 < top - bottom <= 8:
            img[bottom:top, x] = pal["shirt"]


def _join_fragments(img):
    """A foot or hand that the mask left a few pixels off the limb is still that limb."""
    op = img[..., 3] > 0
    seen = np.zeros(op.shape, bool)
    comps = []
    h, w = op.shape
    ys, xs = np.nonzero(op)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if seen[y, x]:
            continue
        q = [(y, x)]
        seen[y, x] = True
        pts = []
        while q:
            cy, cx = q.pop()
            pts.append((cy, cx))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and op[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        comps.append(pts)
    if len(comps) < 2:
        return
    comps.sort(key=len, reverse=True)
    body = np.zeros(op.shape, bool)
    for y, x in comps[0]:
        body[y, x] = True
    by, bx = np.nonzero(body)
    for frag in comps[1:]:
        if len(frag) > 900:
            continue
        best = 10 ** 9
        src = dst = None
        step = max(1, len(frag) // 30)
        for y, x in frag[::step]:
            d2 = (by - y) ** 2 + (bx - x) ** 2
            j = int(d2.argmin())
            if int(d2[j]) < best:
                best = int(d2[j])
                src = (y, x)
                dst = (int(by[j]), int(bx[j]))
        if src is None or best > 28 * 28:
            continue
        color = img[src].copy()
        y0, x0 = src
        y1, x1 = dst
        n = max(abs(y1 - y0), abs(x1 - x0), 1)
        for i in range(n + 1):
            y = int(round(y0 + (y1 - y0) * i / n))
            x = int(round(x0 + (x1 - x0) * i / n))
            img[y, x] = color
