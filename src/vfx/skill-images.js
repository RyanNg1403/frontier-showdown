// Loads the optional improved-skill pictures. A name that is not in the manifest,
// or a file that fails to decode, is simply absent so the move keeps its old effect.

import { resolveUrl } from "../platform/assets.js";

export async function loadSkillArt(base = "/assets/vfx/skills/") {
  const images = new Map();
  if (typeof Image === "undefined") return images;
  const root = base.endsWith("/") ? base : `${base}/`;
  let names = [];
  try {
    const res = await fetch(resolveUrl(`${root}manifest.json`));
    if (!res.ok) return images;
    const meta = await res.json();
    names = Array.isArray(meta.images) ? meta.images : [];
  } catch {
    return images;
  }
  await Promise.all(names.map(async (name) => {
    if (typeof name !== "string" || !name) return;
    try {
      const image = new Image();
      image.src = resolveUrl(`${root}${name}.png`);
      await image.decode();
      images.set(name, image);
    } catch { /* missing file: that move keeps the original effect */ }
  }));
  return images;
}
