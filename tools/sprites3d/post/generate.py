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


def _draw_head(img, ids, fr, hints, pal, anim):
    head = np.isin(ids, (1, 2))
    if not head.any() or "head" not in fr:
        return
    tip = fr["head"]["tip"]
    crown = int(round(tip[1]))
    cx = int(round(tip[0]))
    if anim == "walk_fwd":
        # 244 - crown is the foot-to-top. Keep it inside 190–200.
        crown = int(np.clip(crown, ANCHOR_Y - 200, ANCHOR_Y - 190))
    art = _ART.get(hints.get("id"))
    if art is None:
        art = _generic(hints)
    rows = _rows(art)
    y0 = max(0, crown)
    x0 = cx - len(rows[0]) // 2
    _blit(img, art, x0, y0, pal)
    # A short neck of the same skin, stopping at the shirt. No skin on the sweater.
    torso = np.isin(ids, (4, 14))
    if not torso.any():
        return
    collar = int(np.nonzero(torso.any(1))[0].min())
    chin = y0 + len(rows) - 1
    neck_x = cx
    for y in range(chin, min(collar, img.shape[0])):
        half = 3
        x0n, x1n = neck_x - half, neck_x + half
        img[y, max(0, x0n):min(img.shape[1], x1n + 1)] = pal["skin"]


def _generic(hints):
    """The other twelve, in the same pixels, with the feature that names them."""
    hair = hints.get("hair") or "short"
    beard = hints.get("beard") == "beard"
    cap = hair == "cap"
    bald = hair == "bald"
    bangs = hair == "bangs"
    long = hair == "long"
    curls = hair == "curls"
    receding = hair == "receding" or hair == "high"
    g = "K" if hints.get("glasses") else "S"
    if curls:
        a, b = "..h.H.h.H.h.Hh..", ".hHHSSSSSSSSSHHh."
    elif bangs:
        a, b = "...HHHHHHHHHHH..", "..HHSSSSSSSSSSHH."
    elif cap:
        a, b = "..CCCCCCCCCCCCC.", ".CCCSSSSSSSSCCC."
    elif bald:
        a, b = "....SSSSSSSSSS..", "..SSSSSSSSSSSS.."
    elif receding:
        a, b = ".....HHHHHHH....", "...SSSSSSSSSS..."
    elif long:
        a, b = "..HHHHHHHHHHHH..", ".HHSSSSSSSSSSSHH"
    else:
        a, b = "...HHHHHHHHHHH..", "..HHSSSSSSSSSSHH."
    eye = f".S{g}WWbP{g}SS{g}WWbPSS."
    mouth = ".SSSSSSSMMMMSSSS.."
    chin = "..zzzSSSSSSSSzz..." if beard else "...SSSSSSSSSS...."
    rows = [a, a, b, b, eye[:18].ljust(18), ".SSSSSSSnSSSSSSS.", mouth[:18].ljust(18),
            ".SSSSSSSSSSSSSSS.", chin[:18].ljust(18), "...SSSSSSSSSS....", ".....SSSSSS......",
            "......SSSS......."]
    return "\n".join(r[:18].ljust(18) for r in rows)


def generate_person(ids, fr, hints, anim):
    """A blank cell, then one drawing. The render's colours are not used."""
    img = np.zeros((256, 256, 4), np.uint8)
    pal = _palette(hints)
    # Far limbs, then the near legs, then the shirt over the hips, then the arms.
    order = (
        (11, "pants"), (13, "shoe"), (6, "shirt"), (8, "skin"),
        (10, "pants"), (12, "shoe"),
        (4, "shirt"), (14, "shirt"),
        (5, "shirt"), (7, "skin"),
    )
    for pid, key in order:
        mask = ids == pid
        if key == "shoe":
            _shoe(img, mask, pal["shoe"])
        else:
            _paint_part(img, mask, pal[key])
    _draw_head(img, ids, fr, hints, pal, anim)
    return img
