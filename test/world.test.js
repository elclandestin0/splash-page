import test from "node:test";
import assert from "node:assert/strict";
import { createWorld, step, PHYS, DT, apex, spikeLevel } from "../src/core/world.js";
import { level } from "../src/core/levels.js";

const IDLE = { mx: 0, mz: 0, jump: false, jumpHit: false, spinHit: false };
const run = (w, n, inp = IDLE) => { for (let i = 0; i < n; i++) step(w, inp); };
const flat = (fn = (b) => b) => { const b = level("T", "T", "day"); b.floor(40, 6, { bare: true }); fn(b); return createWorld(b.L); };
const events = (w) => w.ev.map((e) => e.type);

test("the hero lands on the floor and stays there", () => {
  const w = flat();
  w.p.y = 5;
  run(w, 120);
  assert.equal(w.p.y, 0);
  assert.equal(w.p.gr, true);
});

test("a full fall from high up never tunnels through a floor", () => {
  const w = flat();
  w.p.y = 60;
  run(w, 400);
  assert.equal(w.p.y, 0);
});

test("a held jump peaks near v^2/2g, a tapped jump lower", () => {
  const peak = (holdTicks) => {
    const w = flat();
    run(w, 10);
    let top = 0;
    for (let i = 0; i < 90; i++) {
      step(w, { ...IDLE, jump: i < holdTicks, jumpHit: i === 0 });
      top = Math.max(top, w.p.y);
    }
    return top;
  };
  const held = peak(90), tapped = peak(5);
  assert.ok(Math.abs(held - apex()) < 0.15, `held peak ${held} vs ${apex()}`);
  assert.ok(tapped < held - 0.5, `tapped ${tapped} should be well under held ${held}`);
  assert.ok(tapped > 1, `a tap still clears a crate (peak ${tapped})`);
});

test("a jump pressed just before landing still fires (buffer)", () => {
  const w = flat();
  w.p.y = 0.15; w.p.vy = -3;
  step(w, { ...IDLE, jumpHit: true, jump: true });
  run(w, 3, { ...IDLE, jump: true });
  assert.ok(w.p.vy > 5, `vy ${w.p.vy}`);
});

test("running reaches top speed and walls stop the hero", () => {
  const b = level("T", "T", "day");
  b.floor(10, 6, { bare: true }).up(3).floor(5, 6, { bare: true });
  const w = createWorld(b.L);
  run(w, 200, { ...IDLE, mz: 1 });
  assert.ok(w.p.z < 10 && w.p.z > 9.5, `stopped at the wall, z=${w.p.z}`);
});

test("spinning next to a crate smashes it and counts it", () => {
  const w = flat((b) => b.crate("c", 0, 3));
  w.p.z = 2;
  run(w, 5);
  step(w, { ...IDLE, spinHit: true });
  assert.equal(w.crates[0].alive, false);
  assert.equal(w.stats.crates, 1);
  assert.equal(w.stats.ink, 2);
  assert.ok(events(w).includes("break"));
});

test("landing on a crate breaks it and hops; a bounce crate launches higher", () => {
  for (const [t, minPeak] of [["c", 1.5], ["b", 4.5]]) {
    const w = flat((b) => b.crate(t, 0, 3));
    w.p.z = 3; w.p.y = 3;
    let peak = 0;
    for (let i = 0; i < 120; i++) { step(w, IDLE); peak = Math.max(peak, w.p.y); if (i === 30) peak = 0; }
    assert.equal(w.crates[0].alive, t === "b", `crate ${t}`);
    assert.ok(peak > minPeak, `${t} peak ${peak}`);
  }
});

test("stacked crates drop when the one below breaks", () => {
  // The blast reaches the bottom crate's centre (2.1 away) but not the top one's (2.33).
  const w = flat((b) => b.crate("f", -1.05, 5).crate("c", 1.05, 5).crate("c", 1.05, 5, 1));
  w.p.z = 30;
  w.crates[0].fuse = 0.01;
  run(w, 60);
  assert.deepEqual(w.crates.map((c) => c.alive), [false, false, true]);
  assert.equal(w.crates[2].y0, 0, "the top crate falls to the floor");
});

test("a spin also catches a crate falling into reach", () => {
  const w = flat((b) => b.crate("c", 0, 5).crate("c", 0, 5, 1).crate("c", 0, 5, 2));
  w.p.z = 3.8;
  run(w, 3);
  step(w, { ...IDLE, spinHit: true });
  assert.deepEqual(w.crates.map((c) => c.alive), [false, false, true], "the first tick reaches the bottom two");
  run(w, 20);
  assert.equal(w.stats.crates, 3, "the top one drops into the spin and breaks too");
});

test("a fizz crate explodes after its fuse, breaking neighbours and hurting the hero", () => {
  const w = flat((b) => b.crate("f", 0, 5).crate("c", 1.5, 5).crate("c", -2.6, 9));
  w.p.z = 3.8;
  run(w, 3);
  step(w, { ...IDLE, spinHit: true });
  assert.ok(w.crates[0].fuse > 0, "spinning lights the fuse");
  assert.equal(w.crates[0].alive, true);
  run(w, Math.ceil(PHYS.fuse / DT) + 2);
  assert.equal(w.crates[0].alive, false, "exploded");
  assert.equal(w.crates[1].alive, false, "neighbour in the blast breaks");
  assert.equal(w.crates[2].alive, true, "crate outside the blast survives");
  assert.equal(w.p.hp, 2, "hero standing in the blast is hurt once");
});

test("stomping a beetle kills it; walking into one hurts", () => {
  const w1 = flat((b) => b.bug(0, 5, "x", 0));
  w1.p.z = 5; w1.p.y = 2;
  run(w1, 30);
  assert.equal(w1.bugs[0].alive, false);
  assert.equal(w1.p.hp, 3);

  const w2 = flat((b) => b.bug(0, 5, "x", 0));
  w2.p.z = 3;
  for (let i = 0; i < 60 && w2.p.hp === 3; i++) step(w2, { ...IDLE, mz: 1 });
  assert.equal(w2.p.hp, 2, "walking into it costs a heart");
  assert.equal(w2.bugs[0].alive, true, "and the beetle survives the bump");
  assert.ok(w2.p.inv > 1, "followed by a moment of safety");
});

test("raised spikes hurt, lowered spikes do not", () => {
  const s = { x0: -2, x1: 2, z0: 4, z1: 6, y: 0, per: 2, ph: 0 };
  assert.equal(spikeLevel(s, 0.1), 1);
  assert.equal(spikeLevel(s, 1.5), 0);
  const w = flat((b) => b.spikes(0, 4, 4, 2, 2, 0));
  w.p.z = 5;
  step(w, IDLE);
  assert.equal(w.p.hp, 2);
});

test("falling into a pit respawns at the last checkpoint crate", () => {
  const b = level("T", "T", "day");
  b.floor(10, 4, { bare: true }).crate("k", 0, 5).gap(6).floor(10, 4, { bare: true });
  const w = createWorld(b.L);
  w.p.z = 4;
  run(w, 3);
  step(w, { ...IDLE, spinHit: true });
  assert.deepEqual([w.cp.x, w.cp.y, w.cp.z], [0, 0, 5]);
  w.p.z = 13; w.p.y = 1;
  run(w, 200);
  assert.equal(w.stats.deaths, 1);
  assert.equal(w.p.z, 5);
  assert.equal(w.p.hp, 3);
});

test("a moving platform carries the hero standing on it", () => {
  const b = level("T", "T", "day");
  b.floor(4, 4, { bare: true }).mover(3, 3, "x", 2, 4).floor(4, 4, { bare: true });
  const w = createWorld(b.L);
  w.p.z = 5.5; w.p.y = 0.2;
  run(w, 10);
  const q = w.route[1], before = w.p.x - (q.x0 + q.x1) / 2;
  run(w, 50);
  assert.equal(w.p.sup, q);
  assert.ok(Math.abs(w.p.x - (q.x0 + q.x1) / 2 - before) < 1e-9, "hero keeps its spot on the platform");
});

test("touching the goal ends the level", () => {
  const w = flat((b) => b.goal(6));
  w.p.z = 4;
  run(w, 60, { ...IDLE, mz: 1 });
  assert.equal(w.done, true);
  assert.ok(events(w).includes("win"));
});

test("the same inputs give the same world", () => {
  const inputs = Array.from({ length: 600 }, (_, i) => ({ mx: Math.sin(i * 0.05), mz: 1, jump: i % 40 < 20, jumpHit: i % 40 === 0, spinHit: i % 90 === 45 }));
  const play = () => { const w = flat((b) => b.crate("c", 0, 8).crate("f", 1, 14).bug(0, 20)); for (const inp of inputs) { step(w, inp); w.ev.length = 0; } return JSON.stringify([w.p, w.stats, w.crates.map((c) => c.alive)]); };
  assert.equal(play(), play());
});
