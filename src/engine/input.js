import { BTN } from "../combat/constants.js";
import { dirFromAxes } from "../combat/input.js";

export const DEFAULT_BINDINGS = Object.freeze({
  p1: {
    up: ["KeyW"], down: ["KeyS"], left: ["KeyA"], right: ["KeyD"],
    LP: ["KeyU"], HP: ["KeyI"], LK: ["KeyJ"], HK: ["KeyK"],
    BLOCK: ["KeyL"], TAG: ["KeyO"], ASSIST: ["KeyP"],
  },
  p2: {
    up: ["ArrowUp"], down: ["ArrowDown"], left: ["ArrowLeft"], right: ["ArrowRight"],
    LP: ["Numpad4", "Comma"], HP: ["Numpad5", "Period"], LK: ["Numpad1", "KeyM"], HK: ["Numpad2", "Slash"],
    BLOCK: ["Numpad6", "ShiftRight"], TAG: ["Numpad8", "Semicolon"], ASSIST: ["Numpad9", "Quote"],
  },
});

const PAD_BUTTONS = { up: [12], down: [13], left: [14], right: [15], LP: [2], HP: [3], LK: [0], HK: [1], BLOCK: [5, 7], TAG: [4], ASSIST: [6] };
const clonePad = () => Object.fromEntries(Object.entries(PAD_BUTTONS).map(([k, v]) => [k, [...v]]));
const DEADZONE = 0.2;

function cloneBindings() {
  return {
    p1: Object.fromEntries(Object.entries(DEFAULT_BINDINGS.p1).map(([k, v]) => [k, [...v]])),
    p2: Object.fromEntries(Object.entries(DEFAULT_BINDINGS.p2).map(([k, v]) => [k, [...v]])),
  };
}

/** Keyboard + Gamepad API reader. Produces `{dir, buttons}` per player per step. */
export class InputDevices {
  constructor(target = window) {
    this.down = new Set();
    // Key codes that went down since the last sample. A tap that is already up
    // is still reported once; a key that is still down is read from `down`.
    this.edge = new Set();
    this.bindings = cloneBindings();
    this.padBindings = { p1: clonePad(), p2: clonePad() };
    this.listeners = new Set();
    this.padStart = [false, false];
    this.padHeld = [new Set(), new Set()];
    this.padEdge = [new Set(), new Set()];
    this.padStick = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    this.padStickEdge = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    this.padConnected = [false, false];
    this.sources = new Set();
    this.boundCodes = new Set();
    this.refreshBound();
    this.#pollPads(target);
    this.onKeyDown = (e) => {
      if (e.repeat) return;
      if (this.boundCodes.has(e.code) && !isTyping(e)) e.preventDefault();
      this.down.add(e.code);
      this.edge.add(e.code);
      for (const fn of this.listeners) fn(e.code, e);
    };
    this.onKeyUp = (e) => {
      this.down.delete(e.code);
    };
    this.onBlur = () => this.down.clear();
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.onBlur);
  }

  refreshBound() {
    this.boundCodes = new Set(Object.values(this.bindings).flatMap((b) => Object.values(b).flat()));
  }

  onKey(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Extra per-step input, e.g. on-screen touch controls: `fn(player)` returns `{x, y, buttons}` or null. */
  addSource(fn) {
    this.sources.add(fn);
    return () => this.sources.delete(fn);
  }

  /** Accepts either a code string or a list of codes for each binding. */
  isDown(codes) {
    return this.#has(this.down, codes);
  }

  /** True when any of these codes went down since the last `consumeEdges()`. */
  hasEdge(codes) {
    return this.#has(this.edge, codes);
  }

  #has(set, codes) {
    if (!codes) return false;
    if (typeof codes === "string") return set.has(codes);
    for (const c of codes) if (set.has(c)) return true;
    return false;
  }

  /**
   * Drop press edges that have already been sampled. A key or pad button that
   * is still down stays held, so the next read still sees it with no extra frame.
   */
  consumeEdges() {
    this.edge.clear();
    for (const edge of this.padEdge) edge.clear();
    this.padStickEdge = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  }

  /**
   * One Gamepad poll. `buttons` are indices that are down right now.
   * `x` and `y` are the stick, already in game axes (x > 0 right, y > 0 up).
   * A button that is down on this poll and up on the next stays in the edge
   * until the simulation step consumes it.
   */
  pollPad(player, { buttons = [], x = 0, y = 0 } = {}) {
    const slot = player === 1 ? 1 : 0;
    const held = new Set(buttons);
    const prev = this.padHeld[slot];
    for (const index of held) if (!prev.has(index)) this.padEdge[slot].add(index);
    this.padHeld[slot] = held;
    if (x) this.padStickEdge[slot].x = Math.sign(x);
    if (y) this.padStickEdge[slot].y = Math.sign(y);
    this.padStick[slot] = { x: x ? Math.sign(x) : 0, y: y ? Math.sign(y) : 0 };
  }

  /** Read every connected pad. The browser only refreshes this snapshot once per frame. */
  samplePads() {
    const pads = this.pads();
    for (let player = 0; player < 2; player += 1) {
      const pad = pads[player];
      if (!pad) {
        if (this.padConnected[player]) {
          this.padConnected[player] = false;
          this.padHeld[player] = new Set();
          this.padStick[player] = { x: 0, y: 0 };
        }
        continue;
      }
      this.padConnected[player] = true;
      const buttons = [];
      pad.buttons?.forEach((button, index) => {
        if (button?.pressed || button?.value > 0.5) buttons.push(index);
      });
      const ax = pad.axes?.[0] || 0;
      const ay = pad.axes?.[1] || 0;
      this.pollPad(player, {
        buttons,
        x: Math.abs(ax) > DEADZONE ? Math.sign(ax) : 0,
        y: Math.abs(ay) > DEADZONE ? -Math.sign(ay) : 0,
      });
    }
  }

  #pollPads(target) {
    const raf = target.requestAnimationFrame?.bind(target);
    const cancel = target.cancelAnimationFrame?.bind(target);
    if (typeof raf !== "function") return;
    const tick = () => {
      this.samplePads();
      this._padRaf = raf(tick);
    };
    this._padRaf = raf(tick);
    this._cancelPadPoll = () => {
      if (this._padRaf != null && typeof cancel === "function") cancel(this._padRaf);
      this._padRaf = null;
    };
  }

  #padDown(player, name) {
    const map = this.padBindings[player === 0 ? "p1" : "p2"];
    return (map[name] || []).some((index) => this.padHeld[player].has(index));
  }

  #padEdge(player, name) {
    const map = this.padBindings[player === 0 ? "p1" : "p2"];
    return (map[name] || []).some((index) => this.padEdge[player].has(index));
  }

  /** Current stick overrides the d-pad. A released flick counts only when the pad is centered. */
  #padAxis(player, negative, positive) {
    const stick = positive === "right" ? "x" : "y";
    const sign = positive === "right" || positive === "up" ? 1 : -1;
    let value = (this.#padDown(player, positive) ? 1 : 0) - (this.#padDown(player, negative) ? 1 : 0);
    const live = this.padStick[player][stick];
    if (live) value = live === sign ? 1 : -1;
    if (value !== 0) return value;
    const edged = (this.#padEdge(player, positive) ? 1 : 0) - (this.#padEdge(player, negative) ? 1 : 0);
    if (edged !== 0) return edged;
    const remembered = this.padStickEdge[player][stick];
    if (remembered === sign) return 1;
    if (remembered === -sign) return -1;
    return 0;
  }

  /** Held axis wins. A released tap fills an axis only when nothing is held there. */
  #axis(negative, positive) {
    const held = (this.isDown(positive) ? 1 : 0) - (this.isDown(negative) ? 1 : 0);
    if (held !== 0) return held;
    return (this.hasEdge(positive) ? 1 : 0) - (this.hasEdge(negative) ? 1 : 0);
  }

  pads() {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return [];
    return [...navigator.getGamepads()].filter((p) => p && p.connected);
  }

  read(player) {
    this.samplePads();
    const b = this.bindings[player === 0 ? "p1" : "p2"];
    let x = this.#axis(b.left, b.right);
    let y = this.#axis(b.down, b.up);
    // Keyboard opposites cancel each other. A live stick is applied after this and is not cleared.
    if (this.isDown(b.left) && this.isDown(b.right)) x = 0;
    let buttons = 0;
    for (const name of ["LP", "HP", "LK", "HK", "BLOCK", "TAG", "ASSIST"]) {
      if (this.isDown(b[name]) || this.hasEdge(b[name])) buttons |= BTN[name];
    }
    const px = this.#padAxis(player, "left", "right");
    const py = this.#padAxis(player, "down", "up");
    if (px) x = px;
    if (py) y = py;
    for (const name of ["LP", "HP", "LK", "HK", "BLOCK", "TAG", "ASSIST"]) {
      if (this.#padDown(player, name) || this.#padEdge(player, name)) buttons |= BTN[name];
    }
    if (this.padHeld[player].has(9) || this.padEdge[player].has(9)) buttons |= BTN.START;
    for (const source of this.sources) {
      const s = source(player);
      if (!s) continue;
      // A centered stick is a real reading. It clears a direction the keyboard is still holding.
      if (Number.isFinite(s.x)) x = s.x;
      if (Number.isFinite(s.y)) y = s.y;
      buttons |= s.buttons | 0;
    }
    return { dir: dirFromAxes(Math.sign(x), Math.sign(y)), buttons };
  }

  /** Rising edge of a gamepad Start button for pause, including a tap between steps. */
  startPressed(player) {
    this.samplePads();
    const slot = player === 1 ? 1 : 0;
    const now = this.padHeld[slot].has(9);
    const tapped = this.padEdge[slot].has(9);
    const edge = (now || tapped) && !this.padStart[slot];
    this.padStart[slot] = now;
    return edge;
  }

  dispose(target = window) {
    this._cancelPadPoll?.();
    target.removeEventListener("keydown", this.onKeyDown);
    target.removeEventListener("keyup", this.onKeyUp);
    target.removeEventListener("blur", this.onBlur);
  }
}

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}
