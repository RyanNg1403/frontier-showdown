import test from "node:test";
import assert from "node:assert/strict";
import sam from "../src/characters/sam.js";
import { Fighter } from "../src/combat/fighter.js";
import {
  alignAttackBox,
  frameBounds,
  hurtboxesForFrame,
  measureFrame,
  nudgeIfMiss,
  referenceFor,
  spansToHurtboxes,
} from "../src/combat/silhouette.js";

function paint(w, h, rects) {
  const pixels = new Uint32Array(w * h);
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y += 1) {
      for (let x = r.x; x < r.x + r.w; x += 1) pixels[y * w + x] = 0xff336699;
    }
  }
  return pixels;
}

/** Standing body with a fist stuck out to the right. Anchor is the feet. */
function punchFrame() {
  const w = 120;
  const h = 180;
  const pixels = paint(w, h, [
    { x: 28, y: 4, w: 24, h: 32 },
    { x: 22, y: 36, w: 40, h: 70 },
    { x: 22, y: 48, w: 86, h: 16 },
    { x: 26, y: 106, w: 32, h: 70 },
  ]);
  const frame = { x: 0, y: 0, w, h, anchor: { x: 40, y: 176 } };
  frame.spans = measureFrame(pixels, w, frame);
  return frame;
}

test("frame bounds place the feet anchor at the origin", () => {
  const b = frameBounds({ w: 91, h: 184, anchor: { x: 40, y: 183 } });
  assert.deepEqual(b, { x: -40, y: -183, w: 91, h: 184 });
});

test("hurtboxes follow a punched silhouette without inflating the head", () => {
  const frame = punchFrame();
  const boxes = spansToHurtboxes(frame.spans);
  assert.ok(boxes.length >= 2 && boxes.length <= 8, `box count ${boxes.length}`);
  const head = boxes.filter((b) => b.y < -150).sort((a, b) => a.w - b.w)[0];
  const arm = boxes.find((b) => b.x + b.w > 50);
  assert.ok(head, "head band is present");
  assert.ok(arm, "forward fist is covered");
  assert.ok(head.w < arm.w, "the head stays narrower than the extended arm");
  const sprite = frameBounds(frame);
  for (const b of boxes) {
    assert.ok(b.x >= sprite.x - 1 && b.y >= sprite.y - 1, "box stays on the sprite");
    assert.ok(b.x + b.w <= sprite.x + sprite.w + 1);
  }
});

test("a box that already covers the fist is kept, a box in empty air moves onto it", () => {
  const frame = punchFrame();
  const ref = { x: -18, y: -176, w: 48, h: 176 };
  const onFist = { x: 28, y: -128, w: 48, h: 20 };
  const kept = alignAttackBox(onFist, frame.spans, ref);
  assert.deepEqual(kept, onFist);
  assert.notEqual(kept, onFist, "move data is not mutated");

  const floating = { x: 20, y: -240, w: 70, h: 24 };
  const moved = alignAttackBox(floating, frame.spans, ref);
  assert.ok(moved.y > floating.y, "the box comes down onto the body");
  assert.ok(moved.x + moved.w > 40, "the box reaches the fist");
  assert.deepEqual(floating, { x: 20, y: -240, w: 70, h: 24 });
});

test("per-hit boxes keep their size unless they miss the sprite", () => {
  const frame = punchFrame();
  const onBody = { x: 10, y: -140, w: 40, h: 30 };
  assert.deepEqual(nudgeIfMiss(onBody, frame.spans), onBody);
  const missed = { x: 200, y: -140, w: 40, h: 30 };
  const nudged = nudgeIfMiss(missed, frame.spans);
  assert.equal(nudged.w, missed.w);
  assert.equal(nudged.h, missed.h);
  assert.ok(nudged.x < missed.x);
});

test("a fighter uses frame spans for hurtboxes and attack boxes without editing the move", () => {
  const frame = punchFrame();
  const idle = { x: 0, y: 0, w: 80, h: 180, anchor: { x: 40, y: 176 }, spans: frame.spans };
  const atlas = {
    anchor: { x: 128, y: 244 },
    animations: {
      idle: { fps: 8, loop: true, frames: [idle, idle] },
      light_punch: { fps: 20, loop: false, frames: [idle, idle, frame, frame], events: [{ frame: 2, type: "hit" }] },
    },
  };
  const before = { ...sam.normals.lp.hitbox };
  const f = new Fighter(sam, { atlas });
  f.state = "idle";
  f.anim = { name: "idle", t: 0 };
  const idleBoxes = f.localHurtboxes();
  assert.ok(idleBoxes.length >= 2);
  assert.ok(idleBoxes.some((b) => b.y < -140), "idle hurtbox reaches the head");

  f.state = "attack";
  f.move = sam.normals.lp;
  f.moveFrame = sam.normals.lp.startup;
  f.anim = { name: "light_punch", t: 0 };
  const [hit] = f.hitboxes();
  assert.ok(hit, "active frame has an attack box");
  assert.ok(hit.y + hit.h < 0 && hit.y > -200, "attack box sits on the sprite, not above it");
  assert.deepEqual(sam.normals.lp.hitbox, before);
  assert.equal(sam.normals.lp.startup, 6);
  assert.equal(sam.normals.lp.damage, 24);
  const crouch = { x: -30, y: -120, w: 70, h: 120 };
  atlas.animations.crouch = { frames: [{ w: 70, h: 120, anchor: { x: 30, y: 120 } }] };
  atlas.poseBounds = null;
  assert.deepEqual(referenceFor(atlas, "crouch_light_kick"), crouch);
  assert.deepEqual(referenceFor(atlas, "light_punch"), atlas.poseBounds.idle);
});

test("hurtboxesForFrame caches and ignores frames without spans", () => {
  assert.equal(hurtboxesForFrame(null), null);
  assert.equal(hurtboxesForFrame({ w: 10, h: 10 }), null);
});
