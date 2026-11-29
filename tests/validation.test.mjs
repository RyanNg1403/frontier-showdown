import test from "node:test";
import assert from "node:assert/strict";
import { BTN } from "../src/combat/constants.js";
import { isLyingPose } from "../src/combat/anim.js";
import { InputDevices } from "../src/engine/input.js";
import { N, hold, makeMatch, place, play } from "./helpers.mjs";
import { readFileSync } from "node:fs";
import sam from "../src/characters/sam.js";
import dario from "../src/characters/dario.js";

function match() {
  const m = makeMatch({ p1: [sam], p2: [dario] });
  place(m, -220, 220);
  hold(m, 2);
  return m;
}

function fakeWindow() {
  const handlers = {};
  return {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: () => {},
    key(type, code) {
      handlers[type]({ code, repeat: false, preventDefault() {}, target: { tagName: "BODY" } });
    },
  };
}

test("a tap released between samples starts the move on the next tick, and a held press is not delayed", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  const sample = (m) => {
    const input = dev.read(0);
    dev.consumeEdges();
    m.step([input, N]);
    return input;
  };

  const tapped = match();
  win.key("keydown", "KeyU");
  win.key("keyup", "KeyU");
  const tap = sample(tapped);
  assert.equal(tap.buttons & BTN.LP, BTN.LP);
  assert.equal(tapped.point(0).state, "attack");
  assert.equal(tapped.point(0).move.id, "lp");
  assert.equal(tapped.point(0).moveFrame, 1, "the released tap starts the jab on the sample that sees it");

  const held = match();
  win.key("keydown", "KeyU");
  const press = sample(held);
  assert.equal(press.buttons & BTN.LP, BTN.LP);
  assert.equal(held.point(0).moveFrame, 1, "a key that is still held starts on this tick, not the one after");
  win.key("keyup", "KeyU");
});

test("a gamepad button seen only between two steps starts the move on the next tick", () => {
  const dev = new InputDevices(fakeWindow());
  const lp = dev.padBindings.p1.LP[0];
  const m = match();
  dev.pollPad(0, { buttons: [lp] });
  dev.pollPad(0, { buttons: [] });
  const input = dev.read(0);
  dev.consumeEdges();
  m.step([input, N]);
  assert.equal(input.buttons & BTN.LP, BTN.LP);
  assert.equal(m.point(0).state, "attack");
  assert.equal(m.point(0).move.id, "lp");
  assert.equal(m.point(0).moveFrame, 1);

  const held = match();
  dev.pollPad(0, { buttons: [lp] });
  const press = dev.read(0);
  dev.consumeEdges();
  held.step([press, N]);
  assert.equal(held.point(0).moveFrame, 1, "a pad button that stays down is not delayed");
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP);
});

test("quarter-circles still need their directions across samples", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  const m = match();
  const step = () => {
    const input = dev.read(0);
    dev.consumeEdges();
    m.step([input, N]);
    return input;
  };
  win.key("keydown", "KeyS");
  step();
  step();
  win.key("keydown", "KeyD");
  step();
  step();
  win.key("keyup", "KeyS");
  step();
  win.key("keydown", "KeyU");
  step();
  assert.equal(m.point(0).move?.id, "prompt_burst", "a quarter-circle held across samples still comes out");

  const rushedWin = fakeWindow();
  const rushedDev = new InputDevices(rushedWin);
  const rushed = match();
  for (const code of ["KeyS", "KeyD", "KeyU"]) {
    rushedWin.key("keydown", code);
    rushedWin.key("keyup", code);
  }
  const one = rushedDev.read(0);
  rushedDev.consumeEdges();
  rushed.step([one, N]);
  assert.notEqual(rushed.point(0).move?.id, "prompt_burst", "one sample cannot stand in for the quarter-circle");
  assert.equal(one.buttons & BTN.LP, BTN.LP, "the punch tap itself is still seen");
});

test("a clean normal, special, jump and block start on the tick that reads the press", () => {
  const lp = match();
  lp.step([{ dir: 5, buttons: BTN.LP }, N]);
  assert.equal(lp.point(0).state, "attack");
  assert.equal(lp.point(0).move.id, "lp");
  assert.equal(lp.point(0).moveFrame, 1, "the press tick is startup frame 1, not a blank frame before it");

  for (const [bit, id] of [[BTN.HP, "hp"], [BTN.LK, "lk"], [BTN.HK, "hk"]]) {
    const m = match();
    m.step([{ dir: 5, buttons: bit }, N]);
    assert.equal(m.point(0).move?.id, id);
    assert.equal(m.point(0).moveFrame, 1);
  }

  const qcf = match();
  play(qcf, 0, [{ dir: 2, frames: 2 }, { dir: 3, frames: 2 }, { dir: 6, frames: 1 }]);
  qcf.step([{ dir: 6, buttons: BTN.LP }, N]);
  assert.equal(qcf.point(0).move?.id, "prompt_burst");
  assert.equal(qcf.point(0).moveFrame, 1, "the special starts on the tick the motion's button arrives");

  const jump = match();
  jump.step([{ dir: 8, buttons: 0 }, N]);
  assert.equal(jump.point(0).state, "jump");
  assert.ok(jump.point(0).y < 0, "the body has left the ground on the up step");

  const block = match();
  block.step([{ dir: 5, buttons: BTN.BLOCK }, N]);
  assert.equal(block.point(0).state, "block");
  block.step([{ dir: 2, buttons: BTN.BLOCK }, N]);
  assert.equal(block.point(0).state, "crouch_block");
});

test("the quarter-circle buffer still accepts a button a few frames after the motion", () => {
  for (const gap of [1, 2, 4]) {
    const m = match();
    play(m, 0, [{ dir: 2, frames: 2 }, { dir: 3, frames: 2 }, { dir: 6, frames: 2 }, { dir: 5, frames: gap }]);
    m.step([{ dir: 5, buttons: BTN.LP }, N]);
    assert.equal(m.point(0).move?.id, "prompt_burst", `gap ${gap} still completes QCF+P`);
  }
  const slow = match();
  play(slow, 0, [{ dir: 2, frames: 2 }, { dir: 5, frames: 20 }, { dir: 3 }, { dir: 6, buttons: BTN.LP }]);
  assert.notEqual(slow.point(0).move?.id, "prompt_burst", "a stalled quarter-circle does not fire");
  assert.equal(slow.point(0).move?.id, "lp", "the button itself still comes out");
});

test("a button with the jump or just after it starts the air attack on that tick", () => {
  const same = match();
  const jumped = same.point(0);
  same.step([{ dir: 8, buttons: BTN.LP }, N]);
  assert.equal(jumped.state, "attack");
  assert.equal(jumped.move.id, "j_p");
  assert.ok(jumped.y < 0, "up+LP leaves the ground and attacks on that step");

  for (const delay of [1, 2, 3]) {
    const m = match();
    const f = m.point(0);
    m.step([{ dir: 8, buttons: 0 }, N]);
    assert.equal(f.state, "jump", `delay ${delay} is already airborne`);
    assert.ok(f.y < 0);
    for (let i = 1; i <= delay; i += 1) m.step([{ dir: 8, buttons: i === delay ? BTN.LP : 0 }, N]);
    assert.equal(f.state, "attack", `delay ${delay} air attack was eaten`);
    assert.equal(f.move.id, "j_p");
    assert.ok(f.y < 0);
  }
});

test("a button during a dash starts the attack on that tick", () => {
  const m = match();
  const f = m.point(0);
  play(m, 0, [{ dir: 6, frames: 2 }, { dir: 5, frames: 3 }, { dir: 6 }]);
  assert.equal(f.state, "run");
  m.step([{ dir: 6, buttons: BTN.LP }, N]);
  assert.equal(f.state, "attack");
  assert.equal(f.move.id, "lp");
  assert.equal(f.moveFrame, 1);
});

test("tag and assist start on the tick their input completes", () => {
  const assist = makeMatch({ mode: "2v2", p1: [sam, dario], p2: [dario, sam] });
  place(assist, -220, 220);
  hold(assist, 2);
  assist.step([{ dir: 5, buttons: BTN.ASSIST }, N]);
  assert.equal(assist.sides[0].members[1].state, "assist_in");

  const tag = makeMatch({ mode: "2v2", p1: [sam, dario], p2: [dario, sam] });
  place(tag, -220, 220);
  hold(tag, 2);
  const point = tag.point(0);
  let at = -1;
  for (let i = 0; i < 12; i += 1) {
    tag.step([{ dir: 5, buttons: BTN.TAG }, N]);
    if (at < 0 && point.state === "tag_out") at = i;
  }
  assert.equal(at, 9, "a tag hold starts on the 10th frame, the frame the hold completes");

  const tap = makeMatch({ mode: "2v2", p1: [sam, dario], p2: [dario, sam] });
  place(tap, -220, 220);
  hold(tap, 2);
  tap.step([{ dir: 5, buttons: BTN.TAG }, N]);
  assert.equal(tap.sides[0].members[1].state, "bench", "holding the first frame has not tagged yet");
  tap.step([N, N]);
  assert.equal(tap.sides[0].members[1].state, "assist_in", "releasing a short tag is an assist on that tick");
});

test("a special's voice event is the press tick, and the hit is later", () => {
  const m = makeMatch({ p1: [sam], p2: [dario] });
  place(m, -80, 40);
  hold(m, 2);
  play(m, 0, [{ dir: 2, frames: 2 }, { dir: 3, frames: 2 }]);
  const press = m.frame + 1;
  m.step([{ dir: 6, buttons: BTN.LP }, N]);
  const special = m.log.filter((e) => e.name === "special");
  assert.equal(special.length, 1);
  assert.equal(special[0].frame, press);
  assert.equal(m.point(0).moveFrame, 1);
  hold(m, 80);
  const hit = m.log.find((e) => e.name === "hit");
  assert.ok(hit && hit.frame > press, "the hit is not when the voice starts");
});

test("Prompt Burst is a compact bubble and Stargate's knee stays on the body", () => {
  const burst = sam.specials.find((s) => s.id === "prompt_burst");
  assert.equal(burst.projectile.compact, true);
  assert.equal(burst.projectile.hitbox.w, 56);
  assert.equal(burst.vfx, "lab_cast");
  const gate = sam.specials.find((s) => s.id === "stargate_rush");
  const box = gate.hitbox;
  assert.ok(box.x >= -20 && box.x + box.w <= 70, "the knee stays on the torso");
  assert.ok(box.y <= -140 && box.y + box.h >= -80);
});

test("Ilya and Jensen crouch heavy kicks do not slide the body between cells", () => {
  for (const id of ["ilya", "jensen"]) {
    const atlas = JSON.parse(readFileSync(new URL(`../assets/fighters/${id}/atlas.json`, import.meta.url), "utf8"));
    const frames = atlas.animations.crouch_heavy_kick.frames;
    for (let i = 1; i < frames.length - 1; i += 1) {
      const prev = -frames[i - 1].anchor.x;
      const left = -frames[i].anchor.x;
      assert.ok(Math.abs(left - prev) <= 16, `${id} frame ${i} left edge jumped ${left - prev}px`);
    }
  }
});

test("a juggle in the air never shows the flat knockdown pose", () => {
  const m = match();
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
  d.vy = 400;
  d.anim = { name: "knockdown", t: 20 };
  for (let i = 0; i < 40 && d.y < d.floorY - 2; i += 1) {
    assert.equal(isLyingPose(d.atlasFrame), false, `lying pose while y=${d.y}`);
    m.step([N, N]);
  }
  assert.equal(d.state, "knockdown");
  assert.equal(isLyingPose(d.atlasFrame), true);
});
