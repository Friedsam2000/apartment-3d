// Decoration catalogue: framed art, mirrors, pegboard, rugs, curtain, cushions, vases, books, candles, baskets, tea tray,
// art supplies, clock, turntable, speaker, laptop, wall hanging, fairy lights, wall hooks.
// Contract: origin = footprint centre at the bottom, +x width, +z FRONT, +y up, bounding box = ctx.size [w, d, h];
// wall pieces have their back at -z.  Everything is parametric in ctx.size, variants come from ctx.opts.
import * as THREE from 'three';
import { box, boxB, cyl, sphere, group, canvasTex, rng, tube, fit, wood, fabric, metal, lacquer, plastic, ceramic, glass, glow, leaf, paper, lampLight } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// local helpers
const _memo = new Map();
const memo = (k, make) => { if (!_memo.has(k)) _memo.set(k, make()); return _memo.get(k); };
function mk(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.position.set(x, y, z); return o; }
const col = (c) => new THREE.Color(c);
const hx = (c) => '#' + col(c).getHexString();
const mix = (a, b, t) => '#' + col(a).lerp(col(b), t).getHexString();
const dbl = (key, m) => memo('dbl:' + key, () => { const c = m.clone(); c.side = THREE.DoubleSide; return c; });
const matte = (c, rough = 0.85) => memo(`matte:${hx(c)}:${rough}`, () => new THREE.MeshStandardMaterial({ color: col(c), roughness: rough }));
const softMetal = (c, rough = 0.35, metalness = 0.6) => memo(`sm:${hx(c)}:${rough}:${metalness}`, () => new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness }));
const mirrorM = () => memo('mirror', () => new THREE.MeshStandardMaterial({ color: 0xf4f7f9, metalness: 1, roughness: 0.05, envMapIntensity: 1.7 }));
const FRAMES = { oak: () => wood('oak'), walnut: () => wood('walnut'), black: () => lacquer(0x1c1c1e, { rough: 0.5 }), white: () => lacquer(0xf8f7f3, { rough: 0.45 }), brass: () => softMetal(0xc9a252, 0.3, 0.75) };
const frameMat = (k) => (FRAMES[k] || FRAMES.oak)();

function rbox(w, h, d, r, m, x = 0, y0 = 0, z = 0, bevel = 0.002, cs = 3) {
  const s = new THREE.Shape(), hw = w / 2 - bevel, hd = d / 2 - bevel; r = Math.max(0.0005, Math.min(r, hw, hd));
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(h - 2 * bevel, 0.0005), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: cs });
  geo.rotateX(-Math.PI / 2); geo.translate(0, bevel, 0);
  return mk(geo, m, x, y0, z);
}
// bar along x with a rounded (z, y) profile
function rbar(w, h, d, r, m, x = 0, y0 = 0, z = 0, bevel = 0.002, cs = 4) { const o = rbox(h, w, d, r, m, 0, 0, 0, bevel, cs); o.rotation.z = -Math.PI / 2; o.position.set(x - w / 2, y0 + h / 2, z); return o; }
function lathe(pts, m, x = 0, y = 0, z = 0, seg = 20) { return mk(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), m, x, y, z); }
// rounded-rectangle ring (walls of a box / tray rim), extruded along y
function ringWall(w, d, r, t, h, m, y0 = 0) {
  const rr = (W, D, R, path) => { const hw = W / 2, hd = D / 2; R = Math.max(0.0005, Math.min(R, hw, hd)); path.moveTo(-hw + R, -hd); path.lineTo(hw - R, -hd); path.quadraticCurveTo(hw, -hd, hw, -hd + R); path.lineTo(hw, hd - R); path.quadraticCurveTo(hw, hd, hw - R, hd); path.lineTo(-hw + R, hd); path.quadraticCurveTo(-hw, hd, -hw, hd - R); path.lineTo(-hw, -hd + R); path.quadraticCurveTo(-hw, -hd, -hw + R, -hd); return path; };
  const s = rr(w, d, r, new THREE.Shape()); s.holes.push(rr(w - 2 * t, d - 2 * t, Math.max(r - t, 0.001), new THREE.Path()));
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-Math.PI / 2); return mk(geo, m, 0, y0, 0);
}
// flat rectangular frame in the x/y plane (bottom at y = 0), depth along z centred at 0
function frameRing(w, h, fw, depth, m) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  const o = new THREE.Path(); o.moveTo(-w / 2 + fw, fw); o.lineTo(-w / 2 + fw, h - fw); o.lineTo(w / 2 - fw, h - fw); o.lineTo(w / 2 - fw, fw); o.closePath(); s.holes.push(o);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); geo.translate(0, 0, -depth / 2); return mk(geo, m);
}
// lean angle so that a slab of thickness t fills depth d and height h: returns [angle, slab length]
function leanSolve(d, h, t) {
  let lo = 0, hi = 1.2;
  for (let i = 0; i < 40; i++) { const a = (lo + hi) / 2, L = (h - t * Math.sin(a)) / Math.cos(a); (L * Math.sin(a) + t * Math.cos(a) < d) ? lo = a : hi = a; }
  const a = (lo + hi) / 2; return [a, (h - t * Math.sin(a)) / Math.cos(a)];
}
function leanWrap(inner, a, L, t) { inner.rotation.x = -a; inner.position.set(0, t / 2 * Math.sin(a), L * Math.sin(a) / 2); const g = group(); g.add(inner); return g; }

// ---------------------------------------------------------------------------------------------------------------------
// 2D drawing helpers and palettes
const PAL = {
  warm: { bg: '#f4eadb', ink: '#3a2a22', c: ['#c8553d', '#e3a35c', '#f2cf9a', '#8d5a3c', '#6b705c', '#e9b8a4'] },
  sage: { bg: '#eff0e7', ink: '#2f3b32', c: ['#7a8c7e', '#a9b890', '#d9d5c6', '#58785a', '#c9b79c', '#3d5a44'] },
  blue: { bg: '#eef2f5', ink: '#1d2b3a', c: ['#27496d', '#5b8fb9', '#b9d2e3', '#e8c39e', '#12304f', '#f1dbbf'] },
  mono: { bg: '#f3f1ec', ink: '#1c1c1c', c: ['#2b2b2b', '#6e6e6e', '#a9a9a9', '#d6d3cc', '#4a4a4a', '#e6e2da'] },
  pastel: { bg: '#fcf4ef', ink: '#4a4063', c: ['#f6bfc8', '#bfd7ea', '#fbe3b0', '#c9e4c5', '#d7c6ec', '#ffb7a1'] },
};
const SKY = {
  pastel: ['#86b2ec', '#c3c2f2', '#ffd3dc', '#fff0d8'], blue: ['#2c6bd0', '#69aef0', '#bfe3fb', '#f5fbff'], warm: ['#4c4396', '#e0708a', '#ffb070', '#ffe7ad'],
  sage: ['#3a8a88', '#8dd0bb', '#d9f0d2', '#fdf6da'], mono: ['#3a3d45', '#8a8f99', '#cfd2d8', '#f3f3f3'],
};
const SUNSET = {
  warm: ['#2b1b4a', '#b0325a', '#f2784b', '#ffd27a'], pastel: ['#8e7cc3', '#f4a6b7', '#ffc9a3', '#fff0c2'], blue: ['#0d1b3e', '#27496d', '#e8845c', '#ffd59a'],
  sage: ['#23404a', '#5f8f84', '#f0b27a', '#ffe4a8'], mono: ['#17181b', '#55585e', '#a5a8ad', '#ecece8'],
};
function blobPath(g, cx, cy, rx, ry, R, k = 0.25, n = 7) {
  const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, rr = 1 + (R() - 0.5) * 2 * k; p.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]); }
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], c = p[(i + 2) % n]; if (!i) g.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.quadraticCurveTo(b[0], b[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2); }
  g.closePath();
}
function smoothLine(g, p) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); const l = p[p.length - 1]; g.lineTo(l[0], l[1]); }
function grain(g, w, h, R, n = 2600, a = 0.07) { for (let i = 0; i < n; i++) { g.fillStyle = R() > 0.5 ? `rgba(255,255,255,${R() * a})` : `rgba(40,30,20,${R() * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } }
function brush(g, w, h, R, n = 260, a = 0.05) { g.lineCap = 'round'; for (let i = 0; i < n; i++) { g.strokeStyle = R() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(30,20,10,${a})`; g.lineWidth = 1 + R() * 4; const x = R() * w, y = R() * h, l = 10 + R() * 50; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (R() - 0.5) * 6); g.stroke(); } }
function fitText(g, text, cx, y, maxW, px, font, align = 'center') { g.font = `${px}px ${font}`; const tw = g.measureText(text).width; g.save(); g.translate(cx, y); const k = maxW / tw; g.scale(k, 1); g.textAlign = align; g.fillText(text, 0, 0); g.restore(); }
function vgrad(g, x, y, w, h, stops) { const gr = g.createLinearGradient(0, y, 0, y + h); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); g.fillStyle = gr; g.fillRect(x, y, w, h); }
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

// ---- the art styles: draw(g, w, h, P (palette), R (random), palName) ----
const ART = {
  abstract(g, w, h, P, R) {
    g.fillStyle = P.bg; g.fillRect(0, 0, w, h); const s = Math.min(w, h), o = R() * 6 | 0, c = (i) => P.c[(i + o) % 6];
    g.globalAlpha = 0.92;
    g.fillStyle = c(2); blobPath(g, w * 0.34, h * 0.7, s * 0.36, s * 0.3, R, 0.18, 7); g.fill();
    g.fillStyle = c(0); blobPath(g, w * 0.66, h * 0.52, s * 0.25, s * 0.3, R, 0.2, 6); g.fill();
    g.fillStyle = c(4); g.beginPath(); const ax = w * (0.3 + R() * 0.12), aw = s * 0.17, ay = h * 0.9, at = h * 0.42; g.moveTo(ax - aw, ay); g.lineTo(ax - aw, at); g.arc(ax, at, aw, Math.PI, 0); g.lineTo(ax + aw, ay); g.closePath(); g.fill();
    g.fillStyle = c(1); g.beginPath(); g.arc(w * (0.6 + R() * 0.12), h * (0.2 + R() * 0.06), s * 0.105, 0, 7); g.fill();
    g.fillStyle = c(3); g.save(); g.translate(w * 0.72, h * 0.8); g.rotate(-0.5 + R() * 0.3); g.beginPath(); g.ellipse(0, 0, s * 0.2, s * 0.07, 0, 0, 7); g.fill(); g.restore();
    g.fillStyle = c(5); blobPath(g, w * 0.24, h * 0.24, s * 0.12, s * 0.1, R, 0.25, 6); g.fill();
    g.globalAlpha = 1; g.strokeStyle = P.ink; g.lineWidth = s * 0.006; g.lineCap = 'round';
    smoothLine(g, [[w * 0.12, h * 0.52], [w * 0.3, h * 0.4], [w * 0.5, h * 0.46], [w * 0.68, h * 0.34], [w * 0.9, h * 0.4]]); g.stroke();
    g.beginPath(); g.arc(w * 0.66, h * 0.52, s * 0.3, -0.9, 0.5); g.stroke();
    g.fillStyle = P.ink; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(w * (0.16 + i * 0.045), h * 0.9, s * 0.009, 0, 7); g.fill(); }
    brush(g, w, h, R, 200, 0.035);
  },
  line(g, w, h, P, R, pn, seed) {
    g.fillStyle = P.bg; g.fillRect(0, 0, w, h); const s = Math.min(w, h), ox = (w - s) / 2, oy = (h - s) / 2, T = (p) => p.map(q => [ox + q[0] * s, oy + q[1] * s]);
    g.globalAlpha = 0.85; g.fillStyle = P.c[seed % 6]; blobPath(g, ox + s * 0.42, oy + s * 0.56, s * 0.27, s * 0.3, R, 0.2, 6); g.fill();
    g.fillStyle = P.c[(seed + 2) % 6]; g.beginPath(); g.arc(ox + s * 0.7, oy + s * 0.3, s * 0.12, 0, 7); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = P.ink; g.lineWidth = s * 0.011; g.lineCap = g.lineJoin = 'round';
    const k = seed % 3;
    if (k === 0) {              // sitting cat
      smoothLine(g, T([[0.82, 0.84], [0.9, 0.76], [0.87, 0.66], [0.78, 0.68], [0.72, 0.79], [0.6, 0.86], [0.4, 0.87], [0.27, 0.84], [0.22, 0.72], [0.26, 0.58], [0.33, 0.47], [0.33, 0.39], [0.29, 0.31], [0.28, 0.16],
        [0.37, 0.235], [0.44, 0.22], [0.52, 0.235], [0.61, 0.15], [0.61, 0.3], [0.635, 0.38], [0.585, 0.46], [0.6, 0.56], [0.665, 0.68], [0.665, 0.8], [0.6, 0.86]])); g.stroke();
      g.lineWidth = s * 0.008; for (const ex of [0.385, 0.525]) { g.beginPath(); g.arc(ox + ex * s, oy + 0.325 * s, s * 0.022, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
      smoothLine(g, T([[0.44, 0.375], [0.455, 0.39], [0.47, 0.375]])); g.stroke();
    } else if (k === 1) {       // cup of tea with steam
      smoothLine(g, T([[0.46, 0.1], [0.52, 0.17], [0.43, 0.24], [0.51, 0.31], [0.47, 0.385], [0.3, 0.43], [0.305, 0.56], [0.37, 0.69], [0.5, 0.735], [0.63, 0.69], [0.695, 0.56], [0.7, 0.44], [0.8, 0.43], [0.87, 0.51], [0.81, 0.61], [0.68, 0.61]])); g.stroke();
      g.beginPath(); g.ellipse(ox + s * 0.5, oy + s * 0.435, s * 0.2, s * 0.034, 0, 0, 7); g.stroke();
      smoothLine(g, T([[0.2, 0.75], [0.14, 0.79], [0.3, 0.85], [0.5, 0.865], [0.7, 0.85], [0.86, 0.79], [0.8, 0.75]])); g.stroke();
      g.lineWidth = s * 0.007; smoothLine(g, T([[0.6, 0.14], [0.64, 0.2], [0.58, 0.26], [0.63, 0.33]])); g.stroke();
    } else {                    // bicycle
      for (const cx of [0.25, 0.75]) { g.beginPath(); g.arc(ox + cx * s, oy + 0.64 * s, s * 0.165, 0, 7); g.stroke(); }
      smoothLine(g, T([[0.25, 0.64], [0.33, 0.52], [0.41, 0.385], [0.52, 0.385], [0.655, 0.385], [0.7, 0.5], [0.75, 0.64]])); g.stroke();
      g.beginPath(); const q = T([[0.41, 0.385], [0.47, 0.64], [0.25, 0.64], [0.47, 0.64], [0.655, 0.385], [0.36, 0.335], [0.47, 0.335], [0.41, 0.385], [0.4, 0.335], [0.655, 0.385], [0.675, 0.3], [0.75, 0.295]]);
      g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); g.lineTo(q[2][0], q[2][1]); g.moveTo(q[3][0], q[3][1]); g.lineTo(q[4][0], q[4][1]); g.moveTo(q[5][0], q[5][1]); g.lineTo(q[6][0], q[6][1]); g.moveTo(q[7][0], q[7][1]); g.lineTo(q[8][0], q[8][1]);
      g.moveTo(q[9][0], q[9][1]); g.lineTo(q[10][0], q[10][1]); g.lineTo(q[11][0], q[11][1]); g.stroke();
      g.lineWidth = s * 0.006; smoothLine(g, T([[0.06, 0.82], [0.3, 0.835], [0.6, 0.82], [0.94, 0.83]])); g.stroke();
    }
  },
  botanical(g, w, h, P, R, pn, seed) {
    g.fillStyle = P.bg; g.fillRect(0, 0, w, h); const s = Math.min(w, h), greens = pn === 'mono' ? [P.c[0], P.c[1], P.c[4]] : pn === 'warm' ? ['#6b705c', '#8a8f6a', '#a5a58d'] : pn === 'blue' ? ['#27496d', '#3f6f8f', '#5b8fb9'] : pn === 'pastel' ? ['#9cc7a0', '#7fb08a', '#c9e4c5'] : ['#58785a', '#7a8c7e', '#3d5a44'];
    const k = seed % 3, cx = w / 2, y0 = h * 0.88, y1 = h * 0.12;
    const leafShape = (x, y, len, wid, ang, c) => { g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = c; g.globalAlpha = 0.92; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -wid, len, 0); g.quadraticCurveTo(len * 0.5, wid, 0, 0); g.fill(); g.globalAlpha = 0.35; g.strokeStyle = P.ink; g.lineWidth = s * 0.003; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.92, 0); g.stroke(); g.restore(); g.globalAlpha = 1; };
    const stems = k === 1 ? 1 : 3;
    for (let st = 0; st < stems; st++) {
      const sway = (st - (stems - 1) / 2) * w * 0.2, bend = (R() - 0.5) * w * 0.12, top = y1 + (st === (stems - 1) / 2 ? 0 : h * 0.1), P0 = [cx, y0], P1 = [cx + sway * 0.4 + bend, (y0 + top) / 2], P2 = [cx + sway, top];
      const at = (t) => [(1 - t) * (1 - t) * P0[0] + 2 * t * (1 - t) * P1[0] + t * t * P2[0], (1 - t) * (1 - t) * P0[1] + 2 * t * (1 - t) * P1[1] + t * t * P2[1]];
      g.strokeStyle = mix(greens[2], P.ink, 0.35); g.lineWidth = s * 0.007; g.lineCap = 'round'; g.beginPath(); g.moveTo(P0[0], P0[1]); g.quadraticCurveTo(P1[0], P1[1], P2[0], P2[1]); g.stroke();
      const n = k === 1 ? 22 : 9;
      for (let i = 1; i <= n; i++) {
        const t = 0.16 + 0.84 * i / n, p = at(t), q = at(Math.min(1, t + 0.02)), dir = Math.atan2(q[1] - p[1], q[0] - p[0]);
        for (const sd of [-1, 1]) {
          if (k === 0) { g.fillStyle = greens[(i + (sd > 0 ? 1 : 0)) % 3]; g.globalAlpha = 0.9; const rr = s * (0.05 - 0.022 * t), ex = p[0] + Math.cos(dir + sd * 1.3) * rr * 1.1, ey = p[1] + Math.sin(dir + sd * 1.3) * rr * 1.1; g.beginPath(); g.ellipse(ex, ey, rr, rr * 0.82, dir, 0, 7); g.fill(); g.globalAlpha = 1; }
          else if (k === 1) leafShape(p[0], p[1], s * 0.3 * Math.sin(Math.PI * (0.12 + 0.86 * t)) + s * 0.02, s * 0.022, dir + sd * (1.15 - 0.35 * t), greens[i % 3]);
          else leafShape(p[0], p[1], s * (0.16 - 0.06 * t), s * 0.034, dir + sd * (0.75 + R() * 0.2), greens[(i + (sd > 0 ? 1 : 0)) % 3]);
        }
      }
      if (k !== 1) leafShape(P2[0], P2[1], s * 0.09, s * 0.028, -Math.PI / 2 + sway * 0.002, greens[0]);
    }
    g.fillStyle = P.ink; g.globalAlpha = 0.75; g.textAlign = 'center'; g.font = `italic ${s * 0.036}px ${SERIF}`; g.fillText(['Eucalyptus cinerea', 'Nephrolepis exaltata', 'Olea europaea'][k], cx, h * 0.95); g.globalAlpha = 1;
  },
  landscape(g, w, h, P, R) {
    vgrad(g, 0, 0, w, h * 0.7, [mix(P.c[2], '#ffffff', 0.25), mix(P.bg, P.c[1], 0.25), P.bg]); const s = Math.min(w, h);
    g.fillStyle = mix(P.c[1], '#fff2c8', 0.45); g.beginPath(); g.arc(w * (0.28 + R() * 0.44), h * 0.25, s * 0.085, 0, 7); g.fill();
    const far = mix(P.c[2], P.bg, 0.3), near = mix(P.c[3], P.ink, 0.25), n = 6, mids = [far, P.c[2], P.c[1], P.c[0], P.c[3], near];
    for (let i = 0; i < n; i++) {
      const base = h * (0.4 + i * 0.105), amp = h * (0.05 + i * 0.012), f1 = 1.2 + R() * 1.8, f2 = 3 + R() * 3, p1 = R() * 7, p2 = R() * 7, ridge = (x) => base + Math.sin(x / w * f1 * Math.PI + p1) * amp + Math.sin(x / w * f2 * Math.PI + p2) * amp * 0.3;
      g.fillStyle = mids[i]; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 4) g.lineTo(x, ridge(x)); g.lineTo(w, h); g.closePath(); g.fill();
      if (i === 3 || i === 4) { g.fillStyle = mix(near, P.ink, 0.3); for (let k = 0; k < 5; k++) { const x = w * (0.08 + R() * 0.84), y = ridge(x), th = s * (0.05 + R() * 0.04) * (i === 4 ? 1.3 : 1); g.beginPath(); g.ellipse(x, y - th * 0.5, th * 0.17, th * 0.56, 0, 0, 7); g.fill(); } }
      if (i === n - 1) { const ty = ridge(w * 0.57) + 2, pc = (t) => [w * (0.5 + 0.07 * t + 0.05 * Math.sin(t * 5.5) * (1 - t)), h * 1.01 + (ty - h * 1.01) * t]; g.fillStyle = mix(P.bg, P.c[2], 0.3); g.beginPath(); for (let k = 0; k <= 20; k++) { const q = pc(k / 20); g.lineTo(q[0] - s * 0.05 * (1 - k / 20) - 1, q[1]); } for (let k = 20; k >= 0; k--) { const q = pc(k / 20); g.lineTo(q[0] + s * 0.05 * (1 - k / 20) + 1, q[1]); } g.fill(); }
    }
    brush(g, w, h, R, 420, 0.045);
  },
  gouache_still(g, w, h, P, R) {
    const s = Math.min(w, h), ty = h * 0.63; g.fillStyle = mix(P.c[2], P.bg, 0.35); g.fillRect(0, 0, w, h); g.fillStyle = mix(P.c[0], P.bg, 0.12); g.fillRect(0, ty, w, h - ty);
    g.fillStyle = mix(P.c[0], P.ink, 0.2); g.fillRect(0, ty, w, s * 0.012);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? P.bg : P.c[5]; g.globalAlpha = 0.55; g.fillRect(w * 0.08 + i * w * 0.095, h * 0.9, w * 0.05, h * 0.1); } g.globalAlpha = 1;
    const shadow = (x, y, rx) => { g.fillStyle = 'rgba(40,25,15,0.16)'; g.beginPath(); g.ellipse(x + rx * 0.25, y, rx * 1.15, rx * 0.2, 0, 0, 7); g.fill(); };
    // vase with flowers
    const vx = w * 0.36, vb = ty + s * 0.14, vw = s * 0.11, vh = s * 0.3; shadow(vx, vb, vw);
    g.strokeStyle = mix('#4f6b4a', P.ink, 0.2); g.lineWidth = s * 0.008; g.lineCap = 'round';
    const fl = [[-0.16, -0.34, P.c[1]], [0.02, -0.42, P.c[5]], [0.17, -0.31, P.c[1]], [-0.05, -0.27, P.bg], [0.1, -0.2, P.c[5]]];
    for (const f of fl) { g.beginPath(); g.moveTo(vx, vb - vh * 0.9); g.quadraticCurveTo(vx + f[0] * s * 0.4, vb - vh - s * 0.1, vx + f[0] * s, vb - vh + f[1] * s); g.stroke(); }
    for (const f of fl) { const fx = vx + f[0] * s, fy = vb - vh + f[1] * s; g.fillStyle = f[2]; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(fx + Math.cos(k * 1.05) * s * 0.03, fy + Math.sin(k * 1.05) * s * 0.03, s * 0.03, s * 0.022, k * 1.05, 0, 7); g.fill(); } g.fillStyle = P.c[3]; g.beginPath(); g.arc(fx, fy, s * 0.016, 0, 7); g.fill(); }
    g.fillStyle = P.c[3]; g.beginPath(); g.moveTo(vx - vw * 0.5, vb - vh); g.lineTo(vx + vw * 0.5, vb - vh); g.quadraticCurveTo(vx + vw * 1.25, vb - vh * 0.5, vx + vw * 0.7, vb); g.lineTo(vx - vw * 0.7, vb); g.quadraticCurveTo(vx - vw * 1.25, vb - vh * 0.5, vx - vw * 0.5, vb - vh); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.ellipse(vx - vw * 0.42, vb - vh * 0.52, vw * 0.14, vh * 0.3, 0.1, 0, 7); g.fill();
    // bowl with fruit, cup
    const bx = w * 0.68, by = ty + s * 0.17, br = s * 0.15; shadow(bx, by, br);
    for (const [dx, dy, c] of [[-0.45, -0.62, P.c[1]], [0.05, -0.78, P.c[0]], [0.5, -0.6, P.c[1]]]) { g.fillStyle = c; g.beginPath(); g.arc(bx + dx * br, by + dy * br, br * 0.36, 0, 7); g.fill(); }
    g.fillStyle = P.c[4]; g.beginPath(); g.moveTo(bx - br, by - br * 0.55); g.lineTo(bx + br, by - br * 0.55); g.quadraticCurveTo(bx + br * 0.8, by, bx + br * 0.35, by); g.lineTo(bx - br * 0.35, by); g.quadraticCurveTo(bx - br * 0.8, by, bx - br, by - br * 0.55); g.fill();
    g.fillStyle = mix(P.c[4], '#ffffff', 0.35); g.fillRect(bx - br, by - br * 0.55, br * 2, br * 0.1);
    const lx = w * 0.16, ly = ty + s * 0.21; shadow(lx, ly, s * 0.05); g.fillStyle = P.c[1]; g.beginPath(); g.ellipse(lx, ly - s * 0.035, s * 0.055, s * 0.04, -0.3, 0, 7); g.fill();
    brush(g, w, h, R, 380, 0.05);
  },
  anime_sky(g, w, h, P, R, pn) {
    const S = SKY[pn] || SKY.pastel, s = Math.min(w, h); vgrad(g, 0, 0, w, h, [S[0], S[1], S[2], S[3]]);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + R() * 0.6})`; g.beginPath(); g.arc(R() * w, R() * h * 0.36, s * (0.002 + R() * 0.004), 0, 7); g.fill(); }
    const cloud = (cx, base, sc) => {
      const bl = []; for (let i = 0; i < 26; i++) { const t = R(), a = (R() - 0.5) * 2; bl.push([cx + a * sc * (1.25 - t * 0.85), base - t * sc * 1.15, sc * (0.2 + (1 - t) * 0.26 + R() * 0.08)]); }
      g.fillStyle = mix(S[1], '#7f8fd0', 0.25); g.globalAlpha = 0.9; for (const b of bl) { g.beginPath(); g.arc(b[0], b[1], b[2], 0, 7); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = mix(S[3], '#ffffff', 0.75); for (const b of bl) { g.beginPath(); g.arc(b[0] - b[2] * 0.12, b[1] - b[2] * 0.2, b[2] * 0.86, 0, 7); g.fill(); }
      g.fillStyle = mix(S[2], '#ffffff', 0.45); g.globalAlpha = 0.5; for (const b of bl.slice(0, 9)) { g.beginPath(); g.arc(b[0] + b[2] * 0.2, b[1] + b[2] * 0.3, b[2] * 0.5, 0, 7); g.fill(); } g.globalAlpha = 1;
    };
    cloud(w * 0.7, h * 0.66, s * 0.3); cloud(w * 0.2, h * 0.7, s * 0.19); cloud(w * 0.48, h * 0.76, s * 0.12);
    // hill, grass, pole with wires, tiny figure with a bicycle
    const hillC = mix(S[0], '#1f3a35', 0.6), hy = (x) => h * 0.86 - Math.sin(x / w * Math.PI * 0.9 + 0.3) * h * 0.07;
    g.fillStyle = hillC; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 4) g.lineTo(x, hy(x)); g.lineTo(w, h); g.closePath(); g.fill();
    g.strokeStyle = hillC; g.lineWidth = s * 0.004; for (let i = 0; i < 70; i++) { const x = R() * w, y = hy(x); g.beginPath(); g.moveTo(x, y + 2); g.lineTo(x + (R() - 0.5) * s * 0.02, y - s * (0.01 + R() * 0.018)); g.stroke(); }
    const px = w * 0.8, py = hy(px); g.lineWidth = s * 0.008; g.beginPath(); g.moveTo(px, py + 4); g.lineTo(px, py - s * 0.3); g.moveTo(px - s * 0.05, py - s * 0.27); g.lineTo(px + s * 0.05, py - s * 0.27); g.moveTo(px - s * 0.035, py - s * 0.235); g.lineTo(px + s * 0.035, py - s * 0.235); g.stroke();
    g.lineWidth = s * 0.0025; for (const dy of [0.27, 0.235]) { g.beginPath(); g.moveTo(px - s * 0.045, py - s * dy); g.quadraticCurveTo(px - w * 0.4, py - s * (dy - 0.09), -10, py - s * (dy + 0.03)); g.stroke(); g.beginPath(); g.moveTo(px + s * 0.045, py - s * dy); g.quadraticCurveTo(w * 0.95, py - s * (dy - 0.03), w + 10, py - s * dy); g.stroke(); }
    const fx = w * 0.4, fy = hy(fx), u = s * 0.012; g.fillStyle = hillC; g.beginPath(); g.arc(fx, fy - u * 5.6, u * 0.85, 0, 7); g.fill(); g.beginPath(); g.moveTo(fx - u * 0.9, fy - u * 4.6); g.lineTo(fx + u * 0.9, fy - u * 4.6); g.lineTo(fx + u * 1.2, fy - u * 1.8); g.lineTo(fx - u * 1.2, fy - u * 1.8); g.fill(); g.fillRect(fx - u * 0.7, fy - u * 1.9, u * 0.5, u * 2.2); g.fillRect(fx + u * 0.2, fy - u * 1.9, u * 0.5, u * 2.2);
    g.lineWidth = s * 0.004; g.strokeStyle = hillC; const bxx = fx + u * 5, byy = hy(bxx) - u * 1.5; for (const dx of [-1.9, 1.9]) { g.beginPath(); g.arc(bxx + dx * u, byy, u * 1.45, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(bxx - 1.9 * u, byy); g.lineTo(bxx - 0.5 * u, byy - 2.2 * u); g.lineTo(bxx + 1.2 * u, byy - 2.2 * u); g.lineTo(bxx + 1.9 * u, byy); g.moveTo(bxx - 0.5 * u, byy - 2.2 * u); g.lineTo(bxx, byy); g.lineTo(bxx - 1.9 * u, byy); g.moveTo(bxx + 1.2 * u, byy - 2.2 * u); g.lineTo(bxx + 1.3 * u, byy - 3 * u); g.stroke();
    for (let i = 0; i < 5; i++) { const bx2 = w * (0.12 + R() * 0.4), by2 = h * (0.2 + R() * 0.18), bs = s * 0.012; g.beginPath(); g.moveTo(bx2 - bs, by2 - bs * 0.5); g.quadraticCurveTo(bx2 - bs * 0.4, by2 - bs * 0.9, bx2, by2); g.quadraticCurveTo(bx2 + bs * 0.4, by2 - bs * 0.9, bx2 + bs, by2 - bs * 0.5); g.stroke(); }
  },
  poster_type(g, w, h, P, R, pn, seed) {
    const bands = [['SOFT', 'ANTENNA'], ['GLASS', 'ORCHARD'], ['MOTH', 'PARADE'], ['PALE', 'ROOMS'], ['HOLLOW', 'TIDE']], b = bands[seed % bands.length], s = Math.min(w, h), m = s * 0.08;
    g.fillStyle = P.bg; g.fillRect(0, 0, w, h);
    g.fillStyle = P.c[1]; g.beginPath(); g.arc(w * 0.62, h * 0.36, s * 0.34, 0, 7); g.fill();
    g.globalCompositeOperation = 'multiply'; g.fillStyle = mix(P.c[0], P.bg, 0.3); g.beginPath(); g.arc(w * 0.4, h * 0.46, s * 0.3, 0, 7); g.fill();
    for (let i = 0; i < 7; i++) { g.fillStyle = P.c[5]; g.fillRect(m, h * (0.6 + i * 0.022), w - 2 * m, h * 0.009); }
    g.globalCompositeOperation = 'source-over'; g.fillStyle = P.ink; g.textBaseline = 'alphabetic';
    const big = `900 ${s * 0.2}px "Arial Black", ${SANS}`; let top = h * 0.165;
    for (const word of b) { g.font = big; const tw = g.measureText(word).width, k = (w - 2 * m) / tw, ph = Math.min(s * 0.2 * k, h * 0.19), cap = ph * 0.73; g.save(); g.translate(m, top + cap); g.scale(k, ph / (s * 0.2)); g.fillText(word, 0, 0); g.restore(); top += cap + h * 0.028; }
    g.font = `700 ${s * 0.034}px ${SANS}`; g.textAlign = 'left'; g.fillText('LIVE  +  NIGHT SWIM  +  PAPER LAKES', m, m + s * 0.02);
    g.fillRect(m, m + s * 0.04, w - 2 * m, s * 0.006);
    g.font = `700 ${s * 0.04}px ${SANS}`; g.fillText('FR 14.03.  KULTURKELLER', m, h - m - s * 0.085); g.font = `400 ${s * 0.032}px ${SANS}`; g.fillText('Einlass 19:30  /  Beginn 20:30  /  VVK 18 EUR', m, h - m - s * 0.035);
    g.fillRect(m, h - m - s * 0.012, w - 2 * m, s * 0.012);
    g.fillStyle = P.c[0]; g.beginPath(); g.arc(w - m - s * 0.06, h - m - s * 0.2, s * 0.06, 0, 7); g.fill(); g.fillStyle = P.bg; g.font = `900 ${s * 0.034}px ${SANS}`; g.textAlign = 'center'; g.fillText('TOUR', w - m - s * 0.06, h - m - s * 0.205); g.fillText("'27", w - m - s * 0.06, h - m - s * 0.17);
    grain(g, w, h, R, 5000, 0.09);
  },
  racing(g, w, h, P, R, pn, seed) {
    const s = Math.min(w, h), acc = pn === 'mono' ? '#c8372d' : P.c[0]; g.fillStyle = P.bg; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w * 0.5, h * 0.44); g.rotate(-0.35);
    for (const [i, c] of [[0, acc], [1, P.c[1]], [2, P.c[4]]]) { g.fillStyle = c; g.fillRect(-w, s * (0.2 + i * 0.045), 3 * w, s * 0.03); } g.restore();
    const cx = w * 0.5, cy = h * 0.43, track = () => blobPath(g, cx, cy, w * 0.34, h * 0.26, rng(seed * 7 + 3), 0.42, 11);
    g.lineJoin = 'round'; g.strokeStyle = P.ink; g.lineWidth = s * 0.05; track(); g.stroke();
    g.strokeStyle = P.bg; g.lineWidth = s * 0.03; track(); g.stroke();
    g.strokeStyle = acc; g.lineWidth = s * 0.006; g.setLineDash([s * 0.03, s * 0.02]); track(); g.stroke(); g.setLineDash([]);
    // start/finish
    const fx = cx + w * 0.34 * 0.9, fy = cy; g.save(); g.translate(fx, fy + s * 0.07); for (let i = 0; i < 2; i++) for (let j = 0; j < 5; j++) { g.fillStyle = (i + j) % 2 ? P.ink : '#ffffff'; g.fillRect(-s * 0.035 + j * s * 0.014, i * s * 0.014 - s * 0.014, s * 0.014, s * 0.014); } g.restore();
    g.fillStyle = P.ink; g.font = `700 ${s * 0.026}px ${SANS}`; g.textAlign = 'center';
    for (let i = 1; i <= 9; i++) { const a = i / 9 * Math.PI * 2 + 0.4; g.fillText(String(i), cx + Math.cos(a) * w * 0.44, cy + Math.sin(a) * h * 0.33); }
    g.textAlign = 'left'; const m = s * 0.08; g.font = `900 ${s * 0.1}px "Arial Black", ${SANS}`; fitText(g, 'GRAND PRIX', m, h * 0.86, w - 2 * m, s * 0.1, `"Arial Black", ${SANS}`, 'left');
    g.font = `700 ${s * 0.032}px ${SANS}`; g.fillText(`CIRCUIT No. ${String(seed % 90 + 7).padStart(2, '0')}   /   4.${318 + seed * 37 % 600} KM   /   ${52 + seed % 20} LAPS`, m, h * 0.91);
    g.fillStyle = acc; g.fillRect(m, h * 0.93, w - 2 * m, s * 0.012);
    grain(g, w, h, R, 2500, 0.06);
  },
  photo_bw(g, w, h, P, R) {
    const s = Math.min(w, h); vgrad(g, 0, 0, w, h, ['#c9c9c9', '#e4e4e4', '#f1f1f1']);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(w * 0.7, h * 0.22, s * 0.05, 0, 7); g.fill();
    for (let i = 0; i < 6; i++) {
      const v = 190 - i * 34, base = h * (0.36 + i * 0.1), amp = h * (0.07 + i * 0.01), f1 = 1.5 + R() * 2, f2 = 4 + R() * 5, p1 = R() * 7, p2 = R() * 7, ridge = (x) => base - Math.abs(Math.sin(x / w * f1 * Math.PI + p1)) * amp - Math.sin(x / w * f2 * Math.PI + p2) * amp * 0.25;
      g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 3) g.lineTo(x, ridge(x)); g.lineTo(w, h); g.closePath(); g.fill();
      if (i >= 4) { g.fillStyle = `rgb(${v - 22},${v - 22},${v - 22})`; for (let k = 0; k < 16; k++) { const x = R() * w, y = ridge(x) + 3, th = s * (0.04 + R() * 0.05) * (i - 3); g.beginPath(); g.moveTo(x, y - th); g.lineTo(x + th * 0.22, y); g.lineTo(x - th * 0.22, y); g.fill(); } }
      const fog = g.createLinearGradient(0, base - amp, 0, base + h * 0.12); fog.addColorStop(0, 'rgba(240,240,240,0)'); fog.addColorStop(1, `rgba(240,240,240,${0.55 - i * 0.07})`); g.fillStyle = fog; g.fillRect(0, base - amp, w, h * 0.12 + amp);
    }
    const vg = g.createRadialGradient(w / 2, h / 2, s * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = R() > 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${R() * 0.07})`; g.fillRect(R() * w, R() * h, 1.2, 1.2); }
  },
  sunset(g, w, h, P, R, pn) {
    const S = SUNSET[pn] || SUNSET.warm, s = Math.min(w, h), hz = h * 0.62; vgrad(g, 0, 0, w, hz, [S[0], S[1], S[2], S[3]]);
    const sx = w * 0.5, sr = s * 0.2; g.save(); g.beginPath(); g.rect(0, 0, w, hz); g.clip(); const sg = g.createLinearGradient(0, hz - sr * 1.5, 0, hz); sg.addColorStop(0, '#fff6d8'); sg.addColorStop(1, S[3]); g.fillStyle = sg; g.beginPath(); g.arc(sx, hz - sr * 0.35, sr, 0, 7); g.fill(); g.restore();
    g.fillStyle = mix(S[0], S[1], 0.45); g.beginPath(); g.moveTo(0, hz); for (let x = 0; x <= w; x += 4) g.lineTo(x, hz - Math.max(0, Math.sin(x / w * 5 + R() * 0.02) * s * 0.035 + (x < w * 0.3 ? (w * 0.3 - x) * 0.22 : 0) * 0.5)); g.lineTo(w, hz); g.fill();
    vgrad(g, 0, hz, w, h - hz, [mix(S[1], S[0], 0.35), S[0]]);
    for (let i = 0; i < 30; i++) { const t = i / 30, y = hz + (h - hz) * (t * t * 0.95 + 0.02), ww = sr * (0.5 + t * 1.6) * (0.6 + R() * 0.5); g.fillStyle = `rgba(255,224,160,${0.7 * (1 - t) + 0.08})`; g.fillRect(sx - ww / 2 + (R() - 0.5) * sr * 0.3, y, ww, Math.max(1.5, s * 0.004 * (1 + t * 2))); }
    g.strokeStyle = mix(S[0], '#000000', 0.3); g.lineWidth = s * 0.004; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { const bx = w * (0.18 + R() * 0.2), by = h * (0.16 + R() * 0.16), bs = s * 0.016; g.beginPath(); g.moveTo(bx - bs, by - bs * 0.4); g.quadraticCurveTo(bx - bs * 0.4, by - bs * 0.9, bx, by); g.quadraticCurveTo(bx + bs * 0.4, by - bs * 0.9, bx + bs, by - bs * 0.4); g.stroke(); }
    grain(g, w, h, R, 2500, 0.05);
  },
  geometric(g, w, h, P, R) {
    g.fillStyle = P.bg; g.fillRect(0, 0, w, h); const s = Math.min(w, h), m = s * 0.09, cols = w >= h ? Math.max(3, Math.round(3 * w / h)) : 3, cell = (w - 2 * m) / cols, rows = Math.max(1, Math.floor((h - 2 * m) / cell)), oy = (h - rows * cell) / 2;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = m + i * cell, y = oy + j * cell, a = P.c[R() * 6 | 0]; let b = P.c[R() * 6 | 0]; if (b === a) b = P.ink; const t = R() * 6 | 0;
      g.save(); g.beginPath(); g.rect(x, y, cell, cell); g.clip(); g.fillStyle = a; g.fillRect(x, y, cell, cell); g.fillStyle = b;
      const cnr = [[x, y], [x + cell, y], [x + cell, y + cell], [x, y + cell]][R() * 4 | 0];
      if (t === 0) { g.beginPath(); g.arc(cnr[0], cnr[1], cell, 0, 7); g.fill(); }
      else if (t === 1) { g.beginPath(); g.arc(x + cell / 2, y + cell / 2, cell * 0.36, 0, 7); g.fill(); }
      else if (t === 2) { g.beginPath(); g.arc(x + cell / 2, R() > 0.5 ? y : y + cell, cell / 2, 0, 7); g.fill(); }
      else if (t === 3) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + cell, y + cell); g.lineTo(cnr[0] === x ? x : x + cell, cnr[0] === x ? y + cell : y); g.fill(); }
      else if (t === 4) { for (let k = 3; k > 0; k--) { g.fillStyle = k % 2 ? b : a; g.beginPath(); g.arc(cnr[0], cnr[1], cell * k / 3, 0, 7); g.fill(); } }
      else { g.beginPath(); g.arc(x, y + cell / 2, cell / 2, 0, 7); g.arc(x + cell, y + cell / 2, cell / 2, 0, 7); g.fill(); }
      g.restore();
    }
    grain(g, w, h, R, 2000, 0.05);
  },
};
const ART_KINDS = Object.keys(ART);
function artMaterial(kind, palName, seed, aw, ah, px = 512) {
  const k = ART[kind] ? kind : 'abstract', pn = PAL[palName] ? palName : 'warm', W = aw >= ah ? px : Math.max(32, Math.round(px * aw / ah)), H = aw >= ah ? Math.max(32, Math.round(px * ah / aw)) : px;
  return memo(`art:${k}:${pn}:${seed}:${W}x${H}`, () => { const t = canvasTex(W, H, (g, w, h) => { const R = rng(seed * 9973 + k.length * 131 + 17); g.save(); ART[k](g, w, h, PAL[pn], R, pn, seed); g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; grain(g, w, h, R, 1200, 0.04); }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.88 }); });
}

// ---------------------------------------------------------------------------------------------------------------------
// framed picture (flat, bottom centre at the origin, back at z = -d/2)
function pictureSlab(w, d, h, o, defArt = 'abstract') {
  const g = group('picture'), frame = o.frame ?? 'oak', art = o.art ?? defArt, pal = o.palette ?? 'warm', seed = o.seed ?? 1;
  if (frame === 'none') {                                             // stretched canvas
    const edge = matte(0xf3efe6, 0.95), back = matte(0xd9cfba, 0.95);
    g.add(mk(new THREE.BoxGeometry(w, h, d), [edge, edge, edge, edge, artMaterial(art, pal, seed, w, h), back], 0, h / 2, 0));
    return g;
  }
  const fw = Math.max(0.01, Math.min(0.03, Math.min(w, h) * 0.04)), iw = w - 2 * fw, ih = h - 2 * fw, zf = d / 2 - Math.min(0.007, d * 0.25);
  g.add(frameRing(w, h, fw, d, frameMat(frame)));
  const lip = frameRing(iw + 0.001, ih + 0.001, Math.min(0.004, fw * 0.3), zf + 0.004 + d / 2, frameMat(frame)); lip.position.set(0, fw - 0.0005, (zf + 0.004 - d / 2) / 2); g.add(lip);
  const matC = matte(o.matColor ?? 0xfbfaf6, 0.95), backM = matte(0x8a6f4d, 0.9);
  g.add(mk(new THREE.BoxGeometry(iw + 0.002, ih + 0.002, zf + d / 2 - 0.001), [backM, backM, backM, backM, matC, backM], 0, h / 2, (zf - d / 2 + 0.001) / 2));
  const mw = o.mat === false ? 0 : Math.min(iw, ih) * (o.matWidth ?? 0.13), aw = iw - 2 * mw, ah = ih - 2 * mw;
  if (mw > 0) { const bev = mk(new THREE.PlaneGeometry(aw + 0.004, ah + 0.004), matte(0xd8d4ca, 0.9), 0, h / 2, zf + 0.0012); bev.castShadow = false; g.add(bev); }
  const a = mk(new THREE.PlaneGeometry(aw, ah), artMaterial(art, pal, seed, aw, ah), 0, h / 2, zf + 0.0018); a.castShadow = false; g.add(a);
  return g;
}
function picture(ctx) { const [w, d, h] = ctx.size; return pictureSlab(w, d, h, ctx.opts); }
function picture_leaning(ctx) {
  const [w, d, h] = ctx.size, t = Math.min(0.028, d * 0.4, h * 0.2), [a, L] = leanSolve(d, h, t);
  const g = leanWrap(pictureSlab(w, t, L, ctx.opts, 'line'), a, L, t); g.name = 'picture_leaning'; return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// mirrors
function mirror_round(ctx) {
  const [w, d, h] = ctx.size, g = group('mirror_round'), inner = group(), fw = Math.min(0.03, Math.max(0.008, (ctx.opts.frameWidth ?? 0.012))) / Math.min(w, h);
  const fr = lathe([[0.5 - fw, -d / 2], [0.5, -d / 2], [0.5, d / 2], [0.5 - fw, d / 2], [0.5 - fw, d / 2 - 0.004]], frameMat(ctx.opts.frame ?? 'black'), 0, 0, 0, 56); fr.rotation.x = Math.PI / 2; inner.add(fr);
  const glassDisc = mk(new THREE.CircleGeometry(0.5 - fw + 0.001, 56), mirrorM(), 0, 0, d / 2 - 0.004); inner.add(glassDisc);
  const back = mk(new THREE.CircleGeometry(0.5 - fw + 0.001, 40), matte(0x3a3836), 0, 0, -d / 2 + 0.002); back.rotation.y = Math.PI; inner.add(back);
  inner.scale.set(w, h, 1); inner.position.y = h / 2; g.add(inner); return g;
}
function archShape(w, L, ins, path) {
  const r = Math.max(0.01, Math.min(w / 2, L - 0.02) - ins), yc = L - ins - r, x = w / 2 - ins;
  path.moveTo(-x, ins); path.lineTo(x, ins); path.lineTo(x, yc); path.absarc(0, yc, r, 0, Math.PI, false); path.lineTo(-x, ins); return path;
}
function mirror_arch(ctx) {
  const [w, d, h] = ctx.size, t = Math.min(0.025, d * 0.35), [a, L] = leanSolve(d, h, t), inner = group(), fw = Math.min(0.02, w * 0.04);
  const s = archShape(w, L, 0, new THREE.Shape()); s.holes.push(archShape(w, L, fw, new THREE.Path()));
  const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 24 }); geo.translate(0, 0, -t / 2); inner.add(mk(geo, frameMat(ctx.opts.frame ?? 'black')));
  const face = new THREE.ShapeGeometry(archShape(w, L, fw - 0.001, new THREE.Shape()), 24);
  inner.add(mk(face, mirrorM(), 0, 0, t / 2 - 0.004)); const bk = mk(face, matte(0x4a4540), 0, 0, -t / 2 + 0.002); bk.rotation.y = Math.PI; inner.add(bk);
  const g = leanWrap(inner, a, L, t); g.name = 'mirror_arch'; return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// pegboard with hooks, a shelf with cups, tools and a clipped mini print
function pegboard(ctx) {
  const [w, d, h] = ctx.size, g = group('pegboard'), o = ctx.opts, colr = o.color ?? '#f6f5f1';
  const st = Math.min(0.012, d * 0.35), bt = Math.min(0.005, d * 0.2), zb = -d / 2 + st + bt, a = d / 2 - zb, white = lacquer(colr, { rough: 0.5 });
  const tex = memo(`peg:${colr}:${w.toFixed(2)}:${h.toFixed(2)}`, () => { const t = canvasTex(64, 64, (c) => { c.fillStyle = colr; c.fillRect(0, 0, 64, 64); c.fillStyle = 'rgba(40,40,45,0.85)'; const slot = (x, y) => { c.beginPath(); c.roundRect(x - 4, y - 12, 8, 24, 4); c.fill(); }; slot(16, 16); slot(48, 48); slot(-16, 48); slot(80, 16); }, [Math.round(w / 0.04), Math.round(h / 0.04)]); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); });
  g.add(mk(new THREE.BoxGeometry(w, h, bt), [white, white, white, white, tex, white], 0, h / 2, zb - bt / 2));
  for (const sx of [-1, 1]) for (const sy of [0.12, 0.88]) { const c = cyl(0.008, 0.008, st, white, sx * w * 0.4, h * sy, -d / 2 + st / 2, 8); c.rotation.x = Math.PI / 2; g.add(c); }
  if (o.items === false || a < 0.006) return g;
  const zm = zb + a / 2, flat = (m, r) => { m.scale.z = Math.min(1, a / (2 * r)); return m; };
  // shelf with two cups (pencils, brushes)
  const sy = h * 0.2, sw = w * 0.42, sx = -w * 0.22; g.add(boxB(sw, 0.006, a, white, sx, sy, zm));
  const cr = Math.min(0.032, sw * 0.16), ch = Math.min(0.09, h * 0.16), R = rng(o.seed ?? 4), cols = ['#d94f3d', '#e8b83a', '#3f7fbf', '#4f9a5a', '#8a5fb0', '#e88aa8', '#2b2b2d'];
  for (const [i, cx] of [[0, sx - sw * 0.24], [1, sx + sw * 0.2]]) {
    g.add(flat(mk(new THREE.CylinderGeometry(cr, cr * 0.9, ch, 14, 1, true), dbl('pegcup' + i, ceramic(i ? 0x8fa58f : 0xf4f1ea)), cx, sy + 0.006 + ch / 2, zm), cr));
    for (let k = 0; k < 5; k++) { const p = cyl(0.0035, 0.0035, ch * 1.5, plastic(cols[(k + i * 3) % 7], { rough: 0.6 }), cx + (k - 2) * cr * 0.34, sy + 0.006 + ch * 0.85 + (k % 2) * 0.012, zm + ((k % 3) - 1) * a * 0.18, 6); p.rotation.z = (k - 2) * 0.09; g.add(p); }
  }
  // open bin with scissors
  const bw = w * 0.2, bh = h * 0.13, bx = w * 0.26, by = h * 0.16; g.add(boxB(bw, bh, a, white, bx, by, zm));
  for (const s of [-1, 1]) g.add(mk(new THREE.TorusGeometry(0.014, 0.004, 5, 12), plastic(0xe8793a), bx + s * 0.017, by + bh + 0.022, zm));
  g.add(boxB(0.006, 0.02, 0.002, softMetal(0xc6c9cd), bx, by + bh, zm));
  // hooks: tape roll, mini print on a clip, key ring
  const hook = (x, y) => { g.add(box(0.008, 0.03, 0.002, white, x, y, zb + 0.001)); g.add(box(0.008, 0.004, a * 0.8, white, x, y - 0.013, zb + a * 0.4)); g.add(box(0.008, 0.012, 0.003, white, x, y - 0.008, zb + a * 0.8 - 0.0015)); };
  hook(w * 0.3, h * 0.78); g.add(flat(mk(new THREE.TorusGeometry(0.028, 0.012, 6, 16), matte(o.accent ?? '#e7b7a6', 0.7), w * 0.3, h * 0.78 - 0.04, zb + a * 0.45), 0.02));
  hook(w * 0.12, h * 0.8); g.add(mk(new THREE.TorusGeometry(0.012, 0.0015, 4, 12), softMetal(0xc9a252), w * 0.12, h * 0.8 - 0.024, zb + a * 0.4));
  const pw = Math.min(0.15, w * 0.27), ph = pw * 1.4, px = -w * 0.2, py = h * 0.52;
  g.add(mk(new THREE.PlaneGeometry(pw, ph), artMaterial(o.art ?? 'anime_sky', o.palette ?? 'pastel', o.seed ?? 3, pw, ph, 256), px, py + ph / 2, zb + 0.0015));
  g.add(box(0.03, 0.014, Math.min(0.006, a), softMetal(0x2b2b2d, 0.5, 0.3), px, py + ph - 0.002, zb + Math.min(0.006, a) / 2));
  const cw = Math.min(0.12, w * 0.2); g.add(mk(new THREE.PlaneGeometry(cw, cw), artMaterial('geometric', o.palette ?? 'pastel', (o.seed ?? 3) + 5, 1, 1, 128), w * 0.04, h * 0.5, zb + 0.0015));
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// rugs
const RUG = {
  jute(g, W, H, c, R, round) {
    g.fillStyle = mix(c, '#5a4326', 0.2); g.fillRect(0, 0, W, H);
    const st = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = mix(c, R() > 0.5 ? '#fff4dc' : '#6e5330', R() * 0.13); g.beginPath(); g.ellipse(0, 0, 6.5, 2.6, 0, 0, 7); g.fill(); g.restore(); };
    if (round) { for (let r = 3, k = 0; r < W * 0.72; r += 5.2, k++) { const n = Math.max(6, Math.round(2 * Math.PI * r / 9)); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + k * 0.3; st(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r * H / W, Math.atan2(Math.cos(a) * H / W, -Math.sin(a)) + (k % 2 ? 0.5 : -0.5)); } } }
    else for (let y = 0, k = 0; y < H + 6; y += 5.2, k++) for (let x = (k % 2) * 5; x < W + 10; x += 10) st(x, y, k % 2 ? 0.5 : -0.5);
  },
  wool(g, W, H, c, R) {
    g.fillStyle = c; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 16000; i++) { g.fillStyle = R() > 0.5 ? `rgba(255,255,255,${R() * 0.16})` : `rgba(30,25,20,${R() * 0.14})`; g.fillRect(R() * W, R() * H, 1 + R() * 2.5, 1 + R() * 2.5); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,0.035)`; g.beginPath(); g.ellipse(R() * W, R() * H, 30 + R() * 60, 12 + R() * 30, R() * 3, 0, 7); g.fill(); }
  },
  berber(g, W, H, c, R) {
    RUG.wool(g, W, H, '#f1ece1', R); g.strokeStyle = c; g.lineCap = 'round';
    const n = Math.max(2, Math.round(W / H * 2.6)), sp = W / n, wob = (x0, y0, x1, y1) => { g.lineWidth = 3.2 + R() * 2.6; g.beginPath(); g.moveTo(x0, y0); const k = 8; for (let i = 1; i <= k; i++) g.lineTo(x0 + (x1 - x0) * i / k + (R() - 0.5) * 3, y0 + (y1 - y0) * i / k + (R() - 0.5) * 3); g.stroke(); };
    for (let i = -2 * n; i <= 3 * n; i++) { wob(i * sp, 0, i * sp + 2 * sp, H); wob(i * sp, 0, i * sp - 2 * sp, H); }
    for (let i = 0; i <= 2 * n; i++) for (const y of [H * 0.25, H * 0.75]) { if (R() > 0.55) continue; g.fillStyle = c; g.save(); g.translate(i * sp / 2 + (y > H / 2 ? 0 : 0), y + (i % 2 ? 0 : H * 0.0)); g.rotate(Math.PI / 4); g.fillRect(-4, -4, 8, 8); g.restore(); }
  },
  persian(g, W, H, c, R) {
    const navy = '#2f3d58', cream = '#eadfc6', gold = '#c59b4c', teal = '#557f7c', b0 = H * 0.035, b1 = H * 0.15;
    const diamond = (x, y, rx, ry, f) => { g.fillStyle = f; g.beginPath(); g.moveTo(x, y - ry); g.lineTo(x + rx, y); g.lineTo(x, y + ry); g.lineTo(x - rx, y); g.fill(); };
    const rosette = (x, y, r, f1, f2) => { g.fillStyle = f1; for (let k = 0; k < 8; k++) { g.beginPath(); g.ellipse(x + Math.cos(k * Math.PI / 4) * r * 0.55, y + Math.sin(k * Math.PI / 4) * r * 0.55, r * 0.42, r * 0.2, k * Math.PI / 4, 0, 7); g.fill(); } g.fillStyle = f2; g.beginPath(); g.arc(x, y, r * 0.24, 0, 7); g.fill(); };
    g.fillStyle = cream; g.fillRect(0, 0, W, H); g.fillStyle = navy; g.fillRect(b0, b0, W - 2 * b0, H - 2 * b0); g.fillStyle = cream; g.fillRect(b1, b1, W - 2 * b1, H - 2 * b1);
    const g1 = b1 + H * 0.018; g.fillStyle = c; g.fillRect(g1, g1, W - 2 * g1, H - 2 * g1);
    // border motifs
    const bm = (b0 + b1) / 2, stp = (b1 - b0) * 0.95, nx = Math.round((W - 2 * b1) / stp), ny = Math.round((H - 2 * b1) / stp);
    for (let i = 0; i <= nx; i++) for (const y of [bm, H - bm]) { const x = b1 + (W - 2 * b1) * i / nx; i % 2 ? rosette(x, y, stp * 0.36, cream, gold) : diamond(x, y, stp * 0.34, stp * 0.34, i % 4 ? gold : teal); }
    for (let j = 0; j <= ny; j++) for (const x of [bm, W - bm]) { const y = b1 + (H - 2 * b1) * j / ny; j % 2 ? rosette(x, y, stp * 0.36, cream, gold) : diamond(x, y, stp * 0.34, stp * 0.34, j % 4 ? gold : teal); }
    for (const [x, y] of [[bm, bm], [W - bm, bm], [bm, H - bm], [W - bm, H - bm]]) { diamond(x, y, stp * 0.44, stp * 0.44, cream); diamond(x, y, stp * 0.24, stp * 0.24, c); }
    // field: small motifs, corner spandrels, medallion
    g.save(); g.beginPath(); g.rect(g1, g1, W - 2 * g1, H - 2 * g1); g.clip();
    const fs = H * 0.105; for (let j = 0, y = g1 + fs * 0.6; y < H - g1; y += fs, j++) for (let x = g1 + fs * (j % 2 ? 1.1 : 0.6); x < W - g1; x += fs) { (Math.round(x / fs) + j) % 3 ? rosette(x, y, fs * 0.2, mix(cream, c, 0.25), gold) : diamond(x, y, fs * 0.16, fs * 0.22, mix(navy, c, 0.2)); }
    for (const [x, y] of [[g1, g1], [W - g1, g1], [g1, H - g1], [W - g1, H - g1]]) { g.fillStyle = navy; g.beginPath(); g.arc(x, y, H * 0.22, 0, 7); g.fill(); g.fillStyle = cream; g.beginPath(); g.arc(x, y, H * 0.17, 0, 7); g.fill(); g.fillStyle = teal; g.beginPath(); g.arc(x, y, H * 0.14, 0, 7); g.fill(); rosette(x + Math.sign(W / 2 - x) * H * 0.07, y + Math.sign(H / 2 - y) * H * 0.07, H * 0.045, cream, gold); }
    const cx = W / 2, cy = H / 2, lobes = (rx, ry, f, n = 16, k = 0.12) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i <= n * 6; i++) { const a = i / (n * 6) * Math.PI * 2, m = 1 + k * Math.cos(a * n), d = 1 / (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) * 0.55 + 0.45; g.lineTo(cx + Math.cos(a) * rx * m * d, cy + Math.sin(a) * ry * m * d); } g.fill(); };
    for (const s of [-1, 1]) { diamond(cx + s * H * 0.46, cy, H * 0.07, H * 0.05, navy); diamond(cx + s * H * 0.46, cy, H * 0.04, H * 0.028, gold); }
    lobes(H * 0.4, H * 0.3, navy); lobes(H * 0.33, H * 0.24, cream, 16, 0.1); lobes(H * 0.27, H * 0.19, mix(c, navy, 0.25), 12, 0.1); lobes(H * 0.16, H * 0.12, teal, 8, 0.14);
    rosette(cx, cy, H * 0.085, cream, gold); for (let k = 0; k < 8; k++) rosette(cx + Math.cos(k * Math.PI / 4) * H * 0.21, cy + Math.sin(k * Math.PI / 4) * H * 0.15, H * 0.028, gold, cream);
    g.restore();
    // vintage wash and wear
    g.fillStyle = 'rgba(222,208,186,0.3)'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 14000; i++) { g.fillStyle = R() > 0.45 ? `rgba(236,226,206,${R() * 0.3})` : `rgba(40,30,25,${R() * 0.12})`; g.fillRect(R() * W, R() * H, 1 + R() * 2.2, 1 + R() * 2.2); }
    for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(232,222,202,0.07)'; g.beginPath(); g.ellipse(R() * W, R() * H, 20 + R() * 70, 8 + R() * 22, R() * 3, 0, 7); g.fill(); }
  },
  stripe(g, W, H, c, R) {
    RUG.wool(g, W, H, '#efe9dc', R); let x = W * 0.04; const acc = mix(c, '#2b2622', 0.5);
    while (x < W * 0.96) { const bw = W * (0.03 + R() * 0.06); g.globalAlpha = 0.9; g.fillStyle = R() > 0.75 ? acc : (R() > 0.4 ? c : mix(c, '#efe9dc', 0.5)); g.fillRect(x, 0, Math.min(bw, W * 0.96 - x), H); x += bw + W * (0.012 + R() * 0.05); }
    g.globalAlpha = 1; for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.1})`; g.fillRect(R() * W, R() * H, 1.5, 1 + R() * 3); }
  },
  check(g, W, H, c, R) {
    RUG.wool(g, W, H, '#f0eadd', R); const ny = Math.max(2, Math.round(H / W * 8)), cs = H / ny, nx = Math.ceil(W / cs), off = (W - nx * cs) / 2;
    g.globalAlpha = 0.92; g.fillStyle = c; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if ((i + j) % 2) g.fillRect(off + i * cs, j * cs, cs, cs);
    g.globalAlpha = 1; for (let i = 0; i < 9000; i++) { g.fillStyle = R() > 0.5 ? `rgba(255,255,255,${R() * 0.12})` : `rgba(30,25,20,${R() * 0.1})`; g.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 2); }
  },
  abstract(g, W, H, c, R) {
    RUG.wool(g, W, H, '#efe8da', R); const s = Math.min(W, H); g.globalAlpha = 0.9;
    g.fillStyle = mix(c, '#efe8da', 0.45); blobPath(g, W * 0.3, H * 0.62, s * 0.42, s * 0.36, R, 0.2, 7); g.fill();
    g.fillStyle = c; blobPath(g, W * 0.68, H * 0.4, s * 0.36, s * 0.3, R, 0.22, 6); g.fill();
    g.fillStyle = mix(c, '#2b2622', 0.55); g.beginPath(); g.ellipse(W * 0.5, H * 0.52, s * 0.13, s * 0.2, 0.5, 0, 7); g.fill();
    g.fillStyle = '#d9b382'; g.beginPath(); g.arc(W * 0.2, H * 0.26, s * 0.12, 0, 7); g.fill();
    g.globalAlpha = 1; g.strokeStyle = '#3a332d'; g.lineWidth = s * 0.012; g.lineCap = 'round'; smoothLine(g, [[W * 0.08, H * 0.82], [W * 0.3, H * 0.5], [W * 0.55, H * 0.75], [W * 0.92, H * 0.2]]); g.stroke();
    for (let i = 0; i < 9000; i++) { g.fillStyle = R() > 0.5 ? `rgba(255,255,255,${R() * 0.12})` : `rgba(30,25,20,${R() * 0.1})`; g.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 2); }
  },
};
const RUG_COLOR = { jute: '#c2a983', wool: '#d9d2c4', berber: '#2d2a27', persian: '#93493c', stripe: '#7a8c7e', check: '#b98a6a', abstract: '#7a8c7e' };
function rugBuild(ctx, forceRound) {
  const [w, d, h] = ctx.size, o = ctx.opts, style = RUG[o.style] ? o.style : 'jute', colr = o.color ?? RUG_COLOR[style], round = forceRound || !!o.round, seed = o.seed ?? 1;
  const long = Math.max(w, d), short = Math.min(w, d), g = group('rug'), body = group();
  const fringed = (style === 'berber' || style === 'persian' || o.fringe === true) && !round && o.fringe !== false, fr = fringed ? Math.min(0.06, long * 0.035) : 0, L = long - 2 * fr;
  const pile = memo('rugpile', () => { const t = canvasTex(128, 128, (c, W, H) => { c.fillStyle = '#808080'; c.fillRect(0, 0, W, H); const R = rng(8); for (let i = 0; i < 2600; i++) { const v = 70 + R() * 120 | 0; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(R() * W, R() * H, 2, 2); } }, [round ? 8 : 10, 8]); t.colorSpace = THREE.NoColorSpace; return t; });
  const top = memo(`rug:${style}:${colr}:${round}:${seed}:${(L / short).toFixed(2)}`, () => { const TW = 512, TH = round ? 512 : Math.max(96, Math.round(512 * short / L)); const t = canvasTex(TW, TH, (c, W, H) => RUG[style](c, W, H, colr, rng(seed * 131 + 7), round)); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return new THREE.MeshStandardMaterial({ map: t, roughness: 1, bumpMap: pile, bumpScale: 0.5 }); });
  const edgeC = style === 'jute' ? mix(colr, '#5a4326', 0.2) : style === 'persian' ? '#d8ccb2' : (style === 'wool' ? colr : '#e6dfd0'), edge = matte(edgeC, 1);
  if (round) { const m = mk(new THREE.CylinderGeometry(0.5, 0.5, h, 56), [edge, top, edge], 0, h / 2, 0); m.scale.set(w, 1, d); g.add(m); return g; }
  body.add(mk(new THREE.BoxGeometry(L, h, short), [edge, edge, top, edge, edge, edge], 0, h / 2, 0));
  if (fr > 0) {
    const fm = memo('fringe:' + style, () => new THREE.MeshStandardMaterial({ roughness: 1, alphaTest: 0.4, side: THREE.DoubleSide, map: canvasTex(512, 48, (c, W, H) => { const R = rng(3); c.lineCap = 'round'; for (let x = 2; x < W; x += 5) { c.strokeStyle = R() > 0.5 ? '#efe8d8' : '#e2d9c4'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x, 0); const e = x + (R() - 0.5) * 9; c.quadraticCurveTo(x + (R() - 0.5) * 5, H * 0.5, e, H * (0.72 + R() * 0.26)); c.stroke(); } }) }));
    for (const s of [-1, 1]) { const p = mk(new THREE.PlaneGeometry(short * 0.985, fr), fm, s * (L / 2 + fr / 2), h * 0.45, 0); p.rotation.set(-Math.PI / 2, 0, s * Math.PI / 2); p.castShadow = false; body.add(p); }
  }
  if (d > w) body.rotation.y = Math.PI / 2;
  g.add(body); return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// curtain: pleated panel on a rod
function curtain(ctx) {
  const [w, d, h] = ctx.size, g = group('curtain'), o = ctx.opts, colr = o.color ?? '#d9d4c7', sheer = !!o.sheer, rod = o.rod !== false;
  const base = fabric(colr, { weave: 'linen', scale: 5 });
  const m = memo(`curtain:${hx(colr)}:${sheer}`, () => { const c = base.clone(); c.side = THREE.DoubleSide; if (sheer) { c.transparent = true; c.opacity = 0.5; c.depthWrite = false; c.roughness = 0.8; } return c; });
  const rr = Math.min(0.009, d * 0.18), ry = h - 2 * rr, topY = rod ? ry - 1.7 * rr - 0.002 : h, n = Math.max(2, Math.round(w / 0.105)), nx = n * 12, ny = 7, amp = d / 2 - 0.0002, cw = w - (rod ? 0.03 : 0);
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, A = amp * (0.72 + 0.28 * v) * (1 - 0.12 * (1 - v) * (0.5 + 0.5 * Math.sin(u * 9))), ph = u * n * Math.PI * 2 + 0.5 * Math.sin(v * 3 + u * 5) * (1 - v);
    pos.push((u - 0.5) * cw * (1 - 0.015 * (1 - v) * Math.sin(u * 7)), v * topY, Math.sin(ph) * A); uv.push(u * w * 1.7, v * h);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1; idx.push(a, b, c, b, e, c); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const cm = mk(geo, m); if (sheer) cm.castShadow = false; g.add(cm);
  if (rod) {
    const rm = softMetal(o.rodColor ?? 0x2b2b2d, 0.45, 0.4), r = cyl(rr, rr, w - 4 * rr, rm, 0, ry, 0, 10); r.rotation.z = Math.PI / 2; g.add(r);
    for (const s of [-1, 1]) g.add(sphere(rr * 1.6, rm, s * (w / 2 - rr * 1.6), ry, 0, 8));
    for (let i = 0; i < n; i++) { const x = (-0.5 + (i + 0.25) / n) * cw, t = mk(new THREE.TorusGeometry(rr * 1.7, 0.0018, 4, 10), rm, x, ry, 0); t.rotation.y = Math.PI / 2; g.add(t); }
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// cushion (lying flat) and folded throw blanket
function patternFabric(colr, pattern) {
  if (pattern === 'boucle') return fabric(colr, { weave: 'boucle', scale: 3 });
  if (pattern !== 'stripe' && pattern !== 'check') return fabric(colr, { weave: 'linen', scale: 5 });
  return memo(`pat:${hx(colr)}:${pattern}`, () => { const bump = fabric(colr, { weave: 'linen', scale: 5 }).bumpMap; const t = canvasTex(256, 256, (g, W, H) => {
    const cream = '#f1ebdd'; g.fillStyle = cream; g.fillRect(0, 0, W, H); g.fillStyle = hx(colr);
    if (pattern === 'stripe') { for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 4, 0, 14, H); g.globalAlpha = 0.6; for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 23, 0, 3, H); }
    else { g.globalAlpha = 0.55; for (let i = 0; i < 4; i++) { g.fillRect(i * 64, 0, 32, H); g.fillRect(0, i * 64, W, 32); } }
    g.globalAlpha = 1; const R = rng(5); for (let i = 0; i < 3000; i++) { g.fillStyle = R() > 0.5 ? `rgba(255,255,255,${R() * 0.12})` : `rgba(40,30,20,${R() * 0.1})`; g.fillRect(R() * W, R() * H, 1.5, 1.5); }
  }); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, bumpMap: bump, bumpScale: 0.9 }); });
}
function cushionBody(ctx) {
  const g = group('cushion'), o = ctx.opts, colr = o.color ?? '#7a8c7e', m = patternFabric(colr, o.pattern ?? 'plain'), n = 18, a = 0.225, T = 0.07;
  const P = (u, v) => [a * u * (1 - 0.07 * (1 - v * v)), a * v * (1 - 0.07 * (1 - u * u))], th = (u, v) => T * Math.pow(Math.max(0, (1 - Math.abs(u) ** 2.6) * (1 - Math.abs(v) ** 2.6)), 0.55);
  const pos = [], uv = [], idx = [], W = n + 1;
  for (const sd of [1, -1]) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, v = j / n * 2 - 1, p = P(u, v); pos.push(p[0], T + sd * th(u, v), p[1]); uv.push(i / n, j / n); }
  for (let s = 0; s < 2; s++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = s * W * W + j * W + i, b = q + 1, c = q + W, e = c + 1; s ? idx.push(q, b, c, b, e, c) : idx.push(q, c, b, b, c, e); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals(); g.add(mk(geo, m));
  if (o.piping !== false) { const pts = []; for (const [fx, fz, k] of [[0, -1, 1], [1, 0, 1], [0, 1, -1], [-1, 0, -1]]) for (let i = 0; i < 10; i++) { const t = (i / 10 * 2 - 1) * k, p = fx ? P(fx, t) : P(t, fz); pts.push([p[0], T, p[1]]); } pts.push(pts[0]); g.add(tube(pts, 0.0035, fabric(colr, { weave: 'linen', scale: 5 }), 60, 5)); }
  return g;
}
function cushion(ctx) { return fit(cushionBody(ctx), ctx.size); }
// stands on its lower edge and leans back 18 degrees against a backrest (the back is at local -z, like the sofa's)
function cushion_leaning(ctx) { const b = cushionBody(ctx); b.rotation.x = 1.257; const g = group('cushion_leaning'); g.add(b); return fit(g, ctx.size); }
function throw_blanket(ctx) {
  const g = group('throw_blanket'), o = ctx.opts, colr = o.color ?? '#c9b79c', m = fabric(colr, { weave: 'knit', scale: 4 }), lt = 0.024, p = lt * 1.02, W = 0.45, D = 0.34, R = rng(o.seed ?? 2);
  // one length folded in three: layers 1-2 joined by a round fold at the front, layers 2-3 by one at the back
  const span = [[-D / 2, D / 2 - p], [-D / 2 + p, D / 2 - p], [-D / 2 + p, D / 2 - 0.022]];
  for (let i = 0; i < 3; i++) g.add(rbar(W - i * 0.006, lt, span[i][1] - span[i][0], lt * 0.48, m, 0, i * p, (span[i][0] + span[i][1]) / 2, 0.003, 4));
  for (const [y, z, len] of [[(lt + p) / 2, D / 2 - p, W - 0.004], [p + (lt + p) / 2, -D / 2 + p, W - 0.01]]) { const c = cyl(p - 0.0004, p - 0.0004, len, m, 0, y, z, 18); c.rotation.z = Math.PI / 2; g.add(c); }
  const top = 2 * p + lt, zc = (span[2][0] + span[2][1]) / 2, zl = span[2][1] - span[2][0] - 0.02, stripe = matte(mix(colr, '#ffffff', 0.55), 0.95);
  for (const sx of [-1, 1]) for (const dx of [0, 0.022]) g.add(box(dx ? 0.004 : 0.012, 0.0012, zl, stripe, sx * (0.165 - dx), top - 0.0002, zc));
  for (let i = 0; i < 15; i++) g.add(box(0.014, 0.003, 0.003, m, -W / 2 - 0.005 + R() * 0.003, lt * 0.5 + (i % 3) * p, span[1][0] + 0.012 + i * (span[1][1] - span[1][0] - 0.024) / 14));   // fringe at one end
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// vases, with or without flowers
const VASE = {
  bottle: [[0, 0], [0.3, 0], [0.42, 0.04], [0.5, 0.22], [0.46, 0.42], [0.28, 0.6], [0.16, 0.74], [0.14, 0.9], [0.18, 1], [0.14, 1], [0.1, 0.9], [0.12, 0.74], [0.24, 0.6], [0.42, 0.42], [0.46, 0.22], [0.38, 0.06], [0, 0.05]],
  round: [[0, 0], [0.26, 0], [0.42, 0.08], [0.5, 0.36], [0.44, 0.66], [0.28, 0.86], [0.24, 0.94], [0.28, 1], [0.23, 1], [0.2, 0.94], [0.24, 0.86], [0.4, 0.66], [0.46, 0.36], [0.38, 0.1], [0, 0.05]],
  cylinder: [[0, 0], [0.44, 0], [0.5, 0.03], [0.5, 0.97], [0.47, 1], [0.44, 1], [0.44, 0.06], [0, 0.05]],
  amphora: [[0, 0], [0.2, 0], [0.26, 0.04], [0.34, 0.2], [0.5, 0.5], [0.46, 0.72], [0.3, 0.86], [0.26, 0.93], [0.34, 1], [0.29, 1], [0.21, 0.93], [0.25, 0.86], [0.41, 0.72], [0.45, 0.5], [0.3, 0.22], [0, 0.06]],
};
// rounds a coarse lathe profile (keeps the first and last point; the control points stay on the curve)
function smoothProf(prof, k = 2) {
  const c = new THREE.CatmullRomCurve3(prof.slice(1, -1).map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal');
  return [prof[0], ...c.getPoints((prof.length - 3) * k).map(q => [Math.max(q.x, 0.001), q.y]), prof[prof.length - 1]];
}
function vaseBuild(ctx, defFlowers) {
  const [w, d, h] = ctx.size, g = group('vase'), o = ctx.opts, flowers = o.flowers ?? defFlowers, colr = o.color ?? '#e9e2d4', finish = o.finish ?? 'matte', R = rng(o.seed ?? 5);
  const m = finish === 'glass' ? glass(colr, 0.32) : finish === 'glossy' ? ceramic(colr) : matte(colr, 0.8), shape = VASE[o.shape] ? o.shape : (flowers === 'none' ? 'bottle' : 'round'), prof = shape === 'cylinder' ? VASE.cylinder : smoothProf(VASE[shape]);
  if (flowers === 'none') { const v = lathe(prof, m, 0, 0, 0, 28); v.scale.set(w, h, d); g.add(v); return fit(g, ctx.size); }
  // a unit arrangement (vase 0.16 wide, 0.26 high; flowers up to about 0.62), fitted to the box at the end
  const vw = 0.16, vh = 0.26, v = lathe(prof, m, 0, 0, 0, 24); v.scale.set(vw, vh, vw); g.add(v);
  const stemM = matte(flowers === 'pampas' || flowers === 'dried' ? '#b79a6a' : '#5d7a4f', 0.8), neck = [0, vh * 0.92, 0];
  const stem = (tip, bend = 0.03) => { const mid = [(neck[0] + tip[0]) / 2 + (R() - 0.5) * bend, (neck[1] + tip[1]) / 2, (neck[2] + tip[2]) / 2 + (R() - 0.5) * bend]; g.add(tube([[0, vh * 0.3, 0], neck, mid, tip], 0.0022, stemM, 8, 4)); return mid; };
  const dirTo = (m3, a, b) => { m3.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()); };
  if (flowers === 'pampas') {
    const plume = fabric('#e6d9c0', { weave: 'boucle', scale: 4 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + R(), rad = 0.07 + R() * 0.07, tip = [Math.cos(a) * rad, 0.5 + R() * 0.12, Math.sin(a) * rad], mid = stem(tip);
      for (const [k, sc] of [[0.0, 1], [0.55, 0.7]]) { const p = mk(new THREE.SphereGeometry(1, 7, 6), plume, tip[0] + (tip[0] - mid[0]) * k * 0.3, tip[1] - 0.06 + k * 0.07, tip[2] + (tip[2] - mid[2]) * k * 0.3); p.scale.set(0.026 * sc, 0.095 * sc, 0.026 * sc); dirTo(p, mid, [tip[0] * 1.25, tip[1] + 0.1, tip[2] * 1.25]); g.add(p); } }
  } else if (flowers === 'eucalyptus') {
    const lm = [leaf(0x7f9a84), leaf(0x93ab97), leaf(0x6c8a74)], lg = new THREE.CircleGeometry(0.019, 7);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + R(), rad = 0.09 + R() * 0.07, tip = [Math.cos(a) * rad, 0.46 + R() * 0.16, Math.sin(a) * rad], mid = stem(tip, 0.05);
      for (let k = 0; k < 9; k++) { const t = 0.2 + k / 9 * 0.8, bx = t < 0.5 ? neck[0] + (mid[0] - neck[0]) * t * 2 : mid[0] + (tip[0] - mid[0]) * (t - 0.5) * 2, by = t < 0.5 ? neck[1] + (mid[1] - neck[1]) * t * 2 : mid[1] + (tip[1] - mid[1]) * (t - 0.5) * 2, bz = t < 0.5 ? neck[2] + (mid[2] - neck[2]) * t * 2 : mid[2] + (tip[2] - mid[2]) * (t - 0.5) * 2;
        for (const s of [-1, 1]) { const l = mk(lg, lm[(k + i) % 3], bx + Math.cos(a + s * 1.5) * 0.017, by + 0.004, bz + Math.sin(a + s * 1.5) * 0.017); l.scale.setScalar(1.1 - t * 0.5); l.rotation.set(-0.9 + R() * 0.5, a + s * 1.2, R() * 0.6); g.add(l); } } }
  } else if (flowers === 'tulips') {
    const fc = o.flowerColor ?? '#e8929f', heads = [matte(fc, 0.6), matte(mix(fc, '#ffffff', 0.35), 0.6), matte(mix(fc, '#c03050', 0.3), 0.6)], lf = leaf(0x5f8a52);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + R(), rad = 0.04 + R() * 0.08, tip = [Math.cos(a) * rad, 0.44 + R() * 0.14, Math.sin(a) * rad], mid = stem(tip, 0.02);
      const hd = lathe([[0, 0], [0.014, 0.004], [0.02, 0.022], [0.017, 0.04], [0.009, 0.05], [0.004, 0.046], [0, 0.03]], heads[i % 3], tip[0], tip[1] - 0.004, tip[2], 8); dirTo(hd, mid, tip); g.add(hd);
      if (i % 2 === 0) { const l = mk(new THREE.CircleGeometry(1, 8), lf, mid[0] * 1.3, mid[1] - 0.02, mid[2] * 1.3); l.scale.set(0.014, 0.085, 1); l.rotation.set(0.5, -a + Math.PI / 2, 0); l.rotation.order = 'YXZ'; g.add(l); } }
  } else {                                                           // dried: bunny tails and seed heads
    const tail = fabric('#efe6d2', { weave: 'boucle', scale: 5 }), seed = matte('#a8763e', 0.8);
    for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2 + R(), rad = 0.03 + R() * 0.12, tip = [Math.cos(a) * rad, 0.4 + R() * 0.2, Math.sin(a) * rad]; stem(tip, 0.02);
      if (i % 3 === 2) { for (let k = 0; k < 4; k++) g.add(sphere(0.007, seed, tip[0] + (R() - 0.5) * 0.03, tip[1] - k * 0.012, tip[2] + (R() - 0.5) * 0.03, 5)); } else { const p = mk(new THREE.SphereGeometry(1, 6, 5), tail, tip[0], tip[1], tip[2]); p.scale.set(0.011, 0.022, 0.011); g.add(p); } }
  }
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// books
const BOOKC = { warm: ['#b5523b', '#d9a05b', '#2f3e46', '#e9dcc6', '#8d5a3c', '#55664f'], sage: ['#7a8c7e', '#e9e4d6', '#3d5a44', '#c9b79c', '#a9b890', '#2b2b2d'], blue: ['#27496d', '#e8e2d2', '#5b8fb9', '#12304f', '#c9a36a', '#b9d2e3'], mono: ['#2b2b2b', '#f1efe9', '#8a8a8a', '#d6d3cc', '#4a4a4a', '#bdbab2'], pastel: ['#f1b8c2', '#bfd7ea', '#f7dfa8', '#c9e4c5', '#d7c6ec', '#fbf3ea'] };
// one book lying flat: w along x, thickness t along y, depth dp along z, spine at +z
function bookFlat(w, t, dp, c, label) {
  const g = group(), cover = matte(c, 0.75), pages = matte('#f4efe2', 0.95), ct = Math.min(0.0025, t * 0.12);
  g.add(box(w - 0.006, t - 2 * ct, dp - 0.005, pages, 0, t / 2, -0.0015));
  g.add(box(w, ct, dp, cover, 0, ct / 2, 0)); g.add(box(w, ct, dp, cover, 0, t - ct / 2, 0)); g.add(box(w, t - 2 * ct, ct, cover, 0, t / 2, dp / 2 - ct / 2));
  if (label) g.add(box(w * 0.42, (t - 2 * ct) * 0.5, 0.0006, matte(label, 0.6), -w * 0.08, t / 2, dp / 2 + 0.0002));
  return g;
}
function books_stack(ctx) {
  const g = group('books_stack'), o = ctx.opts, R = rng(o.seed ?? 3), cs = BOOKC[o.palette] || BOOKC.warm, n = Math.max(2, Math.min(6, o.count ?? 4)); let y = 0;
  for (let i = 0; i < n; i++) { const t = 0.022 + R() * 0.016, w = 0.24 - i * 0.012 - R() * 0.015, dp = 0.17 - i * 0.006 - R() * 0.01, c = cs[(i + (o.seed ?? 3)) % cs.length], b = bookFlat(w, t, dp, c, col(c).getHSL({}).l > 0.6 ? '#3a3632' : '#e9dcc0');
    b.position.set((R() - 0.5) * 0.012, y, (R() - 0.5) * 0.008); b.rotation.y = (R() - 0.5) * 0.22; g.add(b); y += t + 0.0004; }
  return fit(g, ctx.size);
}
function books_row(ctx) {
  const g = group('books_row'), o = ctx.opts, R = rng(o.seed ?? 6), cs = BOOKC[o.palette] || BOOKC.warm, H = 0.24, D = 0.16; let x = 0, i = 0;
  const upright = (t, hh, dp, c) => { const b = bookFlat(hh, t, dp, c, col(c).getHSL({}).l > 0.6 ? '#3a3632' : '#e3d3b0'), q = group(); b.rotation.z = Math.PI / 2; b.position.set(t, hh / 2, 0); q.add(b); return q; };   // origin bottom left, spine at +z
  while (x < 0.27) { const t = 0.016 + R() * 0.022, hh = H * (0.74 + R() * 0.26), dp = D * (0.8 + R() * 0.2), b = upright(t, hh, dp, cs[(i * 5 + (o.seed ?? 6)) % cs.length]); b.position.set(x, 0, -(D - dp) / 2); g.add(b); x += t + 0.0006; i++; }
  const lt = 0.024, lh = H * 0.9, la = 0.24, lean = upright(lt, lh, D * 0.92, cs[(i + 2) % cs.length]); lean.rotation.z = -la; lean.position.set(-(lh * Math.sin(la) + lt * Math.cos(la)) - 0.001, lt * Math.sin(la), 0); g.add(lean);   // one book leaning against the row
  if (o.bookend !== false) { const bm = softMetal(0x242426, 0.5, 0.4); g.add(box(0.002, H * 0.62, D * 0.7, bm, x + 0.001, H * 0.31, 0)); g.add(box(0.07, 0.002, D * 0.7, bm, x + 0.036, 0.001, 0)); }
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// candles on a small tray
function candle_set(ctx) {
  const g = group('candle_set'), o = ctx.opts, wax = memo('wax:' + (o.color ?? '#f5eedc'), () => new THREE.MeshStandardMaterial({ color: col(o.color ?? '#f5eedc'), roughness: 0.55, emissive: 0x3a2a10, emissiveIntensity: 0.25 }));
  const flame = glow(0xffa73a, 2.6), core = glow(0xfff2c0, 3), wick = matte('#1b1b1b');
  if (o.tray !== false) g.add(rbox(0.22, 0.008, 0.12, 0.05, o.tray === 'brass' ? softMetal(0xc9a252, 0.3, 0.7) : wood('walnut'), 0, 0, 0, 0.002, 5));
  for (const [x, z, r, hh] of [[-0.062, 0.004, 0.033, 0.13], [0.012, -0.012, 0.028, 0.092], [0.072, 0.016, 0.023, 0.06]]) {
    g.add(lathe([[0, 0], [r, 0], [r, hh - 0.002], [r - 0.003, hh], [r * 0.7, hh - 0.004], [0, hh - 0.007]], wax, x, 0.008, z, 20));
    g.add(cyl(0.0012, 0.0012, 0.012, wick, x, 0.008 + hh - 0.002, z, 5));
    const f = mk(new THREE.SphereGeometry(1, 8, 8), flame, x, 0.008 + hh + 0.016, z); f.scale.set(0.0055, 0.014, 0.0055); f.castShadow = false; g.add(f);
    const c2 = mk(new THREE.SphereGeometry(1, 6, 6), core, x, 0.008 + hh + 0.012, z); c2.scale.set(0.003, 0.007, 0.003); c2.castShadow = false; g.add(c2);
  }
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// woven basket with handles, fabric storage box
function basket(ctx) {
  const g = group('basket'), o = ctx.opts, colr = o.color ?? '#c4a56e';
  const weave = memo('weave:' + colr, () => {                             // coiled rope rows with twisted fibres (map + bump)
    const draw = (bump) => (c, W, H) => { const R = rng(2), rows = 8, rh = H / rows, n = 26, sp = W / n;
      for (let j = 0; j < rows; j++) { const y0 = j * rh, gr = c.createLinearGradient(0, y0, 0, y0 + rh), dk = bump ? '#303030' : mix(colr, '#3a2a16', 0.55), lt = bump ? '#d8d8d8' : mix(colr, '#fff1d0', 0.14);
        gr.addColorStop(0, dk); gr.addColorStop(0.22, bump ? '#a0a0a0' : hx(colr)); gr.addColorStop(0.5, lt); gr.addColorStop(0.8, bump ? '#a0a0a0' : hx(colr)); gr.addColorStop(1, dk); c.fillStyle = gr; c.fillRect(0, y0, W, rh + 0.5);
        c.lineWidth = 1.3; c.lineCap = 'round'; const sl = (j % 2 ? 1 : -1) * rh * 0.5;
        for (let i = 0; i < n; i++) { c.strokeStyle = bump ? 'rgba(0,0,0,0.3)' : (R() > 0.45 ? mix(colr, '#4a3520', 0.3 + R() * 0.25) : mix(colr, '#ffffff', 0.1 + R() * 0.2)); c.globalAlpha = bump ? 1 : 0.75;
          for (const k of [-1, 0, 1]) { const x = (i + 0.5) * sp + k * W; c.beginPath(); c.moveTo(x - sl / 2, y0 + rh * 0.14); c.lineTo(x + sl / 2, y0 + rh * 0.86); c.stroke(); } }
        c.globalAlpha = 1; } };
    const map = canvasTex(128, 128, draw(false), [7, 5]), bump = canvasTex(128, 128, draw(true), [7, 5]); bump.colorSpace = THREE.NoColorSpace;
    return new THREE.MeshStandardMaterial({ roughness: 0.9, map, bumpMap: bump, bumpScale: 1.2 }); });
  g.add(lathe([[0, 0], [0.16, 0], [0.185, 0.02], [0.2, 0.16], [0.192, 0.29], [0.186, 0.32], [0.176, 0.32], [0.182, 0.29], [0.19, 0.16], [0.175, 0.03], [0, 0.025]], weave, 0, 0, 0, 32));
  g.add(mk(new THREE.TorusGeometry(0.182, 0.011, 6, 32), weave, 0, 0.316, 0).rotateX(Math.PI / 2));
  for (const s of [-1, 1]) { const hd = mk(new THREE.TorusGeometry(0.05, 0.008, 6, 12, Math.PI), weave, s * 0.184, 0.318, 0); hd.rotation.y = Math.PI / 2; g.add(hd); }
  if (o.blanket) { const bm = fabric(o.blanketColor ?? '#e7dfd0', { weave: 'knit', scale: 3 }), R = rng(4);
    const geo = new THREE.SphereGeometry(1, 16, 10), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (Math.sin(p.getX(i) * 9) * Math.cos(p.getZ(i) * 7)) * 0.07; p.setXYZ(i, p.getX(i) * k, p.getY(i) * (1 + Math.sin(p.getX(i) * 5 + p.getZ(i) * 4) * 0.12), p.getZ(i) * k); } geo.computeVertexNormals();
    const b = mk(geo, bm, 0, 0.3, 0); b.scale.set(0.168, 0.06, 0.168); g.add(b);
    const fl = group(); fl.add(rbar(0.17, 0.15, 0.02, 0.009, bm, 0, -0.15, 0, 0.003, 3)); fl.position.set(0.02 + R() * 0.02, 0.335, 0.198); fl.rotation.set(0.05, 0, 0.06); g.add(fl);
    g.add(rbar(0.17, 0.028, 0.07, 0.012, bm, 0.03, 0.312, 0.168, 0.003, 3)); }
  return fit(g, ctx.size);
}
function storage_box(ctx) {
  const [w, d, h] = ctx.size, g = group('storage_box'), o = ctx.opts, colr = o.color ?? '#b7b2a6', fab = fabric(colr, { weave: 'linen', scale: 6 }), lining = matte(mix(colr, '#ffffff', 0.5), 0.95), lid = !!o.lid;
  const t = 0.008, r = Math.min(0.012, w * 0.05), lh = lid ? Math.min(0.03, h * 0.12) : 0, bh = h - lh, hz = 0.004;
  g.add(ringWall(w - 0.002, d - 2 * hz, r, t, bh - 0.002, fab)); g.add(rbox(w - 0.004, 0.006, d - 2 * hz - 0.002, r, lining, 0, 0.001, 0, 0.001, 3));
  const lin = ringWall(w - 0.002 - 2 * t + 0.001, d - 2 * hz - 2 * t + 0.001, r, 0.001, bh - 0.008, lining, 0.006); g.add(lin);
  g.add(ringWall(w, d - 2 * hz + 0.002, r, 0.003, Math.min(0.022, bh * 0.1), fab, bh - Math.min(0.022, bh * 0.1)));                // hem
  if (lid) g.add(rbox(w, lh, d - 2 * hz + 0.002, r, fab, 0, bh, 0, 0.002, 3));
  const leather = matte(o.handle ?? '#8a5a3a', 0.6), hw = Math.min(0.1, w * 0.3), hy = bh * 0.68;                                   // leather pull with rivets
  g.add(box(hw, 0.022, hz - 0.0005, leather, 0, hy, d / 2 - hz / 2 - 0.0005));
  for (const s of [-1, 1]) { const rv = cyl(0.004, 0.004, 0.0012, softMetal(0xc9a252, 0.3, 0.7), s * (hw / 2 - 0.01), hy, d / 2 - 0.0006, 8); rv.rotation.x = Math.PI / 2; g.add(rv); }
  g.add(box(hw * 0.5, 0.012, hz, matte(0xf2ede2, 0.9), 0, hy - 0.05, -d / 2 + hz / 2));                                             // label on the back keeps the depth symmetric
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// tea tray: teapot and two cups
function tray_tea(ctx) {
  const g = group('tray_tea'), o = ctx.opts, glaze = o.finish === 'matte' ? matte(o.color ?? '#f4f1ea', 0.6) : ceramic(o.color ?? '#f4f1ea'), tea = memo('tea', () => new THREE.MeshStandardMaterial({ color: 0x9a5f22, roughness: 0.15 })), wd = wood(o.wood ?? 'oak');
  g.add(rbox(0.34, 0.008, 0.22, 0.03, wd, 0, 0, 0, 0.002, 4)); g.add(ringWall(0.34, 0.22, 0.03, 0.008, 0.014, wd, 0.008));
  const px = -0.075, pz = -0.01, y0 = 0.008;
  g.add(lathe([[0, 0], [0.03, 0], [0.05, 0.012], [0.058, 0.04], [0.05, 0.068], [0.03, 0.08], [0.026, 0.084], [0, 0.084]], glaze, px, y0, pz, 20));
  g.add(lathe([[0.03, 0], [0.028, 0.008], [0.012, 0.014], [0.008, 0.02], [0.012, 0.03], [0.006, 0.036], [0, 0.036]], glaze, px, y0 + 0.082, pz, 14));
  const sa = 0.5, sx = Math.cos(sa), sz = Math.sin(sa);                                                                           // spout towards the cups
  g.add(tube([[px + sx * 0.045, y0 + 0.03, pz + sz * 0.045], [px + sx * 0.075, y0 + 0.045, pz + sz * 0.075], [px + sx * 0.092, y0 + 0.078, pz + sz * 0.092]], 0.0075, glaze, 8, 7));
  const hd = mk(new THREE.TorusGeometry(0.026, 0.005, 6, 12, Math.PI), glaze, px - sx * 0.056, y0 + 0.045, pz - sz * 0.056); hd.rotation.order = 'YZX'; hd.rotation.set(0, -sa + Math.PI, -Math.PI / 2); g.add(hd);
  for (const [cx, cz, a] of [[0.07, 0.045, 0.8], [0.105, -0.045, -0.6]]) {
    g.add(lathe([[0, 0], [0.03, 0], [0.042, 0.004], [0.044, 0.007], [0, 0.007]], glaze, cx, y0, cz, 16));
    g.add(lathe([[0, 0], [0.016, 0], [0.028, 0.02], [0.031, 0.042], [0.029, 0.042], [0.026, 0.02], [0.014, 0.004], [0, 0.004]], glaze, cx, y0 + 0.006, cz, 16));
    const t = mk(new THREE.CircleGeometry(0.0275, 16), tea, cx, y0 + 0.006 + 0.034, cz); t.rotation.x = -Math.PI / 2; g.add(t);
    const ch = mk(new THREE.TorusGeometry(0.012, 0.003, 5, 10, Math.PI), glaze, cx + Math.cos(a) * 0.03, y0 + 0.03, cz + Math.sin(a) * 0.03); ch.rotation.order = 'YZX'; ch.rotation.set(0, -a, -Math.PI / 2); g.add(ch);
  }
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// art supplies: pencil cup, spiral sketchbook, gouache tubes
function art_supplies(ctx) {
  const g = group('art_supplies'), o = ctx.opts, R = rng(o.seed ?? 8), cols = ['#d94f3d', '#e8843a', '#e8c23a', '#5aa55a', '#3f8fbf', '#3a4fa0', '#8a5fb0', '#e88aa8', '#7a4a2a', '#2b2b2d'];
  // sketchbook
  const sb = group(); sb.add(box(0.21, 0.012, 0.15, matte('#f6f1e4', 0.95), 0, 0.007, 0)); sb.add(box(0.212, 0.0015, 0.152, matte(o.cover ?? '#2f3e46', 0.7), 0, 0.00075, 0)); sb.add(box(0.212, 0.0015, 0.152, matte(o.cover ?? '#2f3e46', 0.7), 0, 0.01375, 0));
  for (let i = 0; i < 9; i++) { const t = mk(new THREE.TorusGeometry(0.0075, 0.0009, 3, 8), softMetal(0xbfc2c6), -0.105, 0.0075, -0.064 + i * 0.016); sb.add(t); }
  sb.add(box(0.008, 0.0004, 0.152, matte('#c8553d', 0.8), 0.075, 0.0147, 0));                               // elastic band
  sb.position.set(0.035, 0, 0.02); sb.rotation.y = -0.12; g.add(sb);
  // gouache tubes on the sketchbook
  for (let i = 0; i < 5; i++) { const tb = group(), c = cols[[0, 2, 4, 3, 7][i]];
    const body = cyl(0.008, 0.008, 0.055, softMetal(0xe9e9e6, 0.4, 0.3), 0, 0, 0, 10); body.rotation.x = Math.PI / 2; tb.add(body);
    const band = cyl(0.0083, 0.0083, 0.026, matte(c, 0.6), 0, 0, 0.004, 10); band.rotation.x = Math.PI / 2; tb.add(band);
    const cap = cyl(0.0048, 0.0055, 0.012, matte('#f4f2ec', 0.5), 0, 0, 0.0335, 8); cap.rotation.x = Math.PI / 2; tb.add(cap);
    tb.add(box(0.017, 0.002, 0.008, softMetal(0xe9e9e6, 0.4, 0.3), 0, 0, -0.03));
    tb.position.set(-0.005 + i * 0.021, 0.0145 + 0.008, 0.02 + (i % 2) * 0.006); tb.rotation.y = -0.12 + (R() - 0.5) * 0.25; g.add(tb); }
  // cup with pencils and brushes
  const cx = -0.105, cz = -0.055, cup = dbl('artcup' + (o.cup ?? ''), ceramic(o.cup ?? '#8fa58f'));
  g.add(lathe([[0, 0], [0.03, 0], [0.036, 0.004], [0.037, 0.09], [0.034, 0.09], [0.033, 0.008], [0, 0.008]], cup, cx, 0, cz, 18));
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, lean = 0.1 + R() * 0.12, len = 0.13 + R() * 0.02, p = group(), c = cols[i];
    p.add(cyl(0.0034, 0.0034, len, matte(c, 0.5), 0, len / 2, 0, 6)); p.add(mk(new THREE.ConeGeometry(0.0034, 0.011, 6), matte('#e2c79a', 0.7), 0, len + 0.0055, 0)); p.add(mk(new THREE.ConeGeometry(0.0013, 0.0045, 6), matte(c, 0.5), 0, len + 0.0092, 0));
    p.position.set(cx + Math.cos(a) * 0.012, 0.01, cz + Math.sin(a) * 0.012); p.rotation.order = 'YXZ'; p.rotation.set(lean, -a + Math.PI / 2, 0); g.add(p); }
  for (let i = 0; i < 2; i++) { const a = 1 + i * 2.6, p = group(); p.add(cyl(0.003, 0.0022, 0.12, wood('beech'), 0, 0.06, 0, 6)); p.add(cyl(0.0034, 0.0034, 0.02, softMetal(0xc6c9cd), 0, 0.13, 0, 6)); p.add(mk(new THREE.ConeGeometry(0.0036, 0.02, 6), matte(i ? '#3a2a1c' : '#d9b77c', 0.9), 0, 0.15, 0));
    p.position.set(cx + Math.cos(a) * 0.008, 0.01, cz + Math.sin(a) * 0.008); p.rotation.order = 'YXZ'; p.rotation.set(0.13, -a + Math.PI / 2, 0); g.add(p); }
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// wall clock
function wall_clock(ctx) {
  const [w, d, h] = ctx.size, g = group('wall_clock'), inner = group(), o = ctx.opts, fwr = 0.035;
  const fr = lathe([[0.5 - fwr, -d / 2], [0.5, -d / 2], [0.5, d / 2], [0.5 - fwr, d / 2], [0.5 - fwr, -d / 2 + 0.008]], frameMat(o.frame ?? 'black'), 0, 0, 0, 48); fr.rotation.x = Math.PI / 2; inner.add(fr);
  const face = memo('clockface:' + (o.face ?? 'white'), () => new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTex(256, 256, (c) => {
    const dark = o.face === 'black'; c.fillStyle = dark ? '#1d1d1f' : '#faf8f2'; c.fillRect(0, 0, 256, 256); c.fillStyle = c.strokeStyle = dark ? '#f1efe9' : '#1f1f21'; c.lineCap = 'butt';
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r1 = i % 5 ? 112 : 102; c.lineWidth = i % 5 ? 1.5 : 4; c.beginPath(); c.moveTo(128 + Math.sin(a) * r1, 128 - Math.cos(a) * r1); c.lineTo(128 + Math.sin(a) * 118, 128 - Math.cos(a) * 118); c.stroke(); }
    c.font = `600 26px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const [n, a] of [[12, 0], [3, 1], [6, 2], [9, 3]]) c.fillText(String(n), 128 + Math.sin(a * Math.PI / 2) * 82, 129 - Math.cos(a * Math.PI / 2) * 82);
  }) }));
  inner.add(mk(new THREE.CircleGeometry(0.5 - fwr + 0.002, 48), face, 0, 0, -d / 2 + 0.008));
  const back = mk(new THREE.CircleGeometry(0.5 - fwr + 0.002, 32), matte(0x2a2a2c), 0, 0, -d / 2 + 0.001); back.rotation.y = Math.PI; inner.add(back);
  inner.scale.set(w, h, 1); inner.position.y = h / 2; g.add(inner);
  const s = Math.min(w, h), hm = matte(o.face === 'black' ? '#f1efe9' : '#1b1b1d', 0.5), zh = -d / 2 + 0.012, hand = (len, wid, ang, m, z) => { const b = box(wid, len, 0.0015, m, 0, len * 0.38, 0), p = group(); p.add(b); p.rotation.z = -ang; p.position.set(0, h / 2, z); g.add(p); };
  hand(s * 0.24, s * 0.022, (10 + 9 / 60) / 12 * Math.PI * 2, hm, zh); hand(s * 0.36, s * 0.015, 9 / 60 * Math.PI * 2, hm, zh + 0.002); hand(s * 0.38, s * 0.005, 37 / 60 * Math.PI * 2, matte('#c8372d', 0.5), zh + 0.004);
  const cap = cyl(s * 0.02, s * 0.02, 0.003, hm, 0, h / 2, zh + 0.006, 12); cap.rotation.x = Math.PI / 2; g.add(cap);
  if (o.glass !== false) { const gl = mk(new THREE.CircleGeometry(0.5 - fwr, 40), glass(0xffffff, 0.1), 0, h / 2, d / 2 - 0.003); gl.scale.set(w, h, 1); gl.castShadow = false; g.add(gl); }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// record player with dust cover
function turntable(ctx) {
  const [w, d, h] = ctx.size, g = group('turntable'), o = ctx.opts, k = h / 0.12, cover = o.cover !== false;
  const fh = 0.012 * k, ph = cover ? 0.045 * k : h - fh - 0.032 * k - 0.0115, py = fh + ph, plinth = o.wood === 'black' ? lacquer(0x1c1c1e, { rough: 0.35 }) : o.wood === 'white' ? lacquer(0xf6f5f1, { rough: 0.35 }) : wood(o.wood ?? 'walnut'), alu = softMetal(0xc9ccd0, 0.35, 0.6), blk = plastic(0x161618, { rough: 0.5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.02, 0.018, fh, softMetal(0x2a2a2c, 0.5, 0.3), sx * (w / 2 - 0.045), fh / 2, sz * (d / 2 - 0.045), 12));
  g.add(rbox(w, ph, d, 0.012, plinth, 0, fh, 0, 0.002, 3));
  g.add(box(w - 0.02, 0.001, d - 0.02, blk, 0, py + 0.0003, 0));                                           // top plate
  const pr = Math.min(d * 0.43, w * 0.36), px = -w / 2 + pr + Math.min(0.03, w * 0.07), pt = 0.012 * k;
  g.add(cyl(pr, pr, pt, alu, px, py + 0.001 + pt / 2, 0, 40));
  const rec = memo('record:' + (o.label ?? '#c8553d'), () => new THREE.MeshStandardMaterial({ roughness: 0.3, map: canvasTex(256, 256, (c) => { c.fillStyle = '#0c0c0d'; c.fillRect(0, 0, 256, 256); for (let r = 46; r < 126; r += 2.2) { c.strokeStyle = `rgba(255,255,255,${0.03 + (r % 11 < 2 ? 0.1 : 0)})`; c.lineWidth = 1; c.beginPath(); c.arc(128, 128, r, 0, 7); c.stroke(); } c.fillStyle = o.label ?? '#c8553d'; c.beginPath(); c.arc(128, 128, 42, 0, 7); c.fill(); c.fillStyle = '#f1e7d0'; c.beginPath(); c.arc(128, 128, 26, 0, 3.14); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(128, 128, 4, 0, 7); c.fill(); }) }));
  const rc = mk(new THREE.CircleGeometry(pr - 0.004, 40), rec, px, py + 0.001 + pt + 0.0015, 0); rc.rotation.x = -Math.PI / 2; g.add(rc);
  g.add(cyl(pr - 0.004, pr - 0.004, 0.0012, blk, px, py + 0.001 + pt + 0.0006, 0, 40)); g.add(cyl(0.0035, 0.0035, 0.01 * k, alu, px, py + pt + 0.006 * k, 0, 8));
  // tonearm
  const ax = w / 2 - Math.min(0.05, w * 0.12), az = -d / 2 + Math.min(0.07, d * 0.2), ay = py + 0.032 * k;
  g.add(cyl(0.016, 0.018, 0.022 * k, alu, ax, py + 0.011 * k, az, 14)); g.add(cyl(0.006, 0.006, 0.012 * k, blk, ax, py + 0.028 * k, az, 8));
  const hx2 = px + pr * 0.72, hz2 = pr * 0.45;
  g.add(tube([[ax + 0.012, ay, az - 0.03], [ax, ay, az], [(ax + hx2) / 2 + 0.01, ay - 0.002, (az + hz2) / 2], [hx2, py + pt + 0.012 * k, hz2]], 0.0032, alu, 14, 6));
  g.add(cyl(0.011, 0.011, 0.022, softMetal(0x3a3a3c, 0.4, 0.5), ax + 0.014, ay, az - 0.036, 10).rotateX(Math.PI / 2).rotateZ(-0.38));
  const hs = box(0.014, 0.008 * k, 0.024, blk, hx2, py + pt + 0.009 * k, hz2); hs.rotation.y = 0.45; g.add(hs);
  g.add(cyl(0.004, 0.004, 0.016 * k, alu, ax - 0.004, py + 0.008 * k, az + d * 0.36, 8));                   // arm rest
  for (const [i, r] of [[0, 0.011], [1, 0.008]]) g.add(cyl(r, r, 0.008 * k, alu, ax - i * 0.03, py + 0.004 * k, d / 2 - 0.035, 14));
  if (cover) { const gm = glass(0xdfe7ea, 0.2), ch = h - py - 0.001, cy0 = py + 0.001, cw = w - 0.006, cd = d - 0.006;
    for (const s of [-1, 1]) { g.add(box(cw, ch, 0.003, gm, 0, cy0 + ch / 2, s * (cd / 2 - 0.0015))); g.add(box(0.003, ch, cd - 0.006, gm, s * (cw / 2 - 0.0015), cy0 + ch / 2, 0)); }
    g.add(box(cw, 0.003, cd, gm, 0, h - 0.0015, 0)); for (const s of [-1, 1]) g.add(box(0.03, 0.012, 0.006, blk, s * w * 0.3, py + 0.007, -d / 2 + 0.003)); }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// bookshelf speaker
function speaker(ctx) {
  const [w, d, h] = ctx.size, g = group('speaker'), o = ctx.opts, fin = o.finish ?? 'walnut', cab = fin === 'black' ? plastic(0x1d1d1f, { rough: 0.55 }) : fin === 'white' ? lacquer(0xf6f5f1, { rough: 0.4 }) : wood(fin, { vertical: true });
  const fz = 0.008, bz = 0.006, fh = 0.004, blk = plastic(0x111113, { rough: 0.6 }), rub = plastic(0x1a1a1c, { rough: 0.85 });
  g.add(rbox(w, h - fh, d - fz - bz, 0.008, cab, 0, fh, (bz - fz) / 2, 0.002, 3));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.008, 0.008, fh, rub, sx * (w / 2 - 0.02), fh / 2, sz * (d / 2 - 0.03) + (bz - fz) / 2, 8));
  const zb = d / 2 - fz, zk = -d / 2 + bz; g.add(boxB(w - 0.008, h - fh - 0.008, 0.003, blk, 0, fh + 0.004, zb + 0.0015));            // baffle
  const rw = Math.min(w * 0.36, h * 0.22), wy = fh + (h - fh) * 0.36, cone = memo('spkcone', () => new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(128, 128, (c) => { const gr = c.createRadialGradient(64, 64, 6, 64, 64, 64); gr.addColorStop(0, '#3a3a3d'); gr.addColorStop(0.3, '#161618'); gr.addColorStop(0.85, '#2c2c2f'); gr.addColorStop(1, '#1a1a1c'); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); }) }));
  g.add(mk(new THREE.TorusGeometry(rw - 0.006, 0.006, 6, 28), rub, 0, wy, zb + 0.002));
  g.add(mk(new THREE.CircleGeometry(rw - 0.008, 28), cone, 0, wy, zb + 0.0034));
  const dc = mk(new THREE.SphereGeometry(rw * 0.3, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), plastic(0x242427, { rough: 0.4 }), 0, wy, zb + 0.003); dc.rotation.x = Math.PI / 2; dc.scale.z = 1; dc.scale.y = Math.min(1, (fz - 0.0035) / (rw * 0.3)); g.add(dc);
  const ty = fh + (h - fh) * 0.78, tr = Math.min(w * 0.2, 0.03); const tp = cyl(tr, tr, 0.002, softMetal(0x3a3a3d, 0.4, 0.5), 0, ty, zb + 0.004, 20); tp.rotation.x = Math.PI / 2; g.add(tp);
  const dome = mk(new THREE.SphereGeometry(tr * 0.45, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), softMetal(0x8a8d92, 0.35, 0.6), 0, ty, zb + 0.004); dome.rotation.x = Math.PI / 2; dome.scale.y = Math.min(1, (fz - 0.0045) / (tr * 0.45)); g.add(dome);
  const port = mk(new THREE.CircleGeometry(Math.min(0.022, w * 0.16), 16), matte(0x050505), 0, fh + (h - fh) * 0.7, zk - 0.0004); port.rotation.y = Math.PI; g.add(port);
  g.add(box(0.05, 0.03, 0.001, blk, 0, fh + (h - fh) * 0.25, zk - 0.0003)); for (const [s, c] of [[-1, '#b3261e'], [1, '#1b1b1d']]) { const bp = cyl(0.005, 0.005, bz, matte(c, 0.5), s * 0.012, fh + (h - fh) * 0.25, -d / 2 + bz / 2, 8); bp.rotation.x = Math.PI / 2; g.add(bp); }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// laptop, closed or open
function laptop(ctx) {
  const g = group('laptop'), o = ctx.opts, body = softMetal(o.color === 'space' ? 0x55585e : o.color === 'black' ? 0x232326 : 0xc9ccd0, 0.42, 0.55), W = 0.32, D = 0.22;
  if (!o.open) {
    g.add(rbox(W, 0.011, D, 0.012, body, 0, 0.0015, 0, 0.002, 4)); g.add(rbox(W, 0.006, D, 0.012, body, 0, 0.0132, 0, 0.0015, 4));
    g.add(box(W - 0.01, 0.0012, D - 0.01, plastic(0x1a1a1c), 0, 0.0128, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.006, 0.006, 0.0015, plastic(0x2a2a2c), sx * (W / 2 - 0.03), 0.00075, sz * (D / 2 - 0.025), 8));
    return fit(g, ctx.size);
  }
  g.add(rbox(W, 0.011, D, 0.012, body, 0, 0.0015, 0, 0.002, 4));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.006, 0.006, 0.0015, plastic(0x2a2a2c), sx * (W / 2 - 0.03), 0.00075, sz * (D / 2 - 0.025), 8));
  const keys = memo('lapkeys', () => new THREE.MeshStandardMaterial({ roughness: 0.6, transparent: true, map: canvasTex(512, 352, (c, cw, ch) => { c.fillStyle = '#18181a'; c.beginPath(); c.roundRect(34, 18, cw - 68, ch * 0.52, 6); c.fill(); for (let r = 0; r < 5; r++) for (let i = 0; i < 14; i++) { c.fillStyle = '#2c2c30'; c.fillRect(40 + i * 31, 24 + r * 35, 27, 30); } c.fillStyle = '#2c2c30'; c.fillRect(40 + 4 * 31, 24 + 4 * 35, 27 + 5 * 31, 30); c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2; c.beginPath(); c.roundRect(cw / 2 - 80, ch * 0.62, 160, ch * 0.33, 8); c.stroke(); }) }));
  const kp = mk(new THREE.PlaneGeometry(W - 0.012, D - 0.012), keys, 0, 0.0128, 0); kp.rotation.x = -Math.PI / 2; kp.castShadow = false; g.add(kp);
  const lid = group(), tilt = 0.26; lid.add(rbar(W, D, 0.006, 0.0028, body, 0, 0, 0, 0.0012, 3));
  const scr = memo('lapscreen:' + (o.palette ?? 'pastel'), () => { const t = canvasTex(256, 168, (c, cw, ch) => { ART.anime_sky(c, cw, ch, PAL.pastel, rng(12), o.palette ?? 'pastel'); c.fillStyle = 'rgba(20,20,25,0.55)'; c.fillRect(0, ch - 14, cw, 14); }); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.25 }); });
  lid.add(mk(new THREE.PlaneGeometry(W - 0.006, D - 0.006), plastic(0x0b0b0d, { rough: 0.3 }), 0, D / 2, 0.0031));
  const sp = mk(new THREE.PlaneGeometry(W - 0.018, D - 0.02), scr, 0, D / 2 + 0.002, 0.0034); sp.castShadow = false; lid.add(sp);
  lid.position.set(0, 0.012, -D / 2 + 0.005); lid.rotation.x = -tilt; g.add(lid);
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// woven wall hanging on a wooden dowel
function wall_hanging(ctx) {
  const [w, d, h] = ctx.size, g = group('wall_hanging'), o = ctx.opts, pn = PAL[o.palette] ? o.palette : 'warm', P = PAL[pn], seed = o.seed ?? 2;
  const cord = Math.min(0.12, h * 0.16), dr = Math.min(0.01, d / 2 - 0.003), dy = h - cord - dr, fl = h * 0.13, yV = h * 0.34, tw = w * 0.86, wd = wood(o.wood ?? 'oak'), yarn = matte('#efe7d6', 0.95);
  const rod = cyl(dr, dr, w - 2 * dr, wd, 0, dy, 0, 10); rod.rotation.z = Math.PI / 2; g.add(rod);
  for (const s of [-1, 1]) g.add(sphere(Math.min(d / 2, 0.016), wd, s * (w / 2 - Math.min(d / 2, 0.016)), dy, 0, 8));
  g.add(tube([[-tw / 2 + 0.01, dy + dr * 0.5, 0], [0, h - 0.004, -d / 2 + 0.004], [tw / 2 - 0.01, dy + dr * 0.5, 0]], 0.0018, yarn, 2, 4)); g.add(box(0.006, 0.006, 0.006, softMetal(0x8a8d92), 0, h - 0.003, -d / 2 + 0.003));
  const tex = memo(`hang:${pn}:${seed}:${(w / h).toFixed(2)}`, () => { const t = canvasTex(256, Math.round(256 * h / w), (c, W, H) => {
    const R = rng(seed * 17 + 3); c.fillStyle = '#efe7d6'; c.fillRect(0, 0, W, H); let y = H * 0.2; const band = (bh, f) => { c.fillStyle = f; c.fillRect(0, y, W, bh); y += bh; };
    const zig = (bh, f, n = 8) => { c.fillStyle = f; c.beginPath(); c.moveTo(0, y + bh); for (let i = 0; i <= n * 2; i++) c.lineTo(i * W / (n * 2), y + (i % 2 ? 0 : bh)); c.lineTo(W, y + bh); c.fill(); y += bh; };
    const dia = (bh, f, n = 5) => { c.fillStyle = f; for (let i = 0; i < n; i++) { const x = (i + 0.5) * W / n; c.beginPath(); c.moveTo(x, y); c.lineTo(x + W / n * 0.42, y + bh / 2); c.lineTo(x, y + bh); c.lineTo(x - W / n * 0.42, y + bh / 2); c.fill(); } y += bh; };
    band(H * 0.018, P.c[3]); y += H * 0.012; band(H * 0.05, P.c[0]); zig(H * 0.045, P.c[1]); y += H * 0.02; dia(H * 0.09, P.c[4]); y += H * 0.015; band(H * 0.012, P.ink); y += H * 0.012; band(H * 0.07, P.c[1]); zig(H * 0.04, P.c[0], 6); y += H * 0.03; dia(H * 0.07, P.c[3], 7); y += H * 0.02; band(H * 0.03, P.c[5]); band(H * 0.012, P.ink); y += H * 0.02; zig(H * 0.05, P.c[4], 5);
    for (let x = 0; x < W; x += 3) { c.fillStyle = `rgba(60,45,30,${0.05 + R() * 0.07})`; c.fillRect(x, 0, 1, H); } for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(255,255,255,${R() * 0.14})`; c.fillRect(R() * W, R() * H, 2, 1); }
  }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1 / w, 1 / h); t.offset.set(0.5, 0); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }); });
  const s = new THREE.Shape(); s.moveTo(-tw / 2, dy + dr * 0.6); s.lineTo(tw / 2, dy + dr * 0.6); s.lineTo(tw / 2, yV); s.lineTo(0, fl); s.lineTo(-tw / 2, yV); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false }); geo.translate(0, 0, -0.002); g.add(mk(geo, [tex, matte('#e6dcc8', 0.95)]));
  const n = Math.max(8, Math.round(tw / 0.016));
  for (let i = 0; i < n; i++) { const x = -tw / 2 + (i + 0.5) * tw / n, top = fl + (yV - fl) * Math.abs(x) / (tw / 2), bot = Math.max(0, top - fl - 0.012); g.add(box(tw / n * 0.62, top - bot + 0.004, 0.0025, i % 4 === 0 ? matte(P.c[0], 0.95) : yarn, x, (top + bot) / 2 + 0.002, 0.0003 * (i % 2 ? 1 : -1))); }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// fairy lights: swags of warm micro LEDs on a thin wire
function fairy_lights(ctx) {
  const [w, d, h] = ctx.size, g = group('fairy_lights'), o = ctx.opts, lit = glow(o.color ?? 0xffcf87, 2.6), wire = matte(o.wire ?? '#8a6a3a', 0.6), white = lacquer(0xf6f5f1);
  const n = Math.max(1, Math.round(w / 0.66)), br = Math.min(0.006, d / 2 - 0.001), top = h - 0.008, R = rng(o.seed ?? 1), per = Math.max(5, Math.round(w / n / 0.052) | 1), bulb = new THREE.IcosahedronGeometry(br, 0), za = Math.max(0, d / 2 - br);
  for (let k = 0; k < n; k++) {
    const x0 = -w / 2 + 0.006 + k * (w - 0.012) / n, x1 = x0 + (w - 0.012) / n, sag = (top - br) * (k === (n >> 1) ? 1 : 0.72 + R() * 0.2), at = (t) => [x0 + (x1 - x0) * t, top - sag * 4 * t * (1 - t), za * 0.6 * Math.sin((k + t) * 2.4)];
    const pts = []; for (let i = 0; i <= 10; i++) pts.push(at(i / 10)); g.add(tube(pts, 0.001, wire, 20, 3));
    for (let i = 0; i < per; i++) { const t = (i + 0.5) / per, p = at(t), b = mk(bulb, lit, p[0], p[1], i === (per >> 1) ? p[2] : za * Math.sin(i * 2.1 + k)); b.castShadow = false; g.add(b); }
  }
  for (let k = 0; k <= n; k++) g.add(box(0.012, 0.016, Math.min(0.012, d * 0.5), white, -w / 2 + 0.006 + k * (w - 0.012) / n, h - 0.008, -d / 2 + Math.min(0.012, d * 0.5) / 2));
  lampLight(g, 0, h * 0.45, d / 2 + 0.1, { power: 0.5, distance: 3 });
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// coat hooks on an oak rail
function wall_hooks(ctx) {
  const [w, d, h] = ctx.size, g = group('wall_hooks'), o = ctx.opts, n = Math.max(1, o.hooks ?? 4), peg = o.style === 'peg', wd = wood(o.wood ?? 'oak'), mt = softMetal(o.metal === 'brass' ? 0xc9a252 : 0x222224, 0.4, o.metal === 'brass' ? 0.75 : 0.4);
  const rt = Math.min(0.02, d * 0.3), rh = peg ? h : Math.min(0.075, h * 0.62), zr = -d / 2 + rt;
  g.add(rbar(w, rh, rt, 0.004, wd, 0, h - rh, -d / 2 + rt / 2, 0.0015, 2));
  for (const s of [-1, 1]) { const sc = cyl(0.005, 0.005, 0.0012, softMetal(0x8a8d92), s * (w / 2 - 0.03), h - rh / 2, zr + 0.0004, 8); sc.rotation.x = Math.PI / 2; g.add(sc); }
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + w * (i + 0.5) / n + (n > 1 ? (i - (n - 1) / 2) * w * 0.04 / n : 0);
    if (peg) { const L = d - rt - 0.012, p = cyl(0.008, 0.0095, L, wd, x, h * 0.5, zr + L / 2, 10); p.rotation.x = Math.PI / 2; g.add(p); const kb = cyl(0.0135, 0.012, 0.012, wd, x, h * 0.5, d / 2 - 0.006, 12); kb.rotation.x = Math.PI / 2; g.add(kb); continue; }
    const yt = h - rh * 0.45, zf = d / 2 - 0.006, r = 0.0038;
    g.add(box(0.018, rh * 0.62, 0.003, mt, x, h - rh * 0.5, zr + 0.0015));
    g.add(tube([[x, yt, zr + 0.002], [x, yt - 0.012, zr + 0.012], [x, h * 0.18, zr + 0.014], [x, r * 0.6, (zr + zf) / 2 + 0.004], [x, h * 0.16, zf - 0.002], [x, h * 0.36, zf]], r, mt, 16, 6));
    g.add(sphere(0.006, mt, x, h * 0.36, zf, 8));
    g.add(tube([[x, yt + 0.004, zr + 0.002], [x, yt + 0.012, zr + 0.016], [x, yt + 0.03, zr + 0.022]], r * 0.9, mt, 6, 6)); g.add(sphere(0.005, mt, x, yt + 0.03, zr + 0.022, 6));
  }
  return g;
}

export const builders = {
  picture, picture_leaning, mirror_round, mirror_arch, pegboard,
  rug(ctx) { return rugBuild(ctx, false); }, rug_round(ctx) { return rugBuild(ctx, true); },
  curtain, cushion, cushion_leaning, throw_blanket,
  vase(ctx) { return vaseBuild(ctx, 'none'); }, vase_flowers(ctx) { return vaseBuild(ctx, 'pampas'); },
  books_stack, books_row, candle_set, basket, storage_box, tray_tea, art_supplies, wall_clock, turntable, speaker, laptop, wall_hanging, fairy_lights, wall_hooks,
};

const ARTS = ['abstract', 'line', 'botanical', 'landscape', 'gouache_still', 'anime_sky', 'poster_type', 'racing', 'photo_bw', 'sunset', 'geometric'], PALS = ['warm', 'sage', 'blue', 'mono', 'pastel'], SEEDS = [1, 2, 3, 4, 5, 6];
const RUGC = ['#c2a983', '#d9d2c4', '#7a8c7e', '#b98a6a', '#93493c', '#27496d', '#2d2a27', '#e7b7a6'], SOFT = ['#7a8c7e', '#c9b79c', '#e9e2d4', '#c8553d', '#27496d', '#e7b7a6', '#d9a05b', '#2f3e46', '#f6bfc8'];
export const catalog = [
  { key: 'picture', label: 'Framed picture', category: 'wall', mount: 'wall', size: [0.5, 0.03, 0.7], opts: { frame: 'oak', art: 'abstract', palette: 'warm', seed: 1 }, choices: { frame: ['oak', 'black', 'white', 'none'], art: ARTS, palette: PALS, seed: SEEDS, mat: [true, false] }, price: 35, ref: 'IKEA RODALM / HOVSTA 50x70 frame with an art print', note: 'any size and orientation (30x40, 50x50, 70x50, 61x91 ...); frame none = stretched canvas; seed varies the motif' },
  { key: 'picture_leaning', label: 'Framed picture, leaning', category: 'decor', size: [0.6, 0.12, 0.8], opts: { frame: 'black', art: 'line', palette: 'mono', seed: 1 }, choices: { frame: ['oak', 'black', 'white', 'none'], art: ARTS, palette: PALS, seed: SEEDS, mat: [true, false] }, price: 45, ref: '60x80 frame standing on the floor, a sideboard or a shelf, leaning on the wall', note: 'the lean follows the depth: 0.12 deep at 0.8 high is about 7 degrees' },
  { key: 'mirror_round', label: 'Round wall mirror', category: 'wall', mount: 'wall', size: [0.6, 0.03, 0.6], opts: { frame: 'black' }, choices: { frame: ['black', 'brass', 'oak'] }, price: 50, ref: 'round mirror 60 cm with a thin metal frame (IKEA LINDBYN-like)' },
  { key: 'mirror_arch', label: 'Arch floor mirror, leaning', category: 'decor', size: [0.65, 0.1, 1.6], opts: { frame: 'black' }, choices: { frame: ['black', 'brass', 'oak', 'white'] }, price: 120, ref: 'arched full-length mirror 65x160 leaning on the wall' },
  { key: 'pegboard', label: 'Pegboard with accessories', category: 'wall', mount: 'wall', size: [0.56, 0.03, 0.56], opts: { items: true }, choices: { color: ['#f6f5f1', '#2b2b2d', '#d9c9a8'], items: [true, false], palette: PALS }, price: 35, ref: 'IKEA SKADIS 56x56 with hooks, shelf and containers', note: 'accessories are flattened into the 3 cm depth; give it 8 cm depth for full-round cups' },
  { key: 'rug', label: 'Rug', category: 'rug', size: [2.0, 1.4, 0.012], opts: { style: 'jute' }, choices: { style: ['jute', 'wool', 'berber', 'persian', 'stripe', 'check', 'abstract'], color: RUGC, round: [false, true], seed: SEEDS }, price: 120, ref: 'area rug 140x200 (jute about 80 EUR, wool or vintage style 150 to 300 EUR)', note: 'berber and persian have fringes on the short sides; color is the main / pattern colour' },
  { key: 'rug_round', label: 'Round rug', category: 'rug', size: [1.4, 1.4, 0.012], opts: { style: 'jute' }, choices: { style: ['jute', 'wool', 'check', 'abstract', 'stripe'], color: RUGC, seed: SEEDS }, price: 90, ref: 'round jute or wool rug, 140 cm' },
  { key: 'curtain', label: 'Curtain panel', category: 'textile', mount: 'wall', size: [1.2, 0.1, 2.38], opts: { color: '#d9d4c7', sheer: false }, choices: { color: ['#d9d4c7', '#f3f0e8', '#7a8c7e', '#6b6770', '#c9b79c', '#27496d'], sheer: [false, true], rod: [true, false] }, price: 40, ref: 'linen-look curtain on a rod, one pleated panel (IKEA DYTAG-like)', note: 'sheer true = translucent voile' },
  { key: 'cushion', label: 'Cushion', category: 'textile', small: true, size: [0.45, 0.45, 0.14], opts: { color: '#7a8c7e', pattern: 'plain' }, choices: { color: SOFT, pattern: ['plain', 'stripe', 'check', 'boucle'] }, price: 20, ref: 'cushion 45x45 with a cover' },
  { key: 'cushion_leaning', label: 'Cushion, leaning on a backrest', category: 'textile', small: true, size: [0.45, 0.27, 0.47], opts: { color: '#7a8c7e', pattern: 'plain' }, choices: { color: SOFT, pattern: ['plain', 'stripe', 'check', 'boucle'] }, price: 20, ref: 'cushion 45x45 with a cover' },
  { key: 'throw_blanket', label: 'Throw blanket, folded', category: 'textile', small: true, size: [0.45, 0.35, 0.08], opts: { color: '#c9b79c' }, choices: { color: SOFT }, price: 30, ref: 'knitted throw 130x170, folded' },
  { key: 'vase', label: 'Vase', category: 'decor', small: true, size: [0.16, 0.16, 0.3], opts: { shape: 'bottle', color: '#e9e2d4', finish: 'matte' }, choices: { shape: ['bottle', 'round', 'cylinder', 'amphora'], color: ['#e9e2d4', '#f7f6f2', '#7a8c7e', '#c8553d', '#2f3e46', '#d9a05b'], finish: ['matte', 'glossy', 'glass'] }, price: 20, ref: 'ceramic vase 30 cm' },
  { key: 'vase_flowers', label: 'Vase with flowers', category: 'decor', small: true, size: [0.3, 0.3, 0.65], opts: { flowers: 'pampas', shape: 'round', color: '#e9e2d4' }, choices: { flowers: ['pampas', 'eucalyptus', 'tulips', 'dried'], shape: ['round', 'bottle', 'cylinder', 'amphora'], color: ['#e9e2d4', '#f7f6f2', '#7a8c7e', '#c8553d', '#2f3e46'], finish: ['matte', 'glossy', 'glass'], flowerColor: ['#e8929f', '#f2c14e', '#f4f1ea', '#b784c8'] }, price: 35, ref: 'vase with pampas grass, eucalyptus, tulips or dried flowers' },
  { key: 'books_stack', label: 'Stack of books', category: 'decor', small: true, size: [0.24, 0.17, 0.12], opts: { palette: 'warm', count: 4 }, choices: { palette: PALS, count: [3, 4, 5], seed: SEEDS }, price: 60, ref: 'three to five coffee-table / art books' },
  { key: 'books_row', label: 'Row of books with bookend', category: 'decor', small: true, size: [0.35, 0.16, 0.24], opts: { palette: 'warm' }, choices: { palette: PALS, seed: SEEDS, bookend: [true, false] }, price: 110, ref: 'about ten paperbacks and hardcovers with a metal bookend' },
  { key: 'candle_set', label: 'Three pillar candles', category: 'decor', small: true, size: [0.22, 0.12, 0.18], opts: { tray: 'walnut' }, choices: { tray: ['walnut', 'brass', false], color: ['#f5eedc', '#e7b7a6', '#7a8c7e'] }, price: 15, ref: 'pillar candles on a small tray' },
  { key: 'basket', label: 'Seagrass basket', category: 'storage', size: [0.4, 0.4, 0.38], opts: { blanket: false }, choices: { blanket: [false, true], color: ['#c4a56e', '#e2d3b0', '#8a6a44'], blanketColor: ['#e7dfd0', '#7a8c7e', '#c8553d'] }, price: 25, ref: 'woven seagrass basket with handles (IKEA FLADIS-like)' },
  { key: 'storage_box', label: 'Fabric storage box', category: 'storage', small: true, size: [0.34, 0.34, 0.32], opts: { color: '#b7b2a6', lid: false }, choices: { color: ['#b7b2a6', '#e9e2d4', '#7a8c7e', '#2f3e46', '#e7b7a6'], lid: [false, true] }, price: 10, ref: 'fabric box for cube shelves (IKEA DRONA-like, 33x38x33)' },
  { key: 'tray_tea', label: 'Tea tray with pot and cups', category: 'decor', small: true, size: [0.34, 0.22, 0.14], opts: { color: '#f4f1ea' }, choices: { color: ['#f4f1ea', '#8fa58f', '#27496d', '#2b2b2d', '#e7b7a6'], finish: ['glossy', 'matte'], wood: ['oak', 'walnut', 'black'] }, price: 45, ref: 'ceramic teapot 0.8 l with two cups on a wooden tray' },
  { key: 'art_supplies', label: 'Art supplies', category: 'decor', small: true, size: [0.3, 0.2, 0.16], opts: {}, choices: { cup: ['#8fa58f', '#f4f1ea', '#e7b7a6', '#27496d'], cover: ['#2f3e46', '#c8553d', '#1c1c1e'] }, price: 40, ref: 'cup of coloured pencils and brushes, A5 sketchbook, gouache tubes' },
  { key: 'wall_clock', label: 'Wall clock', category: 'wall', mount: 'wall', size: [0.3, 0.04, 0.3], opts: { frame: 'black', face: 'white' }, choices: { frame: ['black', 'oak', 'brass', 'white'], face: ['white', 'black'] }, price: 30, ref: 'wall clock 30 cm' },
  { key: 'turntable', label: 'Record player', category: 'appliance', small: true, size: [0.42, 0.35, 0.12], opts: { wood: 'walnut', cover: true }, choices: { wood: ['walnut', 'oak', 'black', 'white'], cover: [true, false], label: ['#c8553d', '#27496d', '#e8c23a'] }, price: 250, ref: 'belt-drive turntable with dust cover (Audio-Technica AT-LP60 / Pro-Ject class)' },
  { key: 'speaker', label: 'Bookshelf speaker', category: 'appliance', small: true, size: [0.16, 0.18, 0.26], opts: { finish: 'walnut' }, choices: { finish: ['walnut', 'oak', 'black', 'white'] }, price: 120, ref: 'compact active bookshelf speaker (one of a pair)' },
  { key: 'laptop', label: 'Laptop', category: 'appliance', small: true, size: [0.32, 0.22, 0.02], opts: { open: false, color: 'silver' }, choices: { open: [false, true], color: ['silver', 'space', 'black'] }, price: 1200, ref: '14 inch laptop', note: 'open true: use the size 0.32 x 0.27 x 0.22' },
  { key: 'wall_hanging', label: 'Woven wall hanging', category: 'wall', mount: 'wall', size: [0.5, 0.03, 0.8], opts: { palette: 'warm' }, choices: { palette: PALS, seed: SEEDS, wood: ['oak', 'walnut'] }, price: 35, ref: 'hand-woven wall hanging on a wooden dowel, 50x80' },
  { key: 'fairy_lights', label: 'Fairy lights', category: 'lamp', mount: 'wall', size: [2.0, 0.03, 0.25], opts: {}, choices: { color: ['#ffcf87', '#fff1d6'] }, price: 12, ref: 'LED micro light chain, warm white, 2 m swag' },
  { key: 'wall_hooks', label: 'Coat hook rail, oak', category: 'wall', mount: 'wall', size: [0.6, 0.08, 0.12], opts: { hooks: 4, style: 'metal' }, choices: { hooks: [3, 4, 5, 6], style: ['metal', 'peg'], metal: ['black', 'brass'], wood: ['oak', 'walnut', 'white'] }, price: 20, ref: 'oak rail with four metal hooks' },
];
