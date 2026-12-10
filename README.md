# Splash Page

A comic-book 3D platformer for the browser. Moxie the ink lemur runs into the
screen along a jungle path: jump gaps, spin into crates, bounce off springy
crates, stomp beetles, outrun fizz crates and time the spikes. There is a
tutorial ("How to Read This Comic") and one level ("Issue #1: The Ink
Jungle").

The art is drawn in code: inked outlines, halftone dots, narration captions
and lettered sound effects ("KRAK!", "KA-BOOM!"). There are no images, fonts,
sound files or libraries, and nothing is fetched from the network.

## Budgets

| Budget | Target | Measured |
| --- | --- | --- |
| Page load | ≤ 50 KB | One request, about 41 KB uncompressed (about 16 KB gzipped) |
| Simulation tick | ≤ 50 ms | Fixed 60 Hz step (16.7 ms of game time). A tick takes about 0.01 ms on average and under 1 ms at worst |
| Frame rate | ≥ 30 fps | Drawing a frame takes about 1 ms on the machine it was built on, with the display's refresh rate as the ceiling |
| Hardware | 4 cores, 16 GB | Single-threaded. JS heap is about 45 MB in Chrome |

`npm test` enforces the load budget (the bundle must stay ≤ 50 KB) and the tick
budget (both levels are played through by an autopilot and every tick is
timed). To protect frame rate on a slow machine, the game lowers its render
resolution in steps of 15% (down to 55%) whenever play drops under 40 fps, and
raises it again when there is room. Press F3 (or open `?perf=1`) for the
overlay with fps, tick time, draw time, faces drawn, resolution and bytes loaded.

## Play

Node 22, no install step.

```
npm run serve          # http://127.0.0.1:5190/
npm run build          # writes dist/splash-page.html, a single file that also opens from disk
```

`/` on the server is the shipped single-file build, bundled on each request.
`/index.html` loads the ES modules unbundled, for debugging.

| Key | Action |
| --- | --- |
| Arrows / WASD | Run |
| Space (or K, Z) | Jump. Hold it to jump higher |
| J (or Shift, X) | Spin |
| Esc / P | Pause (R restarts, Q goes back to the cover) |
| M | Sound on or off |
| F3 or \` | Performance overlay |

Page options: `?level=0` (tutorial) or `?level=1` start a level directly;
`&z=NUM` puts Moxie at that distance along it; `&perf=1` opens the overlay;
`&paused=1` starts paused. In the console, `splash.S.w` is the live world, and
setting `splash.S.drive = fn` replaces the keyboard with `fn(world) → input`.

## How it works

```
src/core/world.js    the rules: physics, crates, beetles, spikes, movers. Pure.
src/core/levels.js   a cursor-based level builder, the tutorial and level 1
src/view/render.js   Canvas 2D: perspective camera, painter's sort, comic art
src/audio.js         Web Audio sound effects, synthesised
src/main.js          loop, input, scenes, perf overlay, adaptive resolution
bin/build.js         bundles everything into one HTML file
bin/serve.js         localhost server
bin/bench.js         autopilot run with tick timings, as JSON
tools/bot.js         the autopilot used by tests and the bench (not shipped)
```

- **Fixed step.** `step(world, input)` advances exactly 1/60 s, so the same
  inputs always give the same world. The page runs as many steps as real time
  calls for (at most 5 per frame) and interpolates the hero between them.
- **Rendering.** No WebGL and no engine: a small perspective camera projects
  boxes onto a 2D canvas. Platforms are cut into 1.5-unit slices and
  everything is drawn far to near. Only faces that point at the camera are
  drawn, and seams between slices are left un-inked, so a platform reads as one
  shape.
- **Levels.** `level()` walks forward along +z: `floor`, `gap`, `up`, `mover`,
  then items relative to the last floor (`crate`, `drops`, `bug`, `spikes`).
  The floors you must cross are recorded as the route. Tests check every hop on
  the route against the jump's reach, with a 20% margin.
- **Build.** The bundler puts the modules in dependency order, removes
  `import`/`export`, comment lines and spaces beside punctuation, and inlines the
  result into `index.html`. It refuses to build if two modules declare the same
  top-level name, because in one shared scope the later one would silently
  replace the earlier.

## Tests

```
npm test               # node --test
npm run bench          # autopilot timings
```

The tests cover the physics (landing, no tunnelling, jump height, buffered
jumps, walls), every crate type, beetles, spikes, checkpoints, moving
platforms, the goal and determinism. They also check that each level is
geometrically possible and finished by the autopilot, and that the tutorial
shows every mechanic level 1 uses. Finally they check the 50 KB bundle, that
the bundle compiles, that nothing is fetched, and that `src/core` stays free of
DOM, timers and randomness.

## License

MIT. See [LICENSE.txt](LICENSE.txt).
