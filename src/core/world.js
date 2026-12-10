// Game rules: the hero, crates, beetles, spikes and moving platforms.
// Pure: no DOM, no canvas, no clock. step() advances the world by DT seconds,
// so the same inputs always give the same world.
// Axes: +x right, +y up, +z forward (into the screen). 1 unit is about 1 m.

export const DT = 1 / 60;
export const PHYS = {
  run: 6.5, accG: 60, accA: 30,
  grav: 32, cut: 2.4, maxFall: 24,
  jump: 11.5, bounce: 16, hop: 9, stomp: 10,
  coyote: 0.1, buffer: 0.12,
  spin: 0.4, spinCd: 0.62, spinR: 1.25,
  hx: 0.35, h: 1.1,
  fuse: 1.6, blast: 2.3,
};
const EPS = 1e-4;
const TIMERS = ["spin", "spinCd", "inv", "coy", "buf"];
const SOL = [];

// Spike height from 0 (down) to 1 (up) at time t. Up for 45% of the period.
export function spikeLevel(s, t) {
  const u = ((((t + s.ph) % s.per) + s.per) % s.per) / s.per;
  return u < 0.45 ? 1 : u < 0.5 ? (0.5 - u) * 20 : u < 0.92 ? 0 : (u - 0.92) * 12.5;
}

// Highest jump and the distance covered at full run before coming back down
// to height dy above the take-off point.
export const apex = (v = PHYS.jump) => (v * v) / (2 * PHYS.grav);
export function reach(dy, v = PHYS.jump) {
  const d = v * v - 2 * PHYS.grav * dy;
  return d < 0 ? 0 : (PHYS.run * (v + Math.sqrt(d))) / PHYS.grav;
}

export function createWorld(L) {
  const s = L.start;
  const plats = L.plats.map((q) => ({ ...q, off: 0 }));
  const crates = L.crates.map((c) => ({
    t: c.t, x0: c.x - 0.5, x1: c.x + 0.5, y0: c.y, y1: c.y + 1, z0: c.z - 0.5, z1: c.z + 0.5,
    alive: true, fuse: -1, drop: 0,
  }));
  return {
    L, t: 0, done: false, dead: 0, ev: [], cap: -1,
    p: {
      x: s.x, y: s.y, z: s.z, px: s.x, py: s.y, pz: s.z, vx: 0, vy: 0, vz: 0,
      gr: false, gy: s.y, sup: null, spin: 0, spinCd: 0, coy: 0, buf: 0, inv: 0, hp: 3, run: 0, boost: false,
    },
    cp: { x: s.x, y: s.y, z: s.z },
    plats, crates,
    route: L.route.map((i) => plats[i]),
    drops: L.drops.map((d) => ({ ...d, alive: true })),
    bugs: L.bugs.map((b) => ({ ...b, o: b[b.ax], dir: 1, alive: true })),
    spikes: L.spikes,
    stats: { ink: 0, crates: 0, deaths: 0, time: 0 },
    totals: {
      ink: L.drops.length + 2 * L.crates.filter((c) => c.t === "c").length,
      crates: L.crates.filter((c) => c.t !== "s").length,
    },
    killY: Math.min(...L.plats.map((q) => q.y1)) - 8,
  };
}

function emit(w, type, o) {
  const box = !("x" in o);
  w.ev.push({ type, x: box ? o.x0 + 0.5 : o.x, y: box ? o.y0 + 0.5 : o.y, z: box ? o.z0 + 0.5 : o.z });
}

const toward = (v, t, a) => (v < t ? Math.min(v + a, t) : Math.max(v - a, t));

function hit(p, b) {
  const { hx, h } = PHYS;
  return p.x + hx > b.x0 && p.x - hx < b.x1 && p.z + hx > b.z0 && p.z - hx < b.z1 && p.y + h > b.y0 && p.y < b.y1;
}

function moveAxis(p, ax, d, sol) {
  if (!d) return;
  p[ax] += d;
  for (const b of sol) {
    if (!hit(p, b)) continue;
    p[ax] = d > 0 ? b[ax + "0"] - PHYS.hx - EPS : b[ax + "1"] + PHYS.hx + EPS;
    p["v" + ax] = 0;
  }
}

function nearSolids(w) {
  const z = w.p.z;
  SOL.length = 0;
  for (const q of w.plats) if (q.z0 < z + 3 && q.z1 > z - 3) SOL.push(q);
  for (const c of w.crates) if (c.alive && Math.abs(c.z0 - z) < 3) SOL.push(c);
  return SOL;
}

function moveMover(w, q) {
  const m = q.mv;
  const o = m.amp * Math.sin((2 * Math.PI * w.t) / m.per + m.ph);
  const d = o - q.off;
  q.off = o;
  q[m.ax + "0"] += d;
  q[m.ax + "1"] += d;
  if (w.p.sup === q && w.p.gr) w.p[m.ax] += d;
}

// Takes a crate out of play; crates stacked on it drop by one.
function remove(w, c) {
  c.alive = false;
  w.stats.crates++;
  if (c.t === "c") w.stats.ink += 2;
  for (const o of w.crates) if (o.alive && o.x0 === c.x0 && o.z0 === c.z0 && o.y0 > c.y0) o.drop += 1;
}

function smash(w, c) {
  remove(w, c);
  if (c.t === "k") {
    w.cp = { x: c.x0 + 0.5, y: c.y0, z: c.z0 + 0.5 };
    emit(w, "save", c);
  } else emit(w, "break", c);
}

function light(w, c) {
  if (c.fuse < 0) {
    c.fuse = PHYS.fuse;
    emit(w, "fuse", c);
  }
}

function explode(w, c) {
  remove(w, c);
  emit(w, "boom", c);
  const cx = c.x0 + 0.5, cy = c.y0 + 0.5, cz = c.z0 + 0.5, r = PHYS.blast;
  for (const o of w.crates) {
    if (!o.alive || Math.hypot(o.x0 + 0.5 - cx, o.y0 + 0.5 - cy, o.z0 + 0.5 - cz) > r) continue;
    if (o.t === "f") { if (o.fuse < 0) o.fuse = 0.2; } else if (o.t !== "s") smash(w, o);
  }
  for (const b of w.bugs) if (b.alive && Math.hypot(b.x - cx, b.z - cz) < r) kill(w, b, "whack");
  const p = w.p;
  if (Math.hypot(p.x - cx, p.y + 0.55 - cy, p.z - cz) < r) hurt(w);
}

function kill(w, b, why) {
  b.alive = false;
  emit(w, why, b);
}

function hurt(w) {
  const p = w.p;
  if (p.inv > 0 || w.dead > 0) return;
  p.hp--;
  p.inv = 1.4;
  emit(w, "hurt", p);
  if (p.hp <= 0) return die(w);
  p.vy = 7; p.vz = -5; p.gr = false; p.boost = true;
}

function die(w) {
  w.dead = 0.9;
  w.stats.deaths++;
  w.p.sup = null;
  emit(w, "die", w.p);
}

function respawn(w) {
  const p = w.p, c = w.cp;
  Object.assign(p, { x: c.x, y: c.y, z: c.z, px: c.x, py: c.y, pz: c.z, vx: 0, vy: 0, vz: 0, hp: 3, inv: 1.2, gr: false, spin: 0, sup: null, gy: c.y });
  emit(w, "respawn", p);
}

function landed(w, b) {
  const p = w.p;
  if (!b.t || b.t === "s") return;
  if (b.t === "b") { p.vy = PHYS.bounce; emit(w, "bounce", b); }
  else { if (b.t === "f") light(w, b); else smash(w, b); p.vy = PHYS.hop; }
  p.gr = false; p.sup = null; p.boost = true;
}

// inp: { mx, mz } in -1..1, jump (held), jumpHit and spinHit (pressed since the last tick).
export function step(w, inp) {
  const P = PHYS, p = w.p, dt = DT;
  if (w.done) return;
  w.t += dt;
  w.stats.time += dt;
  p.px = p.x; p.py = p.y; p.pz = p.z;
  for (const q of w.plats) if (q.mv) moveMover(w, q);
  for (const c of w.crates) {
    if (!c.alive) continue;
    if (c.drop > 0) { const d = Math.min(c.drop, 8 * dt); c.y0 -= d; c.y1 -= d; c.drop -= d; }
    if (c.fuse >= 0 && (c.fuse -= dt) <= 0) explode(w, c);
  }
  for (const b of w.bugs) {
    if (!b.alive) continue;
    b[b.ax] += b.dir * 1.6 * dt;
    if (Math.abs(b[b.ax] - b.o) > b.range) { b.dir = -b.dir; b[b.ax] = b.o - b.dir * b.range; }
  }
  if (w.dead > 0) { if ((w.dead -= dt) <= 0) respawn(w); return; }

  for (const k of TIMERS) p[k] -= dt;
  if (inp.jumpHit) p.buf = P.buffer;
  let mx = inp.mx || 0, mz = inp.mz || 0;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const a = (p.gr ? P.accG : P.accA) * dt;
  p.vx = toward(p.vx, mx * P.run, a);
  p.vz = toward(p.vz, mz * P.run, a);
  if (p.buf > 0 && (p.gr || p.coy > 0)) {
    p.vy = P.jump; p.gr = false; p.coy = p.buf = 0; p.boost = false;
    emit(w, "jump", p);
  }
  if (inp.spinHit && p.spinCd <= 0) {
    p.spin = P.spin; p.spinCd = P.spinCd;
    if (!p.gr && p.vy < 1.5) p.vy = 1.5;
    emit(w, "spin", p);
  }
  if (p.vy <= 0) p.boost = false;
  const g = p.vy > 0 && !inp.jump && !p.boost ? P.grav * P.cut : P.grav;
  p.vy = Math.max(p.vy - g * dt, -P.maxFall);

  const sol = nearSolids(w);
  moveAxis(p, "x", p.vx * dt, sol);
  moveAxis(p, "z", p.vz * dt, sol);
  const wasGr = p.gr, y0 = p.y;
  let head = null;
  p.y += p.vy * dt;
  p.gr = false; p.sup = null;
  for (const b of sol) {
    if (!hit(p, b)) continue;
    if (y0 >= b.y1 - 0.02) { p.y = b.y1; p.vy = 0; p.gr = true; p.sup = b; }
    else if (y0 + P.h <= b.y0 + 0.02) { p.y = b.y0 - P.h - EPS; if (p.vy > 0) p.vy = 0; head = b; }
  }
  if (p.gr) {
    p.coy = P.coyote; p.gy = p.y;
    if (!wasGr) landed(w, p.sup);
  }
  if (head && head.t && head.alive) { if (head.t === "f") light(w, head); else if (head.t !== "s") smash(w, head); }
  p.run += Math.hypot(p.vx, p.vz) * dt;

  if (p.spin > 0) {
    for (const c of w.crates) {
      if (!c.alive || Math.abs(c.x0 + 0.5 - p.x) > P.spinR || Math.abs(c.z0 + 0.5 - p.z) > P.spinR) continue;
      if (c.y0 > p.y + P.h + 0.2 || c.y1 < p.y + 0.05) continue;
      if (c.t === "f") light(w, c); else if (c.t !== "s") smash(w, c);
    }
  }
  for (const b of w.bugs) {
    if (!b.alive) continue;
    const dx = Math.abs(b.x - p.x), dz = Math.abs(b.z - p.z);
    if (p.spin > 0 && dx < P.spinR + 0.1 && dz < P.spinR + 0.1 && Math.abs(b.y - p.y) < 1) { kill(w, b, "whack"); continue; }
    if (dx < 0.75 && dz < 0.75 && p.y < b.y + 0.6 && p.y + P.h > b.y) {
      if (p.vy < 0 && p.py > b.y + 0.3) { kill(w, b, "stomp"); p.vy = P.stomp; p.boost = true; p.gr = false; }
      else hurt(w);
    }
  }
  for (const s of w.spikes) {
    if (p.x + P.hx > s.x0 && p.x - P.hx < s.x1 && p.z + P.hx > s.z0 && p.z - P.hx < s.z1 && p.y < s.y + 0.5 && spikeLevel(s, w.t) > 0.5) hurt(w);
  }
  for (const d of w.drops) {
    if (d.alive && Math.abs(d.x - p.x) < 0.7 && Math.abs(d.z - p.z) < 0.7 && d.y > p.y - 0.3 && d.y < p.y + P.h + 0.3) {
      d.alive = false; w.stats.ink++; emit(w, "drop", d);
    }
  }
  const caps = w.L.caps;
  while (w.cap + 1 < caps.length && p.z >= caps[w.cap + 1].z) w.cap++;
  const gl = w.L.goal;
  if (gl && Math.abs(gl.x - p.x) < 1.3 && Math.abs(gl.z - p.z) < 1 && p.y > gl.y - 0.5 && p.y < gl.y + 3) {
    w.done = true;
    emit(w, "win", p);
    return;
  }
  if (p.y < w.killY && w.dead <= 0) die(w);
}
