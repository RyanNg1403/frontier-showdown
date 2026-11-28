import test from "node:test";
import assert from "node:assert/strict";
import { attackFrameIndex, firstLyingFrame, isLyingPose, plantedAnchor } from "../src/combat/anim.js";
import { makeMatch, until } from "./helpers.mjs";
import { cinematicEffects } from "../src/vfx/effects/cinematic.js";

const FRAMES = [
  { w: 90, h: 180 },
  { w: 100, h: 190 },
  { w: 110, h: 170 },
  { w: 140, h: 160 },
  { w: 160, h: 150 },
  { w: 120, h: 170 },
  { w: 90, h: 180 },
];

test("the contact pose holds for the active window", () => {
  const anim = { frames: FRAMES, events: [{ frame: 4, type: "hit" }] };
  const move = { startup: 9, active: 4, recovery: 20, total: 32 };
  assert.equal(attackFrameIndex(anim, move, 1), 0);
  assert.equal(attackFrameIndex(anim, move, 9), 4);
  assert.equal(attackFrameIndex(anim, move, 12), 4);
  assert.ok(attackFrameIndex(anim, move, 30) > 4);
  assert.ok(attackFrameIndex(anim, move, 32) < FRAMES.length);
});

test("a lying knockdown cell plants on the floor and a hover does not", () => {
  const lying = { w: 220, h: 90, anchor: { x: 110, y: 140 } };
  assert.equal(isLyingPose(lying), true);
  const planted = plantedAnchor(lying.anchor, lying, { anim: "knockdown", grounded: true });
  assert.equal(planted.y, 89);
  const air = plantedAnchor(lying.anchor, lying, { anim: "knockdown", grounded: false });
  assert.equal(air.y, 140);
  const foil = { w: 120, h: 160, anchor: { x: 40, y: 200 } };
  const hover = plantedAnchor(foil.anchor, foil, { anim: "special_2", grounded: true, hover: true });
  assert.equal(hover.y, 200);
});

test("a juggle in the air does not draw the flat knockdown pose", () => {
  const m = makeMatch();
  const d = m.point(1);
  d.atlas = {
    animations: {
      knockdown: {
        fps: 12,
        frames: [
          { w: 100, h: 190, anchor: { x: 40, y: 188 } },
          { w: 140, h: 180, anchor: { x: 60, y: 176 } },
          { w: 230, h: 80, anchor: { x: 120, y: 140 } },
          { w: 220, h: 60, anchor: { x: 110, y: 58 } },
        ],
      },
    },
  };
  d.setState("juggle");
  d.y = -180;
  d.anim = { name: "knockdown", t: 8 };
  assert.equal(isLyingPose(d.atlasFrame), false);
  d.y = 0;
  d.vy = 40;
  d.land(m.envFor(d), 400);
  assert.equal(d.state, "knockdown");
  assert.equal(d.anim.t, firstLyingFrame(d.atlas.animations.knockdown.frames));
  assert.equal(isLyingPose(d.atlasFrame), true);
});

test("a downed fighter pushes with a low box", () => {
  const m = makeMatch();
  const d = m.point(1);
  d.setState("knockdown");
  assert.ok(d.push.h < 80);
  assert.ok(d.push.w > 100);
  d.setState("idle");
  assert.ok(d.push.h > 140);
});

test("world_event is composed from effects that already exist", () => {
  const spawned = [];
  cinematicEffects.world_event.init(
    { x: 200, y: 400, dir: 1, opts: { lab: "deepmind" } },
    { spawn: (type, x, y, opts) => spawned.push({ type, x, y, opts }) },
  );
  const types = spawned.map((s) => s.type);
  assert.ok(types.includes("lab_beam"));
  assert.ok(types.includes("lab_pillar"));
  assert.ok(spawned.every((s) => typeof s.type === "string"));
});

test("launch still ends in knockdown", () => {
  const m = makeMatch();
  const d = m.point(1);
  d.setState("juggle");
  d.vy = 200;
  d.y = -40;
  until(m, () => d.state === "knockdown", 90);
  assert.equal(d.state, "knockdown");
});
