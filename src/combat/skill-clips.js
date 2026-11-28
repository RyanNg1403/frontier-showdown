/**
 * Improved-skill presentation clips. Used only while Gameplay > "Improved skill art"
 * is on. Each special and super gets its own wind-up animation, body lean, travel
 * and recovery. A missing picture falls back to the original effect; a missing clip
 * falls back to the original move.
 *
 * `travel` is added on top of the move's own velocity for those frames only, and is
 * set (not accumulated) so it cannot run away. Pose offsets are draw-space.
 */

const CLIPS = new Map();

function fx(shape, over = {}) {
  return {
    shape,
    x0: 32,
    x1: 210,
    y: -132,
    y0: -36,
    y1: -230,
    amp: 12,
    bob: 2,
    spin: 0.7,
    s0: 0.38,
    s1: 1.08,
    scale: 0.92,
    copies: 1,
    rad: 50,
    sx: 1,
    sy: 1,
    pScale: 0.76,
    hold: false,
    reach: 2.2,
    ...over,
  };
}

function add(id, move, windup, windTo, active, recover, recFrom, recTo, lean, bob, sy, sx, reach, travel, effect) {
  CLIPS.set(`${id}:${move}`, {
    windup,
    windTo,
    active,
    recover,
    recFrom,
    recTo,
    lean,
    bob,
    sy,
    sx,
    reach,
    travel: { from: travel[0], to: travel[1], vx: travel[2], vy: travel[3] || 0 },
    fx: effect,
    art: `${id}-${move.replaceAll("_", "-")}`,
  });
}

// Sam — plant and throw, rising ring, portal step, exponential dash.
add("sam", "prompt_burst", "crouch", 0.72, "snap", "dash_back", 0.1, 0.8, [-16, 18, -6], [8, -2, 3], [0.92, 1.02, 1], [1.06, 0.94, 1], [4, 18, -6], [2, 10, 140, 0], fx("forward", { x0: 20, x1: 320, y: -148, amp: 14, spin: 0.25, s0: 0.3, s1: 1.2, pScale: 0.88 }));
add("sam", "event_horizon", "jump_start", 0.85, "reverse", "jump_land", 0.2, 0.9, [-8, -22, 10], [-4, -18, 6], [1.08, 1.16, 0.94], [0.92, 0.86, 1.04], [2, 8, 0], [11, 18, 70, 160], fx("rise", { x0: 18, y0: -70, y1: -250, s0: 0.35, s1: 1.35, spin: 1.4 }));
add("sam", "stargate_rush", "dash_back", 0.55, "early", "getup", 0.15, 0.7, [-20, 24, 4], [2, -6, 8], [0.96, 1.04, 0.9], [1.1, 0.9, 1], [-8, 22, 4], [1, 6, 210, 0], fx("grow", { x0: 70, y: -150, s0: 0.2, s1: 1.45, spin: 0.15, hold: true, copies: 1 }));
add("sam", "few_thousand_days", "victory", 0.4, "sweep", "hit_high", 0.25, 0.85, [-6, 28, -14], [-2, -4, 6], [1, 0.92, 1.06], [0.96, 1.16, 0.9], [0, 26, -10], [1, 4, 90, 0], fx("stretch", { x0: 40, y: -120, amp: 3.2, reach: 4, sy: 0.42 }));

// Dario — measured step, swarm, guarding palm, terracotta rush.
add("dario", "constitutional_barrier", "block", 0.62, "hold", "crouch", 0.3, 0.75, [-4, 6, 12], [0, 2, 10], [1.02, 1.08, 0.9], [0.98, 1, 1.06], [2, 8, 0], [6, 16, 48, 0], fx("grow", { x0: 90, y: -160, s0: 0.15, s1: 1.55, spin: 0, hold: true, sy: 1.35, sx: 0.7 }));
add("dario", "country_of_geniuses", "intro", 0.48, "late", "walk_back", 0.2, 0.7, [4, 10, -8], [0, -2, 2], [1, 1, 1], [1, 1.02, 0.98], [2, 10, -4], [3, 12, 64, 0], fx("orbit", { y: -140, rad: 70, bob: 1.4, spin: 1.1, scale: 0.42, copies: 5, pScale: 0.7 }));
add("dario", "asl_safeguard", "crouch_block", 0.8, "pulse", "block", 0.35, 0.9, [8, -6, -2], [10, -8, 0], [0.9, 1.06, 1.02], [1.08, 0.96, 1], [0, 6, 2], [2, 7, -30, -90], fx("pulse", { x0: 78, y: -150, amp: 8, bob: 4, spin: 0.2, scale: 1.15, hold: true }));
add("dario", "compressed_century", "dash_fwd", 0.66, "snap", "thrown", 0.2, 0.6, [18, 30, -16], [-2, -6, 8], [0.94, 0.88, 1.08], [1.12, 1.2, 0.92], [10, 28, -12], [2, 8, 170, 0], fx("forward", { x0: 10, x1: 420, y: -110, amp: 6, bob: 1, spin: 0.05, s0: 0.5, s1: 1.4, sx: 1.4 }));

// Mark — pin lunge, low skim, shatter rush, low-poly grab.
add("mark", "send_me_location", "crouch_heavy", 0.78, "early", "throw", 0.25, 0.8, [14, 22, 6], [14, 4, 2], [0.86, 0.94, 1], [1.1, 1.04, 0.96], [6, 24, 8], [4, 12, 230, 0], fx("drop", { x0: 60, y0: -280, y1: -40, s0: 0.4, s1: 1.15, spin: 0.3 }));
add("mark", "hydrofoil_rush", "dash_fwd", 0.35, "sweep", "jump_land", 0.15, 0.85, [26, 32, 8], [6, -10, 4], [0.82, 0.78, 0.96], [1.18, 1.24, 1.04], [12, 30, 4], [3, 14, 280, -150], fx("forward", { x0: 0, x1: 260, y: -36, amp: 4, bob: 3, spin: 0.1, s0: 0.55, s1: 1.05, sy: 0.55 }));
add("mark", "move_fast", "run", 0.5, "early", "hit_low", 0.3, 0.9, [20, 26, -10], [2, -2, 8], [0.96, 0.9, 1.04], [1.08, 1.18, 0.94], [8, 22, -8], [2, 10, 320, 0], fx("cone", { x0: 30, x1: 200, y: -120, s0: 0.4, s1: 1.3, copies: 5, spin: 0.4 }));
add("mark", "metaverse_submission", "throw", 0.6, "pulse", "victory", 0.2, 0.55, [10, 16, -4], [4, 0, -6], [0.98, 1.04, 1.08], [1.02, 0.96, 1], [4, 12, 2], [1, 6, 100, 0], fx("orbit", { y: -120, rad: 36, bob: 0.6, spin: 2.2, scale: 1.05, copies: 1 }));

// Elon — cone, overhead claw, sliding pane, dive, launch.
add("elon", "not_a_flamethrower", "light_punch", 0.7, "sweep", "dash_back", 0.2, 0.75, [6, 20, -8], [0, -2, 2], [1, 0.96, 1.02], [0.96, 1.14, 1], [6, 16, -4], [4, 16, 80, 0], fx("cone", { x0: 40, x1: 180, y: -130, s0: 0.45, s1: 1.25, copies: 1, spin: 0 }));
add("elon", "mechazilla_catch", "jump_start", 0.4, "snap", "crouch", 0.45, 0.9, [-12, -28, 14], [-6, -22, 12], [1.1, 1.2, 0.86], [0.9, 0.84, 1.08], [0, 6, 2], [2, 7, 40, -380], fx("slam", { x0: 20, y0: -300, y1: -70, s0: 0.5, s1: 1.3, spin: 0.2 }));
add("elon", "armor_glass", "heavy_punch", 0.58, "late", "block", 0.4, 0.85, [8, 18, -4], [2, 0, 2], [1, 1.04, 1], [1.08, 1.16, 1.02], [4, 20, 2], [5, 14, 110, 0], fx("forward", { x0: 40, x1: 240, y: -140, amp: 0, bob: 0, spin: 0.15, s0: 0.7, s1: 1.15, sx: 0.55, sy: 1.2, pScale: 0.9 }));
add("elon", "the_walrus", "air_kick", 0.62, "sweep", "jump_land", 0.1, 0.6, [22, 34, 12], [4, 10, 6], [0.9, 0.84, 1], [1.14, 1.22, 1.04], [8, 18, 4], [2, 12, 160, 460], fx("drop", { x0: 30, y0: -200, y1: -20, s0: 0.6, s1: 1.2, spin: 0.8 }));
add("elon", "colossus_launch", "heavy_kick", 0.33, "pulse", "victory", 0.15, 0.7, [4, -18, -6], [2, -16, -2], [1, 1.14, 1.06], [1, 0.9, 0.96], [2, 6, 0], [8, 16, 60, -210], fx("rise", { x0: 10, y0: -20, y1: -280, s0: 0.45, s1: 1.4, spin: 0.3, copies: 2, rad: 28 }));

// Demis — careful placement, ribbon, echo, sweeping worlds.
add("demis", "move_37", "crouch", 0.4, "hold", "idle", 0.5, 0.9, [6, 4, 0], [12, 6, 0], [0.88, 0.94, 1], [1.06, 1.02, 1], [2, 6, 0], [8, 18, 36, 0], fx("drop", { x0: 120, y0: -240, y1: -20, s0: 0.35, s1: 0.9, spin: 0.6, hold: true }));
add("demis", "alphafold", "light_kick", 0.55, "late", "crouch_block", 0.25, 0.8, [4, 12, 8], [0, -2, 6], [1, 1.02, 0.92], [1, 1.06, 1.04], [4, 12, 2], [4, 12, 55, 0], fx("orbit", { y: -150, rad: 28, bob: 3, spin: 1.6, scale: 0.85, copies: 1, pScale: 0.7 }));
add("demis", "self_play", "dash_back", 0.8, "reverse", "dash_fwd", 0.3, 0.85, [-18, 8, 22], [2, 0, -2], [1, 1, 0.96], [1.04, 0.96, 1.12], [-12, 8, 16], [2, 8, -90, 0], fx("forward", { x0: 140, x1: 20, y: -130, amp: 10, spin: 0.4, s0: 0.8, s1: 0.4, copies: 2 }));
add("demis", "promptable_world_event", "intro", 0.75, "sweep", "victory", 0.35, 0.8, [0, 8, -4], [-2, -8, -2], [1.04, 1, 1.08], [0.98, 1.1, 1], [0, 10, 2], [3, 10, 40, -130], fx("stretch", { x0: 20, y: -160, amp: 1.6, reach: 2, sy: 0.85, copies: 3 }));

// Jensen — lob, crate roll, planted turret, spotlight.
add("jensen", "been_cooking", "crouch_heavy", 0.42, "late", "idle", 0.4, 0.85, [10, 6, 0], [16, 4, 0], [0.84, 0.96, 1], [1.12, 1.04, 1], [4, 8, 0], [6, 18, 46, 0], fx("arc", { x0: 40, x1: 280, y: -40, amp: 160, s0: 0.55, s1: 1.05, spin: 1.8, pScale: 0.85 }));
add("jensen", "dgx_delivery", "crouch", 0.88, "snap", "throw", 0.4, 0.9, [16, 24, 8], [18, 8, 4], [0.8, 0.9, 1], [1.16, 1.1, 1.02], [4, 26, 6], [3, 12, 190, 0], fx("forward", { x0: 20, x1: 200, y: -50, amp: 2, bob: 1, spin: 2.4, s0: 0.7, s1: 1, sy: 0.8 }));
add("jensen", "ai_factory", "crouch_block", 0.5, "hold", "idle", 0.55, 0.95, [4, 2, 0], [8, 4, 0], [0.92, 0.96, 1], [1.06, 1.04, 1], [2, 4, 0], [10, 22, 24, 0], fx("pulse", { x0: 110, y: -70, amp: 4, bob: 2, spin: 0.15, scale: 0.9, hold: true }));
add("jensen", "vera_rubin_keynote", "victory", 0.72, "early", "intro", 0.2, 0.6, [-10, -4, 0], [-8, -2, 0], [1.1, 1.04, 1.02], [0.94, 1, 1], [0, 4, 0], [2, 8, 20, -70], fx("slam", { x0: 80, y0: -340, y1: -40, s0: 0.3, s1: 1.5, spin: 0 }));

// Ilya — spark, blink strike, closed-eye counter, aurora.
add("ilya", "peak_data", "light_punch", 0.42, "late", "walk_back", 0.35, 0.8, [4, 12, -6], [0, -2, 2], [1, 1, 1.02], [1, 1.04, 0.98], [4, 12, -6], [3, 11, 86, 0], fx("forward", { x0: 30, x1: 300, y: -160, amp: 18, bob: 4, spin: 1.2, s0: 0.25, s1: 0.7, copies: 3, pScale: 0.55 }));
add("ilya", "straight_shot", "dash_back", 0.28, "snap", "heavy_kick", 0.45, 0.9, [-16, 30, 6], [0, -4, 2], [1, 0.9, 1.02], [0.96, 1.2, 1], [-10, 28, 2], [1, 5, 250, 0], fx("forward", { x0: 10, x1: 360, y: -140, amp: 0, bob: 0, spin: 0, s0: 0.2, s1: 0.55, sx: 2.2 }));
add("ilya", "ilya_saw", "crouch", 0.25, "hold", "heavy_punch", 0.6, 0.95, [12, 2, -8], [16, 8, 0], [0.84, 0.98, 1.04], [1.08, 1, 0.96], [0, 4, 8], [4, 14, -20, -50], fx("grow", { x0: 0, y: -210, s0: 0.2, s1: 1.3, spin: 0.4, hold: true }));
add("ilya", "feel_the_agi", "victory", 0.22, "pulse", "jump_land", 0.3, 0.75, [-4, -12, 6], [-4, -20, 4], [1.06, 1.16, 0.96], [0.96, 0.9, 1.04], [0, 4, 0], [6, 14, 30, -190], fx("rise", { x0: -20, y0: -40, y1: -260, s0: 0.6, s1: 1.5, spin: 0.2, copies: 2, rad: 70 }));

// Arthur — wind bands, inward pull, heavy dive, many strikes.
add("arthur", "mistral_gust", "heavy_kick", 0.7, "sweep", "dash_back", 0.4, 0.9, [8, 22, -12], [0, -2, 4], [0.98, 0.92, 1.04], [1.04, 1.16, 0.96], [6, 18, -8], [4, 14, 96, 0], fx("cone", { x0: 20, x1: 260, y: -100, s0: 0.3, s1: 0.8, copies: 4, spin: 0.1 }));
add("arthur", "magnet_link", "light_punch", 0.88, "reverse", "crouch", 0.5, 0.85, [2, -14, 10], [0, 2, 8], [1, 1.04, 0.9], [1, 0.94, 1.08], [8, -6, 2], [6, 16, -70, 0], fx("rebound", { x0: 40, x1: 220, y: -140, amp: 16, s0: 0.4, s1: 0.9, spin: 1 }));
add("arthur", "le_chonk", "jump_air", 0.45, "early", "air_attack", 0.3, 0.8, [16, 28, 18], [2, 12, 8], [0.92, 0.8, 0.88], [1.1, 1.2, 1.12], [4, 10, 6], [1, 10, 40, 400], fx("slam", { x0: 16, y0: -180, y1: 10, s0: 0.7, s1: 1.35, spin: 0.4 }));
add("arthur", "chinchilla_optimal", "dash_fwd", 0.22, "pulse", "heavy_kick", 0.55, 0.95, [14, 20, 6], [-2, -4, 2], [0.96, 0.9, 1.02], [1.1, 1.14, 1], [8, 16, 4], [2, 20, 150, 0], fx("forward", { x0: 20, x1: 180, y: -120, amp: 22, bob: 6, spin: 0.8, s0: 0.35, s1: 0.7, copies: 4 }));

// Andrej — split tokens, loose aura, tumbling cube, falling block.
add("andrej", "tokenizer", "light_kick", 0.38, "late", "idle", 0.45, 0.9, [2, 14, 0], [0, -2, 0], [1, 1, 1], [1, 1.08, 1], [2, 14, 0], [4, 12, 76, 0], fx("cone", { x0: 50, x1: 240, y: -140, s0: 0.55, s1: 0.4, copies: 3, spin: 0.6, pScale: 0.5 }));
add("andrej", "vibe_coding", "victory", 0.88, "hold", "dazed", 0.2, 0.7, [-8, -2, 8], [-6, -2, 2], [1.08, 1.04, 0.96], [0.94, 1, 1.06], [0, 2, 4], [2, 8, 16, -60], fx("orbit", { y: -150, rad: 64, bob: 2.2, spin: 0.8, scale: 0.55, copies: 3 }));
add("andrej", "rubiks_rotation", "jump_start", 0.68, "reverse", "crouch", 0.2, 0.65, [-6, -20, 16], [-2, -14, 14], [1.06, 1.14, 0.84], [0.94, 0.88, 1.1], [2, 8, 0], [2, 8, 50, -360], fx("orbit", { y: -160, rad: 24, bob: 1, spin: 3.4, scale: 1.1, copies: 1 }));
add("andrej", "microgpt", "intro", 0.3, "sweep", "heavy_punch", 0.7, 0.98, [0, 12, 18], [-4, -2, 2], [1.04, 1, 0.96], [0.98, 1.06, 1.08], [0, 8, 10], [4, 14, 70, 0], fx("slam", { x0: 90, y0: -320, y1: -50, s0: 0.35, s1: 1.45, spin: 0.15 }));

// Yann — ground sweep, overhead plane, cake drop, ghost cube.
add("yann", "convolution", "crouch_light", 0.82, "sweep", "crouch", 0.55, 0.95, [18, 12, 16], [20, 10, 16], [0.78, 0.86, 0.8], [1.2, 1.14, 1.16], [8, 14, 6], [6, 18, 110, 0], fx("forward", { x0: 10, x1: 300, y: -22, amp: 3, bob: 2, spin: 0.2, s0: 0.5, s1: 0.85, sy: 0.4, pScale: 0.6 }));
add("yann", "rc_air_strike", "light_punch", 0.25, "early", "jump_start", 0.4, 0.8, [0, -8, -16], [0, -12, -6], [1, 1.06, 1.1], [1, 0.96, 0.94], [4, 6, 2], [3, 10, 40, -210], fx("arc", { x0: 20, x1: 340, y: -60, amp: 200, s0: 0.4, s1: 0.75, spin: 0.9, pScale: 0.65 }));
add("yann", "cake_analogy", "crouch_heavy", 0.9, "late", "idle", 0.6, 0.95, [12, 6, 2], [18, 8, 2], [0.82, 0.94, 1], [1.14, 1.06, 1], [2, 6, 0], [8, 16, 42, 0], fx("drop", { x0: 100, y0: -260, y1: -16, s0: 0.45, s1: 1, spin: 0.25, hold: true }));
add("yann", "jepa", "block", 0.3, "pulse", "hit_high", 0.45, 0.85, [-6, 4, -12], [0, -2, 4], [1.02, 1, 1.06], [1, 1.04, 0.96], [2, 8, -4], [2, 9, 56, 0], fx("orbit", { y: -150, rad: 42, bob: 0.5, spin: 0.4, scale: 0.95, copies: 4 }));

// Liang — spark parry, thin dart, three rushes, whale from below.
add("liang", "aha_moment", "crouch_block", 0.28, "hold", "heavy_punch", 0.72, 0.98, [6, -2, 14], [6, 2, 0], [0.94, 1, 1.02], [1.04, 1, 0.98], [0, 2, 10], [2, 8, -36, 0], fx("grow", { x0: 24, y: -170, s0: 0.15, s1: 0.85, spin: 1.8, copies: 1 }));
add("liang", "latent_attention", "light_kick", 0.72, "late", "dash_back", 0.15, 0.55, [2, 16, -10], [0, -2, 2], [1, 0.98, 1.02], [0.98, 1.12, 0.94], [2, 16, -8], [5, 13, 96, 0], fx("forward", { x0: 16, x1: 380, y: -145, amp: 2, bob: 1, spin: 0.05, s0: 0.2, s1: 0.45, sx: 2.6, pScale: 0.5 }));
add("liang", "group_relative", "dash_fwd", 0.48, "snap", "hit_low", 0.2, 0.7, [22, 28, 4], [2, -6, 6], [0.94, 0.86, 1.02], [1.12, 1.2, 1], [10, 24, 0], [2, 12, 300, 0], fx("cone", { x0: 16, x1: 160, y: -110, s0: 0.4, s1: 0.95, copies: 3, spin: 0.25 }));
add("liang", "whale_breach", "crouch", 0.58, "early", "victory", 0.25, 0.65, [8, -16, -8], [12, -24, -4], [0.86, 1.18, 1.08], [1.1, 0.88, 0.96], [2, 4, 0], [6, 14, 24, -240], fx("breach", { x0: 40, y0: -250, y1: 20, s0: 0.4, s1: 1.6, spin: 0.15 }));

// Mustafa — dome, tide, lagging partner, spilling case.
add("mustafa", "containment_field", "block", 0.85, "hold", "crouch_block", 0.4, 0.9, [-2, 4, 8], [0, 2, 8], [1.04, 1.08, 0.92], [0.98, 1.06, 1.08], [2, 6, 0], [8, 18, 22, 0], fx("grow", { x0: 100, y: -90, s0: 0.2, s1: 1.7, spin: 0.1, hold: true, sy: 0.7 }));
add("mustafa", "coming_wave", "heavy_kick", 0.48, "sweep", "dash_back", 0.55, 0.95, [12, 24, -8], [4, 2, 4], [0.94, 0.86, 1], [1.08, 1.22, 1], [6, 20, -6], [4, 16, 120, 0], fx("forward", { x0: 0, x1: 340, y: -28, amp: 8, bob: 1, spin: 0.1, s0: 0.6, s1: 1.15, sy: 0.45, sx: 1.5 }));
add("mustafa", "copilot", "intro", 0.58, "late", "walk_fwd", 0.25, 0.7, [2, 6, 4], [0, -2, 0], [1.02, 1, 1], [1, 1.02, 1.04], [2, 8, 6], [6, 14, 44, 0], fx("forward", { x0: -40, x1: 160, y: -150, amp: 12, bob: 2, spin: 0.5, s0: 0.45, s1: 0.8, pScale: 0.6 }));
add("mustafa", "modern_turing_test", "light_punch", 0.6, "pulse", "victory", 0.4, 0.75, [4, 8, -4], [0, -4, -2], [1, 1.04, 1.08], [1, 0.98, 0.96], [4, 8, 0], [3, 12, 74, 0], fx("orbit", { y: -130, rad: 80, bob: 1.7, spin: 1.3, scale: 0.4, copies: 6 }));

// Geoffrey — return wave, blink away, jitter cloud, two palms.
add("geoffrey", "backpropagation", "block", 0.45, "reverse", "heavy_punch", 0.65, 0.95, [-8, 6, 16], [0, 2, 0], [1.02, 1, 1.04], [1, 0.98, 1.06], [6, -4, 12], [3, 10, -80, 0], fx("rebound", { x0: 30, x1: 260, y: -125, amp: 20, s0: 0.45, s1: 1, spin: 0.6 }));
add("geoffrey", "dropout", "dash_back", 0.42, "snap", "jump_land", 0.35, 0.8, [-22, 6, 4], [2, -8, 6], [1, 0.96, 0.94], [1.06, 0.9, 1], [-14, 6, 0], [2, 8, -170, 0], fx("grow", { x0: 0, y: -140, s0: 0.9, s1: 0.05, spin: 2, hold: false }));
add("geoffrey", "boltzmann_machine", "light_kick", 0.2, "pulse", "idle", 0.3, 0.75, [2, 4, 0], [0, -6, 0], [1, 1.02, 1], [1, 1, 1], [2, 6, 0], [5, 14, 52, -40], fx("orbit", { y: -170, rad: 18, bob: 5, spin: 2.8, scale: 0.62, copies: 1, pScale: 0.7 }));
add("geoffrey", "forward_forward", "heavy_punch", 0.82, "sweep", "dash_fwd", 0.25, 0.7, [10, 24, 16], [0, -2, -2], [1, 0.94, 0.98], [1.06, 1.18, 1.1], [8, 22, 12], [4, 14, 210, 0], fx("forward", { x0: 20, x1: 300, y: -130, amp: 0, bob: 0, spin: 0, s0: 0.55, s1: 1.2, copies: 2 }));

// Noam — locking beam, floor ring, repeated stabs, flashing gates.
add("noam", "attention", "light_punch", 0.78, "late", "block", 0.5, 0.9, [2, 14, -2], [0, -2, 2], [1, 1.02, 1.02], [1, 1.1, 1], [6, 18, 2], [4, 12, 66, 0], fx("stretch", { x0: 36, y: -145, amp: 4.2, reach: 5, sy: 0.28 }));
add("noam", "mixture_of_experts", "crouch", 0.15, "hold", "idle", 0.35, 0.8, [8, 4, 0], [10, 4, 0], [0.9, 0.96, 1], [1.08, 1.04, 1], [0, 2, 0], [6, 16, 12, 0], fx("grow", { x0: 0, y: -16, s0: 0.3, s1: 1.4, spin: 0.3, hold: true, sy: 0.35, sx: 1.6 }));
add("noam", "one_write_head", "dash_fwd", 0.72, "early", "hit_high", 0.15, 0.55, [18, 26, -6], [2, -4, 6], [0.96, 0.88, 1.04], [1.1, 1.18, 0.96], [10, 20, -4], [2, 14, 240, 0], fx("forward", { x0: 30, x1: 140, y: -125, amp: 6, bob: 8, spin: 0.3, s0: 0.4, s1: 0.85, copies: 1 }));
add("noam", "divine_benevolence", "victory", 0.58, "pulse", "intro", 0.45, 0.85, [-6, 4, 0], [-6, -2, 0], [1.08, 1.02, 1.04], [0.96, 1.04, 1], [0, 6, 0], [2, 10, 48, 0], fx("stretch", { x0: 24, y: -150, amp: 2.2, reach: 3.2, sy: 0.5, copies: 4 }));

// Chris — tile row, spanning gate, traced path, mosaic burst.
add("chris", "feature_visualization", "light_kick", 0.85, "late", "idle", 0.2, 0.6, [2, 12, 0], [0, -2, 0], [1, 1, 1], [1, 1.06, 1], [2, 12, 0], [4, 13, 84, 0], fx("forward", { x0: 40, x1: 220, y: -140, amp: 0, bob: 0, spin: 0, s0: 0.4, s1: 0.55, copies: 4, pScale: 0.48 }));
add("chris", "golden_gate", "crouch", 0.95, "hold", "block", 0.15, 0.5, [10, 6, -2], [14, 6, 0], [0.86, 0.94, 1.02], [1.12, 1.06, 1], [2, 8, 2], [8, 16, 34, 0], fx("stretch", { x0: 10, y: -90, amp: 3.6, reach: 6, sy: 0.22, hold: true }));
add("chris", "circuit_trace", "dash_fwd", 0.18, "sweep", "crouch", 0.65, 0.95, [20, 16, 12], [2, -4, 10], [0.96, 0.9, 0.86], [1.12, 1.16, 1.08], [12, 18, 4], [2, 12, 220, 0], fx("arc", { x0: 10, x1: 200, y: -100, amp: 70, s0: 0.4, s1: 0.7, spin: 1.4 }));
add("chris", "scaling_monosemanticity", "intro", 0.88, "early", "victory", 0.5, 0.9, [0, -6, -2], [-2, -10, -4], [1.04, 1.1, 1.08], [0.98, 1, 0.98], [0, 4, 0], [3, 10, 28, -90], fx("cone", { x0: 0, x1: 80, y: -160, s0: 0.3, s1: 1.2, copies: 6, spin: 0.8 }));

// Fei-Fei — image row, assembled marble, folding step, three worlds.
add("feifei", "imagenet", "light_punch", 0.15, "late", "walk_fwd", 0.4, 0.85, [2, 10, 4], [0, -2, 0], [1, 1, 1], [1.02, 1.08, 1.04], [4, 14, 6], [5, 14, 72, 0], fx("forward", { x0: 36, x1: 200, y: -150, amp: 10, bob: 1, spin: 0, s0: 0.35, s1: 0.5, copies: 3, pScale: 0.42 }));
add("feifei", "marble_world", "crouch_light", 0.48, "hold", "intro", 0.55, 0.9, [8, 4, 0], [12, 4, -2], [0.88, 0.96, 1.04], [1.1, 1.04, 0.98], [2, 4, 0], [8, 18, 18, 0], fx("grow", { x0: 80, y: -100, s0: 0.15, s1: 1.25, spin: 0.55, hold: true }));
add("feifei", "spatial_step", "walk_back", 0.66, "reverse", "getup", 0.2, 0.7, [-18, 8, 2], [0, -12, 8], [1, 0.9, 0.94], [1.04, 0.86, 1.02], [-14, 10, 0], [1, 7, -60, -40], fx("grow", { x0: 16, y: -120, s0: 1.1, s1: 0.05, spin: 2.4 }));
add("feifei", "the_worlds_i_see", "tag_in", 0.5, "sweep", "victory", 0.15, 0.45, [0, 10, -6], [-4, -8, -2], [1.06, 1, 1.1], [0.96, 1.12, 0.98], [0, 12, 0], [2, 8, 110, 0], fx("stretch", { x0: 16, y: -170, amp: 1.8, reach: 2.4, sy: 0.9, copies: 3 }));

const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

export function skillClip(fighterId, moveId) {
  if (!fighterId || !moveId) return null;
  return CLIPS.get(`${fighterId}:${moveId}`) || null;
}

export function allSkillClips() {
  return [...CLIPS.entries()].map(([key, clip]) => ({ key, ...clip }));
}

function activeU(kind, t) {
  switch (kind) {
    case "snap": return Math.min(0.98, 0.62 + t * 0.36);
    case "late": return t * t;
    case "early": return Math.sqrt(t);
    case "reverse": return 1 - t * 0.85;
    case "pulse": return 0.28 + Math.sin(t * Math.PI) * 0.66;
    case "hold": return 0.12 + t * 0.12;
    default: return t;
  }
}

function mix(arr, from, to, t) {
  const a = from == null ? 0 : arr[from];
  return a + (arr[to] - a) * ease(t);
}

/**
 * Draw-space pose for an attacking fighter, or null when improved art is off
 * or this move has no clip. `frame(n)` maps the phase onto an animation of length n.
 */
export function skillDrawPose(f) {
  if (!f?.skillArt || f.state !== "attack" || !f.move || f.hidden) return null;
  const clip = skillClip(f.id, f.move.id);
  if (!clip) return null;
  const m = f.move;
  const frame = Math.max(1, f.moveFrame);
  const actEnd = m.startup + m.active;
  let anim;
  let u;
  let t;
  let from;
  let to;
  if (frame < m.startup) {
    t = frame / Math.max(1, m.startup);
    anim = clip.windup;
    u = t * clip.windTo;
    from = null;
    to = 0;
  } else if (frame < actEnd) {
    t = (frame - m.startup) / Math.max(1, m.active);
    anim = m.anim;
    u = activeU(clip.active, t);
    from = 0;
    to = 1;
  } else {
    t = Math.min(1, (frame - actEnd) / Math.max(1, m.recovery));
    anim = clip.recover;
    u = clip.recFrom + (clip.recTo - clip.recFrom) * t;
    from = 1;
    to = 2;
  }
  return {
    anim,
    u,
    frame(n) {
      const count = Math.max(1, n);
      return Math.max(0, Math.min(count - 1, Math.floor(Math.max(0, Math.min(0.999, u)) * count)));
    },
    lean: Math.max(-9, Math.min(9, mix(clip.lean, from, to, t))) * Math.PI / 180,
    bob: mix(clip.bob, from, to, t),
    sy: mix(clip.sy, from, to, t),
    sx: mix(clip.sx, from, to, t),
    reach: Math.max(-14, Math.min(14, mix(clip.reach, from, to, t))),
  };
}

/** Extra root motion for the current frame, or null. */
export function skillTravel(f) {
  if (!f?.skillArt || f.state !== "attack" || !f.move) return null;
  const travel = skillClip(f.id, f.move.id)?.travel;
  if (!travel || f.moveFrame < travel.from || f.moveFrame > travel.to) return null;
  return travel;
}

/** Identity of the motion, used to keep two fighters from sharing a clip. */
export function clipSignature(clip) {
  const t = clip.travel;
  const effect = clip.fx;
  return [
    clip.windup, clip.windTo, clip.active, clip.recover, clip.recFrom, clip.recTo,
    clip.lean.join(","), clip.bob.join(","), clip.sy.join(","), clip.sx.join(","), clip.reach.join(","),
    t.from, t.to, t.vx, t.vy,
    effect.shape, effect.x0, effect.x1, effect.y, effect.y0, effect.y1, effect.amp, effect.spin,
    effect.copies, effect.s0, effect.s1, effect.rad, effect.bob,
  ].join("|");
}
