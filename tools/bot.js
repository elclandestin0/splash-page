// A simple autopilot for tests and benchmarks. It plays a level through the
// real step() function, so finishing a level proves it can be finished with
// the shipped physics. It is not shipped with the game.

import { createWorld, step, spikeLevel, PHYS, DT } from "../src/core/world.js";

const cxOf = (q) => (q.x0 + q.x1) / 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The mover's box tau seconds from now.
function ahead(w, q, tau) {
  if (!q.mv) return q;
  const m = q.mv;
  const d = m.amp * Math.sin((2 * Math.PI * (w.t + tau)) / m.per + m.ph) - q.off;
  const r = { ...q };
  r[m.ax + "0"] += d;
  r[m.ax + "1"] += d;
  return r;
}

// Can a jump from the hero's spot land on platform q, if it moves?
function lined(w, cur, q) {
  const p = w.p;
  const tau = 0.55;
  const a = ahead(w, q, tau), c = ahead(w, cur, tau);
  if (a.x0 > p.x + 0.1 || a.x1 < p.x - 0.1) return false;
  if (a.y1 - p.y > 1.5 || a.y1 - p.y < -2) return false;
  if (a.z0 - c.z1 > 2.6) return false;
  return !(q.mv && q.mv.ax === "y" && a.y1 < q.y1 - 0.3 && q.off > 0.4);
}

export function botInput(w) {
  const p = w.p, R = w.route;
  const inp = { mx: 0, mz: 1, jump: true, jumpHit: false, spinHit: false };
  let i = 0;
  for (let k = 0; k < R.length; k++) if (R[k].z0 <= p.z + 0.01) i = k;
  const cur = R[i], nxt = R[i + 1];
  let tx = cxOf(cur);
  if (nxt && p.z > cur.z1 - 4) tx = clamp(cxOf(nxt), cur.x0 + 0.6, cur.x1 - 0.6);
  let bounceTarget = null;
  if (nxt && nxt.bounce) {
    for (const c of w.crates) if (c.alive && c.t === "b" && c.z0 > cur.z0 && c.z1 < cur.z1 + 0.01) bounceTarget = c;
    if (bounceTarget) tx = bounceTarget.x0 + 0.5;
  }
  let fizzLit = false;
  for (const c of w.crates) if (c.alive && c.fuse >= 0 && Math.hypot(c.x0 + 0.5 - p.x, c.z0 + 0.5 - p.z) < PHYS.blast + 1) fizzLit = true;
  // Keep clear of unlit fizz crates beside the path.
  for (const c of w.crates) {
    if (!c.alive || c.t !== "f") continue;
    const dx = c.x0 + 0.5 - p.x, dz = c.z0 + 0.5 - p.z;
    if (Math.abs(dx) < 1.5 && dz > -0.5 && dz < 2.5 && Math.abs(dx) > 0.2) tx = clamp(p.x - Math.sign(dx), cur.x0 + 0.5, cur.x1 - 0.5);
  }
  inp.mx = clamp((tx - p.x) * 2, -1, 1);

  if (!p.gr) {
    if (bounceTarget && !p.boost && p.y < bounceTarget.y1 + 1.6 && p.z < bounceTarget.z1) inp.mz = clamp((bounceTarget.z0 + 0.5 - p.z) * 2, -1, 1);
    return inp;
  }
  const edge = cur.z1 - p.z;
  if (nxt && edge < 0.7) {
    const needJump = nxt.z0 - cur.z1 > 0.05 || nxt.y1 - cur.y1 > 0.05 || nxt.mv || cur.mv;
    if (needJump && !nxt.bounce) {
      if ((nxt.mv || cur.mv) && !lined(w, cur, nxt) && !fizzLit) { inp.mz = 0; return inp; }
      inp.jumpHit = true;
      return inp;
    }
  }
  if (bounceTarget) {
    const dz = bounceTarget.z0 - p.z;
    if (dz > 0 && dz < 1.3 && Math.abs(bounceTarget.x0 + 0.5 - p.x) < 0.5) inp.jumpHit = true;
  }
  for (const c of w.crates) {
    if (!c.alive || c === bounceTarget) continue;
    const dz = c.z0 - (p.z + PHYS.hx), dx = Math.abs(c.x0 + 0.5 - p.x);
    if (dx > 0.9 || dz < -0.2 || dz > 1 || c.y0 > p.y + 0.1 || c.y1 < p.y + 0.1) continue;
    let fizzNear = false;
    for (const o of w.crates) if (o.alive && o.t === "f" && Math.hypot(o.x0 - c.x0, o.z0 - c.z0) < PHYS.spinR + 1.2) fizzNear = true;
    if (c.t === "f" || c.t === "s" || fizzNear) inp.jumpHit = true;
    else if (p.spinCd > 0) inp.mz = 0;
    else inp.spinHit = true;
  }
  for (const b of w.bugs) {
    if (!b.alive) continue;
    const dz = b.z - p.z, dx = Math.abs(b.x - p.x);
    if (dx < 1.3 && dz > -0.5 && dz < 1.35) { if (p.spinCd <= 0) inp.spinHit = true; else if (dz < 1) inp.jumpHit = true; }
  }
  for (const s of w.spikes) {
    if (p.x + PHYS.hx < s.x0 || p.x - PHYS.hx > s.x1) continue;
    const dz = s.z0 - (p.z + PHYS.hx);
    if (dz < 0 || dz > 0.6) continue;
    const cross = (s.z1 - s.z0 + 1) / PHYS.run;
    let danger = false;
    for (let t = 0; t <= cross + 0.1; t += 0.05) if (spikeLevel(s, w.t + t) > 0.3) danger = true;
    if (danger) inp.jumpHit = true;
  }
  return inp;
}

// Plays a level to the end or until maxSec of game time. Returns the outcome
// and how long each step() took on this machine.
export function playLevel(L, maxSec = 300) {
  const w = createWorld(L);
  let maxMs = 0, sumMs = 0, ticks = 0;
  while (!w.done && w.t < maxSec) {
    const inp = botInput(w);
    const t0 = performance.now();
    step(w, inp);
    const ms = performance.now() - t0;
    w.ev.length = 0;
    maxMs = Math.max(maxMs, ms); sumMs += ms; ticks++;
  }
  return { done: w.done, time: +w.t.toFixed(2), deaths: w.stats.deaths, crates: w.stats.crates, ink: w.stats.ink, ticks, avgMs: sumMs / ticks, maxMs, dt: DT };
}
