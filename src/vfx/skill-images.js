// Loads optional improved-skill sprite sheets. A name that is not in the manifest,
// a file that fails to decode, or a picture that is not a multi-frame sheet is
// absent, so the move keeps its old effect.

import { resolveUrl } from "../platform/assets.js";

function cropContent(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { width, height } = canvas;
  let data;
  try { data = ctx.getImageData(0, 0, width, height).data; } catch { return canvas; }
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= 20) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX) return canvas;
  const pad = 8;
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const w = Math.min(width - x0, maxX - minX + 1 + pad * 2);
  const h = Math.min(height - y0, maxY - minY + 1 + pad * 2);
  if (w >= width - 2 && h >= height - 2) return canvas;
  const out = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(w, h)
    : Object.assign(document.createElement("canvas"), { width: w, height: h });
  out.getContext("2d").drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
  return out;
}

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
    frames.push(cropContent(canvas));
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
