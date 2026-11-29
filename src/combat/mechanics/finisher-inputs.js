import { registerMechanic } from "../mechanics.js";

/**
 * "finisher-no-jump" (fighter-level): during the finish phase the winner's up inputs don't
 * start a jump, so finishers with up in the motion (Elon's D,U,U+HK) can be entered from the
 * ground. A jump that still starts is put back on the floor.
 */
registerMechanic("finisher-no-jump", {
  update(f, env) {
    const m = env.match;
    const justLeft = f.state === "jump" && f.stateFrame <= 1;
    if (m?.phase === "finish" && m.finishSide === f.side && (f.state === "jump_start" || justLeft)) {
      f.y = f.floorY;
      f.vy = 0;
      f.vx = 0;
      f.setState("idle");
    }
  },
});
