#!/usr/bin/env node
// Plays every level with the test autopilot and prints, as JSON, whether it
// finished and how long each simulation tick took on this machine.
//
//   node bin/bench.js

import { LEVELS } from "../src/core/levels.js";
import { playLevel } from "../tools/bot.js";

const rows = LEVELS.map((L) => {
  const r = playLevel(L, 300);
  return { level: L.name, done: r.done, gameSeconds: r.time, deaths: r.deaths, ticks: r.ticks, tickMs: { avg: +r.avgMs.toFixed(4), max: +r.maxMs.toFixed(3) }, tickBudgetMs: 50 };
});
process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
