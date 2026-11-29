import { ANIM_FALLBACKS } from "./constants.js";

/** Pick the first animation name the atlas actually has, following the fallback chain. */
export function resolveAnim(atlas, name) {
  if (!atlas?.animations) return name;
  const viaFallbacks = (n) => {
    if (atlas.animations[n]) return n;
    for (const alt of ANIM_FALLBACKS[n] || []) {
      if (atlas.animations[alt]) return alt;
      for (const alt2 of ANIM_FALLBACKS[alt] || []) if (atlas.animations[alt2]) return alt2;
    }
    return null;
  };
  const direct = viaFallbacks(name);
  if (direct) return direct;
  // Variant names fall back to their base: "heavy_punch_grappler" -> "heavy_punch".
  for (let base = name, i = base.lastIndexOf("_"); i > 0; i = base.lastIndexOf("_")) {
    base = base.slice(0, i);
    const found = viaFallbacks(base);
    if (found) return found;
  }
  return atlas.animations.idle ? "idle" : Object.keys(atlas.animations)[0];
}

/** A wide, short cell is a body on the ground, not a standing or tumbling pose. */
export function isLyingPose(frame) {
  return Boolean(frame && frame.w > 0 && frame.h < frame.w * 0.72);
}

/**
 * Feet-on-floor anchor. Lying cells and a few kicks were cropped above the
 * registered foot, so the sprite floated. Plant the bottom of those cells on
 * the floor. Hover moves (a hydrofoil, an airborne attack) keep their anchor.
 */
export function plantedAnchor(anchor, frame, { anim = "", grounded = false, hover = false } = {}) {
  if (!anchor || !frame) return anchor;
  const gap = anchor.y - frame.h;
  if (!grounded || hover || gap <= 16) return anchor;
  const lying = isLyingPose(frame) && (anim === "knockdown" || anim === "ko" || anim === "getup" || anim === "thrown");
  if (!lying && !(anim === "heavy_kick" && gap > 18)) return anchor;
  return { x: anchor.x, y: Math.max(1, frame.h - 1) };
}

/** First knockdown cell that is actually on the ground, or -1. */
export function firstLyingFrame(frames) {
  if (!frames) return -1;
  return frames.findIndex((frame) => isLyingPose(frame));
}

/** Map a move frame onto an attack animation frame, honouring a `hit` event when present. */
export function attackFrameIndex(animDef, move, moveFrame) {
  const n = animDef?.frames?.length || 1;
  if (n <= 1 || !move) return 0;
  const f = Math.max(0, moveFrame - 1);
  const hitEvent = (animDef.events || []).find((e) => e.type === "hit" || e.type === "active");
  const startupFrames = Math.max(1, (move.startup || 1) - 1);
  if (hitEvent && hitEvent.frame > 0 && hitEvent.frame < n) {
    const k = hitEvent.frame;
    // A light is already in the contact drawing on the press frame. The hitbox
    // still waits for `startup`; only the pose leads, so the jab is not an idle cell.
    if (move.kind === "light" && f < startupFrames) return k;
    if (f < startupFrames) return Math.min(k - 1, Math.floor((f / startupFrames) * k));
    // Hold the contact drawing for the active window, then play recovery out
    // to the last cell. The move leaves on the frame `total` is reached, so the
    // last drawn frame is `total - 2` in this zero-based index.
    const contactEnd = startupFrames + Math.max(1, move.active || 1);
    if (f < contactEnd) return k;
    const endF = Math.max(contactEnd, (move.total ?? contactEnd + 1) - 2);
    const span = Math.max(1, endF - contactEnd);
    const after = Math.max(0, n - 1 - k);
    return Math.min(n - 1, k + Math.floor(((f - contactEnd) / span) * after));
  }
  return Math.min(n - 1, Math.floor((f / Math.max(1, move.total || n)) * n));
}

const ONE_SHOT = new Set([
  "jump_start", "jump_land", "knockdown", "getup", "ko", "hit_high", "hit_low", "throw", "tag_in",
  "tag_out", "dash_back", "dash_fwd", "intro", "finisher", "thrown",
]);

export function isLooping(name, animDef) {
  if (typeof animDef?.loop === "boolean") return animDef.loop;
  return !ONE_SHOT.has(name);
}

/** Frame index for a time/distance-driven animation. `t` is in animation frames. */
export function cycleFrameIndex(animDef, t, name = "") {
  const n = animDef?.frames?.length || 1;
  const i = Math.floor(t);
  if (!isLooping(name, animDef)) return Math.max(0, Math.min(n - 1, i));
  return ((i % n) + n) % n;
}

export const LOCOMOTION = new Set(["walk_fwd", "walk_back", "run"]);
