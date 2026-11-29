import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { allSkillClips, clipSignature, skillClip, skillDrawPose, skillTravel } from "../src/combat/skill-clips.js";
import { loadAllCharacters, discoverCharacters } from "../src/characters/index.js";
import { BTN, N, hold, makeMatch, place, tap } from "./helpers.mjs";

const roster = await discoverCharacters();
const characters = await loadAllCharacters(roster.ids);

test("every special and super has its own improved clip", () => {
  const missing = [];
  for (const c of characters) {
    for (const move of [...c.specials, c.super]) {
      if (!skillClip(c.id, move.id)) missing.push(`${c.id}:${move.id}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("improved clips do not share a motion", () => {
  const seen = new Map();
  const poses = new Map();
  for (const clip of allSkillClips()) {
    const sig = clipSignature(clip);
    assert.equal(seen.has(sig), false, `${clip.key} repeats ${seen.get(sig)}`);
    seen.set(sig, clip.key);
    const pose = [clip.windup, clip.active, clip.recover, clip.fx.shape].join("/");
    assert.equal(poses.has(pose), false, `${clip.key} shares ${pose} with ${poses.get(pose)}`);
    poses.set(pose, clip.key);
    assert.notEqual(clip.windup, clip.recover, `${clip.key} wind-up and recovery are the same pose`);
  }
});

test("improved poses stay off unless the setting is on, and a missing clip stays on the original move", () => {
  const m = makeMatch();
  const f = m.point(0);
  f.state = "attack";
  f.move = f.def.moves.get("prompt_burst");
  f.moveFrame = 4;
  f.skillArt = false;
  assert.equal(skillDrawPose(f), null);
  assert.equal(skillTravel(f), null);
  f.skillArt = true;
  const pose = skillDrawPose(f);
  assert.equal(pose.anim, "special_1", "the body plays Prompt Burst, not a shared cast pose");
  const early = pose.frame(14);
  f.moveFrame = 36;
  const later = skillDrawPose(f);
  assert.equal(later.anim, "special_1");
  assert.ok(later.frame(14) > early, `recovery should be further along the special than the wind-up (${later.frame(14)} vs ${early})`);
  f.moveFrame = 4;
  assert.ok(skillTravel(f));
  f.move = f.def.moves.get("lp");
  assert.equal(skillDrawPose(f), null);
  assert.equal(skillTravel(f), null);
});

test("a normal match steps into Prompt Burst, and turning the setting off keeps the old travel", () => {
  const off = makeMatch({ skillArt: false });
  place(off, -180, 180);
  tap(off, 0, BTN.LP); // not a special
  const specialOff = makeMatch({ skillArt: false });
  place(specialOff, -180, 180);
  specialOff.point(0).startMove(specialOff.point(0).def.moves.get("prompt_burst"), specialOff.envFor(specialOff.point(0)));
  hold(specialOff, 8);
  const xOff = specialOff.point(0).x;
  const offTypes = specialOff.log.filter((e) => e.name === "vfx").map((e) => e.payload.type);
  assert.ok(offTypes.includes("special_cast"), "skill art off keeps the original cast");
  assert.equal(offTypes.includes("skill_cast"), false);

  const on = makeMatch();
  assert.equal(on.skillArt, true);
  place(on, -180, 180);
  const fighter = on.point(0);
  fighter.startMove(fighter.def.moves.get("prompt_burst"), on.envFor(fighter));
  hold(on, 8);
  assert.ok(on.point(0).x - xOff > 8, `expected a forward step, got ${on.point(0).x} vs ${xOff}`);

  const still = makeMatch({ skillArt: false });
  place(still, -180, 180);
  still.point(0).startMove(still.point(0).def.moves.get("prompt_burst"), still.envFor(still.point(0)));
  hold(still, 8);
  assert.equal(still.point(0).x, xOff);
});

test("a single picture falls back, and a wind-up/travel/recovery sheet replaces the cast", () => {
  const bare = makeMatch({ skillArt: true });
  place(bare, -180, 180);
  const a = bare.point(0);
  a.skillArt = true;
  a.startMove(a.def.moves.get("prompt_burst"), bare.envFor(a));
  const cast = bare.log.filter((e) => e.name === "vfx").map((e) => e.payload.type);
  assert.ok(cast.includes("special_cast"));
  assert.equal(cast.includes("skill_cast"), false);

  const still = new Map([["sam-prompt-burst", { width: 8, height: 8 }]]);
  const single = makeMatch({ skillArt: true, skillImages: still });
  place(single, -180, 180);
  const lone = single.point(0);
  lone.skillArt = true;
  lone.startMove(lone.def.moves.get("prompt_burst"), single.envFor(lone));
  const loneTypes = single.log.filter((e) => e.name === "vfx").map((e) => e.payload.type);
  assert.ok(loneTypes.includes("special_cast"), "a single picture is not a skill sheet");
  assert.equal(loneTypes.includes("skill_cast"), false);

  const frames = [{}, {}, {}, {}, {}, {}];
  const images = new Map([["sam-prompt-burst", { frames, windup: 2, travel: 2, recovery: 2 }]]);
  const dressed = makeMatch({ skillImages: images });
  assert.equal(dressed.skillArt, true);
  place(dressed, -180, 180);
  const b = dressed.point(0);
  b.startMove(b.def.moves.get("prompt_burst"), dressed.envFor(b));
  const types = dressed.log.filter((e) => e.name === "vfx").map((e) => e.payload.type);
  assert.ok(types.includes("skill_cast"));
  assert.equal(types.includes("special_cast"), false);

  const hidden = makeMatch({ skillArt: false, skillImages: images });
  place(hidden, -180, 180);
  const c = hidden.point(0);
  c.startMove(c.def.moves.get("prompt_burst"), hidden.envFor(c));
  const hiddenTypes = hidden.log.filter((e) => e.name === "vfx").map((e) => e.payload.type);
  assert.ok(hiddenTypes.includes("special_cast"), "turning the setting off keeps the original Prompt Burst cast");
  assert.equal(hiddenTypes.includes("skill_cast"), false);
});

test("a tall sheet frame stays fighter-sized, and a tiny spark stays readable", async () => {
  const { sheetDrawSize, SKILL_ART_MAX } = await import("../src/vfx/effects/skill-art.js");
  const beam = sheetDrawSize({ width: 40, height: 480 }, { s: 1.45, sx: 2.6, sy: 1.8 });
  assert.ok(beam.h <= SKILL_ART_MAX * 1.05 + 0.01, `beam height ${beam.h}`);
  assert.ok(beam.w <= SKILL_ART_MAX * 1.05 + 0.01, `beam width ${beam.w}`);
  const spark = sheetDrawSize({ width: 16, height: 16 }, { s: 0.2 });
  assert.ok(Math.max(spark.w, spark.h) >= 80, `spark size ${spark.w}`);
});

test("sheet frames walk wind-up, then travel, then recovery", async () => {
  const { sheetFrame } = await import("../src/vfx/effects/skill-art.js");
  const frames = ["w0", "w1", "t0", "t1", "r0", "r1"];
  const sheet = { frames, windup: 2, travel: 2, recovery: 2 };
  assert.equal(sheetFrame(sheet, "windup", 0), "w0");
  assert.equal(sheetFrame(sheet, "windup", 0.9), "w1");
  assert.equal(sheetFrame(sheet, "travel", 0.1), "t0");
  assert.equal(sheetFrame(sheet, "travel", 0.9), "t1");
  assert.equal(sheetFrame(sheet, "recovery", 0), "r0");
  assert.equal(sheetFrame(sheet, "recovery", 0.99), "r1");
  assert.equal(sheetFrame({ frames: ["only"] }, "travel", 0), null);
});

test("settings default turns improved skill art on", async () => {
  const { DEFAULT_SETTINGS } = await import("../src/ui/core/settings.js");
  assert.equal(DEFAULT_SETTINGS.version, 3);
  assert.equal(DEFAULT_SETTINGS.gameplay.improvedSkillArt, true);
});

test("a saved version 2 turns skill art on once, and a later off stays off", async () => {
  const { createSettings } = await import("../src/ui/core/settings.js");
  const KEY = "frontier-showdown.settings.v1";
  const bag = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (bag.has(k) ? bag.get(k) : null),
    setItem: (k, v) => bag.set(k, String(v)),
    removeItem: (k) => bag.delete(k),
  };
  try {
    const fresh = createSettings();
    assert.equal(fresh.get().version, 3);
    assert.equal(fresh.get().gameplay.improvedSkillArt, true);
    assert.equal(bag.has(KEY), false);

    bag.set(KEY, JSON.stringify({
      version: 2,
      audio: { master: 0.2 },
      gameplay: { difficulty: "hard", improvedSkillArt: false },
    }));
    const upgraded = createSettings();
    assert.equal(upgraded.get().version, 3);
    assert.equal(upgraded.get().gameplay.improvedSkillArt, true);
    assert.equal(upgraded.get().gameplay.difficulty, "hard");
    assert.equal(upgraded.get().audio.master, 0.2);
    const saved = JSON.parse(bag.get(KEY));
    assert.equal(saved.version, 3);
    assert.equal(saved.gameplay.improvedSkillArt, true);

    upgraded.set("gameplay.improvedSkillArt", false);
    const again = createSettings();
    assert.equal(again.get().version, 3);
    assert.equal(again.get().gameplay.improvedSkillArt, false);
    assert.equal(again.get().audio.master, 0.2);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test("effects stay about one fighter from the body", async () => {
  const { fxPose, SKILL_FX_HIGH, SKILL_FX_LOW, SKILL_FX_REACH } = await import("../src/vfx/effects/skill-art.js");
  for (const clip of allSkillClips()) {
    for (const k of [0, 0.35, 0.7, 1]) {
      const pose = fxPose(clip.fx, k, 1, 0.5);
      assert.ok(Math.abs(pose.x) <= SKILL_FX_REACH + 0.01, `${clip.key} x ${pose.x}`);
      assert.ok(pose.y >= SKILL_FX_HIGH - 0.01 && pose.y <= SKILL_FX_LOW + 0.01, `${clip.key} y ${pose.y}`);
    }
  }
});

test("send me location stays standing and the pin is the effect", () => {
  const clip = skillClip("mark", "send_me_location");
  assert.equal(clip.body, "heavy_punch");
  const pose = skillDrawPose({
    skillArt: true,
    state: "attack",
    hidden: false,
    id: "mark",
    moveFrame: 8,
    move: { id: "send_me_location", anim: "special_1", startup: 6, active: 2, recovery: 28 },
  });
  assert.equal(pose.anim, "heavy_punch");
});

/** 8-bit RGBA, non-interlaced. Skill sheets are stored that way. */
function decodeRgbaPng(buf) {
  let o = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (o + 8 <= buf.length) {
    const len = buf.readUInt32BE(o);
    o += 4;
    const type = buf.toString("ascii", o, o + 4);
    o += 4;
    const data = buf.subarray(o, o + len);
    o += len + 4;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  assert.equal(bitDepth, 8, "skill sheets are 8-bit");
  assert.equal(colorType, 6, "skill sheets are RGBA");
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  let s = 0;
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y += 1) {
    const filter = raw[s];
    s += 1;
    const row = y * stride;
    const prev = y > 0 ? row - stride : -1;
    for (let x = 0; x < stride; x += 1) {
      const v = raw[s];
      s += 1;
      const left = x >= bpp ? out[row + x - bpp] : 0;
      const up = prev >= 0 ? out[prev + x] : 0;
      const ul = prev >= 0 && x >= bpp ? out[prev + x - bpp] : 0;
      let value = v;
      if (filter === 1) value = (v + left) & 255;
      else if (filter === 2) value = (v + up) & 255;
      else if (filter === 3) value = (v + ((left + up) >> 1)) & 255;
      else if (filter === 4) value = (v + paeth(left, up, ul)) & 255;
      else if (filter !== 0) throw new Error(`bad png filter ${filter}`);
      out[row + x] = value;
    }
  }
  return { width, height, data: out };
}

test("travel frames stay colored instead of a white flash", () => {
  const watch = [
    "dario-constitutional-barrier",
    "mark-send-me-location",
    "ilya-peak-data",
    "ilya-straight-shot",
    "ilya-feel-the-agi",
    "geoffrey-boltzmann-machine",
    "demis-alphafold",
    "chris-circuit-trace",
  ];
  for (const id of watch) {
    const png = decodeRgbaPng(readFileSync(new URL(`../assets/vfx/skills/${id}.png`, import.meta.url)));
    assert.equal(png.width, 1280, id);
    assert.equal(png.height, 160, id);
    const cell = 160;
    const frame = 3;
    let opaque = 0;
    let white = 0;
    let colored = 0;
    for (let y = 0; y < cell; y += 1) {
      for (let x = 0; x < cell; x += 1) {
        const i = (y * png.width + frame * cell + x) * 4;
        const r = png.data[i];
        const g = png.data[i + 1];
        const b = png.data[i + 2];
        const a = png.data[i + 3];
        if (a < 40) continue;
        opaque += 1;
        // A blank flash is unsaturated white. A light pin hole or highlight is not.
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max > 225 && max - min < 18) white += 1;
        else colored += 1;
      }
    }
    assert.ok(colored > 500, `${id} has only ${colored} colored pixels`);
    assert.ok(opaque > 0 && white / opaque < 0.25, `${id} is ${(white / opaque).toFixed(2)} white`);
  }
});

/** Same rewrite the game applies in `assetUrl` after a Pages build. */
function servedImage(path, rule) {
  if (!rule) return path;
  const m = path.match(/\.(png|jpe?g)$/i);
  if (!m || !rule.from?.includes(m[1].toLowerCase())) return path;
  if (!rule.dirs?.some((d) => path.startsWith(d))) return path;
  if (rule.except?.some((d) => path.startsWith(d))) return path;
  return `${path.slice(0, -m[0].length)}.${rule.to}`;
}

test("pages build serves the skill manifest and every sheet the game requests", { timeout: 120000 }, () => {
  const out = mkdtempSync(join(tmpdir(), "fs-skills-"));
  const run = spawnSync(process.execPath, ["tools/build.mjs", "--no-audio", "--out", out], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
  });
  try {
    assert.equal(run.status, 0, run.stderr?.slice(-500) || run.stdout?.slice(-500));
    const root = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    const manifestPath = join(out, "assets/vfx/skills/manifest.json");
    assert.equal(existsSync(manifestPath), true);
    assert.ok(root.hashes["assets/vfx/skills/manifest.json"]);
    const skills = JSON.parse(readFileSync(manifestPath, "utf8"));
    assert.ok(skills.sheets.length >= 60);
    for (const sheet of skills.sheets) {
      const requested = servedImage(`assets/vfx/skills/${sheet.file}`, root.formats.images);
      assert.equal(existsSync(join(out, requested)), true, requested);
      assert.ok(root.hashes[requested], requested);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("every skill sheet is eight wind-up, travel and recovery frames", () => {
  const manifest = JSON.parse(readFileSync(new URL("../assets/vfx/skills/manifest.json", import.meta.url), "utf8"));
  const keys = new Set(allSkillClips().map((clip) => clip.art));
  assert.equal(manifest.sheets.length, keys.size);
  for (const sheet of manifest.sheets) {
    assert.ok(keys.has(sheet.id), sheet.id);
    assert.ok(sheet.frames >= 6, sheet.id);
    assert.equal(sheet.windup + sheet.travel + sheet.recovery, sheet.frames, sheet.id);
    assert.ok(sheet.windup >= 2 && sheet.travel >= 2 && sheet.recovery >= 2, sheet.id);
    const buf = readFileSync(new URL(`../assets/vfx/skills/${sheet.file}`, import.meta.url));
    assert.equal(buf.readUInt32BE(16) / sheet.frames, 160, `${sheet.id} cell width`);
    assert.equal(buf.readUInt32BE(20), 160, `${sheet.id} cell height`);
  }
});
