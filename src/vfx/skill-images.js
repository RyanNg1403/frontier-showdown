// Loads optional improved-skill sprite sheets. A name that is not in the manifest,
// a file that fails to decode, or a picture that is not a multi-frame sheet is
// absent, so the move keeps its old effect.

import { resolveUrl } from "../platform/assets.js";

function sliceStrip(image, count) {
  const frames = [];
  const cellW = Math.floor(image.width / count);
  const cellH = image.height;
  if (cellW < 2 || cellH < 2) return frames;
  for (let i = 0; i < count; i += 1) {
    const canvas = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(cellW, cellH)
      : Object.assign(document.createElement("canvas"), { width: cellW, height: cellH });
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, i * cellW, 0, cellW, cellH, 0, 0, cellW, cellH);
    frames.push(canvas);
  }
  return frames;
}

export async function loadSkillArt(base = "/assets/vfx/skills/") {
  const images = new Map();
  if (typeof Image === "undefined") return images;
  const root = base.endsWith("/") ? base : `${base}/`;
  let sheets = [];
  try {
    const res = await fetch(resolveUrl(`${root}manifest.json`));
    if (!res.ok) return images;
    const meta = await res.json();
    sheets = Array.isArray(meta.sheets) ? meta.sheets : [];
  } catch {
    return images;
  }
  await Promise.all(sheets.map(async (entry) => {
    const id = entry?.id;
    const count = entry?.frames;
    if (!id || !(count >= 3)) return;
    try {
      const image = new Image();
      image.src = resolveUrl(`${root}${entry.file || `${id}.png`}`);
      await image.decode();
      const frames = sliceStrip(image, count);
      if (frames.length < 3) return;
      images.set(id, {
        image,
        frames,
        windup: entry.windup ?? 2,
        travel: entry.travel ?? 2,
        recovery: entry.recovery ?? 2,
      });
    } catch { /* missing sheet: that move keeps the original effect */ }
  }));
  return images;
}
