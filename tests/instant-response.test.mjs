import test from "node:test";
import assert from "node:assert/strict";
import { BTN } from "../src/combat/constants.js";
import { InputDevices } from "../src/engine/input.js";
import { N, hold, makeMatch, place, play } from "./helpers.mjs";

/**
 * Frames after the input step until `pred` is true. 0 means the step that read
 * the input already did the thing. These are the numbers measured on main
 * before this change, kept here so a regression that puts the wait back fails:
 *
 *   LP frozen after the active window, holding forward: 7
 *   jump until the body leaves the ground: 4
 *   dash until x moves: 1, until the run: 11
 *   special until the move starts, once the motion's button is in: 0
 *   (Prompt Burst's fireball is still its authored startup, 14 steps later)
 */
function fresh() {
  const m = makeMatch();
  place(m, -400, 400);
  hold(m, 2);
  return m;
}

test("LP, jump, dash and a completed special start on the step the input is read", () => {
  const lp = fresh();
  const jab = lp.point(0);
  const jabX = jab.x;
  lp.step([{ dir: 6, buttons: BTN.LP }, N]);
  assert.equal(jab.state, "attack");
  assert.equal(jab.move.id, "lp");
  assert.equal(jab.moveFrame, 1);
  let frozen = -1;
  let activeEnded = -1;
  for (let i = 1; i <= 30 && frozen < 0; i += 1) {
    const wasActive = jab.state === "attack" && jab.moveFrame >= jab.move.startup && jab.moveFrame < jab.move.startup + jab.move.active;
    lp.step([{ dir: 6, buttons: 0 }, N]);
    const active = jab.state === "attack" && jab.move && jab.moveFrame >= jab.move.startup && jab.moveFrame < jab.move.startup + jab.move.active;
    if (activeEnded < 0 && wasActive && !active) activeEnded = i;
    if (activeEnded >= 0 && jab.state === "walk_fwd" && jab.x !== jabX) frozen = i - activeEnded;
  }
  assert.equal(frozen, 0, "a light does not leave the fighter standing still after it");

  const jump = fresh();
  const hopper = jump.point(0);
  jump.step([{ dir: 8, buttons: 0 }, N]);
  assert.equal(hopper.state, "jump");
  assert.ok(hopper.y < hopper.floorY, "jump squat frames");
  assert.ok(hopper.vy < 0);

  const dash = fresh();
  const runner = dash.point(0);
  play(dash, 0, [{ dir: 6, frames: 2 }, { dir: 5, frames: 2 }]);
  const dashX = runner.x;
  dash.step([{ dir: 6, buttons: 0 }, N]);
  assert.equal(runner.state, "run");
  assert.ok(runner.x > dashX, "dash windup frames before the body moves");

  const special = fresh();
  const caster = special.point(0);
  play(special, 0, [{ dir: 2, frames: 2 }, { dir: 3, frames: 2 }, { dir: 6, frames: 1 }]);
  special.step([{ dir: 6, buttons: BTN.LP }, N]);
  assert.equal(caster.state, "attack");
  assert.equal(caster.move.id, "prompt_burst");
  assert.equal(caster.moveFrame, 1, "the special starts on the step the motion's button arrives");
  let shot = -1;
  for (let i = 1; i <= 20 && shot < 0; i += 1) {
    special.step([N, N]);
    if (special.projectiles.length) shot = i;
  }
  assert.equal(shot, caster.move.startup - 1, "the fireball still waits its authored startup");
});

test("walk moves on the step the direction is read", () => {
  const m = fresh();
  const f = m.point(0);
  const x0 = f.x;
  m.step([{ dir: 6, buttons: 0 }, N]);
  assert.equal(f.state, "walk_fwd");
  assert.ok(f.x > x0);
});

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

test("a key, a pad button and a touch source start the action on the sample that reads them", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  const sample = (m) => {
    const input = dev.read(0);
    dev.consumeEdges();
    m.step([input, N]);
    return input;
  };

  const keyed = fresh();
  win.key("keydown", "KeyW");
  win.key("keyup", "KeyW");
  sample(keyed);
  assert.ok(keyed.point(0).y < 0, "a released jump key has already left the ground");

  const pad = new InputDevices(fakeWindow());
  const up = pad.padBindings.p1.up[0];
  pad.pollPad(0, { buttons: [up] });
  pad.pollPad(0, { buttons: [] });
  const hopped = fresh();
  const padInput = pad.read(0);
  pad.consumeEdges();
  hopped.step([padInput, N]);
  assert.equal(padInput.dir, 8);
  assert.ok(hopped.point(0).y < 0, "a gamepad tap jumps on the sample that sees it");

  const touch = new InputDevices(fakeWindow());
  let source = null;
  touch.addSource(() => source);
  const touched = fresh();
  source = { x: 0, y: 1, buttons: 0 };
  const touchInput = touch.read(0);
  touched.step([touchInput, N]);
  assert.equal(touchInput.dir, 8);
  assert.ok(touched.point(0).y < 0, "a touch up starts the jump on that sample");

  source = { x: 1, y: 0, buttons: BTN.LP };
  const poked = fresh();
  poked.step([touch.read(0), N]);
  assert.equal(poked.point(0).move?.id, "lp");
  assert.equal(poked.point(0).moveFrame, 1);
});
