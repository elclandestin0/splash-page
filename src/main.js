// Page wiring: fixed-step game loop, keyboard and mouse, scenes, the
// performance overlay and adaptive render resolution.
import { createWorld, step, DT } from "./core/world.js";
import { LEVELS } from "./core/levels.js";
import { view, initView, resizeView, prepLevel, drawWorld, drawHud, drawTitle, drawOverlay, drawPerf, react, clock } from "./view/render.js";
import { sfx, unlockAudio, toggleMute } from "./audio.js";

const cv = document.getElementById("c");
const qs = new URLSearchParams(location.search);
const STEP = DT * 1000;
const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
const best = LEVELS.map((_, i) => +store("splash-best-" + i) || 0);
const S = { scene: "title", sel: 0, lvl: 0, w: null, scale: 1, perf: qs.has("perf"), btns: [], muted: false };
const P = { fps: 0, frame: 0, tick: 0, tickMax: 0, render: 0, renderMax: 0, kb: 0, n: 0, sf: 0, st: 0, stMax: 0, sr: 0, srMax: 0, at: 0 };
window.splash = { S, P, view, LEVELS };

const keys = new Set();
let jumpHit = false, spinHit = false;
const K = {
  left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], up: ["ArrowUp", "KeyW"], down: ["ArrowDown", "KeyS"],
  jump: ["Space", "KeyK", "KeyZ"], spin: ["KeyJ", "ShiftLeft", "ShiftRight", "KeyX"],
};
const held = (k) => K[k].some((c) => keys.has(c));
const is = (k, code) => K[k].includes(code);

function start(i) {
  S.lvl = i;
  S.w = createWorld(LEVELS[i]);
  prepLevel(S.w);
  S.scene = "play";
  const z = +qs.get("z");
  if (z) { const q = S.w.route.find((r) => r.z1 > z) || S.w.route[0]; Object.assign(S.w.p, { x: (q.x0 + q.x1) / 2, y: q.y1, z: Math.max(z, q.z0 + 0.5) }); S.w.cp = { ...S.w.p }; }
}

addEventListener("keydown", (e) => {
  unlockAudio();
  const c = e.code;
  if (c.startsWith("Arrow") || c === "Space") e.preventDefault();
  if (c === "F3" || c === "Backquote") { S.perf = !S.perf; e.preventDefault(); }
  if (c === "KeyM") S.muted = toggleMute();
  if (!e.repeat) {
    if (is("jump", c)) jumpHit = true;
    if (is("spin", c)) spinHit = true;
  }
  keys.add(c);
  if (S.scene === "title") {
    if (is("up", c) || is("down", c)) S.sel = (S.sel + 1) % 2;
    if (c === "Enter" || c === "Space") start(S.sel);
  } else if (S.scene === "play") {
    if (c === "Escape" || c === "KeyP") S.scene = "pause";
  } else if (S.scene === "pause") {
    if (c === "Escape" || c === "KeyP") S.scene = "play";
    if (c === "KeyQ") S.scene = "title";
    if (c === "KeyR") start(S.lvl);
  } else if (S.scene === "clear") {
    if (c === "Enter" || c === "Space") S.scene = "title";
    if (c === "KeyR") start(S.lvl);
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); if (S.scene === "play") S.scene = "pause"; });
cv.addEventListener("pointerdown", (e) => {
  unlockAudio();
  if (S.scene !== "title") return;
  const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * view.W, y = ((e.clientY - r.top) / r.height) * view.H;
  S.btns.forEach(([bx, by, bw, bh], i) => { if (x > bx && x < bx + bw && y > by && y < by + bh) start(i); });
});

function fit() {
  let w = innerWidth, h = (w * 9) / 16;
  if (h > innerHeight) { h = innerHeight; w = (h * 16) / 9; }
  cv.style.width = w + "px"; cv.style.height = h + "px";
  const W = Math.round(Math.min(w * Math.min(devicePixelRatio || 1, 1.5), 1600) * S.scale);
  resizeView(W, Math.round((W * 9) / 16));
}
addEventListener("resize", fit);

function input() {
  const inp = {
    mx: (held("right") ? 1 : 0) - (held("left") ? 1 : 0),
    mz: (held("up") ? 1 : 0) - (held("down") ? 1 : 0),
    jump: held("jump"), jumpHit, spinHit,
  };
  jumpHit = spinHit = false;
  return inp;
}

function onWin() {
  const w = S.w, t = w.stats.time;
  if (!best[S.lvl] || t < best[S.lvl]) { best[S.lvl] = t; store("splash-best-" + S.lvl, t.toFixed(2)); }
  S.scene = "clear";
}

function loadKB() {
  let b = 0;
  for (const e of [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")]) b += e.decodedBodySize || 0;
  return b / 1024;
}

// Once a second: publish the averages, and trade resolution for frame rate.
function stats(now, frameMs, tickMs, renderMs) {
  P.n++; P.sf += frameMs; P.st += tickMs; P.stMax = Math.max(P.stMax, tickMs); P.sr += renderMs; P.srMax = Math.max(P.srMax, renderMs);
  if (now - P.at < 1000) return;
  const first = !P.at;
  Object.assign(P, { fps: (P.n * 1000) / (now - P.at), frame: P.sf / P.n, tick: P.st / P.n, tickMax: P.stMax, render: P.sr / P.n, renderMax: P.srMax, kb: loadKB() });
  Object.assign(P, { n: 0, sf: 0, st: 0, stMax: 0, sr: 0, srMax: 0, at: now });
  if (first || P.frame > 100 || S.scene !== "play" || !document.hasFocus()) return;
  if (P.fps < 40 && S.scale > 0.55) { S.scale -= 0.15; fit(); }
  else if (P.fps > 55 && P.render < 6 && S.scale < 1) { S.scale = Math.min(1, S.scale + 0.15); fit(); }
}

let last = performance.now(), acc = 0, tt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dtm = Math.min(now - last, 250);
  last = now; tt += dtm / 1000;
  let tick = 0;
  const w = S.w;
  if (S.scene === "play") {
    acc += dtm;
    let n = 0;
    const t0 = performance.now();
    while (acc >= STEP && n < 5) { step(w, S.drive ? S.drive(w) : input()); acc -= STEP; n++; }
    if (n === 5) acc = 0;
    if (n) tick = (performance.now() - t0) / n;
    for (const e of w.ev) { react(e); sfx(e.type); if (e.type === "win") onWin(); }
    w.ev.length = 0;
  }
  const r0 = performance.now();
  if (S.scene === "title") S.btns = drawTitle(S.sel, tt, best);
  else {
    drawWorld(w, S.scene === "play" ? acc / STEP : 1, S.scene === "play" ? dtm / 1000 : 0);
    drawHud(w);
    if (S.scene === "pause") drawOverlay("PAUSED", ["ESC: KEEP READING", "R: RESTART · Q: BACK TO COVER"], "#fff");
    if (S.scene === "clear") {
      const s = w.stats, all = s.crates === w.totals.crates;
      drawOverlay(S.lvl ? "TO BE CONTINUED!" : "LESSON LEARNED!", [
        `TIME ${clock(s.time)}${best[S.lvl] === s.time ? "  (BEST!)" : ""}`,
        `INK ${s.ink}/${w.totals.ink} · CRATES ${s.crates}/${w.totals.crates}${all ? " ★" : ""}`,
        `TRIES ${s.deaths + 1}`,
        "ENTER: COVER · R: READ AGAIN",
      ], "#ff4b3a");
    }
  }
  const r1 = performance.now();
  if (S.perf) drawPerf([
    `fps ${P.fps.toFixed(0)}  frame ${P.frame.toFixed(1)}ms`,
    `tick ${P.tick.toFixed(3)}ms max ${P.tickMax.toFixed(2)}`,
    `draw ${P.render.toFixed(1)}ms max ${P.renderMax.toFixed(1)}`,
    `faces ${view.draws}  res ${view.W}x${view.H}`,
    `load ${P.kb.toFixed(1)}KB  scale ${S.scale.toFixed(2)}`,
  ]);
  stats(now, dtm, tick, r1 - r0);
}

initView(cv);
fit();
if (qs.has("level")) start(Math.max(0, Math.min(LEVELS.length - 1, +qs.get("level") || 0)));
if (qs.has("paused") && S.w) S.scene = "pause";
requestAnimationFrame(frame);
