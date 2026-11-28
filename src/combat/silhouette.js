/**
 * Hurtboxes and attack boxes that follow the drawn sprite.
 *
 * Pipeline frames are trimmed to their opaque pixels and store `anchor`, the feet point
 * inside that rect. The renderer plants `anchor` on the fighter, so the visible body
 * relative to the feet is the frame itself. Row spans measured from those pixels become
 * the hurtboxes. An authored attack box is kept when it already sits on that limb, and
 * moved onto the limb when it is clearly off the art. Damage and frame data are untouched.
 *
 * Local space matches `boxes.js`: face right, origin at the feet, y negative is up.
 */

const ALPHA = 24;
const BAND = 4;
const GAP = 10;

export function frameKey(frame) {
  return `${frame.x | 0},${frame.y | 0},${frame.w | 0},${frame.h | 0}`;
}

/** Trimmed sprite rect in local feet space. */
export function frameBounds(frame) {
  const a = frame?.anchor;
  if (!a || !(frame.w > 0) || !(frame.h > 0)) return null;
  return { x: -a.x, y: -a.y, w: frame.w, h: frame.h };
}

function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  const i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

function medianBox(boxes) {
  return {
    x: median(boxes.map((b) => b.x)),
    y: median(boxes.map((b) => b.y)),
    w: median(boxes.map((b) => b.w)),
    h: median(boxes.map((b) => b.h)),
  };
}

/** Typical body rect per pose, from the trimmed frames (no pixels required). */
export function poseBoundsFromAtlas(atlas) {
  const out = {};
  for (const name of ["idle", "crouch", "jump_air", "walk_fwd", "run"]) {
    const frames = atlas?.animations?.[name]?.frames || [];
    const boxes = frames.map(frameBounds).filter(Boolean);
    if (boxes.length) out[name] = medianBox(boxes);
  }
  return out;
}

export function referenceFor(atlas, animName) {
  if (!atlas) return null;
  if (!atlas.poseBounds) atlas.poseBounds = poseBoundsFromAtlas(atlas);
  const p = atlas.poseBounds;
  const name = animName || "";
  if (name.includes("crouch")) return p.crouch || p.idle || null;
  if (name.startsWith("air_") || name.startsWith("jump")) return p.jump_air || p.idle || null;
  return p.idle || p.crouch || null;
}

/**
 * Opaque horizontal runs in a trimmed frame.
 * `pixels` is a Uint32Array of the image (or of a strip that contains the frame).
 * `stride` is that image's width. `frame.x/y` are the rect's origin in that image.
 */
export function measureFrame(pixels, stride, frame) {
  const anchor = frame?.anchor;
  if (!anchor || !(frame.w > 0) || !(frame.h > 0) || !pixels) return null;
  const x0 = frame.x | 0;
  const y0 = frame.y | 0;
  if (x0 < 0 || y0 < 0 || x0 + frame.w > stride) return null;
  const spans = [];
  for (let y = 0; y < frame.h; y += BAND) {
    const y1 = Math.min(frame.h, y + BAND);
    const runs = [];
    let run = -1;
    for (let x = 0; x <= frame.w; x += 1) {
      let on = false;
      if (x < frame.w) {
        for (let yy = y; yy < y1; yy += 1) {
          const idx = (y0 + yy) * stride + x0 + x;
          if ((pixels[idx] >>> 24) >= ALPHA) {
            on = true;
            break;
          }
        }
      }
      if (on && run < 0) run = x;
      else if (!on && run >= 0) {
        runs.push([run, x]);
        run = -1;
      }
    }
    const merged = [];
    for (const [a, b] of runs) {
      const prev = merged[merged.length - 1];
      if (prev && a - prev[1] <= GAP) prev[1] = b;
      else merged.push([a, b]);
    }
    for (const [a, b] of merged) {
      if (b - a < 3) continue;
      spans.push({ x: a - anchor.x, y: y - anchor.y, w: b - a, h: y1 - y });
    }
  }
  return spans.length ? spans : null;
}

/** Copy measured spans onto every animation frame and cache pose bounds. */
export function installSpans(json, byKey) {
  if (!json?.animations || !byKey) return json;
  const get = (key) => (byKey instanceof Map ? byKey.get(key) : byKey[key]);
  for (const anim of Object.values(json.animations)) {
    for (const frame of anim?.frames || []) {
      if (!frame) continue;
      const spans = get(frameKey(frame));
      if (spans?.length) {
        frame.spans = spans;
        frame._hurt = null;
      }
    }
  }
  json.poseBounds = poseBoundsFromAtlas(json);
  return json;
}

function area(box) {
  return Math.max(0, box.w) * Math.max(0, box.h);
}

function areaOf(list) {
  let n = 0;
  for (const b of list) n += area(b);
  return n;
}

export function intersectionArea(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return 0;
  return (x2 - x1) * (y2 - y1);
}

function unionBox(list) {
  if (!list?.length) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of list) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function roundBox(b) {
  const x = Math.round(b.x);
  const y = Math.round(b.y);
  return { x, y, w: Math.max(1, Math.round(b.x + b.w) - x), h: Math.max(1, Math.round(b.y + b.h) - y) };
}

function xOverlap(a, b) {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
}

function similarX(a, b) {
  const overlap = xOverlap(a, b);
  if (overlap <= 0) return false;
  const minW = Math.min(a.w, b.w);
  const maxW = Math.max(a.w, b.w);
  if (overlap < minW * 0.72) return false;
  if (maxW - minW > 10 && maxW > minW * 1.18) return false;
  return true;
}

/**
 * Stack row spans into a handful of boxes. Width has to stay close, so a jab's fist
 * does not inflate the head into empty space beside it.
 */
export function spansToHurtboxes(spans) {
  if (!spans?.length) return null;
  const sorted = [...spans].sort((a, b) => a.y - b.y || a.x - b.x);
  const boxes = [];
  for (const s of sorted) {
    let best = null;
    for (const b of boxes) {
      const gap = s.y - (b.y + b.h);
      if (gap > 3 || gap < -2) continue;
      const overlap = xOverlap(b, s);
      if (overlap < Math.min(b.w, s.w) * 0.45) continue;
      if (!best || gap < best.gap) best = { b, gap, overlap };
    }
    if (!best) {
      boxes.push({ x: s.x, y: s.y, w: s.w, h: s.h });
      continue;
    }
    const b = best.b;
    // A limb sticking out of a narrower column becomes its own box, so the chest
    // does not swell sideways into the empty air beside a punch.
    if (s.w > b.w + 10 && best.overlap >= Math.min(b.w, 12)) {
      b.h = Math.max(b.y + b.h, s.y + s.h) - b.y;
      if (s.x < b.x - 4) boxes.push({ x: s.x, y: s.y, w: b.x - s.x, h: s.h });
      const right = s.x + s.w - (b.x + b.w);
      if (right > 4) boxes.push({ x: b.x + b.w, y: s.y, w: right, h: s.h });
      continue;
    }
    if (!similarX(b, s)) {
      boxes.push({ x: s.x, y: s.y, w: s.w, h: s.h });
      continue;
    }
    const x0 = Math.min(b.x, s.x);
    const y0 = Math.min(b.y, s.y);
    const x1 = Math.max(b.x + b.w, s.x + s.w);
    const y1 = Math.max(b.y + b.h, s.y + s.h);
    b.x = x0;
    b.y = y0;
    b.w = x1 - x0;
    b.h = y1 - y0;
  }
  let kept = boxes.filter((b) => b.w >= 6 && b.h >= 4 && area(b) >= 36);
  if (!kept.length) kept = boxes;
  while (kept.length > 8) {
    let best = null;
    for (let i = 0; i < kept.length; i += 1) {
      for (let j = i + 1; j < kept.length; j += 1) {
        const a = kept[i];
        const b = kept[j];
        const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        if (overlap <= 0) continue;
        const dy = Math.abs(a.y + a.h / 2 - (b.y + b.h / 2));
        const score = overlap - dy;
        if (!best || score > best.score) best = { i, j, score };
      }
    }
    if (!best) break;
    const merged = unionBox([kept[best.i], kept[best.j]]);
    kept = kept.filter((_, k) => k !== best.i && k !== best.j);
    kept.push(merged);
  }
  return kept.map(roundBox);
}

export function hurtboxesForFrame(frame) {
  if (!frame?.spans?.length) return null;
  if (frame._hurt) return frame._hurt;
  frame._hurt = spansToHurtboxes(frame.spans);
  return frame._hurt;
}

function copyBox(b) {
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

function clipBox(box, limit) {
  const x1 = Math.max(box.x, limit.x);
  const y1 = Math.max(box.y, limit.y);
  const x2 = Math.min(box.x + box.w, limit.x + limit.w);
  const y2 = Math.min(box.y + box.h, limit.y + limit.h);
  if (x2 - x1 < 8 || y2 - y1 < 8) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function expand(box, pad) {
  return { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
}

/** Parts of the sprite that stick out of the reference pose, on the side the attack aims at. */
function protrusions(spans, ref, forward) {
  if (!ref) return [];
  const edge = forward ? ref.x + ref.w : ref.x;
  const bits = [];
  for (const s of spans) {
    if (forward) {
      const x = Math.max(s.x, edge - 6);
      const right = s.x + s.w;
      if (right > edge + 2 && right - x >= 6) bits.push({ x, y: s.y, w: right - x, h: s.h });
    } else {
      const left = s.x;
      const x1 = Math.min(s.x + s.w, edge + 6);
      if (left < edge - 2 && x1 - left >= 6) bits.push({ x: left, y: s.y, w: x1 - left, h: s.h });
    }
  }
  return bits;
}

/** Lengthen a box so it reaches the opaque tip inside its vertical band. */
function extendToTip(box, spans, forward) {
  const band = { x: -8000, y: box.y, w: 16000, h: box.h };
  let tip = forward ? -Infinity : Infinity;
  let any = false;
  for (const s of spans) {
    if (intersectionArea(s, band) <= 0) continue;
    any = true;
    tip = forward ? Math.max(tip, s.x + s.w) : Math.min(tip, s.x);
  }
  if (!any) return box;
  if (forward && tip > box.x + box.w + 6) return { ...box, w: tip + 3 - box.x };
  if (!forward && tip < box.x - 6) {
    const x = tip - 3;
    return { ...box, x, w: box.x + box.w - x };
  }
  return box;
}

/**
 * Keep an authored attack box that already covers the striking limb.
 * Clip empty overhang, or move the box onto the limb when it misses the art.
 * The returned box is a new object; the move's own hitbox is never mutated.
 */
export function alignAttackBox(authored, spans, ref) {
  if (!authored || !spans?.length) return authored ? copyBox(authored) : null;
  const sprite = unionBox(spans);
  if (!sprite) return copyBox(authored);
  const aim = authored.x + authored.w * 0.5;
  let forward = aim >= 0;
  let bits = protrusions(spans, ref, forward);
  const other = protrusions(spans, ref, !forward);
  if (areaOf(other) > areaOf(bits) + 40) {
    bits = other;
    forward = !forward;
  }
  const band = { x: -8000, y: authored.y - authored.h * 0.45, w: 16000, h: authored.h * 1.9 };
  const inBand = bits.filter((s) => intersectionArea(s, band) > 0);
  const limbBits = areaOf(inBand) >= 48 ? inBand : bits;
  const limb = unionBox(limbBits.length ? limbBits : spans.filter((s) => intersectionArea(s, band) > 0)) || sprite;
  const limbInside = area(limb) > 0 ? intersectionArea(authored, limb) / area(limb) : 0;
  const onSprite = intersectionArea(authored, sprite) / area(authored);
  const limit = expand(sprite, 12);
  // A torso-sized box that already sits on the sprite should not collapse
  // onto a tiny protrusion. That was Stargate Rush's speck beside the chest.
  const kept = clipBox(authored, limit);
  if (onSprite >= 0.5 && kept && area(limb) < area(authored) * 0.35 && area(kept) / area(authored) >= 0.45) {
    return roundBox(kept);
  }
  const reached = extendToTip(authored, spans, forward);
  const clipped = clipBox(reached, limit);
  const overhang = clipped ? 1 - area(clipped) / area(reached) : 1;
  if (limbInside >= 0.55 && onSprite >= 0.28 && overhang <= 0.08) return roundBox(reached);
  if (limbInside >= 0.55 && onSprite >= 0.28 && clipped) return roundBox(clipped);

  let box = unionBox(limbBits.length ? limbBits : [limb]);
  if (!box) return clipped ? roundBox(clipped) : copyBox(authored);
  const maxW = Math.max(28, authored.w * 1.3);
  const maxH = Math.max(16, authored.h * 1.5);
  if (box.w > maxW) {
    box = forward ? { ...box, x: box.x + box.w - maxW, w: maxW } : { ...box, w: maxW };
  }
  if (box.h > maxH) {
    const mid = authored.y + authored.h / 2;
    const half = maxH / 2;
    const cy = Math.max(box.y + half, Math.min(box.y + box.h - half, mid));
    box = { ...box, y: cy - half, h: maxH };
  }
  box = { x: box.x - 3, y: box.y - 3, w: box.w + 6, h: box.h + 6 };
  const fitted = clipBox(box, limit);
  if (!fitted) return clipped ? roundBox(clipped) : copyBox(authored);
  return roundBox(fitted);
}

/**
 * Per-hit boxes (Liang's shadows) keep their size. They move only when they miss the sprite.
 */
export function nudgeIfMiss(authored, spans) {
  if (!authored || !spans?.length) return authored ? copyBox(authored) : null;
  const sprite = unionBox(spans);
  if (!sprite) return copyBox(authored);
  if (intersectionArea(authored, sprite) / area(authored) >= 0.18) return copyBox(authored);
  const cy = authored.y + authored.h / 2;
  let best = null;
  for (const s of spans) {
    const overlapY = Math.min(authored.y + authored.h, s.y + s.h) - Math.max(authored.y, s.y);
    const dy = overlapY > 0 ? 0 : Math.min(Math.abs(cy - s.y), Math.abs(cy - (s.y + s.h)));
    const score = (overlapY > 0 ? 1000 : 0) - dy + (s.x + s.w) * 0.01;
    if (!best || score > best.score) best = { s, score, overlapY };
  }
  const s = best.s;
  const x = s.x + s.w - authored.w;
  const y = best.overlapY > 0 ? authored.y : s.y + (s.h - authored.h) / 2;
  return roundBox({ x, y, w: authored.w, h: authored.h });
}
