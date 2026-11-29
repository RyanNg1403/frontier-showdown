"""One generated drawing of a whole fighter. Nothing is copied from the render.

The part ids are only a pose: where the shoulder, the hip, and the foot are.
Every pixel of the hair, the face, the neck, the shirt, the arms, and the legs
is drawn here, in one palette, at one pixel size.
"""

import numpy as np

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


def generate_person(ids, fr, hints, anim):
    """A blank cell, then one drawing. The render's colours are not used."""
    img = np.zeros((256, 256, 4), np.uint8)
    pal = _palette(hints)
    shoulders = _shirt(img, ids, pal)
    if shoulders is None:
        return img
    left_s, right_s, hip_l, hip_r = shoulders
    # Legs first so the hem covers the hip, then the sleeves from inside the shoulder.
    _attached_leg(img, ids, 11, 13, hip_r, pal)
    _attached_leg(img, ids, 10, 12, hip_l, pal)
    # Shirt again over the hips so the join is cloth, not a gap.
    _shirt(img, ids, pal)
    _attached_arm(img, ids, np.isin(ids, (6, 16)), 8, right_s, pal)
    _attached_arm(img, ids, np.isin(ids, (5, 15)), 7, left_s, pal)
    head = np.isin(ids, (1, 2))
    if head.any() and "head" in fr:
        tip = fr["head"]["tip"]
        crown = int(round(tip[1]))
        cx = int(round(tip[0]))
        if anim == "walk_fwd":
            crown = int(np.clip(crown, ANCHOR_Y - 200, ANCHOR_Y - 190))
        chin = _face(img, cx, crown, hints, pal)
        torso = np.isin(ids, (4, 14))
        collar = int(np.nonzero(torso.any(1))[0].min()) if torso.any() else None
        _neck(img, cx, chin - 6, collar, pal)
    return img
