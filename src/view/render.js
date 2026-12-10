// Canvas 2D renderer: a perspective camera behind the hero, flat inked
// polygons drawn back to front, halftone shading and comic lettering.
// Draws only. Game rules live in src/core.
import { spikeLevel, PHYS } from "../core/world.js";
import { THEMES } from "../core/levels.js";

const INK = "#161212", PITCH = 0.3, CP = Math.cos(PITCH), SP = Math.sin(PITCH), FAR = 64;
const SFX = 'Impact,"Arial Black",sans-serif';
const CAPF = '"Comic Sans MS","Chalkboard SE","Comic Neue","Marker Felt",cursive';
const KIND = [null, ["#cfc7b9", "#8d8478"], ["#e3a65c", "#9c6232"]];
const CR = { c: ["#f2b25c", "#e0943f", "#a8602a"], b: ["#8be36f", "#4fc74a", "#2c8a36"], f: ["#ff7a5c", "#f04030", "#a81f18"], k: ["#8cc4ff", "#4f97f5", "#2a5fc4"], s: ["#dfe5ec", "#b4bec9", "#7b8592"] };
const ARROW = [0.5, 0.12, 0.86, 0.5, 0.64, 0.5, 0.64, 0.88, 0.36, 0.88, 0.36, 0.5, 0.14, 0.5];
const ARROW_T = ARROW.map((v, i) => (i % 2 ? 1 - v : v)), STAR = [];
for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 0.17 : 0.38; STAR.push(0.5 + Math.cos(a) * r, 0.52 + Math.sin(a) * r); }

export const view = { W: 0, H: 0, cam: { x: 0, y: 3.4, z: -6 }, shake: 0, fx: [], parts: [], draws: 0, tiles: [], snap: true };
const cam = view.cam, V = new Float64Array(12), Q = new Float64Array(8), DL = [], POOL = [];
let ctx, dots, f = 1, cx = 0, cy = 0, fade = 1, px = 0, py = 0, pd = 0, X = 0, Y = 0, bgKey = "", bgC, curC, curT, nfx = 0;

export function initView(canvas) {
  ctx = canvas.getContext("2d", { alpha: false });
  const d = document.createElement("canvas");
  d.width = d.height = 6;
  const g = d.getContext("2d");
  g.fillStyle = INK;
  g.beginPath(); g.arc(3, 3, 1.25, 0, 7); g.fill();
  dots = ctx.createPattern(d, "repeat");
}

export function resizeView(w, h) {
  ctx.canvas.width = view.W = w;
  ctx.canvas.height = view.H = h;
  f = h * 0.95; cx = w / 2; cy = h * 0.5; bgKey = "";
}

function proj(x, y, z) {
  const rx = x - cam.x, ry = y - cam.y, rz = z - cam.z;
  pd = rz * CP - ry * SP;
  if (pd < 0.3) return false;
  const k = f / pd;
  px = cx + rx * k;
  py = cy - (ry * CP + rz * SP) * k;
  return true;
}
const lw = (d) => Math.max(1, Math.min(5, (f * 0.032) / d));
function setV(i, x, y, z) { V[i * 3] = x; V[i * 3 + 1] = y; V[i * 3 + 2] = z; }

// Fills (and inks the chosen edges of) the polygon in V[0..n).
function face(n, fill, shade, edges) {
  let ds = 0;
  for (let i = 0; i < n; i++) {
    if (!proj(V[i * 3], V[i * 3 + 1], V[i * 3 + 2])) return false;
    Q[i * 2] = px; Q[i * 2 + 1] = py; ds += pd;
  }
  ctx.beginPath();
  ctx.moveTo(Q[0], Q[1]);
  for (let i = 1; i < n; i++) ctx.lineTo(Q[i * 2], Q[i * 2 + 1]);
  ctx.closePath();
  ctx.globalAlpha = fade; ctx.fillStyle = fill; ctx.fill();
  if (shade) { ctx.globalAlpha = fade * shade; ctx.fillStyle = dots; ctx.fill(); ctx.globalAlpha = fade; }
  if (edges) {
    ctx.lineWidth = lw(ds / n);
    ctx.beginPath();
    for (let e = 0; e < n; e++) if (edges & (1 << e)) { const m = (e + 1) % n; ctx.moveTo(Q[e * 2], Q[e * 2 + 1]); ctx.lineTo(Q[m * 2], Q[m * 2 + 1]); }
    ctx.stroke();
  }
  view.draws++;
  return true;
}
function top(x0, x1, y, z0, z1, c, s, e) { setV(0, x0, y, z0); setV(1, x1, y, z0); setV(2, x1, y, z1); setV(3, x0, y, z1); return face(4, c, s, e); }
function front(x0, x1, y0, y1, z, c, s, e) { setV(0, x0, y1, z); setV(1, x1, y1, z); setV(2, x1, y0, z); setV(3, x0, y0, z); return face(4, c, s, e); }
function side(x, y0, y1, z0, z1, c, s, e) { setV(0, x, y1, z0); setV(1, x, y1, z1); setV(2, x, y0, z1); setV(3, x, y0, z0); return face(4, c, s, e); }

// The visible faces of a box: sides, front, then top. fst/lst say whether
// this slice holds the box's near/far end, so inner seams stay un-inked.
function box(x0, x1, y0, y1, z0, z1, ct, cf, cs, fst, lst, deco, topEdges = 10) {
  const se = 5 | (fst ? 8 : 0) | (lst ? 2 : 0);
  if (cam.x < x0) side(x0, y0, y1, z0, z1, cs, 0.45, se);
  if (cam.x > x1) side(x1, y0, y1, z0, z1, cs, 0.45, se);
  if (fst && cam.z < z0 && front(x0, x1, y0, y1, z0, cf, 0.22, 15) && deco) deco(0);
  if (cam.y > y1 && top(x0, x1, y1, z0, z1, ct, 0, topEdges | (fst ? 1 : 0) | (lst ? 4 : 0)) && deco) deco(1);
}

// Bilinear point on the last face drawn (u across, v down/away), into X, Y.
function qp(u, v) {
  const ax = Q[0] + (Q[2] - Q[0]) * u, ay = Q[1] + (Q[3] - Q[1]) * u;
  const bx = Q[6] + (Q[4] - Q[6]) * u, by = Q[7] + (Q[5] - Q[7]) * u;
  X = ax + (bx - ax) * v; Y = ay + (by - ay) * v;
}
function qpoly(pts, fill) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) { qp(pts[i], pts[i + 1]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.stroke();
}
function qline(a, b, c, d) { qp(a, b); ctx.moveTo(X, Y); qp(c, d); ctx.lineTo(X, Y); }

function crateDeco(isTop) {
  const t = curC.t;
  ctx.lineWidth *= 0.6;
  if (t === "c" || t === "s") {
    qpoly([0.13, 0.13, 0.87, 0.13, 0.87, 0.87, 0.13, 0.87]);
    if (t === "c") { ctx.beginPath(); qline(0.13, 0.13, 0.87, 0.87); qline(0.87, 0.13, 0.13, 0.87); ctx.stroke(); }
    else { ctx.fillStyle = INK; for (const [u, v] of [[0.07, 0.07], [0.93, 0.07], [0.93, 0.93], [0.07, 0.93]]) { qp(u, v); ctx.fillRect(X - 2, Y - 2, 4, 4); } }
  } else if (t === "b") qpoly(isTop ? ARROW_T : ARROW, "#fff");
  else if (t === "k") qpoly(STAR, "#fff");
  else if (t === "f") {
    qp(0.5, 0.2); const y0 = Y; qp(0.5, 0.8);
    const sz = Math.max(6, Math.abs(Y - y0) * (isTop ? 1.2 : 0.7));
    const txt = isTop ? (curC.fuse >= 0 ? String(Math.ceil((curC.fuse / PHYS.fuse) * 3)) : "") : "FZZ";
    qp(0.5, 0.5);
    if (txt) letter(txt, X, Y, sz, "#ffe23a", 0);
  }
}

// Big outlined comic letters centred on (x, y).
function letter(txt, x, y, size, fill, rot, font = SFX) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.font = `${size | 0}px ${font}`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(2, size * 0.14); ctx.strokeStyle = INK;
  ctx.strokeText(txt, 0, 0);
  ctx.fillStyle = fill; ctx.fillText(txt, 0, 0);
  ctx.restore();
}

function ell(x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, 7);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.stroke();
}

// Moxie, seen from behind: a ring-tailed lemur in a red scarf. u = px per 0.1 unit.
export function drawHero(x, y, u, p, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, u * 0.45); ctx.lineJoin = "round";
  const run = p.gr ? Math.sin(p.run * 2.6) : 0, air = !p.gr;
  ctx.rotate(Math.max(-0.25, Math.min(0.25, p.vx * 0.035)));
  if (air) ctx.scale(1 - Math.min(0.15, Math.abs(p.vy) * 0.008), 1 + Math.min(0.15, Math.abs(p.vy) * 0.008));
  if (p.spin > 0) ctx.scale(Math.cos(p.spin * 40), 1);
  const lift = air ? 1.2 : 0;
  ell(-2 * u, (-1.4 - Math.max(0, run) * 1.4 - lift) * u, 1.5 * u, 1.8 * u, "#5b3bc4");
  ell(2 * u, (-1.4 - Math.max(0, -run) * 1.4 - lift) * u, 1.5 * u, 1.8 * u, "#5b3bc4");
  ell(0, -5.6 * u, 3.9 * u, 3.6 * u, "#7b55ee");
  const fl = Math.sin(t * 18) * 1.2;
  ctx.beginPath(); ctx.moveTo(-0.5 * u, -8 * u); ctx.lineTo((-2.6 + fl) * u, -3.6 * u); ctx.lineTo(0.6 * u, -7.4 * u); ctx.closePath();
  ctx.fillStyle = "#e8322a"; ctx.fill(); ctx.stroke();
  ell(0, -10.6 * u, 3.6 * u, 3.4 * u, "#8a66f5");
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(s * 1.6 * u, -13.2 * u); ctx.lineTo(s * 5 * u, -16.6 * u); ctx.lineTo(s * 3.4 * u, -11.4 * u); ctx.closePath();
    ctx.fillStyle = "#8a66f5"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 2.4 * u, -13 * u); ctx.lineTo(s * 4.3 * u, -15.3 * u); ctx.lineTo(s * 3.4 * u, -12.2 * u); ctx.fillStyle = "#ff9ec4"; ctx.fill();
  }
  ctx.fillStyle = "#2a2440"; ctx.fillRect(-3.6 * u, -11.6 * u, 7.2 * u, 1.3 * u); ctx.strokeRect(-3.6 * u, -11.6 * u, 7.2 * u, 1.3 * u);
  ctx.fillStyle = "#e8322a"; ctx.fillRect(-3.4 * u, -8.6 * u, 6.8 * u, 1.6 * u); ctx.strokeRect(-3.4 * u, -8.6 * u, 6.8 * u, 1.6 * u);
  const sway = Math.sin(t * 5 + p.run) * 0.6;
  for (let i = 0; i < 9; i++) ell((2.4 + i * 0.5 + Math.sin(i * 0.6 + sway) * 1.2) * u, (-4 - i * 1.25) * u, 1.25 * u, 1.05 * u, i % 2 ? INK : "#fff");
  if (p.spin > 0) {
    ctx.lineWidth = u * 0.7;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, (-3 - i * 3.5) * u, (6.5 - i) * u, 1.6 * u, 0, t * 25 + i, t * 25 + i + 4); ctx.strokeStyle = INK; ctx.stroke(); }
  }
  ctx.restore();
}

function drawBug(b, s, t) {
  if (!proj(b.x, b.y, b.z)) return;
  const u = (f / pd) * 0.1, x = px, y = py, wob = Math.sin(t * 14 + b.o) * u * 0.6;
  ctx.lineWidth = Math.max(1.2, u * 0.4); ctx.strokeStyle = INK;
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) for (const sd of [-1, 1]) { ctx.moveTo(x + sd * 2 * u, y - 2 * u + i * 1.6 * u); ctx.lineTo(x + sd * 5 * u, y - 0.4 * u + i * 1.6 * u + wob * sd); }
  ctx.stroke();
  ell(x, y - 6.2 * u, 2.4 * u, 1.8 * u, INK);
  ell(x, y - 3 * u, 4.6 * u, 3.4 * u, "#e6342c");
  ctx.beginPath(); ctx.moveTo(x, y - 6.4 * u); ctx.lineTo(x, y + 0.4 * u); ctx.stroke();
  ctx.fillStyle = INK;
  for (const [dx, dy] of [[-2.2, -4], [2.2, -4], [-2.6, -1.8], [2.6, -1.8]]) { ctx.beginPath(); ctx.arc(x + dx * u, y + dy * u, 0.8 * u, 0, 7); ctx.fill(); }
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x - 0.9 * u, y - 6.6 * u, 0.6 * u, 0, 7); ctx.arc(x + 0.9 * u, y - 6.6 * u, 0.6 * u, 0, 7); ctx.fill();
}

function drawDrop(d, t, i) {
  if (!proj(d.x, d.y + Math.sin(t * 3 + i) * 0.12, d.z)) return;
  const r = (f / pd) * 0.17, sx = 0.35 + 0.65 * Math.abs(Math.cos(t * 2.5 + i));
  ctx.save(); ctx.translate(px, py); ctx.scale(sx, 1);
  ctx.lineWidth = Math.max(1.2, r * 0.25) / sx; ctx.strokeStyle = INK;
  ctx.beginPath(); ctx.moveTo(0, -r * 1.8);
  ctx.bezierCurveTo(r * 1.2, -r * 0.5, r, r, 0, r); ctx.bezierCurveTo(-r, r, -r * 1.2, -r * 0.5, 0, -r * 1.8);
  ctx.fillStyle = "#2d7bff"; ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.1, r * 0.18, r * 0.35, 0.3, 0, 7); ctx.fill();
  ctx.restore();
}

function frond(x, y, ang, len, w, col) {
  const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len, nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w, mx = (x + ex) / 2, my = (y + ey) / 2 - len * 0.18;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(mx + nx, my + ny, ex, ey); ctx.quadraticCurveTo(mx - nx, my - ny, x, y);
  ctx.fillStyle = col; ctx.fill(); ctx.stroke();
}

function drawDeco(d, th, t) {
  if (!proj(d.x, d.y, d.z)) return;
  const s = f / pd, x = px, y = py;
  ctx.lineWidth = Math.max(1, s * 0.035); ctx.strokeStyle = INK;
  if (d.t === 1) { for (let i = 0; i < 5; i++) frond(x, y, -Math.PI / 2 + (i - 2) * 0.5, s * 0.55, s * 0.1, th.leaf); return; }
  const hx = x + s * 0.35, hy = y - s * 2.8, sw = Math.sin(t * 1.3 + d.z) * s * 0.04;
  ctx.beginPath(); ctx.moveTo(x - s * 0.16, y); ctx.quadraticCurveTo(x + s * 0.05, y - s * 1.5, hx - s * 0.08, hy); ctx.lineTo(hx + s * 0.08, hy); ctx.quadraticCurveTo(x + s * 0.3, y - s * 1.5, x + s * 0.16, y); ctx.closePath();
  ctx.fillStyle = "#a8743f"; ctx.fill(); ctx.stroke();
  for (let i = 0; i < 6; i++) frond(hx, hy, -Math.PI / 2 + (i - 2.5) * 0.62 + sw, s * 1.3, s * 0.2, th.leaf);
  ell(hx - s * 0.1, hy + s * 0.12, s * 0.12, s * 0.12, "#6b3f1f"); ell(hx + s * 0.14, hy + s * 0.1, s * 0.12, s * 0.12, "#6b3f1f");
}

function drawSpikes(s, t) {
  const lv = spikeLevel(s, t);
  top(s.x0, s.x1, s.y + 0.01, s.z0, s.z1, "#5d5866", 0.4, 15);
  if (lv < 0.03) return;
  for (let z = s.z1 - 0.3; z > s.z0; z -= 0.6) for (let x = s.x0 + 0.3; x < s.x1; x += 0.6) {
    setV(0, x - 0.26, s.y, z); setV(1, x + 0.26, s.y, z); setV(2, x, s.y + 0.75 * lv, z);
    face(3, "#e8edf3", 0.15, 7);
  }
}

function drawGoal(g, t) {
  if (!proj(g.x, g.y + 1.7 + Math.sin(t * 2) * 0.15, g.z)) return;
  const r = (f / pd) * 1.1;
  burstShape(px, py, r, r * 0.68, 16, "#ffe23a", t * 0.6);
  letter("THE", px, py - r * 0.24, r * 0.38, "#ff4b3a", -0.08);
  letter("END", px, py + r * 0.2, r * 0.48, "#ff4b3a", -0.08);
}

function burstShape(x, y, r1, r2, n, fill, rot) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = rot + (i * Math.PI) / n, r = i % 2 ? r2 : r1 * (0.9 + 0.1 * Math.sin(i * 2.7)); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = Math.max(2, r1 * 0.06); ctx.strokeStyle = INK; ctx.stroke();
}

function makeBg(th) {
  const { W, H } = view, b = document.createElement("canvas");
  b.width = W; b.height = H;
  const g = b.getContext("2d"), hy = cy - f * Math.tan(PITCH);
  let gr = g.createLinearGradient(0, 0, 0, hy);
  gr.addColorStop(0, th.sky); gr.addColorStop(1, th.sky2);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const sx = W * 0.72, sy = hy * 0.5;
  g.fillStyle = th.sun; g.globalAlpha = 0.3;
  for (let i = 0; i < 24; i += 2) { const a = (i * Math.PI) / 12; g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, W, a, a + Math.PI / 12); g.fill(); }
  g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = H * 0.006; g.lineJoin = "round";
  g.beginPath(); g.arc(sx, sy, H * 0.08, 0, 7); g.fill(); g.stroke();
  g.fillStyle = th.dot;
  for (let y = hy - H * 0.3, j = 0; y < hy; y += 8, j++) {
    const r = 2.8 * (1 - (hy - y) / (H * 0.3));
    g.beginPath();
    for (let x = (j & 1) * 4; x < W; x += 8) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); }
    g.fill();
  }
  for (const [ux, uy, s] of [[0.18, 0.2, 1], [0.45, 0.12, 0.7], [0.9, 0.3, 0.8]]) {
    const x = W * ux, y = H * uy, r = H * 0.045 * s;
    const blobs = [[-1.6, 0.3, 1], [-0.6, -0.4, 1.3], [0.7, -0.2, 1.1], [1.7, 0.35, 0.9], [0, 0.5, 1.1]];
    g.fillStyle = "#fff";
    for (const k of [0, 1]) for (const [dx, dy, rr] of blobs) { g.beginPath(); g.arc(x + dx * r, y + dy * r, rr * r, 0, 7); k ? g.fill() : g.stroke(); }
  }
  g.beginPath(); g.moveTo(0, hy);
  for (let x = 0; x <= W; x += 8) g.lineTo(x, hy - H * (0.07 + 0.04 * Math.sin(x * 0.009) + 0.025 * Math.sin(x * 0.027 + 1)));
  g.lineTo(W, hy); g.closePath(); g.fillStyle = th.hill; g.fill(); g.stroke();
  gr = g.createLinearGradient(0, hy, 0, H);
  gr.addColorStop(0, th.far); gr.addColorStop(1, th.far2);
  g.fillStyle = gr; g.fillRect(0, hy, W, H - hy);
  g.beginPath();
  for (let x = 0; x <= W + 40; x += H * 0.05) { g.moveTo(x + H * 0.04, hy + H * 0.02); g.arc(x, hy + H * 0.02, H * 0.04, 0, Math.PI, true); }
  g.fillStyle = th.far; g.fill(); g.stroke();
  g.globalAlpha = 0.18; g.fillStyle = dots; g.fillRect(0, hy, W, H - hy); g.globalAlpha = 1;
  g.beginPath(); g.moveTo(0, hy); g.lineTo(W, hy); g.stroke();
  return b;
}
function background(th) {
  const k = th.sky + view.W;
  if (k !== bgKey) { bgC = makeBg(th); bgKey = k; }
  ctx.drawImage(bgC, 0, 0);
}

// Splits static platforms into short slices so the painter's sort works.
export function prepLevel(w) {
  view.tiles = [];
  for (const q of w.plats) {
    const n = q.mv ? 1 : Math.ceil((q.z1 - q.z0) / 1.5);
    for (let i = 0; i < n; i++) view.tiles.push({ q, a: i / n, b: (i + 1) / n, f: i === 0, l: i === n - 1 });
  }
  view.fx.length = view.parts.length = 0;
  view.snap = true;
}

function add(k, t, o, i = 0) {
  const e = POOL[DL.length] || (POOL[DL.length] = {});
  e.k = k; e.t = t; e.o = o; e.i = i;
  DL.push(e);
}

function tileDraw(T, th) {
  const q = T.q, len = q.z1 - q.z0, z0 = q.z0 + len * T.a, z1 = q.z0 + len * T.b;
  const c = q.k === 0 ? [th.top, th.side] : q.k === 3 ? [th.top2, th.side2] : KIND[q.k];
  box(q.x0, q.x1, q.y0, q.y1, z0, z1 + (T.l ? 0 : 0.02), c[0], c[1], c[1], T.f, T.l, q.k === 0 || q.k === 3 ? lip : null, q.k === 2 ? 15 : 10);
}
function lip(isTop) {
  if (isTop) return;
  ctx.lineWidth *= 0.7;
  ctx.beginPath();
  for (let u = 0; u <= 1.001; u += 0.125) { qp(u, 0); u ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); qp(u + 0.0625, 0.16); ctx.lineTo(X, Y); }
  qp(1, 0); ctx.lineTo(X, Y);
  ctx.closePath(); ctx.fillStyle = curT.top; ctx.fill(); ctx.stroke();
}

function crateDraw(c) {
  let [ct, cf, cs] = CR[c.t];
  if (c.fuse >= 0 && (c.fuse * 8) % 2 < 1) ct = cf = cs = "#fff8d0";
  curC = c;
  box(c.x0, c.x1, c.y0, c.y1, c.z0, c.z1, ct, cf, cs, true, true, crateDeco, 15);
}

export function drawWorld(w, a, dt) {
  const p = w.p, th = w.L.theme, t = w.t;
  curT = th;
  const hx = p.px + (p.x - p.px) * a, hy = p.py + (p.y - p.py) * a, hz = p.pz + (p.z - p.pz) * a;
  const ty = hy > p.gy + 2.4 ? hy + 1 : p.gy + 3.4;
  if (view.snap) { cam.x = hx * 0.6; cam.y = ty; view.snap = false; }
  cam.x += (hx * 0.6 - cam.x) * Math.min(1, dt * 5);
  cam.y += (ty - cam.y) * Math.min(1, dt * 4);
  cam.z = hz - 6.2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (view.shake > 0) { view.shake -= dt; ctx.translate(Math.sin(t * 90) * view.H * 0.012, Math.cos(t * 70) * view.H * 0.01); }
  background(th);
  ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = INK;
  view.draws = 0;
  DL.length = 0;
  const near = cam.z + 1.2, far = cam.z + FAR;
  for (const T of view.tiles) {
    const q = T.q, len = q.z1 - q.z0, zA = q.z0 + len * T.a, zB = q.z0 + len * T.b;
    if (zA < far && zB > near) add(zB, 0, T);
  }
  let sup = null;
  for (const c of w.crates) {
    if (!c.alive || c.z1 < near || c.z0 > far) continue;
    add(c.z0 - c.y0 * 0.001, 1, c);
  }
  for (const s of [w.plats, w.crates]) for (const b of s) {
    if ((b.alive === false) || hx + 0.3 < b.x0 || hx - 0.3 > b.x1 || hz + 0.3 < b.z0 || hz - 0.3 > b.z1 || b.y1 > hy + 0.05) continue;
    if (!sup || b.y1 > sup.y1) sup = b;
  }
  let hk = hz - 0.45;
  if (sup && (sup.t || sup.mv)) hk = Math.min(hk, sup.z0 - 0.002);
  if (w.dead <= 0) {
    if (sup) add(hk + 0.001, 2, sup);
    if (!(p.inv > 0 && (p.inv * 10) % 2 < 1)) add(hk, 3, null);
  }
  for (const b of w.bugs) if (b.alive && b.z > near && b.z < far) add(b.z - 0.45, 4, b);
  w.drops.forEach((d, i) => { if (d.alive && d.z > near && d.z < far) add(d.z, 5, d, i); });
  for (const s of w.spikes) if (s.z1 > near && s.z0 < far) add(s.z0, 6, s);
  for (const d of w.L.deco) if (d.z > near && d.z < far) add(d.z - (d.t ? 0.3 : 0.95), 7, d);
  const g = w.L.goal;
  if (g && g.z < far) add(g.z - 0.6, 8, g);
  DL.sort((m, n) => n.k - m.k);
  for (const e of DL) {
    fade = Math.max(0, Math.min(1, (far - e.k) / 14));
    ctx.globalAlpha = fade;
    ctx.strokeStyle = INK;
    switch (e.t) {
      case 0: tileDraw(e.o, th); break;
      case 1: crateDraw(e.o); break;
      case 2:
        if (proj(hx, e.o.y1 + 0.01, hz)) {
          const r = (f / pd) * 0.42 * Math.max(0.4, 1 - (hy - e.o.y1) * 0.12);
          ctx.globalAlpha = 0.35; ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.38, 0, 0, 7); ctx.fill();
        }
        break;
      case 3: if (proj(hx, hy, hz)) drawHero(px, py, (f / pd) * 0.1, p, t); break;
      case 4: drawBug(e.o, 0, t); break;
      case 5: drawDrop(e.o, t, e.i); break;
      case 6: drawSpikes(e.o, t); break;
      case 7: drawDeco(e.o, th, t); break;
      case 8: drawGoal(e.o, t); break;
    }
  }
  fade = 1; ctx.globalAlpha = 1;
  drawParts(dt);
  drawFx(dt);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const WORDS = { break: ["KRAK!", "SMASH!", "THWAK!"], bounce: ["BOING!"], stomp: ["SQUISH!"], whack: ["POW!", "BIFF!"], boom: ["KA-BOOM!"], hurt: ["OOF!"], die: ["WHOOPS!"], save: ["SAVED!"], fuse: ["FZZZT!"] };
const COLS = { boom: "#ff4b3a", save: "#4f97f5", bounce: "#4fc74a", hurt: "#ff4b3a", die: "#ff4b3a" };

// Turns a world event into lettering, debris and shake.
export function react(e) {
  const list = WORDS[e.type];
  if (e.type === "respawn") view.snap = true;
  if (!list) {
    if (e.type === "drop") for (let i = 0; i < 4; i++) part(e, "#2d7bff", 3);
    return;
  }
  nfx++;
  view.fx.push({ txt: list[nfx % list.length], x: e.x, y: e.y + 0.8, z: e.z, t: 0, big: e.type === "boom", col: COLS[e.type] || "#ffe23a", rot: ((nfx * 0.37) % 0.4) - 0.2 });
  if (e.type === "break" || e.type === "save" || e.type === "boom") for (let i = 0; i < 8; i++) part(e, e.type === "boom" ? "#ff7a5c" : "#e0943f", 5);
  if (e.type === "boom" || e.type === "hurt") view.shake = 0.25;
}
function part(e, col, sp) {
  const n = view.parts.length, a = n * 2.4;
  if (n < 80) view.parts.push({ x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * sp * 0.6, vy: sp * (0.8 + (n % 3) * 0.3), vz: Math.sin(a) * sp * 0.6, t: 0, col });
}
function drawParts(dt) {
  const P = view.parts;
  for (let i = P.length - 1; i >= 0; i--) {
    const q = P[i];
    q.t += dt; q.vy -= 20 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.t > 0.8) { P.splice(i, 1); continue; }
    if (!proj(q.x, q.y, q.z)) continue;
    const s = (f / pd) * 0.12;
    ctx.save(); ctx.translate(px, py); ctx.rotate(q.t * 12 + i);
    ctx.fillStyle = q.col; ctx.lineWidth = 1.5; ctx.fillRect(-s, -s / 2, s * 2, s); ctx.strokeRect(-s, -s / 2, s * 2, s);
    ctx.restore();
  }
}
function drawFx(dt) {
  const F = view.fx;
  for (let i = F.length - 1; i >= 0; i--) {
    const q = F[i];
    q.t += dt;
    const life = q.big ? 1 : 0.7;
    if (q.t > life) { F.splice(i, 1); continue; }
    if (!proj(q.x, q.y + q.t * 0.8, q.z)) continue;
    const pop = q.t < 0.1 ? q.t / 0.1 * 1.25 : 1.25 - Math.min(0.25, (q.t - 0.1) * 2);
    const size = view.H * (q.big ? 0.1 : 0.055) * pop;
    ctx.globalAlpha = Math.min(1, (life - q.t) * 6);
    ctx.font = `${size | 0}px ${SFX}`;
    const wd = ctx.measureText(q.txt).width;
    burstShape(px, py, wd * 0.72 + size * 0.3, wd * 0.5 + size * 0.15, 12, "#fff", q.rot);
    letter(q.txt, px, py, size, q.col, q.rot);
  }
  ctx.globalAlpha = 1;
}

const WRAP = new Map();
function wrap(txt, maxW) {
  const key = txt + ctx.font + maxW;
  if (WRAP.has(key)) return WRAP.get(key);
  const lines = [];
  let line = "";
  for (const word of txt.split(" ")) {
    const t2 = line ? line + " " + word : word;
    if (ctx.measureText(t2).width > maxW && line) { lines.push(line); line = word; } else line = t2;
  }
  lines.push(line);
  WRAP.set(key, lines);
  return lines;
}

function panel(x, y, w, h, fill, lwd) {
  ctx.fillStyle = INK; ctx.fillRect(x + lwd * 1.5, y + lwd * 1.5, w, h);
  ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
  ctx.lineWidth = lwd; ctx.strokeStyle = INK; ctx.strokeRect(x, y, w, h);
}

function caption(txt, x, y, maxW, size) {
  ctx.font = `bold ${size | 0}px ${CAPF}`;
  const lines = wrap(txt, maxW - size * 1.2), wd = Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 1.2, h = lines.length * size * 1.25 + size * 0.7;
  panel(x, y, wd, h, "#ffe94d", Math.max(2, size * 0.14));
  ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, x + size * 0.6, y + size * 0.4 + i * size * 1.25));
  return h;
}

function border() {
  const { W, H } = view, m = H * 0.018;
  ctx.fillStyle = "#fbf6e9";
  ctx.fillRect(0, 0, W, m); ctx.fillRect(0, H - m, W, m); ctx.fillRect(0, 0, m, H); ctx.fillRect(W - m, 0, m, H);
  ctx.lineWidth = H * 0.008; ctx.strokeStyle = INK; ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
}

function dropIcon(x, y, r) {
  ctx.beginPath(); ctx.moveTo(x, y - r * 1.8); ctx.bezierCurveTo(x + r * 1.2, y - r * 0.5, x + r, y + r, x, y + r); ctx.bezierCurveTo(x - r, y + r, x - r * 1.2, y - r * 0.5, x, y - r * 1.8);
  ctx.fillStyle = "#2d7bff"; ctx.fill(); ctx.stroke();
}
function heart(x, y, r, on) {
  ctx.beginPath(); ctx.moveTo(x, y + r); ctx.bezierCurveTo(x - r * 2, y - r * 0.4, x - r * 0.9, y - r * 1.8, x, y - r * 0.6); ctx.bezierCurveTo(x + r * 0.9, y - r * 1.8, x + r * 2, y - r * 0.4, x, y + r);
  ctx.fillStyle = on ? "#ff4b3a" : "#fbf6e9"; ctx.fill(); ctx.stroke();
}
export const clock = (s) => `${(s / 60) | 0}:${String(((s % 60) | 0)).padStart(2, "0")}.${String(((s * 10) % 10) | 0)}`;

export function drawHud(w) {
  const { W, H } = view, s = H * 0.034, m = H * 0.04;
  border();
  if (w.cap >= 0) caption(w.L.caps[w.cap].text, m, m, W * 0.55, s);
  const bw = s * 9.6, bx = W - m - bw, by = m;
  panel(bx, by, bw, s * 3.3, "#fbf6e9", Math.max(2, s * 0.14));
  ctx.lineWidth = Math.max(1.5, s * 0.1); ctx.strokeStyle = INK;
  dropIcon(bx + s * 0.9, by + s * 1.05, s * 0.32);
  ctx.font = `${s | 0}px ${SFX}`; ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(`${w.stats.ink}`, bx + s * 1.5, by + s * 0.95);
  ctx.fillStyle = "#e0943f"; ctx.fillRect(bx + s * 4.1, by + s * 0.6, s * 0.7, s * 0.7); ctx.strokeRect(bx + s * 4.1, by + s * 0.6, s * 0.7, s * 0.7);
  ctx.fillStyle = INK; ctx.fillText(`${w.stats.crates}/${w.totals.crates}`, bx + s * 5.1, by + s * 0.95);
  for (let i = 0; i < 3; i++) heart(bx + s * (0.9 + i * 1.1), by + s * 2.35, s * 0.36, i < w.p.hp);
  ctx.textAlign = "right"; ctx.fillText(clock(w.stats.time), bx + bw - s * 0.5, by + s * 2.35);
  if (w.t < 2.6) {
    const k = Math.min(1, w.t * 4, (2.6 - w.t) * 4);
    ctx.globalAlpha = k;
    burstShape(W / 2, H * 0.45, H * 0.3, H * 0.2, 14, "#ffe23a", w.t * 0.2);
    letter(w.L.issue, W / 2, H * 0.38, H * 0.06, "#fff", -0.05);
    letter(w.L.name, W / 2, H * 0.48, H * 0.075, "#ff4b3a", -0.05);
    ctx.globalAlpha = 1;
  }
}

function cover(th) {
  background(th);
  ctx.globalAlpha = 0.1; ctx.fillStyle = dots; ctx.fillRect(0, 0, view.W, view.H); ctx.globalAlpha = 1;
}

// The title page. Returns the menu buttons' rectangles for mouse clicks.
export function drawTitle(sel, t, best) {
  const { W, H } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineJoin = "round";
  cover(THEMES.day);
  burstShape(W * 0.5, H * 0.24, H * 0.36, H * 0.24, 18, "#ffe23a", t * 0.05);
  for (let i = 6; i > 0; i--) letter("SPLASH PAGE", W * 0.5 + i * 2, H * 0.22 + i * 2, H * 0.13, i > 1 ? INK : "#ff4b3a", -0.06);
  letter("SPLASH PAGE", W * 0.5, H * 0.22, H * 0.13, "#ff4b3a", -0.06);
  caption("FEATURING MOXIE THE INK LEMUR!", W * 0.33, H * 0.36, W * 0.5, H * 0.034);
  drawHero(W * 0.2, H * 0.86, H * 0.022, { gr: true, run: t * 4, vx: 0, vy: 0, spin: 0 }, t);
  const items = ["TUTORIAL: HOW TO READ THIS COMIC", "ISSUE #1: THE INK JUNGLE"], btns = [];
  items.forEach((txt, i) => {
    const bw = W * 0.44, bh = H * 0.1, bx = W * 0.4, by = H * (0.5 + i * 0.14), on = i === sel;
    panel(bx, by, bw, bh, on ? "#ffe94d" : "#fbf6e9", H * 0.006);
    ctx.font = `${(H * (on ? 0.042 : 0.036)) | 0}px ${SFX}`; ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText((on ? "▶ " : "") + txt, bx + H * 0.03, by + bh * 0.42);
    ctx.font = `bold ${(H * 0.022) | 0}px ${CAPF}`;
    ctx.fillText(best[i] ? `BEST: ${clock(best[i])}` : "NOT READ YET", bx + H * 0.03, by + bh * 0.8);
    btns.push([bx, by, bw, bh]);
  });
  ctx.font = `bold ${(H * 0.026) | 0}px ${CAPF}`; ctx.textAlign = "center"; ctx.fillStyle = INK;
  ctx.fillText("ARROWS/WASD MOVE · SPACE JUMP · J/SHIFT SPIN · ESC PAUSE · M SOUND", W / 2, H * 0.9);
  border();
  return btns;
}

export function drawOverlay(title, lines, color) {
  const { W, H } = view;
  ctx.globalAlpha = 0.55; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  const pw = W * 0.5, ph = H * (0.16 + lines.length * 0.065), x = (W - pw) / 2, y = (H - ph) / 2;
  panel(x, y, pw, ph, "#fbf6e9", H * 0.007);
  burstShape(W / 2, y, H * 0.13, H * 0.09, 12, "#ffe23a", 0.2);
  letter(title, W / 2, y + H * 0.02, H * 0.075, color, -0.04);
  ctx.font = `bold ${(H * 0.036) | 0}px ${CAPF}`; ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + H * (0.13 + i * 0.065)));
  border();
}

export function drawPerf(lines) {
  const { H } = view, s = Math.max(11, H * 0.022);
  ctx.font = `${s | 0}px monospace`;
  ctx.globalAlpha = 0.8; ctx.fillStyle = INK; ctx.fillRect(H * 0.04, H * 0.94 - lines.length * s * 1.2, s * 17, lines.length * s * 1.2 + s * 0.4); ctx.globalAlpha = 1;
  ctx.fillStyle = "#9f9"; ctx.textAlign = "left"; ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, H * 0.05, H * 0.94 - (lines.length - i) * s * 1.2 + s * 0.2));
}
