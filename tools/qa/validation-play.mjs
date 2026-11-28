#!/usr/bin/env node
/**
 * Browser check for the final-validation checklist: one full 1v1 and one full 2v2,
 * CPU vs CPU, plus a phone-sized touch tap. Writes shots and results JSON.
 *
 *   npm start
 *   node tools/qa/validation-play.mjs --out /path/to/shots
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
  return acc;
}, []));
const base = args.url || "http://127.0.0.1:4173/";
const out = args.out || "qa-validation";
const chromePath = args.chrome || process.env.CHROME_PATH || "/usr/local/bin/google-chrome";
mkdirSync(out, { recursive: true });

const { default: puppeteer } = await import("puppeteer-core");

function watch(page, issues) {
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warn" || m.type() === "warning") issues.push({ kind: `console.${m.type()}`, text: m.text().slice(0, 240) });
  });
  page.on("pageerror", (e) => issues.push({ kind: "pageerror", text: String(e.message).slice(0, 240) }));
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText || "";
    if (why.includes("ERR_ABORTED") && /\.(mp3|ogg|opus|webm|m4a)/.test(r.url())) return;
    issues.push({ kind: "requestfailed", text: `${r.url()} ${why}`.slice(0, 240) });
  });
  page.on("response", (r) => { if (r.status() >= 400) issues.push({ kind: `http ${r.status()}`, text: r.url() }); });
}

async function instrument(page) {
  await page.evaluate(() => {
    if (window.__qa) return;
    const g = window.frontierShowdown;
    const qa = (window.__qa = { counts: {}, callouts: [], problems: [], overlaps: [] });
    g.events.on("*", (name, p = {}) => {
      qa.counts[name] = (qa.counts[name] || 0) + 1;
      if (name === "special" || name === "super" || name === "tag" || name === "assist") {
        qa.callouts.push({ name, text: p.name || p.moveId || p.in || p.fighter || "", assist: !!p.assist });
      }
    });
    const since = new Map();
    let lastFrame = 0;
    setInterval(() => {
      const m = g.match;
      if (!m || g.state?.paused) return;
      const delta = m.frame >= lastFrame ? m.frame - lastFrame : 0;
      lastFrame = m.frame;
      for (const f of m.fighters || []) {
        if (!Number.isFinite(f.x) || !Number.isFinite(f.y)) qa.problems.push({ kind: "non-finite", id: f.id });
        if (f.y > 2) qa.problems.push({ kind: "below-floor", id: f.id, y: f.y, state: f.state });
        const key = `${f.side}:${f.id}`;
        const neutral = f.isNeutral || ["bench", "ko", "dazed", "finished", "intro", "victory"].includes(f.state) || m.phase !== "fight";
        const prev = since.get(key);
        const move = f.move?.id ?? null;
        if (neutral || !prev || prev.state !== f.state || prev.move !== move) since.set(key, { state: f.state, move, frames: 0 });
        else {
          if (!m.freezeFrames && !f.hitstop) prev.frames += delta;
          if (prev.frames > 300 && !prev.flagged) {
            prev.flagged = true;
            qa.problems.push({ kind: "stuck", id: f.id, state: f.state, move, frames: prev.frames });
          }
        }
      }
      const boxes = (sel) => [...document.querySelectorAll(sel)].filter((el) => !el.hidden && el.getClientRects().length).map((el) => el.getBoundingClientRect());
      const hit = (a, b) => a.left < b.right - 4 && a.right > b.left + 4 && a.top < b.bottom - 4 && a.bottom > b.top + 4;
      for (const c of boxes(".fs-callout.is-showing")) {
        for (const p of boxes(".fs-hud-partner")) {
          if (hit(c, p) && qa.overlaps.length < 8) qa.overlaps.push({ callout: { t: c.top, l: c.left }, partner: { t: p.top, l: p.left } });
        }
      }
    }, 100);
  });
}

async function shot(page, name) {
  const path = join(out, `${name}.jpg`);
  await page.screenshot({ path, type: "jpeg", quality: 70 });
  return path;
}

async function status(page) {
  return page.evaluate(() => {
    const g = window.frontierShowdown;
    const m = g.match;
    const qa = window.__qa || { counts: {}, callouts: [], problems: [], overlaps: [] };
    return {
      phase: m?.phase ?? null,
      frame: m?.frame ?? 0,
      round: m?.round ?? 0,
      wins: m?.sides?.map((s) => s.wins) ?? [],
      mode: m?.mode ?? null,
      skillArt: Boolean(m?.skillArt),
      fighters: (m?.fighters || []).map((f) => ({ id: f.id, side: f.side, state: f.state, y: Math.round(f.y) })),
      counts: qa.counts,
      callouts: qa.callouts.slice(-8),
      problems: qa.problems.slice(0, 12),
      overlaps: qa.overlaps.length,
    };
  });
}

async function boot(page, query) {
  const issues = [];
  watch(page, issues);
  await page.goto(`${base}?quick&skillart=0&${query}`, { waitUntil: "load", timeout: 90000 });
  await page.waitForFunction(() => window.frontierShowdown?.match?.phase, { timeout: 90000 });
  await instrument(page);
  await page.waitForFunction(() => window.frontierShowdown.match.phase === "fight", { timeout: 30000 });
  await sleep(800);
  return issues;
}

async function play(browser, id, query, { width = 1280, height = 720, hitboxes = false } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  const issues = await boot(page, query);
  const start = await shot(page, `${id}-fight`);
  if (hitboxes) {
    await page.keyboard.press("F1");
    await sleep(700);
    await shot(page, `${id}-hitboxes`);
    await page.keyboard.press("F1");
  }
  let sawCallout = false;
  const t0 = Date.now();
  let last = await status(page);
  while (last.phase !== "matchEnd" && Date.now() - t0 < 8 * 60 * 1000) {
    await sleep(1500);
    last = await status(page);
    if (!sawCallout && last.callouts.length) {
      sawCallout = true;
      await shot(page, `${id}-callout`);
    }
  }
  const end = await shot(page, last.phase === "matchEnd" ? `${id}-results` : `${id}-unfinished`);
  const summary = { ...last, issues: issues.slice(0, 20), ms: Date.now() - t0, shots: [start, end] };
  await page.close();
  return summary;
}

async function phoneTap(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const issues = await boot(page, "mode=1v1&p1=sam&p2=dario&p1c=human&p2c=cpu&d=easy");
  await page.evaluate(() => window.frontierShowdown.ui.settings.set("touch.mode", "on"));
  await sleep(400);
  const before = await page.evaluate(() => {
    const m = window.frontierShowdown.match;
    const f = m.point(0);
    return { frame: m.frame, state: f.state };
  });
  const btn = await page.evaluate(() => {
    const el = document.querySelector('.fs-touch__btn[data-id="LP"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  });
  if (btn) await page.touchscreen.touchStart(btn.x, btn.y);
  let after = before;
  for (let i = 0; i < 8; i += 1) {
    await sleep(16);
    after = await page.evaluate(() => {
      const m = window.frontierShowdown.match;
      const f = m.point(0);
      const box = document.querySelector("#game")?.getBoundingClientRect();
      return {
        frame: m.frame,
        state: f.state,
        move: f.move?.id || null,
        fighters: (m.fighters || []).map((p) => ({ id: p.id, x: Math.round(p.x), y: Math.round(p.y), state: p.state })),
        canvas: box ? { w: Math.round(box.width), h: Math.round(box.height) } : null,
      };
    });
    if (after.state === "attack") break;
  }
  if (btn) await page.touchscreen.touchEnd();
  const path = await shot(page, "phone-fight");
  await page.close();
  return { before, after, button: btn, frames: after.frame - before.frame, issues: issues.slice(0, 12), shot: path };
}

const browser = await puppeteer.launch({
  executablePath: chromePath,
  headless: "new",
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling"],
});

const results = {
  at: new Date().toISOString(),
  v1: await play(browser, "1v1", "mode=1v1&p1=sam&p2=elon&p1c=cpu&p2c=cpu&d=brutal", { hitboxes: true }),
  v2: await play(browser, "2v2", "mode=2v2&p1=sam,dario&p2=elon,mark&p1c=cpu&p2c=cpu&d=brutal"),
  phone: await phoneTap(browser),
};
await browser.close();
writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify({
  v1: { phase: results.v1.phase, wins: results.v1.wins, ms: results.v1.ms, problems: results.v1.problems, overlaps: results.v1.overlaps, issues: results.v1.issues.length, callouts: results.v1.callouts.length, skillArt: results.v1.skillArt },
  v2: { phase: results.v2.phase, wins: results.v2.wins, ms: results.v2.ms, problems: results.v2.problems, overlaps: results.v2.overlaps, issues: results.v2.issues.length, callouts: results.v2.callouts },
  phone: { frames: results.phone.frames, before: results.phone.before, after: results.phone.after, button: Boolean(results.phone.button) },
}, null, 2));
