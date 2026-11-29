// Drawn signature-move art. Each clip's `fx` shape travels differently; a missing
// image never reaches this effect (the fighter keeps the original cast).

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function fade(spec, t) {
  if (spec.hold) return t < 0.08 ? t / 0.08 : 1;
  if (t < 0.06) return t / 0.06;
  if (t > 0.82) return (1 - t) / 0.18;
  return 1;
}

/** One sample of a move's effect path. `spread` is -0.5..0.5 across copies. */
export function fxPose(spec, k, dir = 1, spread = 0) {
  const t = clamp(k, 0, 1);
  const d = dir < 0 ? -1 : 1;
  const ease = t * t * (3 - 2 * t);
  let x = 0;
  let y = spec.y ?? -130;
  let s = spec.scale ?? 1;
  let rot = 0;
  let sx = spec.sx ?? 1;
  let sy = spec.sy ?? 1;
  switch (spec.shape) {
    case "rise":
      x = d * (spec.x0 + spread * (spec.rad || 40));
      y = spec.y0 + (spec.y1 - spec.y0) * ease;
      s = spec.s0 + (spec.s1 - spec.s0) * t;
      rot = spec.spin * Math.sin(t * Math.PI * 2);
      break;
    case "arc":
      x = d * (spec.x0 + (spec.x1 - spec.x0) * t + spread * 36);
      y = (spec.y ?? -80) - Math.sin(t * Math.PI) * spec.amp;
      s = spec.s0 + (spec.s1 - spec.s0) * t;
      rot = d * (t - 0.15) * spec.spin;
      break;
    case "orbit":
      x = d * Math.cos(t * (spec.bob || 2) * Math.PI * 2 + spread * 4) * spec.rad;
      y = (spec.y ?? -140) + Math.sin(t * (spec.bob || 2) * Math.PI * 2 + spread * 4) * spec.rad * 0.55;
      s = spec.scale ?? 0.7;
      rot = t * spec.spin * Math.PI * 2;
      break;
    case "grow":
      x = d * (spec.x0 + spread * 20);
      y = spec.y ?? -120;
      s = spec.s0 + (spec.s1 - spec.s0) * ease;
      rot = spec.spin * t;
      break;
    case "slam":
      x = d * spec.x0 * t;
      y = t < 0.42 ? spec.y0 : spec.y0 + (spec.y1 - spec.y0) * ((t - 0.42) / 0.58);
      s = spec.s0 + (spec.s1 - spec.s0) * Math.min(1, t * 1.3);
      rot = spread * 0.4;
      break;
    case "stretch":
      x = d * spec.x0 * (1 + t * (spec.reach || 3));
      y = (spec.y ?? -110) + spread * 28;
      s = spec.scale ?? 1;
      sx = 0.4 + t * (spec.amp || 2.4);
      sy = spec.sy ?? 0.55;
      break;
    case "rebound": {
      const u = t < 0.45 ? t / 0.45 : 1 - (t - 0.45) / 0.55;
      x = d * (spec.x0 + (spec.x1 - spec.x0) * u);
      y = (spec.y ?? -120) + Math.sin(t * Math.PI) * spec.amp;
      s = spec.s0 + (spec.s1 - spec.s0) * Math.sin(t * Math.PI);
      rot = d * spec.spin * (0.5 - t);
      break;
    }
    case "breach":
      x = d * (spec.x0 + spread * 24);
      y = spec.y1 + (spec.y0 - spec.y1) * ease;
      s = spec.s0 + (spec.s1 - spec.s0) * ease;
      rot = spec.spin * (1 - t);
      break;
    case "cone":
      x = d * (spec.x0 + (spec.x1 - spec.x0) * ease);
      y = (spec.y ?? -120) + spread * (20 + t * 50);
      s = spec.s0 + (spec.s1 - spec.s0) * t;
      sx = 0.7 + t * 1.3;
      rot = spread * 0.35;
      break;
    case "drop":
      x = d * (spec.x0 + spread * 16);
      y = spec.y0 + (spec.y1 - spec.y0) * (t < 0.7 ? ease : 1);
      s = spec.s0 + (spec.s1 - spec.s0) * Math.min(1, t * 1.2);
      rot = d * spec.spin * t;
      break;
    case "pulse":
      x = d * (spec.x0 + spread * (spec.rad || 30));
      y = (spec.y ?? -130) + Math.sin(t * Math.PI * (spec.bob || 3)) * spec.amp;
      s = (spec.scale ?? 1) * (1 + Math.sin(t * Math.PI * (spec.bob || 3)) * 0.12);
      rot = spec.spin * t * Math.PI;
      break;
    case "forward":
    default:
      x = d * (spec.x0 + (spec.x1 - spec.x0) * ease + spread * 40);
      y = (spec.y ?? -140) + Math.sin(t * Math.PI * (spec.bob || 2)) * spec.amp;
      s = spec.s0 + (spec.s1 - spec.s0) * Math.sin(Math.min(1, t) * Math.PI);
      rot = d * t * spec.spin;
      break;
  }
  return {
    x: clamp(x, -SKILL_FX_REACH, SKILL_FX_REACH),
    y: clamp(y, SKILL_FX_HIGH, SKILL_FX_LOW),
    s,
    rot,
    sx,
    sy,
    a: clamp(fade(spec, t), 0, 1),
  };
}

export function fxSamples(spec, k, dir = 1) {
  const n = Math.max(1, spec.copies || 1);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const spread = n === 1 ? 0 : i / (n - 1) - 0.5;
    out.push(fxPose(spec, k, dir, spread));
  }
  return out;
}

/** A usable sheet has distinct wind-up, travel, and recovery frames. A lone picture does not. */
export function isSkillSheet(art) {
  const frames = art?.frames;
  if (!Array.isArray(frames) || frames.length < 3) return false;
  const windup = art.windup ?? 0;
  const travel = art.travel ?? 0;
  const recovery = art.recovery ?? 0;
  return windup >= 1 && travel >= 1 && recovery >= 1 && windup + travel + recovery <= frames.length;
}

/** Frame for a phase. `u` is 0..1 through that phase. */
export function sheetFrame(sheet, phase, u = 0) {
  if (!isSkillSheet(sheet)) return null;
  const windup = sheet.windup;
  const travel = sheet.travel;
  const count = phase === "windup" ? windup : phase === "recovery" ? sheet.recovery : travel;
  const start = phase === "windup" ? 0 : phase === "recovery" ? windup + travel : windup;
  const i = start + Math.min(count - 1, Math.floor(clamp(u, 0, 0.999) * count));
  return sheet.frames[i] || sheet.frames[start] || null;
}

/** Longest side of a sheet frame, in world pixels. Tall cells must not become stage beams. */
export const SKILL_ART_MAX = 168;

/** Effect anchors stay about one fighter away from the body. Full-screen beams are not a move. */
export const SKILL_FX_REACH = 156;
export const SKILL_FX_HIGH = -214;
export const SKILL_FX_LOW = 28;

export function sheetDrawSize(image, pose = {}) {
  const w = Math.max(1, image?.width || 1);
  const h = Math.max(1, image?.height || 1);
  // Specks still have to read. A finished icon stays about a forearm long so it
  // sits on the move instead of covering the person performing it.
  const longest = Math.max(w, h);
  const s = clamp(pose.s ?? 1, longest < 64 ? 0.78 : 0.42, longest < 64 ? 1.05 : 0.72);
  const sx = clamp(pose.sx ?? 1, 0.6, 1.2);
  const sy = clamp(pose.sy ?? 1, 0.6, 1.2);
  const fit = (SKILL_ART_MAX * s) / Math.max(w, h);
  let dw = w * fit * sx;
  let dh = h * fit * sy;
  const cap = SKILL_ART_MAX * 1.05;
  const over = Math.max(dw, dh) / cap;
  if (over > 1) {
    dw /= over;
    dh /= over;
  }
  return { w: dw, h: dh };
}

/** Draw one processed effect sprite. `cam` is a normalized camera ({x, y} top-left). */
export function drawSkillPicture(ctx, cam, image, x, y, pose) {
  if (!image || !pose || pose.a <= 0.02) return;
  const zoom = cam.zoom || 1;
  const size = sheetDrawSize(image, pose);
  const sx = (x - cam.x) * zoom;
  const sy = (y - cam.y) * zoom;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(Math.round(sx), Math.round(sy));
  ctx.rotate(pose.rot || 0);
  ctx.globalAlpha = pose.a;
  ctx.drawImage(image, -(size.w * zoom) / 2, -(size.h * zoom) / 2, size.w * zoom, size.h * zoom);
  ctx.restore();
}

/** Projectile body: the travel frames of the sheet, not a single still. */
export function drawSkillProjectile(ctx, cam, sheet, proj, spec) {
  const frame = sheetFrame(sheet, "travel", ((proj.age || 0) % 36) / 36);
  if (!frame) return;
  const k = ((proj.age || 0) % 36) / 36;
  const bob = Math.sin(k * Math.PI * 2) * (spec.amp || 8);
  const rot = (spec.spin || 0.4) * k * (proj.facing || 1) * Math.PI;
  drawSkillPicture(ctx, cam, frame, proj.x, proj.y + bob, {
    s: Math.min(spec.pScale || 0.62, 0.62),
    rot,
    sx: 1,
    sy: 1,
    a: 1,
  });
}

export const skillEffects = {
  skill_cast: {
    family: "skill",
    label: "Improved skill art",
    life: 0.7,
    layer: "front",
    ignoreFreeze: true,
    init(fx) {
      fx.spec = fx.opts.fx || { shape: "forward" };
      fx.sheet = isSkillSheet(fx.opts.image) ? fx.opts.image : null;
    },
    update(fx) {
      if (fx.opts.detach) return;
      const fol = typeof fx.opts.follow === "function" ? fx.opts.follow() : null;
      if (!fol) return;
      fx.x = fol.x;
      fx.y = fol.y;
      fx.phase = fol.phase;
      fx.phaseU = fol.u;
      if (fol.facing) fx.dir = fol.facing < 0 ? -1 : 1;
    },
    direct(fx, ctx, cam) {
      if (!fx.sheet) return;
      // A projectile carries its own travel frames. The cast only shows the wind-up
      // gathering in the hand, so the throw pose is not buried under a second sticker.
      if (fx.opts.projectile && fx.phase && fx.phase !== "windup") return;
      const life = fx.life || 0.7;
      const k = clamp(fx.t / life, 0, 1);
      const phase = fx.phase || (k < 0.34 ? "windup" : k < 0.7 ? "travel" : "recovery");
      const u = fx.phaseU ?? (phase === "windup" ? k / 0.34 : phase === "travel" ? (k - 0.34) / 0.36 : (k - 0.7) / 0.3);
      const frame = sheetFrame(fx.sheet, phase, u);
      if (!frame) return;
      const samples = fxSamples(fx.spec, k, fx.dir || 1);
      for (const pose of samples) drawSkillPicture(ctx, cam, frame, fx.x + pose.x, fx.y + pose.y, pose);
    },
  },
};
