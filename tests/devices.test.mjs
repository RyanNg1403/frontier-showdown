import test from "node:test";
import assert from "node:assert/strict";
import { InputDevices } from "../src/engine/input.js";
import { BTN } from "../src/combat/constants.js";

function fakeWindow() {
  const handlers = {};
  return {
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    removeEventListener: () => {},
    key(type, code) {
      handlers[type]({ code, repeat: false, preventDefault() {}, target: { tagName: "BODY" } });
    },
  };
}

test("keyboard: P1 WASD and buttons map to numpad directions and button bits", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  win.key("keydown", "KeyS");
  assert.equal(dev.read(0).dir, 2);
  win.key("keydown", "KeyD");
  assert.equal(dev.read(0).dir, 3);
  win.key("keyup", "KeyS");
  win.key("keydown", "KeyW");
  assert.equal(dev.read(0).dir, 9);
  win.key("keydown", "KeyU");
  win.key("keydown", "KeyL");
  const r = dev.read(0);
  assert.equal(r.buttons & BTN.LP, BTN.LP);
  assert.equal(r.buttons & BTN.BLOCK, BTN.BLOCK);
  assert.equal(dev.read(1).dir, 5, "P2 unaffected");
});

test("keyboard: P2 arrows plus numpad and laptop alternates", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  win.key("keydown", "ArrowLeft");
  win.key("keydown", "ArrowDown");
  assert.equal(dev.read(1).dir, 1);
  win.key("keydown", "Comma");
  assert.equal(dev.read(1).buttons & BTN.LP, BTN.LP);
  win.key("keydown", "Numpad2");
  assert.equal(dev.read(1).buttons & BTN.HK, BTN.HK);
});

test("keyboard: opposite directions cancel out", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  win.key("keydown", "KeyA");
  win.key("keydown", "KeyD");
  assert.equal(dev.read(0).dir, 5);
});

test("a tap released before the sample still arrives once, and a held key is not delayed", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  win.key("keydown", "KeyU");
  win.key("keyup", "KeyU");
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP, "the released tap is visible on the next sample");
  dev.consumeEdges();
  assert.equal(dev.read(0).buttons & BTN.LP, 0, "the tap does not stay down after that sample");

  win.key("keydown", "KeyU");
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP, "a key that is still held is visible on this sample");
  dev.consumeEdges();
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP, "holding it does not wait an extra sample");
  win.key("keyup", "KeyU");
  dev.consumeEdges();
  assert.equal(dev.read(0).buttons & BTN.LP, 0);
});

test("a released direction is one sample, and a held direction is not cancelled by the opposite tap", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  win.key("keydown", "KeyW");
  win.key("keyup", "KeyW");
  assert.equal(dev.read(0).dir, 8);
  dev.consumeEdges();
  assert.equal(dev.read(0).dir, 5);

  win.key("keydown", "KeyD");
  win.key("keydown", "KeyA");
  win.key("keyup", "KeyA");
  assert.equal(dev.read(0).dir, 6, "the held direction stays; the released opposite does not cancel it");
});

test("a gamepad button seen only between two polls still fires, and a held button is not delayed", () => {
  const dev = new InputDevices(fakeWindow());
  const lp = dev.padBindings.p1.LP[0];
  dev.pollPad(0, { buttons: [lp] });
  dev.pollPad(0, { buttons: [] });
  const tap = dev.read(0);
  assert.equal(tap.buttons & BTN.LP, BTN.LP, "the button was down at one poll and up at the next");
  dev.consumeEdges();
  assert.equal(dev.read(0).buttons & BTN.LP, 0, "that edge does not stay down");

  dev.pollPad(0, { buttons: [lp] });
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP, "a button that is still held is visible on this sample");
  dev.consumeEdges();
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP, "holding it does not wait an extra sample");
});

test("a stick tilt of 0.30 is a direction, and A+D does not cancel that stick", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  const pad = { connected: true, buttons: [], axes: [-0.3, 0] };
  dev.pads = () => [pad];
  assert.equal(dev.read(0).dir, 4, "0.30 is outside the deadzone");
  pad.axes = [1, 0];
  win.key("keydown", "KeyA");
  win.key("keydown", "KeyD");
  assert.equal(dev.read(0).dir, 6, "the stick stays right while A and D are both held");
});

test("a centered touch stick clears a keyboard direction", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  win.key("keydown", "KeyD");
  assert.equal(dev.read(0).dir, 6);
  dev.addSource(() => ({ x: 0, y: 0, buttons: 0 }));
  assert.equal(dev.read(0).dir, 5);
});

test("bindings are editable at runtime", () => {
  const win = fakeWindow();
  const dev = new InputDevices(win);
  dev.bindings.p1.LP = ["KeyF"];
  dev.refreshBound();
  win.key("keydown", "KeyF");
  assert.equal(dev.read(0).buttons & BTN.LP, BTN.LP);
});
