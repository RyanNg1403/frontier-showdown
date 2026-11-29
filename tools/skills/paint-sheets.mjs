#!/usr/bin/env node
/**
 * Rebuilds assets/vfx/skills/*.png. Each strip is 8 cells of 160px:
 * wind-up, wind-up, travel ×4, recovery, recovery. Icons stay inside the
 * cell so a drawn effect is about one fighter tall, never a stage-wide beam.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const W = 160;
const outDir = join(dirname(fileURLToPath(import.meta.url)), "../../assets/vfx/skills");

function svg(inner) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">${inner}</svg>`,
  );
}

function ph(i) {
  return {
    i,
    op: [0.45, 0.8, 1, 1, 1, 0.92, 0.5, 0.18][i],
    s: [0.32, 0.58, 0.84, 1, 1, 0.88, 0.52, 0.24][i],
    x: [58, 68, 78, 88, 98, 106, 92, 74][i],
    y: [96, 88, 80, 76, 78, 84, 92, 100][i],
  };
}

function ink(hex, delta) {
  const n = String(hex).replace("#", "");
  if (n.length !== 6) return hex;
  const ch = (i) => Math.max(0, Math.min(255, parseInt(n.slice(i, i + 2), 16) + delta));
  return `#${[0, 2, 4].map((i) => ch(i).toString(16).padStart(2, "0")).join("")}`;
}

const fill = (c, op, sw = 3) =>
  `fill="${c}" fill-opacity="${Math.min(1, op).toFixed(3)}" stroke="${ink(c, -90)}" stroke-opacity="${Math.min(1, op).toFixed(3)}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"`;

const stroke = (c, op, sw = 4) =>
  `fill="none" stroke="${c}" stroke-opacity="${op.toFixed(3)}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"`;

function poly(pts, c, op, sw = 3) {
  const d = pts.map((p, n) => `${n ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ") + " Z";
  return `<path d="${d}" ${fill(c, op, sw)}/>`;
}

function line(pts, c, op, sw = 4) {
  const d = pts.map((p, n) => `${n ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return `<path d="${d}" ${stroke(c, op, sw)}/>`;
}

function circ(x, y, r, c, op) {
  return `<circle cx="${x}" cy="${y}" r="${r}" ${fill(c, op)}/>`;
}

function rect(x, y, w, h, c, op, rx = 4) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${fill(c, op)}/>`;
}

function bits(i, c, op, n, spread = 26) {
  let s = "";
  for (let k = 0; k < n; k += 1) {
    const a = (k / n) * Math.PI * 2 + i;
    const rr = spread * (0.45 + (k % 3) * 0.2);
    s += circ(80 + Math.cos(a) * rr, 80 + Math.sin(a) * rr, 3 + (k % 2), c, op * (k === i % n ? 0.3 : 1));
  }
  return s;
}

const PAINT = {
  "sam-prompt-burst"(p, c) {
    const { i, op, s, x } = p;
    const w = 28 * s;
    const h = 22 * s;
    const y = 78;
    const crack = i >= 5;
    return `${rect(x - w, y - h, w * 2, h * 2, c, crack ? op * 0.45 : op, 14)}
      <path d="M ${x - 6} ${y + h - 2} L ${x - 16} ${y + h + 16} L ${x + 8} ${y + h - 1}" ${fill(c, op)}/>
      ${i >= 2 && i <= 4 ? `<text x="${x}" y="${y + 5}" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#08332c" opacity="${op}">...</text>` : ""}
      ${crack ? bits(i, c, op, 6, 34) : ""}`;
  },
  "sam-event-horizon"(p, c) {
    const { i, op, s } = p;
    const y = [118, 100, 82, 64, 52, 58, 78, 96][i];
    const r = 18 + s * 22;
    return `<circle cx="80" cy="${y}" r="${r}" ${stroke(c, op, 6)}/>
      <circle cx="80" cy="${y}" r="${r * 0.45}" ${stroke("#fff", op, 2)}/>
      ${i >= 2 && i <= 5 ? circ(80, y, 4, c, op) : ""}`;
  },
  "sam-stargate-rush"(p, c) {
    const { i, op, s } = p;
    const rx = 16 + s * 18;
    const ry = 28 + s * 26;
    return `<ellipse cx="78" cy="80" rx="${rx}" ry="${ry}" ${stroke(c, op, 5)}/>
      <ellipse cx="78" cy="80" rx="${rx * 0.55}" ry="${ry * 0.72}" ${stroke("#fff", op * 0.8, 2)}/>
      ${i >= 3 && i <= 5 ? poly([[78, 58], [92, 86], [78, 78], [64, 86]], c, op) : ""}`;
  },
  "sam-few-thousand-days"(p, c) {
    const { i, op } = p;
    const n = [1, 2, 3, 5, 7, 8, 4, 1][i];
    let bars = "";
    for (let k = 0; k < n; k += 1) {
      const h = 8 + k * k * 1.4;
      bars += rect(28 + k * 14, 120 - h, 10, h, c, op, 2);
    }
    const curve = i >= 2 && i <= 5
      ? line([[28, 118], [48, 110], [70, 90], [96, 58], [124, 36]], c, op, 3)
      : "";
    return bars + curve;
  },
  "dario-constitutional-barrier"(p, c) {
    const { i, op, s } = p;
    const h = 78 + s * 36;
    const w = 28 + s * 10;
    const x = 80 - w;
    const y = 80 - h / 2;
    const ink = "#4a2418";
    let lines = "";
    const rows = 4 + (i >= 2 && i <= 5 ? 2 : 0);
    for (let k = 0; k < rows; k += 1) {
      const lw = w * 1.35 - (k % 2) * 14;
      lines += `<rect x="${x + 10}" y="${y + 16 + k * 14}" width="${lw}" height="5" rx="1" fill="${ink}" fill-opacity="${op}"/>`;
    }
    const crack = i >= 6 ? line([[x + 8, y + 24], [x + w * 2 - 8, y + h - 18]], ink, op, 3) : "";
    return `<rect x="${x}" y="${y}" width="${w * 2}" height="${h}" rx="6" fill="${c}" fill-opacity="1" stroke="${ink}" stroke-width="6"/>${lines}${crack}`;
  },
  "dario-country-of-geniuses"(p, c) {
    const { i, op } = p;
    let dots = "";
    const n = [2, 3, 5, 5, 5, 4, 3, 1][i];
    for (let k = 0; k < n; k += 1) {
      const a = k * 1.25 + i * 0.4;
      const x = 80 + Math.cos(a) * 34;
      const y = 80 + Math.sin(a) * 26;
      dots += circ(x, y - 6, 7, c, op) + rect(x - 5, y, 10, 12, c, op, 2);
    }
    return dots;
  },
  "dario-asl-safeguard"(p, c) {
    const { i, op, s } = p;
    const r = 16 + s * 22;
    const pts = [];
    for (let k = 0; k < 6; k += 1) {
      const a = -Math.PI / 2 + (k / 6) * Math.PI * 2;
      pts.push([80 + Math.cos(a) * r, 78 + Math.sin(a) * r]);
    }
    const palm = i >= 2 ? circ(80, 82, r * 0.28, "#fff6ee", op) : "";
    const fingers = i >= 2 && i <= 5 ? [ -8, -3, 3, 8 ].map((dx) => rect(76 + dx, 78 - r * 0.55, 3, r * 0.28, "#fff6ee", op, 1)).join("") : "";
    return poly(pts, c, op) + palm + fingers;
  },
  "dario-compressed-century"(p, c) {
    const { i, op, s, x } = p;
    const n = [1, 2, 3, 4, 4, 3, 2, 1][i];
    let chev = "";
    for (let k = 0; k < n; k += 1) {
      const cx = x - 20 + k * 16;
      chev += line([[cx, 58], [cx + 16, 80], [cx, 102]], c, op, 5);
    }
    return chev + (i >= 6 ? circ(x, 80, 6 * s, c, op) : "");
  },
  "mark-send-me-location"(p, c) {
    const { i, op, s } = p;
    const y = [54, 62, 70, 74, 78, 82, 74, 66][i];
    const r = 22 + s * 16;
    const edge = "#0b3a86";
    return `<circle cx="80" cy="${y}" r="${r}" fill="${c}" fill-opacity="1" stroke="${edge}" stroke-width="6"/>
      <path d="M ${80 - r * 0.72} ${y + r * 0.15} L 80 ${y + r * 1.55} L ${80 + r * 0.72} ${y + r * 0.15}" fill="${c}" stroke="${edge}" stroke-width="6" stroke-linejoin="round"/>
      <circle cx="80" cy="${y}" r="${r * 0.34}" fill="#e8f1ff" stroke="${edge}" stroke-width="3"/>`;
  },
  "mark-hydrofoil-rush"(p, c) {
    const { i, op, s, x } = p;
    const board = poly([[x - 28, 112], [x + 34, 104], [x + 26, 114], [x - 30, 120]], c, op);
    let spray = "";
    const n = [1, 2, 4, 5, 5, 3, 2, 0][i];
    for (let k = 0; k < n; k += 1) spray += line([[x - 10 - k * 8, 116], [x - 24 - k * 10, 100 - k * 4]], "#dff1ff", op, 3);
    return board + spray + rect(x - 6, 108 - s * 10, 8, 8 + s * 6, c, op, 2);
  },
  "mark-move-fast"(p, c) {
    const { i, op } = p;
    const whole = i < 3;
    if (whole) return poly([[70, 40], [110, 55], [100, 110], [60, 100], [55, 70]], c, op);
    const shards = [[[40, 50], [70, 40], [68, 70]], [[90, 36], [124, 58], [96, 72]], [[48, 90], [78, 100], [52, 124]], [[96, 88], [128, 96], [100, 126]]];
    return shards.slice(0, [3, 4, 4, 4, 3, 2][i - 2] || 2).map((pts, k) => poly(pts.map(([x, y]) => [x + (i - 3) * (k - 1) * 4, y]), c, op)).join("");
  },
  "mark-metaverse-submission"(p, c) {
    const { i, op, s } = p;
    const w = 20 + s * 28;
    return poly([[80 - w, 70], [80 + w, 62], [80 + w - 6, 92], [80 - w + 8, 98]], c, op)
      + rect(80 - w * 0.45, 74, w * 0.9, 10, "#9ecbff", op, 2)
      + (i >= 2 && i <= 5 ? line([[80 - 10, 100], [80, 124], [80 + 10, 100]], c, op, 3) : "");
  },
  "elon-not-a-flamethrower"(p, c) {
    const { i, op } = p;
    const len = [20, 38, 58, 76, 72, 52, 32, 16][i];
    const base = [-0.55, -0.28, 0.02, 0.3, 0.5, 0.22, 0, -0.18][i];
    let tongues = "";
    for (let k = 0; k < 5; k += 1) {
      const a = base + (k - 2) * 0.2;
      const L = len * (0.62 + (k % 2) * 0.38);
      const x0 = 42;
      const y0 = 92;
      const x1 = x0 + Math.cos(a) * L;
      const y1 = y0 + Math.sin(a) * L * 0.85;
      const nx = -Math.sin(a);
      const ny = Math.cos(a);
      const w = 5 + (k % 3) * 2;
      const col = k % 2 ? "#ffd15c" : "#ff3b30";
      const d = [[x0, y0], [x0 + nx * w, y0 + ny * 4], [x1, y1 - 6], [x1 + 6, y1 + 4], [x0 - nx * w, y0 - ny * 4]]
        .map((pt, n) => `${n ? "L" : "M"}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(" ") + " Z";
      tongues += `<path d="${d}" fill="${col}" fill-opacity="${op}" stroke="${k === 2 ? "#fff6d0" : col}" stroke-width="1.5" stroke-linejoin="round"/>`;
    }
    return tongues + circ(40, 94, 7, "#fff", op);
  },
  "elon-mechazilla-catch"(p, c) {
    const { i, op } = p;
    const open = [46, 36, 22, 10, 8, 16, 30, 42][i];
    const y = [30, 40, 52, 64, 70, 60, 48, 36][i];
    const left = poly([[70, y], [70 - open, y + 48], [78, y + 52], [80, y + 8]], c, op);
    const right = poly([[90, y], [90 + open, y + 48], [82, y + 52], [80, y + 8]], c, op);
    return left + right + rect(76, y - 8, 8, 16, "#ffb4a8", op, 2);
  },
  "elon-armor-glass"(p, c) {
    const { i, op, s } = p;
    const pane = rect(46, 36, 36, 78, c, op * 0.55, 2);
    const y = [40, 52, 66, 84, 98, 92, 70, 50][i];
    const crack = i >= 4 ? line([[50, 48], [64, 70], [56, 96], [74, 108]], "#fff", op, 2) : "";
    return pane + circ(108, y, 8 + s * 4, "#d7dde6", op) + crack;
  },
  "elon-the-walrus"(p, c) {
    const { i, op, s } = p;
    const y = [36, 52, 70, 96, 108, 100, 82, 64][i];
    const body = `<ellipse cx="80" cy="${y}" rx="${28 + s * 10}" ry="${12 + s * 6}" ${fill(c, op)}/>`;
    const tusks = i >= 2 ? line([[68, y], [60, y + 16]], "#fff", op, 3) + line([[92, y], [100, y + 16]], "#fff", op, 3) : "";
    const splash = i >= 4 ? circ(48, 120, 6, c, op * 0.6) + circ(112, 118, 8, c, op * 0.5) + circ(80, 124, 5, "#fff", op * 0.7) : "";
    return body + tusks + splash;
  },
  "elon-colossus-launch"(p, c) {
    const { i, op, s } = p;
    const y = [120, 100, 78, 52, 36, 48, 70, 96][i];
    const body = poly([[80, y - 20 * s], [92, y + 8], [86, y + 8], [86, y + 22], [74, y + 22], [74, y + 8], [68, y + 8]], c, op);
    const flame = i >= 2 && i <= 5 ? poly([[74, y + 22], [80, y + 40], [86, y + 22]], "#ffd36a", op) : "";
    const rack = rect(36, 96, 16, 28, c, op * 0.7, 2) + rect(108, 90, 16, 34, c, op * 0.7, 2);
    return rack + body + flame;
  },
  "demis-move-37"(p, c) {
    const { i, op, s } = p;
    const y = [30, 48, 72, 100, 108, 108, 108, 108][i];
    const grid = line([[40, 120], [120, 120]], c, op * 0.7, 2) + line([[80, 70], [80, 128]], c, op * 0.45, 2);
    return grid + circ(80, y, 10 + s * 6, i >= 4 ? "#f4f1ff" : c, op) + (i >= 4 ? circ(80, 108, 16, c, 0.25) : "");
  },
  "demis-alphafold"(p, c) {
    const { i, op } = p;
    const pts = [];
    for (let k = 0; k < 16; k += 1) {
      const t = k / 15;
      const show = t <= [0.2, 0.35, 0.55, 0.75, 1, 0.85, 0.5, 0.25][i];
      if (!show) continue;
      pts.push([28 + t * 100, 80 + Math.sin(t * Math.PI * 3 + i) * 28]);
    }
    return (pts.length > 1 ? line(pts, c, op, 8) : "") + pts.map(([x, y]) => circ(x, y, 6, c, op)).join("");
  },
  "demis-self-play"(p, c) {
    const { i, op, s } = p;
    const shift = [0, 6, 14, 22, 18, 10, 4, 0][i];
    const a = poly([[70, 50], [96, 78], [70, 106], [44, 78]], c, op);
    const b = poly([[70 - shift, 50], [96 - shift, 78], [70 - shift, 106], [44 - shift, 78]], c, op * 0.45);
    return b + a + (i >= 6 ? circ(80, 80, 8 * s, "#fff", op) : "");
  },
  "demis-promptable-world-event"(p, c) {
    const { i, op, s } = p;
    const colors = [c, "#c9c2ff", "#fff"];
    return [0, 1, 2].map((k) => {
      const show = i >= k && i < 7;
      if (!show) return "";
      const x = 48 + k * 32;
      const r = (8 + s * 12) * (k === 1 ? 1.15 : 0.85);
      return circ(x, 78 + (k - 1) * 8, r, colors[k], op) + `<ellipse cx="${x}" cy="${78 + (k - 1) * 8}" rx="${r}" ry="${r * 0.35}" ${stroke("#fff", op * 0.7, 1.5)}/>`;
    }).join("");
  },
  "jensen-been-cooking"(p, c) {
    const { i, op, s } = p;
    const x = [48, 60, 74, 90, 108, 96, 78, 60][i];
    const y = [100, 70, 48, 64, 96, 110, 100, 108][i];
    return rect(x - 16, y - 12, 32, 24, c, op, 3)
      + rect(x - 8, y - 4, 16, 6, "#d6ff9a", op, 1)
      + [...Array(4)].map((_, k) => rect(x - 14 + k * 8, y - 12, 2, -6 * s, "#9ad12a", op, 1)).join("");
  },
  "jensen-dgx-delivery"(p, c) {
    const { i, op, s, x } = p;
    const rot = [0, 8, 20, 40, 70, 40, 16, 0][i];
    return `<g transform="translate(${x} 96) rotate(${rot})">
      ${rect(-22, -18, 44, 36, "#f0c14a", op, 3)}
      ${rect(-12, -6, 24, 8, c, op, 1)}
      ${line([[-22, -18], [0, -28], [22, -18]], "#f0c14a", op, 3)}
    </g>` + (s ? "" : "");
  },
  "jensen-ai-factory"(p, c) {
    const { i, op, s } = p;
    const h = 30 + s * 50;
    return rect(36, 120 - h, 54, h, c, op, 2)
      + rect(90, 120 - h * 0.7, 28, h * 0.7, "#9ad12a", op, 2)
      + rect(48, 28, 10, 120 - h, c, op * 0.8, 1)
      + (i >= 2 && i <= 5 ? circ(53, 22, 6, "#e8ffc4", op) : "")
      + [0, 1, 2].map((k) => rect(44 + k * 14, 120 - h + 12, 8, 8, "#102000", op, 1)).join("");
  },
  "jensen-vera-rubin-keynote"(p, c) {
    const { i, op, s } = p;
    const wide = 10 + s * 36;
    return poly([[80, 28], [80 + wide, 120], [80 - wide, 120]], c, op * 0.55)
      + circ(80, 24, 8, "#fff", op)
      + (i >= 6 ? line([[80 - wide, 120], [80 + wide, 120]], c, op, 4) : "");
  },
  "ilya-peak-data"(p, c) {
    const { i, op } = p;
    const n = [3, 5, 7, 8, 8, 6, 4, 2][i];
    let s = "";
    for (let k = 0; k < n; k += 1) {
      const x = 34 + (k * 37) % 96;
      const y = 34 + ((k * 23 + i * 11) % 90);
      s += circ(x, y, 7, c, op);
    }
    return s;
  },
  "ilya-straight-shot"(p, c) {
    const { i, op } = p;
    const len = [28, 48, 70, 86, 82, 56, 36, 20][i];
    return line([[32, 80], [32 + len, 80]], c, op, 14)
      + poly([[32 + len, 64], [32 + len + 22, 80], [32 + len, 96]], c, op)
      + circ(32, 80, 8, c, op);
  },
  "ilya-ilya-saw"(p, c) {
    const { i, op, s } = p;
    const open = [0.15, 0.35, 0.7, 1, 1, 0.75, 0.4, 0.1][i];
    const ry = 8 + open * 16;
    return `<ellipse cx="80" cy="78" rx="${30 + s * 8}" ry="${ry}" ${stroke(c, op, 4)}/>
      ${circ(80, 78, 4 + open * 6, c, op)}
      ${i >= 3 && i <= 5 ? line([[80, 40], [80, 56]], "#fff", op, 2) + bits(i, c, op * 0.7, 4, 40) : ""}`;
  },
  "ilya-feel-the-agi"(p, c) {
    const { i, op, s } = p;
    let bands = "";
    const n = [1, 2, 3, 3, 3, 2, 2, 1][i];
    for (let k = 0; k < n; k += 1) {
      const x = 48 + k * 26;
      const pts = [];
      for (let t = 0; t <= 8; t += 1) pts.push([x + Math.sin(t + i + k) * 8, 120 - t * 10 * s]);
      bands += line(pts, k === 1 ? "#d6ccff" : c, op, 8);
    }
    return bands;
  },
  "arthur-mistral-gust"(p, c) {
    const { i, op, x } = p;
    const n = [1, 2, 3, 3, 3, 2, 1, 1][i];
    let g = "";
    for (let k = 0; k < n; k += 1) {
      const y = 52 + k * 22;
      g += `<path d="M ${x - 30} ${y} Q ${x} ${y - 12} ${x + 28} ${y}" ${stroke(c, op, 4)}/>`;
    }
    return g;
  },
  "arthur-magnet-link"(p, c) {
    const { i, op, s } = p;
    const pull = [0, 4, 10, 16, 12, 6, 2, 0][i];
    return `<path d="M 58 48 h 18 v 36 a 18 18 0 0 1 -36 0 v -36 h 18" ${stroke(c, op, 8)}/>
      ${circ(100 + pull, 70, 7 * s + 4, "#fff", op)}
      ${line([[78, 70], [96 + pull, 70]], c, op * 0.7, 2)}`;
  },
  "arthur-le-chonk"(p, c) {
    const { i, op, s } = p;
    const y = [40, 56, 74, 98, 112, 104, 84, 62][i];
    const rx = 22 + s * 16;
    const ry = 16 + s * 10;
    return `<ellipse cx="80" cy="${y}" rx="${rx}" ry="${ry}" ${fill(c, op)}/>
      ${circ(68, y - 2, 3, "#08303a", op)}${circ(92, y - 2, 3, "#08303a", op)}
      ${i >= 4 ? circ(80, 128, rx, c, op * 0.3) : ""}`;
  },
  "arthur-chinchilla-optimal"(p, c) {
    const { i, op } = p;
    const n = [1, 2, 4, 6, 6, 4, 2, 1][i];
    let s = "";
    for (let k = 0; k < n; k += 1) {
      const x = 36 + (k % 3) * 32;
      const y = 48 + Math.floor(k / 3) * 32;
      s += poly([[x, y - 10], [x + 8, y], [x, y + 10], [x - 8, y]], c, op);
    }
    return s;
  },
  "andrej-tokenizer"(p, c) {
    const { i, op, s } = p;
    const parts = i < 2 ? 1 : i < 6 ? 3 : 2;
    let blocks = "";
    for (let k = 0; k < parts; k += 1) {
      const w = parts === 1 ? 70 : 28;
      blocks += rect(30 + k * (w + 8), 64, w * s + 8, 28, c, op, 4);
      blocks += `<text x="${34 + k * (w + 8)}" y="84" font-family="sans-serif" font-size="12" font-weight="700" fill="#3a0030" opacity="${op}">${["the", "cat", "sat"][k] || "tok"}</text>`;
    }
    return blocks;
  },
  "andrej-vibe-coding"(p, c) {
    const { i, op } = p;
    const notes = [[60, 90], [84, 60], [108, 78]];
    const n = [1, 2, 3, 3, 3, 2, 2, 1][i];
    return notes.slice(0, n).map(([x, y], k) => {
      const yy = y + Math.sin(i + k) * 6;
      return circ(x, yy, 7, c, op) + rect(x + 4, yy - 28, 3, 28, c, op, 1);
    }).join("");
  },
  "andrej-rubiks-rotation"(p, c) {
    const { i, op } = p;
    const rot = [0, 15, 40, 80, 120, 80, 30, 0][i];
    const face = (dx, dy, col) => `<g transform="translate(${80 + dx} ${78 + dy}) rotate(${rot})">${rect(-14, -14, 28, 28, col, op, 2)}</g>`;
    return face(-16, -10, c) + face(16, -4, "#fff") + face(0, 18, "#7a2d58");
  },
  "andrej-microgpt"(p, c) {
    const { i, op, s } = p;
    const y = [36, 52, 70, 92, 108, 100, 80, 58][i];
    return rect(48, y, 64, 36 * Math.max(0.5, s), "#1a1020", op, 4)
      + rect(48, y, 64, 8, c, op, 2)
      + [0, 1, 2].map((k) => rect(54, y + 12 + k * 6, 40 - k * 8, 3, c, op * 0.8, 1)).join("");
  },
  "yann-convolution"(p, c) {
    const { i, op } = p;
    let grid = "";
    for (let y = 0; y < 3; y += 1) {
      for (let x = 0; x < 3; x += 1) {
        const on = x + y <= [1, 2, 3, 4, 4, 3, 2, 1][i];
        grid += rect(48 + x * 22, 96 + y * 16, 18, 12, on ? c : "#5a2438", on ? op : op * 0.25, 2);
      }
    }
    return grid;
  },
  "yann-rc-air-strike"(p, c) {
    const { i, op, s } = p;
    const x = [40, 55, 72, 90, 108, 96, 74, 56][i];
    const y = [46, 40, 48, 62, 84, 70, 56, 48][i];
    return poly([[x - 20, y], [x + 22, y - 4], [x + 8, y + 4], [x - 18, y + 6]], c, op)
      + poly([[x - 4, y - 10 * s], [x + 6, y], [x - 4, y + 10 * s]], c, op)
      + (i >= 4 ? circ(x - 24, y + 16, 4, c, op * 0.6) : "");
  },
  "yann-cake-analogy"(p, c) {
    const { i, op, s } = p;
    const y = [28, 46, 68, 96, 108, 108, 108, 108][i];
    return rect(52, y, 56, 18 + s * 8, c, op, 4)
      + rect(48, y + 14, 64, 10, "#fff", op * 0.85, 2)
      + rect(56, y - 16, 4, 16, "#5a2438", op, 1)
      + (i >= 3 ? circ(58, y - 18, 4, "#ffd36a", op) : "");
  },
  "yann-jepa"(p, c) {
    const { i, op, s } = p;
    const n = [1, 2, 3, 4, 4, 3, 2, 1][i];
    let cubes = "";
    for (let k = 0; k < n; k += 1) {
      const a = (k / n) * Math.PI * 2 + i * 0.3;
      const x = 80 + Math.cos(a) * (18 + s * 16);
      const y = 80 + Math.sin(a) * (12 + s * 10);
      cubes += rect(x - 8, y - 8, 16, 16, c, op * (0.45 + 0.15 * k), 2);
    }
    return cubes;
  },
  "liang-aha-moment"(p, c) {
    const { i, op, s } = p;
    const r = 8 + s * 16;
    const glow = i >= 2 && i <= 5;
    return `${circ(80, 86, r, c, op)}
      <path d="M ${80 - r * 0.45} ${86 + r * 0.7} h ${r * 0.9} v 8 h ${-r * 0.9} Z" ${fill(c, op)}/>
      ${glow ? line([[80, 86 - r - 8], [80, 86 - r - 18]], "#fff", op, 3) + line([[80 - r - 6, 70], [80 - r - 16, 62]], "#fff", op, 3) + line([[80 + r + 6, 70], [80 + r + 16, 62]], "#fff", op, 3) : ""}
      ${i >= 6 ? bits(i, c, op, 5, 36) : ""}`;
  },
  "liang-latent-attention"(p, c) {
    const { i, op } = p;
    const len = [20, 40, 62, 78, 74, 50, 30, 14][i];
    return line([[34, 80], [34 + len, 80]], c, op, 3)
      + poly([[34 + len, 72], [34 + len + 18, 80], [34 + len, 88], [34 + len + 6, 80]], c, op);
  },
  "liang-group-relative"(p, c) {
    const { i, op, x } = p;
    const n = [1, 2, 3, 3, 3, 2, 1, 1][i];
    let s = "";
    for (let k = 0; k < n; k += 1) {
      const y = 48 + k * 26;
      s += poly([[x - 24, y], [x + 10, y + 8], [x - 24, y + 16]], c, op);
    }
    return s;
  },
  "liang-whale-breach"(p, c) {
    const { i, op, s } = p;
    const y = [130, 112, 90, 68, 52, 64, 88, 112][i];
    return `<path d="M 36 ${y + 10} Q 70 ${y - 28 * s} 118 ${y} Q 96 ${y + 16} 70 ${y + 12} Q 50 ${y + 22} 36 ${y + 10}" ${fill(c, op)}/>
      ${circ(96, y - 2, 3, "#fff", op)}
      ${i >= 2 && i <= 5 ? poly([[108, y - 6], [132, y - 22], [112, y + 2]], c, op) : ""}
      ${line([[40, 132], [120, 132]], c, op * 0.4, 3)}`;
  },
  "mustafa-containment-field"(p, c) {
    const { i, op, s } = p;
    const r = 16 + s * 40;
    return `<path d="M ${80 - r} 112 A ${r} ${r} 0 0 1 ${80 + r} 112" ${stroke(c, op, 5)}/>
      ${i >= 2 ? line([[80 - r + 8, 100], [80 + r - 8, 88]], c, op * 0.5, 2) + line([[80 - r + 12, 88], [80 + r - 14, 78]], c, op * 0.4, 2) : ""}`;
  },
  "mustafa-coming-wave"(p, c) {
    const { i, op, x } = p;
    const amp = [6, 12, 20, 26, 24, 16, 10, 4][i];
    const pts = [];
    for (let k = 0; k <= 8; k += 1) pts.push([x - 40 + k * 12, 100 - Math.sin(k / 8 * Math.PI) * amp]);
    return line(pts, c, op, 6) + poly([...pts, [pts[pts.length - 1][0], 120], [pts[0][0], 120]], c, op * 0.45);
  },
  "mustafa-copilot"(p, c) {
    const { i, op, s } = p;
    const lead = 70 + [0, 6, 12, 16, 14, 8, 4, 0][i];
    const lag = lead - [6, 14, 22, 26, 22, 16, 10, 6][i];
    const fig = (x, o) => circ(x, 62, 8, c, o) + line([[x, 70], [x, 100]], c, o, 4) + line([[x - 10, 82], [x + 12, 78]], c, o, 3);
    return fig(lag, op * 0.4) + fig(lead, op) + (s ? "" : "");
  },
  "mustafa-modern-turing-test"(p, c) {
    const { i, op } = p;
    const n = [1, 1, 2, 3, 3, 2, 2, 1][i];
    return [...Array(n)].map((_, k) => {
      const x = 48 + k * 32;
      const y = 70 + (k % 2) * 16;
      return `<text x="${x}" y="${y}" font-family="sans-serif" font-size="36" font-weight="700" fill="${c}" opacity="${op}">?</text>`;
    }).join("");
  },
  "geoffrey-backpropagation"(p, c) {
    const { i, op } = p;
    const t = [0.15, 0.35, 0.6, 0.85, 0.6, 0.35, 0.2, 0.1][i];
    const x = 40 + t * 70;
    const back = i >= 4;
    return line([[40, 80], [110, 80]], c, op * 0.35, 3)
      + poly(back ? [[x + 12, 68], [x - 6, 80], [x + 12, 92]] : [[x - 8, 68], [x + 12, 80], [x - 8, 92]], c, op);
  },
  "geoffrey-dropout"(p, c) {
    const { i, op } = p;
    let s = "";
    for (let k = 0; k < 6; k += 1) {
      const drop = (k + i) % 5 === 0 && i >= 2 && i <= 5;
      const x = 40 + (k % 3) * 32;
      const y = 52 + Math.floor(k / 3) * 40;
      s += circ(x, y, 8, c, drop ? op * 0.12 : op);
    }
    return s;
  },
  "geoffrey-boltzmann-machine"(p, c) {
    const { i, op } = p;
    let s = "";
    for (let k = 0; k < 7; k += 1) {
      const j = Math.sin(i * 1.7 + k * 2.1) * 10;
      s += circ(40 + k * 14, 80 + j, 8, c, op);
    }
    return s + line([[40, 80], [124, 80]], c, op * 0.35, 2);
  },
  "geoffrey-forward-forward"(p, c) {
    const { i, op, s, x } = p;
    const gap = 18 + s * 10;
    const arrow = (y) => poly([[x - 20, y - 8], [x + 8, y], [x - 20, y + 8]], c, op);
    return arrow(80 - gap / 2) + (i >= 1 ? arrow(80 + gap / 2) : "") + (i >= 6 ? circ(x, 80, 5, "#fff", op) : "");
  },
  "noam-attention"(p, c) {
    const { i, op, s } = p;
    const w = 14 + s * 22;
    const left = line([[80 - w, 48], [80 - w - 10, 48], [80 - w - 10, 112], [80 - w, 112]], c, op, 5);
    const right = line([[80 + w, 48], [80 + w + 10, 48], [80 + w + 10, 112], [80 + w, 112]], c, op, 5);
    const link = i >= 2 && i <= 5 ? line([[80 - w, 80], [80 + w, 80]], "#fff", op, 2) : "";
    return left + right + link;
  },
  "noam-mixture-of-experts"(p, c) {
    const { i, op, s } = p;
    const n = [2, 3, 5, 6, 6, 4, 3, 2][i];
    let ring = "";
    for (let k = 0; k < n; k += 1) {
      const a = (k / n) * Math.PI * 2 - Math.PI / 2;
      const r = 18 + s * 28;
      ring += rect(80 + Math.cos(a) * r - 6, 100 + Math.sin(a) * r * 0.45 - 6, 12, 12, k % 2 ? "#fff4b0" : c, op, 2);
    }
    return ring;
  },
  "noam-one-write-head"(p, c) {
    const { i, op, s, x } = p;
    const tip = x + 10;
    const y = 70 + (i === 4 ? 10 : 0);
    return line([[tip - 48, y - 36], [tip, y]], c, op, 12)
      + poly([[tip - 6, y - 8], [tip + 18, y + 4], [tip - 2, y + 16]], c, op)
      + (i >= 3 && i <= 5 ? line([[tip, y + 10], [tip + 6, y + 32 * Math.max(s, 0.6)]], c, op, 6) : "");
  },
  "noam-divine-benevolence"(p, c) {
    const { i, op, s } = p;
    const n = [1, 2, 3, 4, 4, 3, 2, 1][i];
    let g = "";
    for (let k = 0; k < n; k += 1) {
      const x = 28 + k * 32;
      const h = 20 + s * 28;
      g += `<path d="M ${x} 116 V ${116 - h} Q ${x + 12} ${100 - h} ${x + 24} ${116 - h} V 116" ${stroke(c, op, 4)}/>`;
    }
    return g;
  },
  "chris-feature-visualization"(p, c) {
    const { i, op } = p;
    const hues = [c, "#ffb199", "#fff", "#7a1d0c", c, "#ffd0c2"];
    const n = [2, 3, 6, 6, 6, 4, 3, 2][i];
    let t = "";
    for (let k = 0; k < n; k += 1) t += rect(36 + (k % 3) * 32, 48 + Math.floor(k / 3) * 32, 26, 26, hues[k], op, 3);
    return t;
  },
  "chris-golden-gate"(p, c) {
    const { i, op, s } = p;
    const deck = 100;
    const tower = (x) => rect(x, deck - 46 * s, 8, 46 * s, c, op, 1);
    return line([[24, deck], [136, deck]], c, op, 5)
      + tower(48) + tower(104)
      + `<path d="M 52 ${deck - 40 * s} Q 80 ${deck - 10} 104 ${deck - 40 * s}" ${stroke("#fff", op, 2)}/>`
      + (i >= 6 ? bits(i, c, op, 4, 20) : "");
  },
  "chris-circuit-trace"(p, c) {
    const { i, op } = p;
    const pts = [[36, 108], [36, 70], [70, 70], [70, 46], [110, 46], [110, 78], [132, 78]];
    const n = [2, 3, 4, 6, 7, 5, 3, 2][i];
    const shown = pts.slice(0, n);
    return (shown.length > 1 ? line(shown, c, op, 7) : "") + shown.map(([x, y]) => circ(x, y, 6, c, op)).join("");
  },
  "chris-scaling-monosemanticity"(p, c) {
    const { i, op, s } = p;
    const n = [2, 4, 7, 9, 9, 6, 3, 1][i];
    let m = "";
    for (let k = 0; k < n; k += 1) {
      const a = (k / n) * Math.PI * 2;
      const r = 10 + s * 36;
      m += rect(80 + Math.cos(a) * r - 7, 80 + Math.sin(a) * r - 7, 14, 14, c, op, 2);
    }
    return m;
  },
  "feifei-imagenet"(p, c) {
    const { i, op } = p;
    const n = [1, 2, 3, 3, 3, 3, 2, 1][i];
    return [...Array(n)].map((_, k) => {
      const x = 28 + k * 42;
      return rect(x, 58, 34, 26, c, op, 2) + poly([[x + 4, 78], [x + 14, 66], [x + 22, 74], [x + 30, 62], [x + 30, 80]], "#083028", op * 0.8);
    }).join("");
  },
  "feifei-marble-world"(p, c) {
    const { i, op, s } = p;
    const r = 10 + s * 24;
    return circ(80, 80, r, c, op * 0.85)
      + `<ellipse cx="80" cy="80" rx="${r}" ry="${r * 0.28}" ${stroke("#fff", op, 2)}/>`
      + `<ellipse cx="80" cy="80" rx="${r * 0.35}" ry="${r}" ${stroke("#fff", op * 0.8, 2)}/>`
      + (i < 2 ? line([[80 - r, 80], [80 + r, 40]], c, op, 2) : "");
  },
  "feifei-spatial-step"(p, c) {
    const { i, op } = p;
    const fold = [0, 12, 28, 46, 40, 22, 10, 0][i];
    return rect(30, 48, 40, 64, c, op, 2)
      + `<g transform="translate(70 48) skewY(${fold > 20 ? 18 : 0})">${rect(0, 0, 40 - fold * 0.4, 64, "#9dffe0", op, 2)}</g>`
      + (i >= 3 && i <= 5 ? line([[78, 80], [108, 80]], "#fff", op, 3) : "");
  },
  "feifei-the-worlds-i-see"(p, c) {
    const { i, op, s } = p;
    const frames = [[36, 70, 28], [66, 48, 36], [104, 74, 26]];
    const n = [1, 2, 3, 3, 3, 2, 2, 1][i];
    return frames.slice(0, n).map(([x, y, r]) => `<rect x="${x - r / 2}" y="${y - r / 2}" width="${r}" height="${r * 0.8}" ${stroke(c, op, 3)}/>${circ(x, y, 4 + s * 3, c, op)}`).join("");
  },
};

const MOVES = Object.keys(PAINT);

async function cell(id, i) {
  const color = {
    sam: "#79e4cf", dario: "#f29a68", mark: "#4c8dff", elon: "#ff5a4a",
    demis: "#8b7cff", jensen: "#8fd40a", ilya: "#7c5cff", arthur: "#9be7ff",
    andrej: "#ff5fd2", yann: "#e0457b", liang: "#6d86ff", mustafa: "#f5a623",
    geoffrey: "#7d8ba3", noam: "#ffe14d", chris: "#ff6a3d", feifei: "#3ccf9e",
  }[id.split("-")[0]];
  const inner = PAINT[id](ph(i), color);
  return sharp(svg(inner)).png().toBuffer();
}

async function main() {
  const sheets = [];
  for (const id of MOVES) {
    const frames = [];
    for (let i = 0; i < 8; i += 1) frames.push(await cell(id, i));
    const strip = await sharp({
      create: { width: W * 8, height: W, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).composite(frames.map((input, i) => ({ input, left: i * W, top: 0 }))).png().toBuffer();
    writeFileSync(join(outDir, `${id}.png`), strip);
    sheets.push({ id, file: `${id}.png`, frames: 8, windup: 2, travel: 4, recovery: 2 });
  }
  sheets.sort((a, b) => a.id.localeCompare(b.id));
  const manifest = {
    note: "Each sheet is a horizontal strip of 8 frames: wind-up, wind-up, travel, travel, travel, travel, recovery, recovery. Cells are 160px, about one fighter tall. A missing sheet falls back to the original effect.",
    sheets,
  };
  writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`painted ${sheets.length} sheets`);
}

main();
