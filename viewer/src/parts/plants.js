// Houseplants in pots: monstera, fiddle-leaf fig, snake plant, kentia palm, olive tree, rubber plant, pothos, hanging
// macrame planter, small pot plants (succulent, cactus, fern, pilea), kitchen herbs, Boston fern, zz plant.
// Contract: builder(ctx) -> THREE.Group, origin = footprint centre at the bottom, +x width, +z front, +y up, bounding box
// = ctx.size [w, d, h].  Options: opts.pot ('terracotta' | 'white' | 'grey' | 'black' | 'basket'), opts.seed (variation).
// How the box is met: the pot ("hard" parts) is built from the size and stays round and centred; the foliage ("soft"
// parts) is generated in natural proportions and then stretched piecewise about the pot axis so that it touches the box
// on every side (assemble()).  All leaves of one colour end up in ONE merged mesh.
import * as THREE from 'three';
import { canvasTex, rng, leaf, ceramic, lacquer, plastic, metal, wood, fabric } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// kit
const _memo = new Map();
const memo = (k, f) => { if (!_memo.has(k)) _memo.set(k, f()); return _memo.get(k); };
const UP = new THREE.Vector3(0, 1, 0);
const dirOf = yaw => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));       // yaw 0 = front (+z)
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mergeGeos(list) {
  const parts = list.map(q => (q.index ? q.toNonIndexed() : q));
  let n = 0; for (const q of parts) n += q.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const q of parts) {
    const a = q.attributes, c = a.position.count;
    pos.set(a.position.array.subarray(0, c * 3), o * 3);
    if (a.normal) nor.set(a.normal.array.subarray(0, c * 3), o * 3);
    if (a.uv) uv.set(a.uv.array.subarray(0, c * 2), o * 2);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

// geometries collected per material
class Bag {
  constructor() { this.map = new Map(); }
  add(geo, mat, M) { if (M) geo.applyMatrix4(M); let e = this.map.get(mat.uuid); if (!e) this.map.set(mat.uuid, e = { mat, geos: [] }); e.geos.push(geo); return geo; }
  all() { const a = []; for (const e of this.map.values()) a.push(...e.geos); return a; }
}

// hard parts as built; soft parts scaled piecewise about the axis (x, z), above o.y0 and below o.yLow, to touch the box
function assemble(name, size, hard, soft, o = {}) {
  const [w, d, h] = size, v = new THREE.Vector3(), sg = soft.all();
  if (sg.length) {
    const bb = new THREE.Box3(); for (const q of sg) { q.computeBoundingBox(); bb.union(q.boundingBox); }
    const fitXZ = (o.xz ?? 'fit') === 'fit', f = (target, cur) => (cur <= 1e-6 ? 1 : (fitXZ ? target / cur : Math.min(1, target / cur)));
    const sxp = f(w / 2, bb.max.x), sxn = f(w / 2, -bb.min.x), szp = f(d / 2, bb.max.z), szn = f(d / 2, -bb.min.z);
    const y0 = o.y0 ?? null, yl = o.yLow ?? null;
    const syU = y0 !== null && bb.max.y > y0 + 1e-6 ? (h - y0) / (bb.max.y - y0) : 1, syL = yl !== null && bb.min.y < yl - 1e-6 ? yl / (yl - bb.min.y) : 1;
    for (const q of sg) {
      const p = q.attributes.position, nrm = q.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i), sy = 1;
        const sx = x >= 0 ? sxp : sxn, sz = z >= 0 ? szp : szn;
        if (y0 !== null && y > y0) { sy = syU; y = y0 + (y - y0) * syU; } else if (yl !== null && y < yl) { sy = syL; y = yl - (yl - y) * syL; }
        if (o.floor !== undefined) y = Math.max(y, o.floor);
        p.setXYZ(i, x * sx, y, z * sz);
        if (nrm) { v.set(nrm.getX(i) / sx, nrm.getY(i) / sy, nrm.getZ(i) / sz).normalize(); nrm.setXYZ(i, v.x, v.y, v.z); }
      }
    }
  }
  const out = new THREE.Group(); out.name = name;
  for (const bag of [hard, soft]) for (const e of bag.map.values()) { const m = new THREE.Mesh(mergeGeos(e.geos), e.mat); m.castShadow = m.receiveShadow = true; out.add(m); }
  return out;
}

// placement matrix for a leaf: base at p, length axis (+y) along dir, bending side (+z) towards `toward` (default: down)
function aim(p, dir, roll = 0, s = 1, toward = null) {
  const y = dir.clone().normalize(), z = toward ? toward.clone() : V(0, -1, 0);
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 1e-6) { z.set(1, 0, 0).addScaledVector(y, -y.x); if (z.lengthSq() < 1e-6) z.set(0, 0, 1); }
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z), M = new THREE.Matrix4().makeBasis(x, y, z);
  if (roll) M.multiply(new THREE.Matrix4().makeRotationY(roll));
  if (s !== 1) M.scale(V(s, s, s));
  M.setPosition(p); return M;
}

// tapered tube along points (or a curve), smooth, open ends
function limb(pts, r0, r1, radial = 5, seg = 0) {
  const curve = pts instanceof THREE.Curve ? pts : (pts.length > 2 ? new THREE.CatmullRomCurve3(pts) : new THREE.LineCurve3(pts[0], pts[1]));
  const n = seg || Math.max(2, ((pts.length || 4) - 1) * 3), fr = curve.computeFrenetFrames(n, false);
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const c = curve.getPointAt(i / n), r = r0 + (r1 - r0) * i / n, N = fr.normals[i], B = fr.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), nx = N.x * ca + B.x * sa, ny = N.y * ca + B.y * sa, nz = N.z * ca + B.z * sa;
      pos.push(c.x + r * nx, c.y + r * ny, c.z + r * nz); nor.push(nx, ny, nz); uv.push(j / radial, i / n);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, dd = c + 1; idx.push(a, b, c, b, dd, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// arching stem: starts at p0 at angle a0 from the vertical towards `out`, ends at angle a1, length L
function arch(p0, out, L, a0, a1, n = 8, pw = 1.5) {
  const pts = [p0.clone()], p = p0.clone(), ds = L / n;
  for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * Math.pow((i + 0.5) / n, pw); p.addScaledVector(out, Math.sin(a) * ds); p.y += Math.cos(a) * ds; pts.push(p.clone()); }
  return pts;
}

// leaf surface: (x across, y along) -> bent along the length (towards +z), V-folded along the midrib, edges drooping
function curl(x, y, L, bend, fold, droop, hw) {
  const t = Math.max(0, y / L), th = bend * t, flat = y < 0 || Math.abs(bend) < 1e-4;
  const cy = flat ? y : L / bend * Math.sin(th), cz = flat ? 0 : L / bend * (1 - Math.cos(th));
  const lift = fold * Math.abs(x) - droop * x * x / (hw || 1);
  return [x, cy + Math.sin(th) * lift, cz - Math.cos(th) * lift];
}
const PROF = {
  oval: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.75),
  lance: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.9),
  strap: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.55),
  heart: t => (0.5 + 0.5 * Math.sin(Math.min(1, t / 0.26) * Math.PI / 2)) * (t < 0.26 ? 1 : Math.pow(1 - (t - 0.26) / 0.74, 0.72)),
  sword: t => Math.min(1, 0.6 + t * 1.3) * Math.pow(1 - Math.pow(t, 3.4), 0.8),
  fiddle: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.3)), 0.6) * (1 - 0.2 * Math.exp(-Math.pow((t - 0.34) / 0.12, 2))) * Math.min(1, 0.3 + t * 5),
};
// grid leaf: base at the origin, grows along +y, width along x, bends towards +z
function blade(len, wid, o = {}) {
  const nl = o.nl ?? 5, nw = o.nw ?? 2, prof = o.prof ?? PROF.oval, bend = o.bend ?? 0.5, fold = o.fold ?? 0.12, droop = o.droop ?? 0, wave = o.wave ?? 0, twist = o.twist ?? 0;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nl; i++) {
    const t = i / nl, hw = wid / 2 * prof(t), ct = Math.cos(twist * t), st = Math.sin(twist * t);
    for (let j = 0; j <= nw; j++) {
      const u = j / nw * 2 - 1, x = u * hw, q = curl(x * ct, t * len, len, bend, fold, droop, wid / 2);
      const wv = wave ? wave * hw * Math.sin(t * 11 + u * 1.7) * Math.abs(u) : 0, th = bend * t;
      pos.push(q[0], q[1] + Math.sin(th) * (wv + x * st), q[2] - Math.cos(th) * (wv + x * st)); uv.push(j / nw, t);
    }
  }
  for (let i = 0; i < nl; i++) for (let j = 0; j < nw; j++) { const a = i * (nw + 1) + j, b = a + 1, c = a + nw + 1, dd = c + 1; idx.push(a, b, c, b, dd, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// two-triangle leaf for small foliage (olive, fern pinnae, rosemary)
function tinyLeaf(len, wid, tip = 0.12) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -wid / 2, len * 0.42, 0, wid / 2, len * 0.42, 0, 0, len, len * tip], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 0, 0.42, 1, 0.42, 0.5, 1], 2)); g.setIndex([0, 2, 1, 1, 2, 3]); g.computeVertexNormals();
  return g;
}
// star-shaped leaf from a polar outline r(angle from the tip): centre fan + ring; pts = [[angle, radiusFactor], ...]
function polarLeaf(len, outline, C, o = {}) {
  const pos = [], uv = [], idx = [], n = outline.length, put = (x, y) => { const q = curl(x, y, len, o.bend ?? 0.4, o.fold ?? 0.05, o.droop ?? 0.2, len * 0.45); pos.push(q[0], q[1], q[2]); uv.push(x / len + 0.5, y / len); };
  put(0, C);
  for (const k of [o.inner ?? 0.45, 1]) for (const [a, r, deep] of outline) { const rr = deep && k < 1 ? outline.rOf(a) * k : r * k; put(Math.sin(a) * rr, C + Math.cos(a) * rr); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = 1 + i, b = 1 + j, c = 1 + n + i, dd = 1 + n + j; idx.push(0, a, b, a, c, b, b, c, dd); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// monstera leaf: heart shape with slits; origin at the sinus where the petiole joins, tip along +y
function monsteraLeaf(len, slits = 5, bend = 0.45) {
  const rOf = a0 => { const a = Math.abs(a0 > Math.PI ? a0 - 2 * Math.PI : a0); return len * (0.47 + 0.05 * Math.cos(2 * a) + 0.06 * Math.exp(-Math.pow(a / 0.3, 2)) - 0.25 * Math.exp(-Math.pow((Math.PI - a) / 0.33, 2))); };
  const cuts = [0.55, 0.97, 1.4, 1.83, 2.26].slice(0, slits), dl = 0.05, side = [];
  for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; if (cuts.some(c => Math.abs(c - a) < dl * 1.6)) continue; side.push([a, rOf(a)]); }
  for (const c of cuts) side.push([c - dl, rOf(c - dl)], [c, rOf(c) * 0.5, true], [c + dl, rOf(c + dl)]);
  side.sort((p, q) => p[0] - q[0]);
  const outline = [...side, ...side.slice(1, -1).reverse().map(([a, r, deep]) => [2 * Math.PI - a, r, deep])]; outline.rOf = rOf;
  return polarLeaf(len, outline, rOf(Math.PI), { bend, fold: 0.04, droop: 0.22, inner: 0.42 });
}
// round coin leaf (pilea), petiole joins a third of the way in
function roundLeaf(r) {
  const outline = []; for (let i = 0; i < 14; i++) outline.push([i / 14 * Math.PI * 2, r]); outline.rOf = () => r;
  return polarLeaf(r * 2, outline, r * 0.55, { bend: 0.15, fold: -0.12, droop: 0, inner: 0.5 });
}

// materials ------------------------------------------------------------------------------------------------------------
const gloss = c => memo('gloss:' + c, () => { const m = leaf(c).clone(); m.roughness = 0.36; return m; });
const soilM = () => lacquer(0x3a2d24, { rough: 1 });
const barkM = c => lacquer(c, { rough: 0.95 });
function potMat(kind) {
  if (kind === 'white') return ceramic(0xf7f6f2);
  if (kind === 'grey') return lacquer(0x8f9296, { rough: 0.75 });
  if (kind === 'black') return lacquer(0x222325, { rough: 0.5 });
  if (kind === 'basket') return memo('pot:basket', () => {
    const draw = grey => (g, w, h) => {
      const r = rng(31); g.fillStyle = grey ? '#404040' : '#8f7146'; g.fillRect(0, 0, w, h);
      const rows = 8, rh = h / rows, cw = w / 8;
      for (let j = 0; j < rows; j++) for (let i = -1; i < 9; i++) {
        const x = i * cw + (j % 2) * cw / 2, y = j * rh, k = 0.85 + r() * 0.3, gr = g.createLinearGradient(0, y, 0, y + rh);
        const c = (f) => grey ? `rgb(${Math.round(200 * f)},${Math.round(200 * f)},${Math.round(200 * f)})` : `rgb(${Math.round(206 * f * k)},${Math.round(170 * f * k)},${Math.round(112 * f * k)})`;
        gr.addColorStop(0, c(0.62)); gr.addColorStop(0.45, c(1)); gr.addColorStop(1, c(0.6)); g.fillStyle = gr;
        g.beginPath(); g.ellipse(x + cw / 2, y + rh / 2, cw * 0.56, rh * 0.46, 0, 0, 7); g.fill();
      }
    };
    const map = canvasTex(256, 128, draw(false), [5, 2]), bump = canvasTex(256, 128, draw(true), [5, 2]); bump.colorSpace = THREE.NoColorSpace;
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, bumpMap: bump, bumpScale: 1.5, roughness: 0.95 });
  });
  return lacquer(0xb8643f, { rough: 0.88 });       // terracotta
}
// pot of outer radius r and height h standing at (x, y, z); returns soil level and rim data
function pot(bag, kind, r, h, o = {}) {
  const x = o.x ?? 0, y = o.y ?? 0, z = o.z ?? 0, seg = o.seg ?? (r > 0.07 ? 28 : 18), t = Math.max(0.0035, r * 0.07), ys = h - Math.max(0.01, h * 0.09);
  let P, ri = r - t;
  if (kind === 'basket') { P = [[0, 0]]; for (let i = 0; i <= 7; i++) { const f = i / 7; P.push([r * (0.84 + 0.16 * Math.sin(Math.PI * (0.1 + 0.82 * f))), h * f]); } ri = P[P.length - 1][0] - t * 1.4; P.push([ri, h], [ri, ys]); }
  else if (kind === 'terracotta' || !['white', 'grey', 'black'].includes(kind)) P = [[0, 0], [r * 0.66, 0], [r * 0.91, h * 0.80], [r, h * 0.80], [r, h - 0.002], [r - 0.002, h], [ri, h], [ri - 0.002, ys]];
  else if (kind === 'grey') { ri = r - t * 1.5; P = [[0, 0], [r * 0.74, 0], [r * 0.76, 0.004], [r, h], [ri, h], [ri - 0.002, ys]]; }
  else P = [[0, 0], [r * 0.80, 0], [r * 0.84, h * 0.03], [r * 0.995, h * 0.9], [r, h - 0.003], [r - 0.003, h], [ri, h], [ri - 0.002, ys]];
  const g = new THREE.LatheGeometry(P.map(p => new THREE.Vector2(Math.max(p[0], 1e-5), p[1])), seg); g.translate(x, y, z); bag.add(g, potMat(kind));
  const s = new THREE.CircleGeometry(ri - 0.001, seg); s.rotateX(-Math.PI / 2); s.translate(x, y + ys, z); bag.add(s, o.soil ?? soilM());
  return { soil: y + ys, top: y + h, r, ri: ri - 0.002, x, z };
}
const rnd = seed => { const R = rng(seed); const rr = (a, b) => a + (b - a) * R(); return { R, rr, pick: a => a[Math.floor(R() * a.length) % a.length] }; };

// ---------------------------------------------------------------------------------------------------------------------
// MONSTERA: split heart leaves on long arching petioles
function plant_monstera(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr } = rnd(o.seed ?? 3), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2;
  const P = pot(hard, o.pot ?? 'white', rad * 0.36, h * 0.25);
  const greens = [leaf(0x357a40), leaf(0x418a47), leaf(0x2d6a39)], stemM = leaf(0x4d7f45), fh = h - P.soil, n = 12;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), out = dirOf(i * 2.399 + rr(-0.3, 0.3)), lean = 0.12 + 1.0 * Math.pow(f, 0.9) + rr(-0.08, 0.08);
    const bl = rad * 0.66 * rr(0.78, 1.05) * (i < 2 ? 0.7 : 1), e = rr(0.3, 0.8);
    const L = Math.max(fh * 0.22, Math.min(fh * rr(0.62, 0.8), (rad * rr(0.82, 1.0) - bl * 0.8 * Math.cos(e)) / Math.max(0.15, Math.sin(lean))));
    const b0 = V(out.x * P.ri * 0.3 * R(), P.soil - 0.01, out.z * P.ri * 0.3 * R());
    const tip = b0.clone().addScaledVector(out, Math.sin(lean) * L).addScaledVector(UP, Math.cos(lean) * L);
    const mid = b0.clone().addScaledVector(UP, L * 0.55).addScaledVector(out, Math.sin(lean) * L * 0.22);
    soft.add(limb([b0, mid, tip], rad * 0.02, rad * 0.011, 5, 6), stemM);
    const dir = out.clone().multiplyScalar(Math.cos(e)).addScaledVector(UP, -Math.sin(e));
    soft.add(monsteraLeaf(bl, i < 2 ? 0 : (R() < 0.8 ? 5 : 3), rr(0.3, 0.6)), greens[i % 3], aim(tip, dir, rr(-0.25, 0.25)));
  }
  return assemble('plant_monstera', ctx.size, hard, soft, { y0: P.top });
}

// FIDDLE-LEAF FIG: bare trunk, crown of big violin-shaped leaves
function plant_fiddle(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr, pick } = rnd(o.seed ?? 5), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.3;
  const P = pot(hard, o.pot ?? 'basket', rad * 0.5, h * 0.17);
  const greens = [gloss(0x3a7a3e), gloss(0x46883f), gloss(0x2f6a36)], bark = barkM(0x6f5d4b);
  const y0 = P.soil - 0.01, yc = h * 0.50, tr = [V(0, y0, 0), V(0.012 * k, h * 0.3, -0.008 * k), V(-0.006 * k, yc, 0.006 * k), V(0.01 * k, h * 0.74, 0), V(0, h * 0.93, 0.004 * k)];
  const trunk = new THREE.CatmullRomCurve3(tr); hard.add(limb(trunk, 0.019 * k, 0.007 * k, 7, 14), bark);
  const stems = [{ cv: trunk, s0: 0.44, s1: 1 }];
  for (const [yaw, sAt] of [[0.6 + rr(-0.3, 0.3), 0.52], [2.7 + rr(-0.3, 0.3), 0.6], [4.7 + rr(-0.3, 0.3), 0.68]]) {
    const p0 = trunk.getPointAt(sAt), out = dirOf(yaw), L = h * 0.24;
    const cv = new THREE.CatmullRomCurve3([p0, p0.clone().addScaledVector(out, L * 0.42).addScaledVector(UP, L * 0.45), p0.clone().addScaledVector(out, L * 0.55).addScaledVector(UP, L * 1.05)]);
    soft.add(limb(cv, 0.011 * k, 0.005 * k, 5, 6), bark); stems.push({ cv, s0: 0.25, s1: 1 });
  }
  let li = 0;
  for (const st of stems) {
    const len = st.cv.getLength() * (st.s1 - st.s0), n = Math.max(4, Math.round(len / (0.04 * k)));
    for (let i = 0; i <= n; i++, li++) {
      const f = i / n, s = st.s0 + (st.s1 - st.s0) * f, p = st.cv.getPointAt(s), out = dirOf(li * 2.399 + rr(-0.25, 0.25)), el = 0.05 + 1.1 * f + rr(-0.2, 0.2);   // elevation above horizontal
      const dir = out.clone().multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el)), ll = rad * rr(0.8, 1.05) * (0.78 + 0.22 * Math.sin(Math.PI * f));
      soft.add(blade(ll, ll * 0.68, { prof: PROF.fiddle, nl: 6, nw: 2, bend: rr(0.5, 1.0) * (1 - 0.5 * f), fold: 0.1, wave: 0.07 }), pick(greens), aim(p.addScaledVector(out, 0.012 * k), dir, rr(-0.2, 0.2)));
    }
  }
  return assemble('plant_fiddle', ctx.size, hard, soft, { y0: h * 0.42 });
}

// SNAKE PLANT: upright banded sword leaves with yellow margins
function plant_snake(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr } = rnd(o.seed ?? 7), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2;
  const P = pot(hard, o.pot ?? 'grey', rad * 0.66, h * 0.24);
  const m = memo('snake', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, side: THREE.DoubleSide, map: canvasTex(64, 256, (g, W, H) => {
    const r = rng(9); g.fillStyle = '#2d5637'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 5 + r() * 9) { g.fillStyle = `rgba(${120 + r() * 40},${160 + r() * 30},${125 + r() * 30},${0.35 + r() * 0.4})`; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x * 0.3 + y) * 2.5 + (r() - 0.5) * 3); g.lineTo(W, y + 3 + r() * 4); g.lineTo(0, y + 3 + r() * 4); g.fill(); }
    g.fillStyle = '#cfc85e'; g.fillRect(0, 0, 7, H); g.fillRect(W - 7, 0, 7, H);
  }) }));
  const fh = h - P.soil, n = 13;
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + 0.5) / n), yaw = i * 2.399 + rr(-0.4, 0.4), out = dirOf(yaw), r0 = P.ri * 0.72 * q, lean = 0.03 + 0.24 * q + rr(-0.03, 0.05);
    const len = fh * (1.02 - 0.45 * q) * rr(0.85, 1.0), wid = rad * rr(0.38, 0.52), dir = out.clone().multiplyScalar(Math.sin(lean)).addScaledVector(UP, Math.cos(lean));
    soft.add(blade(len, wid, { prof: PROF.sword, nl: 6, nw: 2, bend: rr(-0.08, 0.22), fold: 0.28, twist: rr(-0.7, 0.7) }), m, aim(V(out.x * r0, P.soil - 0.01, out.z * r0), dir, rr(-0.9, 0.9), 1, out));
  }
  return assemble('plant_snake', ctx.size, hard, soft, { y0: P.top });
}

// KENTIA / ARECA PALM: slender stems, arching fronds with long drooping leaflets
function plant_palm(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr } = rnd(o.seed ?? 11), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2;
  const P = pot(hard, o.pot ?? 'basket', rad * 0.38, h * 0.18);
  const greens = [leaf(0x3f7d3c), leaf(0x4a8a42), leaf(0x356f36)], stemM = leaf(0x5d8a4a), fh = h - P.soil, n = 10;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), out = dirOf(i * 2.399 + rr(-0.3, 0.3)), side = new THREE.Vector3().crossVectors(UP, out);
    const L = fh * (1.12 - 0.3 * f) * rr(0.9, 1.05), a0 = 0.06 + 0.36 * f + rr(0, 0.08), a1 = 1.35 + 0.7 * f + rr(-0.15, 0.2);
    const cv = new THREE.CatmullRomCurve3(arch(V(out.x * P.ri * 0.35 * R(), P.soil - 0.01, out.z * P.ri * 0.35 * R()), out, L, a0, a1, 10, 1.9));
    soft.add(limb(cv, rad * 0.02, rad * 0.005, 5, 12), stemM);
    const np = 14, m = greens[i % 3];
    for (let j = 0; j < np; j++) {
      const q = (j + 0.5) / np, s = 0.42 + 0.58 * q, p = cv.getPointAt(s), T = cv.getTangentAt(s), ll = rad * 0.8 * (0.45 + 0.55 * Math.sin(Math.PI * Math.pow(q, 0.75))) * rr(0.9, 1.08), beta = 0.85 - 0.3 * q;
      for (const sg of [-1, 1]) {
        const dir = T.clone().multiplyScalar(Math.cos(beta)).addScaledVector(side, sg * Math.sin(beta)).addScaledVector(UP, 0.18);
        soft.add(blade(ll, rad * 0.072, { prof: PROF.strap, nl: 4, nw: 1, bend: rr(1.0, 1.6), fold: 0 }), m, aim(p, dir, sg * 0.35));
      }
    }
    soft.add(blade(rad * 0.3, rad * 0.05, { prof: PROF.strap, nl: 3, nw: 1, bend: 0.8, fold: 0 }), m, aim(cv.getPointAt(1), cv.getTangentAt(1)));
  }
  return assemble('plant_palm', ctx.size, hard, soft, { y0: P.top });
}

// OLIVE TREE: thin grey trunk, airy crown of small silvery leaves
function plant_olive(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr, pick } = rnd(o.seed ?? 13), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.3;
  const P = pot(hard, o.pot ?? 'terracotta', rad * 0.5, h * 0.18);
  const greens = [leaf(0x6e8563), leaf(0x8b9c7d), leaf(0x5a7352)], bark = barkM(0x857a6c);
  const yc = h * 0.5, top = V(0.005 * k, yc, 0);
  hard.add(limb([V(0, P.soil - 0.01, 0), V(0.014 * k, h * 0.3, 0.008 * k), V(-0.008 * k, h * 0.42, -0.004 * k), top], 0.02 * k, 0.012 * k, 7, 10), bark);
  const leafy = (cv, len, from) => {
    const n = Math.max(3, Math.round(len * (1 - from) / (0.014 * k)));
    for (let i = 0; i < n; i++) {
      const s = from + (1 - from) * (i + 0.5) / n, p = cv.getPointAt(s), T = cv.getTangentAt(s), ref = Math.abs(T.y) > 0.9 ? V(1, 0, 0) : UP;
      const a = new THREE.Vector3().crossVectors(T, ref).normalize(), b = new THREE.Vector3().crossVectors(T, a), ph = i * 1.57 + rr(-0.4, 0.4);
      for (const sg of [-1, 1]) {
        const perp = a.clone().multiplyScalar(Math.cos(ph) * sg).addScaledVector(b, Math.sin(ph) * sg), dir = T.clone().multiplyScalar(0.62).addScaledVector(perp, 0.78);
        soft.add(tinyLeaf(0.064 * k * rr(0.8, 1.1), 0.017 * k), pick(greens), aim(p, dir, rr(-0.6, 0.6)));
      }
    }
    soft.add(tinyLeaf(0.055 * k, 0.014 * k), pick(greens), aim(cv.getPointAt(1), cv.getTangentAt(1)));
  };
  const nb = 7, ch = h - yc;
  for (let i = 0; i < nb; i++) {
    const lead = i === nb - 1, out = dirOf(i * 1.05 + rr(-0.25, 0.25)), el = lead ? 0.08 : rr(0.5, 1.0), L = ch * (lead ? 0.92 : rr(0.62, 0.8));
    const dir = out.clone().multiplyScalar(Math.sin(el)).addScaledVector(UP, Math.cos(el));
    const p1 = top.clone().addScaledVector(dir, L * 0.5).addScaledVector(out, L * 0.06), p2 = top.clone().addScaledVector(dir, L).addScaledVector(UP, L * 0.16);
    const cv = new THREE.CatmullRomCurve3([top.clone(), p1, p2]);
    soft.add(limb(cv, 0.009 * k, 0.003 * k, 4, 6), bark); leafy(cv, L, 0.22);
    for (const [t, sgn] of [[0.3, 1], [0.48, -1], [0.66, 1], [0.84, -1]]) {
      const q0 = cv.getPointAt(t), T = cv.getTangentAt(t), sd = new THREE.Vector3().crossVectors(T, UP).normalize().multiplyScalar(sgn), tl = L * rr(0.4, 0.58) * (1.15 - t * 0.5);
      const td = T.clone().multiplyScalar(0.55).addScaledVector(sd, 0.7).addScaledVector(UP, rr(0.15, 0.5)).normalize();
      const tc = new THREE.CatmullRomCurve3([q0, q0.clone().addScaledVector(td, tl * 0.5).addScaledVector(UP, tl * 0.04), q0.clone().addScaledVector(td, tl).addScaledVector(UP, tl * 0.14)]);
      soft.add(limb(tc, 0.0045 * k, 0.002 * k, 3, 3), bark); leafy(tc, tl, 0.12);
    }
  }
  return assemble('plant_olive', ctx.size, hard, soft, { y0: yc });
}

// RUBBER PLANT: upright stems with big glossy dark leaves and a red sheath at the tip
function plant_rubber(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr, pick } = rnd(o.seed ?? 17), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.25;
  const P = pot(hard, o.pot ?? 'white', rad * 0.52, h * 0.2);
  const greens = [gloss(0x27522f), gloss(0x2f5e35), gloss(0x204727)], stemM = barkM(0x5b6644), red = gloss(0x8e3b3f), fh = h - P.soil;
  let li = 0;
  for (const [yaw, hf, off] of [[0.3, 1.0, 0.05], [2.5, 0.8, 0.4], [4.4, 0.6, 0.45]]) {
    const out = dirOf(yaw + rr(-0.3, 0.3)), L = fh * hf, cv = new THREE.CatmullRomCurve3(arch(V(out.x * P.ri * off, P.soil - 0.01, out.z * P.ri * off), out, L, 0.02 + off * 0.12, 0.03 + off * 0.2, 6, 1));
    soft.add(limb(cv, 0.011 * k, 0.005 * k, 5, 8), stemM);
    const n = Math.max(4, Math.round(L * 0.78 / (0.05 * k)));
    for (let i = 0; i < n; i++, li++) {
      const f = (i + 0.5) / n, s = 0.22 + 0.76 * f, p = cv.getPointAt(s), lo = dirOf(li * 2.399 + rr(-0.3, 0.3)), el = -0.2 + 1.1 * Math.pow(f, 1.4) + rr(-0.12, 0.12);
      const dir = lo.clone().multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el)), ll = rad * rr(0.78, 1.0) * (0.8 + 0.2 * Math.sin(Math.PI * f));
      soft.add(blade(ll, ll * 0.56, { prof: PROF.oval, nl: 5, nw: 2, bend: rr(0.3, 0.65), fold: 0.14 }), pick(greens), aim(p.addScaledVector(lo, 0.02 * k), dir, rr(-0.15, 0.15)));
    }
    const tp = cv.getPointAt(1), tt = cv.getTangentAt(1);
    soft.add(limb([tp.clone().addScaledVector(tt, -0.01), tp.clone().addScaledVector(tt, 0.05 * k)], 0.0045 * k, 0.0005, 5, 2), red);
  }
  return assemble('plant_rubber', ctx.size, hard, soft, { y0: P.top });
}

// vine with heart leaves along a path (pothos, hanging planter)
function vine(soft, pts, mats, stemM, o, rd) {
  const cv = new THREE.CatmullRomCurve3(pts), L = cv.getLength(), n = Math.max(2, Math.round(L / o.step));
  soft.add(limb(cv, o.r ?? 0.002, (o.r ?? 0.002) * 0.6, 3, Math.max(4, pts.length * 2)), stemM);
  for (let i = 0; i < n; i++) {
    const s = (o.from ?? 0.08) + (1 - (o.from ?? 0.08)) * (i + 0.6) / n, p = cv.getPointAt(Math.min(1, s)), T = cv.getTangentAt(Math.min(1, s));
    const ref = Math.abs(T.y) > 0.92 ? o.out : UP, sd = new THREE.Vector3().crossVectors(T, ref).normalize().multiplyScalar(i % 2 ? 1 : -1);
    const dir = sd.multiplyScalar(0.8).addScaledVector(o.out, 0.45).addScaledVector(T, 0.35).addScaledVector(UP, rd.rr(-0.15, 0.25)), ll = o.leaf * rd.rr(0.8, 1.1) * (1 - 0.3 * s);
    soft.add(blade(ll, ll * 0.8, { prof: PROF.heart, nl: 4, nw: 2, bend: rd.rr(0.3, 0.7), fold: 0.16 }), rd.pick(mats), aim(p, dir, rd.rr(-0.3, 0.3)));
  }
}
// mound of heart leaves on thin petioles rising from the soil
function mound(soft, P, n, hgt, leafLen, mats, stemM, rd, prof = PROF.heart, wr = 0.8, lo = 0.4, spread = 0.4, hang = 0) {
  for (let i = 0; i < n; i++) {
    const out = dirOf(i * 2.399 + rd.rr(-0.4, 0.4)), lean = rd.rr(0.08, 1.25), L = hgt * rd.rr(lo, 1.0) * (1 - spread * lean / 1.25);
    const b0 = V(P.x + out.x * P.ri * 0.5 * rd.R(), P.soil - 0.005, P.z + out.z * P.ri * 0.5 * rd.R());
    const tip = b0.clone().addScaledVector(out, Math.sin(lean) * L).addScaledVector(UP, Math.cos(lean) * L), mid = b0.clone().addScaledVector(UP, L * 0.55).addScaledVector(out, Math.sin(lean) * L * 0.3);
    if (stemM) soft.add(limb([b0, mid, tip], 0.0016, 0.0011, 3, 3), stemM);
    const e = rd.rr(-0.1, 0.8) + hang, dir = out.clone().multiplyScalar(Math.cos(e)).addScaledVector(UP, -Math.sin(e)), ll = leafLen * rd.rr(0.8, 1.15);
    soft.add(blade(ll, ll * wr, { prof, nl: 4, nw: 2, bend: rd.rr(0.3, 0.6), fold: 0.16 }), rd.pick(mats), aim(tip, dir, rd.rr(-0.3, 0.3)));
  }
}

// POTHOS: bushy pot with vines spilling over the rim and trailing sideways on the surface it stands on
function plant_pothos(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, rd = rnd(o.seed ?? 19), { rr } = rd, hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.15;
  const P = pot(hard, o.pot ?? 'white', rad * 0.56, h * 0.30);
  const greens = [leaf(0x4c8a3a), leaf(0x5e9c45), leaf(0x4c8a3a), leaf(0x86b851)], stemM = leaf(0x6a9a4a);
  const fh = h - P.soil;
  mound(soft, P, 18, fh * 0.45, 0.085 * k, greens, stemM, rd, PROF.heart, 0.88, 0.25, 0.3, 0.12);
  for (let i = 0; i < 9; i++) {   // arching shoots: up out of the pot, over, and down beside it (a wide dome, not a column)
    const out = dirOf(i * 2.399 + rr(-0.3, 0.3)), hf = i === 0 ? 1 : (i === 1 ? 0.8 : rr(0.34, 0.7)), H = fh * hf, R = rad * (1.22 - 0.62 * hf) * rr(0.9, 1.1), b0 = rr(0, 0.4) * P.ri, dn = rr(0.05, 0.7);
    const at = (q, y) => V(out.x * (b0 + q * R), P.soil + y * H, out.z * (b0 + q * R));
    vine(soft, [at(0, -0.02), at(0.14, 0.55), at(0.42, 0.95), at(0.76, 0.84), at(0.98, 0.38), V(out.x * (b0 + 1.03 * R), P.soil - dn * (P.soil - 0.03 * k), out.z * (b0 + 1.03 * R))], greens, stemM, { step: 0.04 * k, leaf: 0.09 * k, out, from: 0.25 }, rd);
  }
  for (let i = 0; i < 7; i++) {
    const out = dirOf(i * 0.9 + rr(-0.25, 0.25)), sd = new THREE.Vector3().crossVectors(UP, out), ext = rr(0.05, 0.13) * k, wg = rr(-0.03, 0.03) * k, r = P.r;
    const at = (rr2, y, s = 0) => V(out.x * rr2 + sd.x * s, y, out.z * rr2 + sd.z * s);
    vine(soft, [at(r * 0.5, P.soil), at(r * 1.0, P.top + 0.018 * k), at(r + 0.03 * k, P.top - 0.025 * k), at(r + 0.045 * k, P.top * 0.4, wg * 0.4), at(r + 0.065 * k, 0.022 * k, wg), at(r + 0.065 * k + ext, 0.016 * k, -wg)],
      greens, stemM, { step: 0.034 * k, leaf: 0.075 * k, out, from: 0.2 }, rd);
  }
  return assemble('plant_pothos', ctx.size, hard, soft, { y0: P.top, floor: 0.003 });
}

// HANGING PLANTER: ceiling hook, macrame cords, bowl with a trailing plant; the top of the box is the ceiling
function plant_hanging(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, rd = rnd(o.seed ?? 23), { rr } = rd, hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.175;
  const pr = rad * 0.52, ph = pr * 1.3, yb = h * 0.44, P = pot(hard, o.pot ?? 'white', pr, ph, { y: yb });
  const rope = fabric(0xe7dcc5, { weave: 'knit', scale: 2 }), steel = metal('steel');
  // ceiling plate, hook, wooden ring, wrapped gathering knot
  let g = new THREE.CylinderGeometry(0.028 * k, 0.03 * k, 0.008, 20); g.translate(0, h - 0.004, 0); hard.add(g, plastic(0xf4f3ef));
  hard.add(limb([V(0, h - 0.008, 0), V(0.01 * k, h - 0.03, 0), V(0, h - 0.047, 0), V(-0.008 * k, h - 0.036, 0)], 0.0025, 0.0025, 5, 8), steel);
  g = new THREE.TorusGeometry(0.02 * k, 0.0045 * k, 6, 16); g.rotateY(Math.PI / 2); g.translate(0, h - 0.047 - 0.0155 * k, 0); hard.add(g, wood('beech'));
  const yk = h - 0.047 - 0.036 * k - 0.03;
  g = new THREE.CylinderGeometry(0.0085 * k, 0.0085 * k, 0.05, 10); g.translate(0, yk, 0); hard.add(g, rope);
  // four cords to the rim with macrame knots, on down the bowl to a knot and a tassel underneath
  const yr = P.top - 0.012, kb = V(0, yb - 0.028, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, cx = Math.cos(a), cz = Math.sin(a), topP = V(cx * 0.004, yk - 0.022, cz * 0.004), rim = V(cx * pr * 1.03, yr, cz * pr * 1.03);
    hard.add(limb([topP, rim], 0.003 * k, 0.003 * k, 5, 1), rope);
    for (const f of [0.38, 0.72]) { const q = topP.clone().lerp(rim, f); g = new THREE.CylinderGeometry(0.0065 * k, 0.0065 * k, 0.028, 7); g.translate(q.x, q.y, q.z); hard.add(g, rope); }
    hard.add(limb([rim, V(cx * pr * 0.97, yb + ph * 0.45, cz * pr * 0.97), V(cx * pr * 0.80, yb + 0.004, cz * pr * 0.80), kb], 0.003 * k, 0.003 * k, 5, 9), rope);
  }
  g = new THREE.SphereGeometry(0.013 * k, 10, 8); g.translate(kb.x, kb.y, kb.z); hard.add(g, rope);
  const tl = Math.min(0.15, yb * 0.32); g = new THREE.CylinderGeometry(0.008 * k, 0.021 * k, tl, 10, 1, true); g.translate(0, kb.y - 0.008 - tl / 2, 0); hard.add(g, rope);
  // plant: leafy mound and long hanging vines
  const greens = [leaf(0x4c8a3a), leaf(0x5e9c45), leaf(0x3f7a36), leaf(0x86b851)], stemM = leaf(0x6a9a4a);
  mound(soft, P, 14, pr * 1.5, 0.055 * k, greens, stemM, rd);
  for (let i = 0; i < 9; i++) {
    const out = dirOf(i * 0.7 + rr(-0.2, 0.2)), sd = new THREE.Vector3().crossVectors(UP, out), yEnd = yb * (1 - rr(0.25, 1.0) * (i % 3 === 0 ? 1 : 0.75));
    const at = (r, y, s = 0) => V(out.x * r + sd.x * s, y, out.z * r + sd.z * s), sw = rr(-0.02, 0.02) * k, pts = [at(pr * 0.5, P.soil), at(pr * 1.02, P.top + 0.015 * k), at(pr + 0.03 * k, P.top - 0.03 * k), at(pr + 0.04 * k, yb + ph * 0.3, sw)];
    const nseg = Math.max(2, Math.round((yb - yEnd) / 0.12)); for (let j = 1; j <= nseg; j++) pts.push(at(pr + (0.04 - 0.012 * j / nseg) * k, yb + ph * 0.3 - (yb + ph * 0.3 - yEnd) * j / nseg, sw * Math.cos(j * 1.7)));
    vine(soft, pts, greens, stemM, { step: 0.042 * k, leaf: 0.05 * k, out, from: 0.1 }, rd);
  }
  return assemble('plant_hanging', ctx.size, hard, soft, { yLow: yb });
}

// frond with rows of small pinnae (ferns)
function frond(soft, m, stemM, rd, p0, out, L, a0, a1, o = {}) {
  const cv = new THREE.CatmullRomCurve3(arch(p0, out, L, a0, a1, 7, 1.3)), side = new THREE.Vector3().crossVectors(UP, out), n = o.pairs ?? 14, from = 0.14;
  if (stemM) soft.add(limb(cv, o.r ?? 0.0016, 0.0005, 3, 4), stemM);
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) / n, s = from + (1 - from) * q, p = cv.getPointAt(s), T = cv.getTangentAt(s), len = (o.wmax ?? 0.04) * (0.12 + Math.pow(Math.sin(Math.PI * Math.pow(q, 0.62)), 0.7)), wid = L * (1 - from) / n * 1.05;
    const Nf = new THREE.Vector3().crossVectors(side, T);
    for (const sg of [-1, 1]) soft.add(tinyLeaf(len, wid, 0.25), m, aim(p, side.clone().multiplyScalar(sg).addScaledVector(T, 0.3), 0, 1, Nf));
  }
}

// BOSTON FERN: dense fountain of arching fronds
function plant_fern(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, rd = rnd(o.seed ?? 29), { R, rr } = rd, hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2;
  const P = pot(hard, o.pot ?? 'terracotta', rad * 0.46, h * 0.36);
  const greens = [leaf(0x4f9a3f), leaf(0x5dab49), leaf(0x438735)], stemM = leaf(0x5b8f3f), n = 36;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, out = dirOf(i * 2.399 + rr(-0.3, 0.3)), a0 = 0.08 + 0.85 * f + rr(-0.05, 0.1), a1 = a0 + rr(0.9, 1.6), L = rad * (1.0 + 0.5 * f) * rr(0.85, 1.1);
    frond(soft, greens[i % 3], stemM, rd, V(out.x * P.ri * 0.45 * R(), P.soil - 0.005, out.z * P.ri * 0.45 * R()), out, L, a0, a1, { pairs: 15, wmax: rad * 0.17 });
  }
  return assemble('plant_fern', ctx.size, hard, soft, { y0: P.top, floor: 0.004 });
}

// ZZ PLANT: thick arching stems with pairs of glossy leaflets
function plant_zz(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, { R, rr } = rnd(o.seed ?? 31), hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.2;
  const P = pot(hard, o.pot ?? 'black', rad * 0.54, h * 0.24);
  const greens = [gloss(0x2f6a30), gloss(0x3a7a36), gloss(0x285a2a)], stemM = leaf(0x4f7a3c), fh = h - P.soil, n = 11;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), out = dirOf(i * 2.399 + rr(-0.3, 0.3)), side = new THREE.Vector3().crossVectors(UP, out), a0 = 0.02 + 0.16 * f, a1 = a0 + 0.1 + 0.3 * f + rr(0, 0.1), L = fh * (1.05 - 0.4 * f) * rr(0.9, 1.05);
    const cv = new THREE.CatmullRomCurve3(arch(V(out.x * P.ri * 0.45 * R(), P.soil - 0.01, out.z * P.ri * 0.45 * R()), out, L, a0, a1, 6, 1.4));
    soft.add(limb(cv, 0.008 * k, 0.003 * k, 5, 6), stemM);
    const np = Math.max(4, Math.round(L * 0.78 / (0.036 * k))), m = greens[i % 3];
    for (let j = 0; j < np; j++) {
      const q = (j + 0.5) / np, s = 0.22 + 0.76 * q, p = cv.getPointAt(s), T = cv.getTangentAt(s), ll = 0.062 * k * (0.75 + 0.25 * Math.sin(Math.PI * q)) * rr(0.9, 1.1);
      for (const sg of [-1, 1]) soft.add(blade(ll, ll * 0.46, { prof: PROF.oval, nl: 3, nw: 2, bend: rr(0.15, 0.4), fold: 0.16 }), m, aim(p, T.clone().multiplyScalar(0.62).addScaledVector(side, sg * 0.78).addScaledVector(out, -0.12), sg * 0.2, 1, out.clone().multiplyScalar(-1).addScaledVector(UP, -0.3)));
    }
    soft.add(blade(0.055 * k, 0.026 * k, { prof: PROF.oval, nl: 3, nw: 2, bend: 0.2, fold: 0.16 }), m, aim(cv.getPointAt(1), cv.getTangentAt(1), 0, 1, out.clone().negate()));
  }
  return assemble('plant_zz', ctx.size, hard, soft, { y0: P.top });
}

// ribbed cactus body: base at the origin, rounded top at height hgt
function cactusBody(r, hgt, ribs, ball = false) {
  const nr = ribs * 2, ny = 7, pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) {
    const t = 1 - Math.pow(1 - j / ny, 1.7), y = hgt * t;
    const pr = ball ? Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * t) * 0.999), 0.7) : (y > hgt - r ? Math.sqrt(Math.max(0, 1 - Math.pow((y - (hgt - r)) / r, 2))) : 1) * (0.86 + 0.14 * Math.min(1, t * 4));
    for (let i = 0; i <= nr; i++) { const a = i / nr * Math.PI * 2, q = r * pr * (i % 2 ? 0.84 : 1); pos.push(Math.cos(a) * q, y, Math.sin(a) * q); uv.push(i / nr, t); }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nr; i++) { const a = j * (nr + 1) + i, b = a + 1, c = a + nr + 1, dd = c + 1; idx.push(a, c, b, b, c, dd); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// SMALL POT PLANTS: succulent (aloe-like rosette), cactus bowl, small fern, pilea
function plant_small(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, kind = o.kind ?? 'succulent', rd = rnd(o.seed ?? 37), { R, rr, pick } = rd, hard = new Bag(), soft = new Bag(), rad = Math.min(w, d) / 2, k = rad / 0.075;
  if (kind === 'cactus') {
    const P = pot(hard, o.pot ?? 'terracotta', rad, h * 0.36, { soil: lacquer(0xcdbfa6, { rough: 1 }) });
    const g1 = leaf(0x4f7d4a), g2 = leaf(0x5d8c55), put = (geo, m, x, z) => { geo.translate(x, P.soil - 0.004, z); hard.add(geo, m); };
    put(cactusBody(rad * 0.27, h - P.soil + 0.004, 7), g1, -rad * 0.26, -rad * 0.12);
    put(cactusBody(rad * 0.36, rad * 0.62, 9, true), g2, rad * 0.34, rad * 0.05);
    put(cactusBody(rad * 0.17, rad * 0.5, 6), g1, -rad * 0.02, rad * 0.46);
    const fl = new THREE.SphereGeometry(rad * 0.09, 8, 6); fl.scale(1, 0.7, 1); fl.translate(rad * 0.34, P.soil + rad * 0.6, rad * 0.05); hard.add(fl, lacquer(0xe27f9c, { rough: 0.7 }));
    return assemble('plant_small', ctx.size, hard, soft, {});
  }
  const P = pot(hard, o.pot ?? (kind === 'succulent' ? 'terracotta' : 'white'), rad * (kind === 'succulent' ? 0.62 : 0.6), h * 0.38), fh = h - P.soil;
  if (kind === 'succulent') {
    const greens = [leaf(0x6f9a78), leaf(0x7faa84), leaf(0x5e8a6a)]; let li = 0;
    for (const [n, lean, lf] of [[4, 0.22, 1.0], [6, 0.62, 0.92], [7, 1.02, 0.8]]) for (let i = 0; i < n; i++, li++) {
      const out = dirOf(li * 2.399 + rr(-0.2, 0.2)), le = lean + rr(-0.08, 0.08), dir = out.clone().multiplyScalar(Math.sin(le)).addScaledVector(UP, Math.cos(le));
      soft.add(blade(fh * lf * rr(0.9, 1.05), rad * 0.36, { prof: PROF.lance, nl: 4, nw: 2, bend: -0.3 - 0.3 * lean, fold: 0.42 }), greens[li % 3], aim(V(out.x * rad * 0.06, P.soil - 0.004, out.z * rad * 0.06), dir, rr(-0.1, 0.1), 1, out));
    }
  } else if (kind === 'fern') {
    const greens = [leaf(0x4f9a3f), leaf(0x5dab49), leaf(0x438735)], stemM = leaf(0x5b8f3f), n = 16;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, out = dirOf(i * 2.399 + rr(-0.3, 0.3)), a0 = 0.08 + 0.8 * f, a1 = a0 + rr(0.8, 1.4);
      frond(soft, greens[i % 3], stemM, rd, V(out.x * P.ri * 0.4 * R(), P.soil - 0.003, out.z * P.ri * 0.4 * R()), out, fh * (0.95 + 0.25 * f) * rr(0.85, 1.1), a0, a1, { pairs: 9, wmax: rad * 0.3, r: 0.0009 });
    }
  } else {                                   // pilea: coin leaves on thin petioles around a short stem
    const greens = [leaf(0x4f9a4c), leaf(0x5aa856), leaf(0x438a45)], stemM = leaf(0x7a9a55), n = 18, sh = fh * 0.45;
    soft.add(limb([V(0, P.soil - 0.004, 0), V(0.002, P.soil + sh, 0)], 0.0035 * k, 0.0025 * k, 5, 2), barkM(0x6b6a45));
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, out = dirOf(i * 2.399 + rr(-0.3, 0.3)), el = -0.15 + 1.25 * f + rr(-0.1, 0.1), L = rad * rr(0.5, 0.82) * (1 - 0.25 * f), b0 = V(0, P.soil + sh * (0.25 + 0.75 * f), 0);
      const tip = b0.clone().addScaledVector(out, Math.cos(el) * L).addScaledVector(UP, Math.sin(el) * L), mid = b0.clone().lerp(tip, 0.5).addScaledVector(UP, L * 0.12);
      soft.add(limb([b0, mid, tip], 0.0011 * k, 0.0008 * k, 3, 3), stemM);
      const nrm = out.clone().multiplyScalar(0.55 + 0.4 * R()).addScaledVector(UP, 1).normalize(), dl = UP.clone().addScaledVector(nrm, -nrm.y).normalize(), r = rad * rr(0.24, 0.36);
      soft.add(roundLeaf(r), pick(greens), aim(tip.addScaledVector(dl, -r * 0.55), dl, rr(-0.3, 0.3)));
    }
  }
  return assemble('plant_small', ctx.size, hard, soft, { y0: P.top });
}

// KITCHEN HERBS: basil, chives and rosemary in three pots on a tray
function plant_herbs(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, rd = rnd(o.seed ?? 41), { R, rr, pick } = rd, hard = new Bag(), soft = new Bag();
  const trayM = o.tray === 'white' ? lacquer(0xf6f5f1) : (o.tray === 'black' ? lacquer(0x222325, { rough: 0.5 }) : wood('beech')), tb = 0.007, th = Math.min(0.02, h * 0.09), tw = 0.005;
  const bx = (sx, sy, sz, x, y, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y + sy / 2, z); hard.add(g, trayM); };
  bx(w - 2 * tw, tb, d - 2 * tw, 0, 0, 0);
  for (const s of [-1, 1]) { bx(w, th, tw, 0, 0, s * (d / 2 - tw / 2)); bx(tw, th, d - 2 * tw, s * (w / 2 - tw / 2), 0, 0); }
  const pr = Math.min(d / 2 - tw - 0.006, w * 0.135), ph = h * 0.40, xs = [-(w / 2 - tw - pr - 0.008), 0, w / 2 - tw - pr - 0.008], fh = h - tb - ph;
  const pots = xs.map(x => pot(hard, o.pot ?? 'white', pr, ph, { x, y: tb, seg: 20 }));
  // basil: broad leaves
  mound(soft, pots[0], 34, fh * 0.8, pr * 0.9, [leaf(0x4f9440), leaf(0x5fa34a), leaf(0x458a3a)], leaf(0x6a9a4a), rd, PROF.oval, 0.7, 0.1, 0.7);
  // chives: thin upright blades
  for (let i = 0; i < 34; i++) {
    const out = dirOf(R() * 6.28), lean = rr(0, 0.32), r0 = pots[1].ri * 0.7 * Math.sqrt(R()), a = R() * 6.28;
    soft.add(blade(fh * rr(0.7, 1.05), 0.0032, { prof: t => 1 - t * 0.6, nl: 3, nw: 1, bend: rr(0, 0.5), fold: 0 }), pick([leaf(0x4d8f3f), leaf(0x5a9c48)]), aim(V(pots[1].x + Math.cos(a) * r0, pots[1].soil - 0.003, Math.sin(a) * r0), out.multiplyScalar(Math.sin(lean)).addScaledVector(UP, Math.cos(lean)), R() * 3));
  }
  // rosemary: woody sprigs with needles
  const rg = [leaf(0x5c7a5a), leaf(0x6d8b68), leaf(0x4f6e50)];
  for (let i = 0; i < 8; i++) {
    const out = dirOf(i * 2.399 + rr(-0.3, 0.3)), L = fh * rr(0.6, 0.92), cv = new THREE.CatmullRomCurve3(arch(V(pots[2].x + out.x * pots[2].ri * 0.4 * R(), pots[2].soil - 0.003, out.z * pots[2].ri * 0.4 * R()), out, L, rr(0.05, 0.4), rr(0.2, 0.7), 4, 1));
    soft.add(limb(cv, 0.0014, 0.0008, 3, 3), barkM(0x6b5d48));
    const n = Math.round(L / 0.0075);
    for (let j = 0; j < n; j++) {
      const s = 0.12 + 0.88 * (j + 0.5) / n, p = cv.getPointAt(s), T = cv.getTangentAt(s), a = new THREE.Vector3().crossVectors(T, V(0.3, 0.2, 1)).normalize(), b = new THREE.Vector3().crossVectors(T, a), phi = j * 2.1;
      for (const sg of [-1, 1]) soft.add(tinyLeaf(0.02 * rr(0.8, 1.1), 0.003, 0), rg[(i + j) % 3], aim(p, T.clone().multiplyScalar(0.75).addScaledVector(a, Math.cos(phi) * sg * 0.7).addScaledVector(b, Math.sin(phi) * sg * 0.7)));
    }
  }
  return assemble('plant_herbs', ctx.size, hard, soft, { y0: tb + ph, xz: 'shrink' });
}

export const builders = { plant_monstera, plant_fiddle, plant_snake, plant_palm, plant_olive, plant_rubber, plant_pothos, plant_hanging, plant_small, plant_herbs, plant_fern, plant_zz };

const POTS = ['terracotta', 'white', 'grey', 'black', 'basket'];
export const catalog = [
  { key: 'plant_monstera', label: 'Monstera', category: 'plant', size: [0.8, 0.8, 1.0], opts: { pot: 'white', seed: 3 }, choices: { pot: POTS, seed: [3, 4, 5, 6] }, price: 45, ref: 'Monstera deliciosa (Swiss cheese plant)' },
  { key: 'plant_fiddle', label: 'Fiddle-leaf fig tree', category: 'plant', size: [0.6, 0.6, 1.6], opts: { pot: 'basket', seed: 5 }, choices: { pot: POTS, seed: [5, 6, 7, 8] }, price: 85, ref: 'Fiddle-leaf fig (Ficus lyrata)' },
  { key: 'plant_snake', label: 'Snake plant', category: 'plant', size: [0.3, 0.3, 0.8], opts: { pot: 'grey', seed: 7 }, choices: { pot: POTS, seed: [7, 8, 9, 10] }, price: 28, ref: 'Snake plant (Sansevieria trifasciata)' },
  { key: 'plant_palm', label: 'Kentia palm', category: 'plant', size: [0.9, 0.9, 1.7], opts: { pot: 'basket', seed: 11 }, choices: { pot: POTS, seed: [11, 12, 13, 14] }, price: 75, ref: 'Kentia / areca palm' },
  { key: 'plant_olive', label: 'Olive tree', category: 'plant', size: [0.6, 0.6, 1.5], opts: { pot: 'terracotta', seed: 13 }, choices: { pot: POTS, seed: [13, 14, 15, 16] }, price: 60, ref: 'Olive tree (Olea europaea), small standard' },
  { key: 'plant_rubber', label: 'Rubber plant', category: 'plant', size: [0.5, 0.5, 1.2], opts: { pot: 'white', seed: 17 }, choices: { pot: POTS, seed: [17, 18, 19, 20] }, price: 40, ref: 'Rubber plant (Ficus elastica)' },
  { key: 'plant_pothos', label: 'Pothos (trailing)', category: 'plant', size: [0.35, 0.3, 0.5], small: true, opts: { pot: 'white', seed: 19 }, choices: { pot: POTS, seed: [19, 20, 21, 22] }, price: 18, ref: 'Golden pothos (Epipremnum aureum)', note: 'for a shelf or a wardrobe top; the vines trail sideways on the surface' },
  { key: 'plant_hanging', label: 'Hanging macrame planter', category: 'plant', size: [0.35, 0.35, 1.1], mount: 'ceiling', opts: { pot: 'white', seed: 23 }, choices: { pot: ['white', 'terracotta', 'grey', 'black'], seed: [23, 24, 25, 26] }, price: 35, ref: 'Macrame plant hanger with a trailing pothos / ivy', note: 'the top of the box is the ceiling hook' },
  { key: 'plant_small', label: 'Small pot plant', category: 'plant', size: [0.15, 0.15, 0.22], small: true, opts: { kind: 'succulent', pot: 'terracotta', seed: 37 }, choices: { kind: ['succulent', 'cactus', 'fern', 'pilea'], pot: POTS, seed: [37, 38, 39, 40] }, price: 9, ref: 'Small succulent / cactus / fern / pilea in a 12 cm pot' },
  { key: 'plant_herbs', label: 'Kitchen herbs on a tray', category: 'plant', size: [0.4, 0.14, 0.25], small: true, opts: { pot: 'white', tray: 'wood', seed: 41 }, choices: { pot: ['white', 'terracotta', 'grey', 'black'], tray: ['wood', 'white', 'black'], seed: [41, 42, 43] }, price: 14, ref: 'Basil, chives and rosemary in three pots on a tray' },
  { key: 'plant_fern', label: 'Boston fern', category: 'plant', size: [0.5, 0.5, 0.45], small: true, opts: { pot: 'terracotta', seed: 29 }, choices: { pot: POTS, seed: [29, 30, 31, 32] }, price: 22, ref: 'Boston fern (Nephrolepis exaltata)' },
  { key: 'plant_zz', label: 'ZZ plant', category: 'plant', size: [0.4, 0.4, 0.7], opts: { pot: 'black', seed: 31 }, choices: { pot: POTS, seed: [31, 32, 33, 34] }, price: 35, ref: 'ZZ plant (Zamioculcas zamiifolia)' },
];
