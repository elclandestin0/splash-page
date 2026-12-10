// Levels, written with a small builder that walks a cursor forward along +z.
// Items placed after floor() sit relative to that floor: dx from its centre
// line, dz from its near edge. route lists the floors to cross, in order.

export const THEMES = {
  day: { sky: "#6fcaff", sky2: "#dff4ff", sun: "#fff2a0", hill: "#5cb85c", far: "#3f9a5a", far2: "#1f5e43", top: "#84d84f", side: "#c88440", top2: "#5fae45", side2: "#8d5a2c", leaf: "#3fbf4a", dot: "#ffffff" },
  dusk: { sky: "#ff7b6b", sky2: "#ffd99a", sun: "#fff6cf", hill: "#9b4f93", far: "#6d3f8f", far2: "#2b1d4a", top: "#a6e05a", side: "#b56a3a", top2: "#79b84a", side2: "#7f4527", leaf: "#2fae5a", dot: "#fff3d6" },
};

export function level(name, issue, theme) {
  const L = { name, issue, theme: THEMES[theme], plats: [], crates: [], drops: [], bugs: [], spikes: [], caps: [], deco: [], route: [], start: { x: 0, y: 0, z: 1.5 }, goal: null };
  let x = 0, y = 0, z = 0, last = null, n = 0;
  const cx = () => (last.x0 + last.x1) / 2;
  const b = {
    L,
    floor(len, w = 4, o = {}) {
      const p = { x0: x - w / 2, x1: x + w / 2, y0: y - 3, y1: y, z0: z, z1: z + len, k: o.k || 0 };
      if (o.bounce) p.bounce = true;
      L.route.push(L.plats.push(p) - 1);
      last = p; z += len; n++;
      if (len >= 5 && !o.bare) {
        const px = n % 2 ? p.x0 - 1.1 : p.x1 + 1.1;
        L.plats.push({ x0: px - 0.9, x1: px + 0.9, y0: y - 6, y1: y - 0.6, z0: p.z0 + 1, z1: p.z0 + 2.8, k: 3 });
        L.deco.push({ t: 0, x: px, y: y - 0.6, z: p.z0 + 1.9 });
        for (let f = 2.5, i = n; f < len - 1; f += 4.5, i++) L.deco.push({ t: 1, x: i % 2 ? p.x0 + 0.3 : p.x1 - 0.3, y, z: p.z0 + f });
      }
      return b;
    },
    mover(len, w, ax, amp, per, ph = 0) {
      const p = { x0: x - w / 2, x1: x + w / 2, y0: y - 0.6, y1: y, z0: z, z1: z + len, k: 2, mv: { ax, amp, per, ph } };
      L.route.push(L.plats.push(p) - 1);
      last = p; z += len;
      return b;
    },
    // A platform off the route (a bonus area). Following items attach to it.
    ledge(dx, dz, w, d, h) {
      const p = { x0: cx() + dx - w / 2, x1: cx() + dx + w / 2, y0: last.y1 + h - 2, y1: last.y1 + h, z0: last.z0 + dz, z1: last.z0 + dz + d, k: 1 };
      L.plats.push(p);
      last = p;
      return b;
    },
    gap(len, dy = 0, dx = 0) { z += len; y += dy; x += dx; return b; },
    up(dy) { y += dy; return b; },
    shift(dx) { x += dx; return b; },
    crate(t, dx, dz, h = 0) { L.crates.push({ t, x: cx() + dx, y: last.y1 + h, z: last.z0 + dz }); return b; },
    drops(k, dx, dz, step = 1.2, h = 0.7) {
      for (let i = 0; i < k; i++) L.drops.push({ x: cx() + dx, y: last.y1 + h, z: last.z0 + dz + i * step });
      return b;
    },
    // Drops in an arc over the gap just skipped with gap().
    arc(k, h = 1.5) {
      for (let i = 1; i <= k; i++) {
        const u = i / (k + 1);
        L.drops.push({ x: cx() + (x - cx()) * u, y: last.y1 + 0.8 + (y - last.y1) * u + h * Math.sin(Math.PI * u), z: last.z1 + (z - last.z1) * u });
      }
      return b;
    },
    bug(dx, dz, ax = "x", range = 1.2) { L.bugs.push({ x: cx() + dx, y: last.y1, z: last.z0 + dz, ax, range }); return b; },
    spikes(dx, dz, w, d, per = 2, ph = 0) {
      L.spikes.push({ x0: cx() + dx - w / 2, x1: cx() + dx + w / 2, z0: last.z0 + dz, z1: last.z0 + dz + d, y: last.y1, per, ph });
      return b;
    },
    cap(text) { L.caps.push({ z: z - 1, text }); return b; },
    goal(dz) { L.goal = { x: cx(), y: last.y1, z: last.z0 + dz }; return b; },
  };
  return b;
}

function tutorial() {
  const b = level("HOW TO READ THIS COMIC", "TUTORIAL", "day");
  b.cap("MEANWHILE, DEEP IN THE INK JUNGLE... MOXIE SETS OFF. RUN WITH THE ARROW KEYS OR WASD.");
  b.floor(14).drops(5, 0, 5, 1.6);
  b.cap("A GAP! PRESS SPACE TO JUMP. HOLD IT LONGER TO JUMP HIGHER.");
  b.gap(2).arc(2).floor(7).gap(2.8).arc(3).floor(7);
  b.cap("LEDGES TOO. JUMP UP ONTO EACH STEP.");
  b.up(1.2).floor(6).up(1.2).floor(8);
  b.cap("CRATES! PRESS J OR SHIFT TO SPIN AND SMASH THEM, OR LAND ON TOP.");
  b.floor(13).crate("c", -1, 3).crate("c", 1, 3).crate("c", 0, 7).crate("c", 0, 10.5).crate("c", 0, 10.5, 1);
  b.cap("GREEN CRATES ARE SPRINGY. HOP ON ONE TO REACH THE HIGH LEDGE.");
  b.floor(9).crate("b", 0, 5.5);
  b.up(3).floor(8, 4, { bounce: true }).drops(3, 0, 2, 1.5);
  b.cap("A BEETLE! STOMP IT FROM ABOVE OR SPIN INTO IT. BUMPING INTO IT HURTS.");
  b.floor(14).bug(0, 7, "x", 1.3);
  b.cap("RED FIZZ CRATES BLOW UP A MOMENT AFTER YOU TOUCH THEM. TOUCH ONE, THEN RUN!");
  b.floor(12, 5).crate("f", -1.3, 5).crate("c", -1.3, 3.5).crate("c", -1.3, 6.5);
  b.cap("BLUE CRATES SAVE YOUR PLACE. SPIKES POP UP ON A BEAT: WATCH, THEN GO.");
  b.floor(14).crate("k", 0, 2).spikes(0, 7, 4, 1.4, 2.4);
  b.cap("A MOVING PLATFORM. WAIT UNTIL IT LINES UP, THEN JUMP ACROSS.");
  b.gap(1.4).mover(3, 3, "x", 1.6, 3.5).gap(1.4);
  b.cap("THAT STARBURST ENDS THE ISSUE. GO GRAB IT!");
  b.floor(12).goal(8);
  return b.L;
}

function jungle() {
  const b = level("THE INK JUNGLE", "ISSUE #1", "dusk");
  b.cap("ISSUE #1: THE INK JUNGLE. THE LAST PAGE IS OUT THERE SOMEWHERE...");
  b.floor(12).drops(4, 0, 3, 1.4).crate("c", -1.2, 9).crate("c", 1.2, 9);
  b.gap(2.4).arc(3).floor(6).crate("c", 0, 3);
  b.gap(2.6, 0.8).arc(3).floor(10, 3).bug(0, 6, "x", 0.9);
  b.shift(1.5).floor(9, 4).crate("c", -1, 3).crate("c", -1, 3, 1).crate("b", 0.5, 6);
  b.up(2.8).floor(8, 3, { bounce: true }).drops(4, 0, 1.5, 1.5);
  b.cap("MEANWHILE, THE BEETLES GROW BOLDER...");
  b.gap(2.2, -2.8).arc(2).floor(12, 4).bug(-0.8, 4, "z", 1.5).bug(0.8, 8.5, "z", 1.5).drops(3, 0, 9.5, 1);
  b.floor(6).crate("k", 0, 3);
  b.cap("A PIT FULL OF NOTHING. RIDE THE PLATFORMS ACROSS.");
  b.gap(1.5).mover(3, 3, "y", 1.1, 3).gap(1.6).mover(3, 3, "x", 1.8, 4, 1).gap(1.6).mover(3, 3, "z", 0.7, 3).gap(1.6);
  b.floor(10, 4).drops(4, 0, 2, 1.5).crate("c", 1, 7).crate("c", -1, 7);
  b.floor(10, 4, { bare: true }).crate("b", -1.2, 5).ledge(-4, 3, 3, 5, 3.2).crate("c", 0, 1.2).crate("c", 0, 2.6).crate("c", 0, 4).drops(3, 0, 1.2, 1.4, 1.6);
  b.cap("MEANWHILE... SOMEBODY LEFT FIZZ CRATES LYING AROUND.");
  b.floor(16, 5).crate("f", -1.6, 4).crate("f", 1.6, 4).crate("c", -1.6, 9).crate("f", 0, 9).crate("c", 1.6, 9).drops(3, 0, 12, 1.2);
  b.gap(2.8).arc(3).floor(3.5, 3).gap(2.8).arc(3).floor(3.5, 3).gap(2.8, 0.6).arc(3).floor(8);
  b.cap("A RICKETY BRIDGE. MIND THE LOCALS.");
  b.floor(14, 2, { k: 2, bare: true }).bug(0, 5, "z", 1.5).bug(0, 10.5, "z", 1.5).drops(2, 0, 7.6, 1);
  b.floor(6).crate("k", 0, 3);
  b.cap("SPIKE ALLEY. FEEL THE BEAT.");
  b.floor(20, 4, { k: 1 }).spikes(0, 3, 4, 1.2, 2, 0).spikes(0, 7.5, 4, 1.2, 2, 0.5).spikes(0, 12, 4, 1.2, 2, 1).spikes(0, 16.5, 4, 1.2, 2, 1.5);
  b.gap(1.8, 0.9).floor(4, 3).gap(1.8, 0.9).floor(4, 3).gap(1.8, 0.9).floor(4, 3);
  b.cap("THE LAST PAGE! GRAB THE STARBURST!");
  b.floor(14, 6).crate("c", -2, 3).crate("c", 2, 3).crate("c", -2, 3, 1).crate("c", 2, 3, 1).crate("s", 0, 5.5).goal(10);
  return b.L;
}

export const LEVELS = [tutorial(), jungle()];
