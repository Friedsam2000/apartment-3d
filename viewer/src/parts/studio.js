// Pieces made for draft 5 "Paper and ink" (22 Dec 2026): the window seat on the grey step, an oval pedestal table to slide in
// behind, a double-sided shelf that is headboard, bedside table and screen in one, a painted wall area and one large canvas.
// Contract (README): origin = bottom centre of the footprint, +x width, +z FRONT, +y up, bounding box = ctx.size [w, d, h].
import * as THREE from 'three';
import { box, cyl, roundBox, group, canvasTex, rng, tube, wood, fabric, lacquer, metal, paper, glow, lampLight, ceramic, fit } from '../common.js';

const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.position.set(x, y, z); return o; };
const boxB = (w, h, d, m, x = 0, y0 = 0, z = 0) => box(w, h, d, m, x, y0 + h / 2, z);
const fin = (k, vertical) => /^#/.test(k) ? lacquer(k, { rough: 0.55 }) : k === 'white' ? lacquer('#f6f5f1', { rough: 0.5 }) : wood(k, { vertical });
const memo = new Map(), once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };

// low box that fills the lower tier of the step up to the height of the upper one, so a cushion lies flat across both
function step_seat_box(ctx) {
  const [w, d, h] = ctx.size, g = group('step_seat_box'), m = fin(ctx.opts.wood ?? 'oak'), t = 0.018;
  g.add(boxB(w, t, d, m, 0, h - t, 0), boxB(w, h - t, t, m, 0, 0, d / 2 - t / 2), boxB(w, h - t, t, m, 0, 0, -d / 2 + t / 2));
  for (const s of [-1, 1]) g.add(boxB(t, h - t, d - 2 * t, m, s * (w / 2 - t / 2), 0, 0));
  g.add(boxB(0.10, 0.022, 0.004, lacquer('#1d1e20', { rough: 0.8 }), 0, (h - t) * 0.55, d / 2 - 0.0015));          // finger slot of the front flap
  return g;
}

// firm bench cushion with piping
function seat_cushion(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts, g = group('seat_cushion'), m = fabric(o.color ?? '#d8cfbe', { weave: 'linen', scale: 5 }), p = fabric(o.piping ?? '#2b3036', { weave: 'plain' });
  const n = Math.max(1, Math.round(w / 0.7)), cw = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + cw * (i + 0.5); g.add(roundBox(cw - 0.004, h, d, 0.045, m, x, 0, 0, Math.min(0.02, h * 0.2)));
    for (const y of [h * 0.16, h * 0.84]) { const a = cw / 2 - 0.004, b = d / 2 - 0.002, r = 0.045, pts = [];
      for (const [cx, cz, a0] of [[a - r, b - r, 0], [-a + r, b - r, 1], [-a + r, -b + r, 2], [a - r, -b + r, 3]]) for (let k = 0; k <= 3; k++) { const t = (a0 + k / 3) * Math.PI / 2; pts.push([x + cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]); }
      pts.push(pts[0]); g.add(tube(pts, 0.004, p, 72, 5)); }
  }
  return fit(g, ctx.size);
}

// oval ("pebble") table top on one trumpet foot: no legs in the way when sliding onto a bench
function superellipse(a, b, n = 2.7, seg = 72) { const s = new THREE.Shape(); for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), k = Math.sin(t), x = Math.sign(c) * Math.abs(c) ** (2 / n) * a, y = Math.sign(k) * Math.abs(k) ** (2 / n) * b; i ? s.lineTo(x, y) : s.moveTo(x, y); } return s; }
function dining_table_oval(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts, g = group('dining_table_oval'), tk = o.wood ?? 'oak', bk = o.base ?? 'black', t = 0.026, bev = 0.007;
  const geo = new THREE.ExtrudeGeometry(superellipse(w / 2 - bev, d / 2 - bev), { depth: t - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3 }); geo.rotateX(-Math.PI / 2);
  g.add(mesh(geo, fin(tk), 0, h - t + bev, 0));
  const bm = bk === 'wood' ? fin(tk, true) : bk === 'white' ? lacquer('#f6f5f1', { rough: 0.45 }) : lacquer('#202123', { rough: 0.5 }), R = Math.min(d * 0.36, 0.3), y1 = h - t;
  const pr = [[0, 0], [R, 0], [R, 0.008], [R * 0.95, 0.016], [R * 0.6, 0.034], [0.085, 0.10], [0.055, 0.24], [0.05, y1 * 0.62], [0.062, y1 - 0.14], [0.12, y1 - 0.04], [0.19, y1 - 0.006], [0.19, y1]].map(p => new THREE.Vector2(p[0], p[1]));
  const foot = mesh(new THREE.LatheGeometry(pr, 44), bm); foot.scale.x = Math.min(1.5, w / d); g.add(foot);
  return g;
}

// headboard, bedside table for two and screen towards the hall in one: the front (+z) faces the room / hall, the back is the bed side.
// Below mattress height it is closed towards the bed and holds books and boxes from the front; above it is open to both sides.
function headboard_shelf(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts, g = group('headboard_shelf'), m = fin(o.wood ?? 'oak'), mv = fin(o.wood ?? 'oak', true), t = 0.02, zc = Math.min(o.split ?? 0.62, h - 0.3), R = rng(o.seed ?? 5);
  for (const s of [-1, 1]) g.add(boxB(t, h, d, mv, s * (w / 2 - t / 2), 0, 0));
  const iw = w - 2 * t, y0 = 0.05;
  g.add(boxB(iw, t, d, m, 0, h - t, 0), boxB(iw, t, d, m, 0, zc, 0), boxB(iw, t, d, m, 0, y0, 0), boxB(iw, y0, 0.018, mv, 0, 0, d / 2 - 0.03));
  g.add(boxB(iw, zc - y0 - t, 0.008, m, 0, y0 + t, -d / 2 + 0.004));                                                  // back panel at the mattress
  const cw = (iw - 2 * t) / 3, cx = i => -iw / 2 + cw / 2 + i * (cw + t), lowH = zc - y0 - t, mid = y0 + t + lowH / 2 - t / 2;
  for (const s of [-0.5, 0.5]) g.add(boxB(t, lowH, d - 0.01, mv, s * (cw + t) * 1, y0 + t, 0.004));
  for (const s of [-1, 1]) g.add(boxB(t, h - zc - 2 * t, d, mv, s * (cw + t) / 2, zc + t, 0));
  g.add(boxB(cw, t, d - 0.014, m, cx(0), mid, 0.004), boxB(cw, t, d - 0.014, m, cx(2), mid, 0.004));
  if (o.fill !== false) {
    const cols = ['#e9e2d2', '#2b3036', '#d8cfbe', '#c8553d', '#4d5761', '#f3efe4', '#8f8a7e', '#1f2328', '#b9ac93'];
    const books = (x0, x1, y, hm, z, seed) => { const Q = rng(seed); let x = x0; while (true) { const bw = 0.014 + Q() * 0.024; if (x + bw > x1) break; const bh = hm * (0.68 + Q() * 0.28), bd = 0.13 + Q() * 0.035; g.add(boxB(bw - 0.001, bh, bd, lacquer(cols[(Q() * cols.length) | 0], { rough: 0.8 }), x + bw / 2, y, z)); x += bw; } };
    const cell = lowH / 2 - t, yl = y0 + t, yu = mid + t, zb = 0.012;
    books(cx(0) - cw / 2 + 0.006, cx(0) + cw * 0.36, yl, cell, zb, 11); books(cx(0) - cw * 0.2, cx(0) + cw / 2 - 0.006, yu, cell, zb, 23); books(cx(2) - cw / 2 + 0.006, cx(2) + cw * 0.18, yu, cell, zb, 37); books(cx(2) - cw * 0.44, cx(2) + cw / 2 - 0.006, yl, cell, zb, 41);
    const bx = fabric('#d8cfbe', { weave: 'linen' }); g.add(roundBox(cw - 0.03, Math.min(0.27, lowH * 0.55), d - 0.04, 0.02, bx, cx(1), yl, 0.006, 0.006));       // linen box in the middle
    for (let i = 0; i < 3; i++) g.add(boxB(0.24 - i * 0.02, 0.022, 0.165 - i * 0.012, lacquer(cols[(i * 2 + 1) % 9], { rough: 0.8 }), cx(1), yl + Math.min(0.27, lowH * 0.55) + i * 0.022, 0.006));
    // bedside things, one set per sleeper: a book and a glass
    for (const [i, s] of [[0, 1], [2, -1]]) { g.add(boxB(0.12, 0.02, 0.17, lacquer(i ? '#2b3036' : '#c8553d', { rough: 0.8 }), cx(i) + s * 0.07, zc + t, 0)); g.add(cyl(0.031, 0.028, 0.09, ceramic(i ? 0xe9e2d2 : 0x2b3036), cx(i) - s * 0.09, zc + t + 0.045, 0.01, 24)); }
  }
  if (o.light !== false) { g.add(boxB(iw - 0.02, 0.008, 0.012, glow(0xffd9a0, 1.1), 0, h - t - 0.009, -0.02)); lampLight(g, 0, h - 0.12, -d / 2 - 0.06, { power: 0.5, distance: 2.6 }); }
  return g;
}

// a painted area on a wall: a hair-thin sheet with the slightly cloudy look of a brushed mineral paint.  Its box is the painted rectangle.
function wall_paint(ctx) {
  const [w, d, h] = ctx.size, c = ctx.opts.color ?? '#2b3138', g = group('wall_paint');
  const m = once(`paint:${c}:${w.toFixed(2)}x${h.toFixed(2)}`, () => {
    const R = rng(Math.round(w * 1000 + h * 77)), W = 1024, H = Math.max(64, Math.round(1024 * h / w)), base = new THREE.Color(c);
    const map = canvasTex(W, H, (q, cw, ch) => { q.fillStyle = c; q.fillRect(0, 0, cw, ch);
      for (let i = 0; i < 520; i++) { const f = 0.86 + R() * 0.3, k = base.clone().multiplyScalar(f), x = R() * cw, y = R() * ch, r = 30 + R() * 110; q.globalAlpha = 0.05; q.fillStyle = '#' + k.getHexString(); q.save(); q.translate(x, y); q.rotate(R() * 3); q.beginPath(); q.ellipse(0, 0, r, r * (0.25 + R() * 0.4), 0, 0, 7); q.fill(); q.restore(); }
      q.globalAlpha = 1; });
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.94, metalness: 0 });
  });
  const s = mesh(new THREE.BoxGeometry(w, h, d), m, 0, h / 2, 0); s.castShadow = false; g.add(s); return g;
}

// one large stretched canvas: ink hills in the mist and a vermilion sun (a stand-in for an own picture, scanned and printed large)
function canvas_ink(ctx) {
  const [w, d, h] = ctx.size, g = group('canvas_ink'), o = ctx.opts, sun = o.sun ?? '#c8553d', seed = o.seed ?? 3;
  const art = once(`ink:${sun}:${seed}:${(w / h).toFixed(3)}`, () => { const W = 900, H = Math.round(900 * h / w), t = canvasTex(W, H, (q, cw, ch) => {
    const R = rng(seed * 131 + 9), s = Math.min(cw, ch); q.fillStyle = '#efe8d9'; q.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 4200; i++) { q.fillStyle = R() < 0.5 ? 'rgba(120,100,70,0.05)' : 'rgba(255,255,255,0.10)'; q.fillRect(R() * cw, R() * ch, 1 + R() * 7, 1); }
    q.fillStyle = sun; q.beginPath(); q.arc(cw * 0.63, ch * 0.27, s * 0.155, 0, 7); q.fill();
    for (let i = 0; i < 260; i++) { const a = R() * 7, r = s * 0.155 * Math.sqrt(R()); q.fillStyle = R() < 0.5 ? 'rgba(255,220,190,0.10)' : 'rgba(110,30,20,0.09)'; q.beginPath(); q.ellipse(cw * 0.63 + Math.cos(a) * r * 0.94, ch * 0.27 + Math.sin(a) * r * 0.94, 5 + R() * 9, 2 + R() * 3, R() * 3, 0, 7); q.fill(); }
    const L = [[0.52, 0.10, 0.20], [0.60, 0.12, 0.34], [0.69, 0.11, 0.52], [0.79, 0.09, 0.74], [0.89, 0.06, 0.94]];
    L.forEach(([b, a, k], i) => { const p1 = R() * 7, p2 = R() * 7, p3 = R() * 7, f = 1.1 + R() * 0.9, y = x => ch * b - ch * a * (0.62 * Math.sin(x / cw * f * Math.PI + p1) + 0.26 * Math.sin(x / cw * 5.1 + p2) + 0.05 * Math.sin(x / cw * 23 + p3));
      const gr = q.createLinearGradient(0, ch * (b - a), 0, ch * (b + 0.17)); gr.addColorStop(0, `rgba(38,45,54,${k})`); gr.addColorStop(i < 4 ? 1 : 0.999, i < 4 ? 'rgba(38,45,54,0)' : 'rgba(32,38,46,0.96)');
      q.fillStyle = gr; q.beginPath(); q.moveTo(0, ch); for (let x = 0; x <= cw; x += 3) q.lineTo(x, y(x)); q.lineTo(cw, ch); q.closePath(); q.fill(); });
    q.strokeStyle = 'rgba(28,33,40,0.9)'; q.lineCap = 'round'; for (let i = 0; i < 7; i++) { const x = cw * (0.07 + i * 0.027), y = ch * 0.95, hh = ch * (0.16 + R() * 0.2), ln = (R() - 0.3) * cw * 0.05; q.lineWidth = s * 0.005; q.beginPath(); q.moveTo(x, y); q.quadraticCurveTo(x + ln * 0.3, y - hh * 0.6, x + ln, y - hh); q.stroke();
      for (let j = 0; j < 7; j++) { const t = 0.35 + j * 0.1, lx = x + ln * t * t, ly = y - hh * t, an = (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.5) + (R() < 0.5 ? 0 : Math.PI); q.fillStyle = 'rgba(28,33,40,0.86)'; q.save(); q.translate(lx, ly); q.rotate(an); q.beginPath(); q.moveTo(0, 0); q.quadraticCurveTo(s * 0.035, -s * 0.011, s * 0.075, 0); q.quadraticCurveTo(s * 0.035, s * 0.007, 0, 0); q.fill(); q.restore(); } }
    q.fillStyle = sun; q.fillRect(cw * 0.88, ch * 0.055, s * 0.05, s * 0.05); q.strokeStyle = '#efe8d9'; q.lineWidth = s * 0.004; q.strokeRect(cw * 0.88 + s * 0.012, ch * 0.055 + s * 0.012, s * 0.026, s * 0.026); });
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map: t, roughness: 0.96, metalness: 0 }); });
  const e = paper(0xefe8d9), f = o.frame === 'none' ? 0 : 0.014, fm = o.frame === 'oak' ? wood('oak') : lacquer('#1f2226', { rough: 0.55 });
  g.add(mesh(new THREE.BoxGeometry(w - 2 * f, h - 2 * f, d - (f ? 0.006 : 0)), [e, e, e, e, art, e], 0, h / 2, f ? -0.003 : 0));
  if (f) { for (const s of [-1, 1]) g.add(boxB(f, h, d, fm, s * (w / 2 - f / 2), 0, 0)); g.add(boxB(w - 2 * f, f, d, fm, 0, 0, 0), boxB(w - 2 * f, f, d, fm, 0, h - f, 0)); }
  return g;
}

export const builders = { step_seat_box, seat_cushion, dining_table_oval, headboard_shelf, wall_paint, canvas_ink };
const W6 = ['oak', 'walnut', 'birch', 'white', 'black', 'greige'];
export const catalog = [
  { key: 'step_seat_box', label: 'Box for a window seat on the step', category: 'storage', size: [1.30, 0.25, 0.14], opts: { wood: 'oak' }, choices: { wood: W6 }, price: 35, ref: 'plywood or glued-wood boards 18 mm, cut to size at the hardware store', note: 'levels the lower tier of the window step; put the seat cushion on top' },
  { key: 'seat_cushion', label: 'Seat cushion for the window seat', category: 'textile', size: [1.30, 0.50, 0.12], opts: { color: '#d8cfbe', piping: '#2b3036' }, choices: { color: ['#d8cfbe', '#b9b2a3', '#7a8c7e', '#2b3036', '#c8553d'], piping: ['#2b3036', '#d8cfbe', '#c8553d'] }, price: 95, ref: 'foam RG 35 cut to size (about 45 EUR) with a linen cover (about 50 EUR)' },
  { key: 'dining_table_oval', label: 'Oval table on one foot', category: 'table', size: [1.30, 0.80, 0.74], opts: { wood: 'oak', base: 'black' }, choices: { wood: W6, base: ['black', 'white', 'wood'] }, price: 329, ref: 'oval pedestal (tulip-type) dining table about 130 x 80, oak veneer top, black metal foot' },
  { key: 'headboard_shelf', label: 'Headboard shelf, open to both sides', category: 'storage', size: [1.30, 0.23, 1.15], opts: { wood: 'oak', fill: true, light: true }, choices: { wood: W6, fill: [true, false], light: [true, false] }, price: 160, ref: 'boards cut to size at the hardware store (about 120 EUR), screws and oil, LED strip (about 40 EUR together)', note: 'stands at the head of the bed; closed towards the mattress below, open to both sides above' },
  { key: 'wall_paint', label: 'Painted wall area', category: 'paint', mount: 'wall', size: [2.40, 0.004, 2.42], opts: { color: '#2b3138' }, choices: { color: ['#2b3138', '#2f4a45', '#27496d', '#b98a6a', '#d9cfbd', '#c8553d'] }, price: 60, ref: 'matt wall paint 2.5 l', note: 'set the size to the area you want to paint' },
  { key: 'canvas_ink', label: 'Large canvas, ink hills and a red sun', category: 'wall', mount: 'wall', size: [0.80, 0.03, 1.10], opts: { frame: 'black' }, choices: { frame: ['black', 'oak', 'none'], sun: ['#c8553d', '#d9a05b', '#27496d'], seed: [1, 2, 3, 4, 5, 6] }, price: 85, ref: 'print on canvas 80 x 110 with a slim frame' },
];
