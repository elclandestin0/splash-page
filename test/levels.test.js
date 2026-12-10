import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS } from "../src/core/levels.js";
import { PHYS, apex, reach } from "../src/core/world.js";
import { playLevel } from "../tools/bot.js";

// Every jump on the route must fit inside 80% of what the physics allows,
// with the moving platforms at their most helpful position.
function hops(L) {
  return L.route.slice(1).map((bi, k) => {
    const a = L.plats[L.route[k]], b = L.plats[bi];
    let gap = b.z0 - a.z1, dy = b.y1 - a.y1, dx = Math.max(0, b.x0 - a.x1, a.x0 - b.x1);
    for (const [q, sgn] of [[b, 1], [a, -1]]) {
      if (!q.mv) continue;
      if (q.mv.ax === "z") gap -= q.mv.amp;
      if (q.mv.ax === "y") dy -= q.mv.amp;
      if (q.mv.ax === "x") dx = Math.max(0, dx - q.mv.amp);
      void sgn;
    }
    let v = PHYS.jump;
    if (b.bounce) { v = PHYS.bounce; dy -= 1; }
    const dist = Math.hypot(Math.max(0, gap), dx);
    return { k, rawGap: b.z0 - a.z1, dist, dy, v, walk: dist === 0 && dy <= 0 };
  });
}

for (const L of LEVELS) {
  test(`${L.name}: every hop on the route is within the jump's reach`, () => {
    for (const h of hops(L)) {
      assert.ok(h.rawGap >= -1e-9, `route step ${h.k} overlaps the previous floor`);
      if (h.walk) continue;
      assert.ok(h.dy <= 0.8 * apex(h.v), `route step ${h.k}: climb ${h.dy.toFixed(2)} > 80% of apex ${apex(h.v).toFixed(2)}`);
      assert.ok(h.dist <= 0.8 * reach(h.dy, h.v), `route step ${h.k}: distance ${h.dist.toFixed(2)} > 80% of reach ${reach(h.dy, h.v).toFixed(2)}`);
    }
  });

  test(`${L.name}: walls taller than a jump have a bounce crate in front`, () => {
    for (let k = 1; k < L.route.length; k++) {
      const b = L.plats[L.route[k]], a = L.plats[L.route[k - 1]];
      if (!b.bounce) continue;
      assert.ok(b.y1 - a.y1 > 0.8 * apex(), "a bounce floor is one a normal jump cannot reach");
      const crate = L.crates.find((c) => c.t === "b" && c.z > a.z0 && c.z < a.z1 && a.z1 - c.z < 4);
      assert.ok(crate, `no bounce crate within 4 units before route step ${k}`);
    }
  });

  test(`${L.name}: items sit on solid ground and never inside each other`, () => {
    const solids = L.plats;
    const onTop = (x, y, z) => solids.some((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && Math.abs(q.y1 - y) < 1e-9);
    const stacked = (c) => L.crates.some((o) => o !== c && o.x === c.x && o.z === c.z && Math.abs(o.y + 1 - c.y) < 1e-9);
    for (const c of L.crates) assert.ok(onTop(c.x, c.y, c.z) || stacked(c), `crate at z=${c.z} floats`);
    for (let i = 0; i < L.crates.length; i++) for (let j = i + 1; j < L.crates.length; j++) {
      const a = L.crates[i], b = L.crates[j];
      const overlap = Math.abs(a.x - b.x) < 1 && Math.abs(a.z - b.z) < 1 && Math.abs(a.y - b.y) < 1;
      assert.ok(!overlap, `crates at z=${a.z} and z=${b.z} overlap`);
    }
    for (const d of L.drops) for (const q of solids) {
      const inside = d.x > q.x0 && d.x < q.x1 && d.z > q.z0 && d.z < q.z1 && d.y > q.y0 && d.y < q.y1;
      assert.ok(!inside, `ink drop at z=${d.z} is inside a platform`);
    }
    for (const b of L.bugs) assert.ok(onTop(b.x, b.y, b.z), `beetle at z=${b.z} floats`);
    assert.ok(onTop(L.start.x, L.start.y, L.start.z), "start is on a floor");
    assert.ok(L.goal && onTop(L.goal.x, L.goal.y, L.goal.z), "goal is on a floor");
  });

  test(`${L.name}: captions run in order along the level`, () => {
    assert.ok(L.caps.length > 0);
    for (let k = 1; k < L.caps.length; k++) assert.ok(L.caps[k].z > L.caps[k - 1].z);
  });

  // The autopilot plays through the real physics. Finishing proves the level
  // can be finished, and timing it checks the tick budget.
  test(`${L.name}: the autopilot finishes it, each tick far under 50 ms`, () => {
    const r = playLevel(L, 240);
    assert.equal(r.done, true, `stopped at t=${r.time}s`);
    assert.ok(r.deaths <= 2, `${r.deaths} deaths`);
    assert.ok(r.maxMs < 50, `slowest tick ${r.maxMs.toFixed(2)} ms`);
    assert.ok(r.avgMs < 1, `average tick ${r.avgMs.toFixed(3)} ms`);
  });
}

test("the tutorial teaches every mechanic level 1 uses", () => {
  const [tut, lvl] = LEVELS;
  const kinds = (L) => new Set([...L.crates.map((c) => "crate:" + c.t), L.bugs.length && "bug", L.spikes.length && "spikes", L.plats.some((q) => q.mv) && "mover"].filter(Boolean));
  const taught = kinds(tut);
  for (const k of kinds(lvl)) if (k !== "crate:s") assert.ok(taught.has(k), `level 1 uses ${k} but the tutorial never shows it`);
});
