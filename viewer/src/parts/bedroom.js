// Bedroom: bed with bedding, nightstand, glass globe lamp, armchair with sheepskin, striped runner, diamond rug.
// Contract: builder(ctx) -> THREE.Group, origin = footprint centre at floor level, +x width, +z front, +y up,
// bounding box = ctx.size [w, d, h].  Every builder ends with finish(), which bakes all transforms into the geometry,
// merges the meshes per material and scales the result so that the exact bounding box equals the size.
import * as THREE from 'three';
import { box, boxB, cyl, sphere, roundBox, group, canvasTex, rng, tube, wood, fabric, metal, lacquer, plastic, glow, lampLight } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// kit
const _memo = new Map();
const memo = (k, f) => { if (!_memo.has(k)) _memo.set(k, f()); return _memo.get(k); };
const shadow = m => { m.castShadow = m.receiveShadow = true; return m; };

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

// bake + merge + exact fit to size [w, d, h] (o.fit === false: only bake and merge)
function finish(g, size, o = {}) {
  g.updateMatrixWorld(true);
  const meshes = [], lights = [];
  g.traverse(n => { if (n.isMesh) meshes.push(n); else if (n.isLight) lights.push(n); });
  const bb = new THREE.Box3(), v = new THREE.Vector3();
  for (const m of meshes) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) bb.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); }
  const M = new THREE.Matrix4();
  if (o.fit !== false && !bb.isEmpty()) {
    const s = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    M.makeScale(size[0] / (s.x || 1), size[2] / (s.y || 1), size[1] / (s.z || 1)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -bb.min.y, -c.z));
  }
  const out = new THREE.Group(); out.name = g.name;
  const buckets = new Map();
  for (const m of meshes) {
    const geo = m.geometry.clone(); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(M, m.matrixWorld));
    if (Array.isArray(m.material)) { const q = new THREE.Mesh(geo, m.material); q.castShadow = m.castShadow; q.receiveShadow = m.receiveShadow; out.add(q); continue; }
    const key = m.material.uuid + (m.castShadow ? 'c' : '') + (m.receiveShadow ? 'r' : '');
    if (!buckets.has(key)) buckets.set(key, { mat: m.material, cast: m.castShadow, recv: m.receiveShadow, geos: [] });
    buckets.get(key).geos.push(geo);
  }
  for (const b of buckets.values()) { const q = new THREE.Mesh(mergeGeos(b.geos), b.mat); q.castShadow = b.cast; q.receiveShadow = b.recv; out.add(q); }
  for (const l of lights) { const p = l.getWorldPosition(new THREE.Vector3()).applyMatrix4(M); l.removeFromParent(); l.position.copy(p); out.add(l); }
  return out;
}

// smooth deterministic wrinkle noise
function mkNoise(seed, n = 7) {
  const r = rng(seed); const ph = [];
  for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2; const f = 6 + r() * 26; ph.push([Math.cos(a) * f, Math.sin(a) * f, r() * 6.28, r() * 0.7 + 0.3]); }
  const sum = ph.reduce((s, p) => s + p[3], 0);
  return (x, z, y = 0) => { let val = 0; for (const p of ph) val += p[3] * Math.sin(p[0] * x + p[1] * z + p[2] + y * 3.1); return val / sum; };
}

// average normals of coincident vertices (so seams of box-derived meshes shade smoothly)
function weld(geom) {
  geom.computeVertexNormals();
  const pos = geom.attributes.position, nor = geom.attributes.normal, map = new Map();
  const key = i => Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
  for (let i = 0; i < pos.count; i++) {
    const k = key(i); let e = map.get(k); if (!e) { e = [0, 0, 0]; map.set(k, e); }
    e[0] += nor.getX(i); e[1] += nor.getY(i); e[2] += nor.getZ(i);
  }
  for (let i = 0; i < pos.count; i++) {
    const e = map.get(key(i)); const l = Math.hypot(e[0], e[1], e[2]) || 1; nor.setXYZ(i, e[0] / l, e[1] / l, e[2] / l);
  }
  nor.needsUpdate = true;
}

// soft cushion: subdivided box pushed to a rounded box (radius r) plus noise, y thickness bulges in the middle
function softBox(w, h, d, r, segs, m, amp, seed, puff = 0.25) {
  const g = new THREE.BoxGeometry(w, h, d, segs[0], segs[1], segs[2]);
  const p = g.attributes.position; const nz = mkNoise(seed, 6); const v = new THREE.Vector3(), dir = new THREE.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    const ix = Math.max(-hx, Math.min(hx, v.x)), iy = Math.max(-hy, Math.min(hy, v.y)), iz = Math.max(-hz, Math.min(hz, v.z));
    dir.set(v.x - ix, v.y - iy, v.z - iz); const l = dir.length();
    if (l > 1e-9) { dir.divideScalar(l); v.set(ix + dir.x * r, iy + dir.y * r, iz + dir.z * r); } else dir.set(0, 1, 0);
    const u = 1 - Math.pow(v.x / (w / 2), 2), t = 1 - Math.pow(v.z / (d / 2), 2);
    v.y *= 1 + puff * Math.max(0, u) * Math.max(0, t);
    v.addScaledVector(dir, nz(v.x, v.z, v.y) * amp);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  weld(g);
  return shadow(new THREE.Mesh(g, m));
}

// height function of a draped sheet over x in [-hx, hx], z in [z0, z1]: wrinkles, borders falling by o.drop beyond the
// edge lines; o.under(x, z) is the surface it lies on (default: the constant o.base)
function sheetFn(hx, z0, z1, amp, seed, o = {}) {
  const nz = mkNoise(seed, 9), ex = o.edgeX ?? hx - 0.05, ez = o.edgeZ ?? z1 - 0.05, ez0 = o.edgeZ0 ?? z0;
  return (x, z) => {
    const fx = Math.max(0, (Math.abs(x) - ex) / (hx - ex)), fz = Math.max(0, (z - ez) / (z1 - ez)), fz0 = ez0 > z0 ? Math.max(0, (ez0 - z) / (ez0 - z0)) : 0;
    const f = Math.min(1, Math.max(fx, fz, fz0));
    return (o.under ? o.under(x, z) : 0) + (o.base ?? 0) + nz(x, z) * amp * (1 - 0.7 * f) - (o.drop ?? 0.1) * Math.pow(f, 1.5);
  };
}
function drape(hx, z0, z1, nxs, nzs, fn, m) {
  const g = new THREE.PlaneGeometry(2 * hx, z1 - z0, nxs, nzs);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i) + (z0 + z1) / 2; p.setXYZ(i, x, fn(x, z), z); }
  weld(g);
  return shadow(new THREE.Mesh(g, m));
}

// straight open cylinder from a to b
function rod(a, b, r, m, seg = 10) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A), L = dir.length();
  const mesh = shadow(new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg, 1, true), m));
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

// tube along a polyline with rounded corners (bend radius br)
function tubePath(pts, br, r, m, radial = 10) {
  const grp = new THREE.Group();
  const P = pts.map(p => new THREE.Vector3(...p));
  let cur = P[0].clone();
  for (let i = 1; i < P.length; i++) {
    if (i === P.length - 1) { grp.add(rod(cur.toArray(), P[i].toArray(), r, m, radial)); break; }
    const dIn = P[i].clone().sub(P[i - 1]).normalize(), dOut = P[i + 1].clone().sub(P[i]).normalize();
    const b = Math.min(br, P[i].distanceTo(P[i - 1]) / 2, P[i].distanceTo(P[i + 1]) / 2);
    const s = P[i].clone().addScaledVector(dIn, -b), e = P[i].clone().addScaledVector(dOut, b);
    grp.add(rod(cur.toArray(), s.toArray(), r, m, radial));
    grp.add(shadow(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(s, P[i].clone(), e), 6, r, radial, false), m)));
    cur = e;
  }
  return grp;
}

const texMat = (key, make, o = {}) => memo(key, () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: make(), roughness: o.rough ?? 0.95, metalness: 0, side: o.side ?? THREE.FrontSide }));

// ---------------------------------------------------------------------------------------------------------------------
// textures
// white bed linen with an irregular dark blue-grey brick grid
function gridLinen(rep) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#f5f3ee'; g.fillRect(0, 0, w, h);
    const r = rng(7); g.strokeStyle = '#3d5568'; g.lineWidth = 4.2; g.lineCap = 'round';
    const rows = 14, rh = h / rows;
    for (let j = 0; j < rows; j++) {
      const y = j * rh;
      g.beginPath(); g.moveTo(-10, y + 2); g.bezierCurveTo(w * 0.3, y + 2 + (r() - 0.5) * 5, w * 0.7, y + 2 + (r() - 0.5) * 5, w + 10, y + 2); g.stroke();
      let x = r() * 40;
      while (x < w - 12) { g.beginPath(); g.moveTo(x, y + 2); g.lineTo(x + (r() - 0.5) * 4, y + rh + 2); g.stroke(); x += 34 + r() * 34; }
    }
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.035})`; g.fillRect(r() * w, r() * h, 2, 2); }
  }, rep);
}
function furTex() {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#8a7f76'; c.fillRect(0, 0, w, h); const r = rng(5);
    for (let i = 0; i < 9000; i++) {
      const x = r() * w, y = r() * h, L = 14 + r() * 40, k = r(); const flare = (x / w - 0.5) * 0.9 + (r() - 0.5) * 1.2;
      c.strokeStyle = k < 0.3 ? `rgba(212,205,196,${0.2 + r() * 0.4})` : k < 0.65 ? `rgba(118,108,100,${0.25 + r() * 0.4})` : `rgba(66,60,56,${0.2 + r() * 0.3})`;
      c.lineWidth = 1 + r() * 2.2; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + flare * L * 0.5 + (r() - 0.5) * 10, y + L / 2, x + flare * L + (r() - 0.5) * 18, y + L); c.stroke();
    }
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '232,227,218' : '56,50,46'},0.07)`; c.beginPath(); c.ellipse(r() * w, r() * h, 10 + r() * 30, 30 + r() * 60, 0, 0, 7); c.fill(); }
  }, [1, 1]);
}

// ---------------------------------------------------------------------------------------------------------------------
// BED: cream-white frame with round corner posts, mattress with fitted sheet, grid duvet, fleece blanket, pillows
function bed(ctx) {
  const [W, D, H] = ctx.size, o = ctx.opts || {};
  const k = H / 0.55, g = group('bed');
  const paint = lacquer(o.frame ?? 0xf4f0e4, { rough: 0.42 });
  const PR = Math.min(0.047, W * 0.06), FT = 0.40 * k, RB = 0.215 * k, RT = 0.03, postH = FT + 0.012 * k;
  // round corner posts with a softened top edge
  const prof = [[0, 0], [PR - 0.005, 0], [PR, 0.006], [PR, postH - 0.012], [PR - 0.004, postH - 0.003], [PR - 0.014, postH], [0, postH]];
  const pgeo = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 18);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const m = shadow(new THREE.Mesh(pgeo, paint)); m.position.set(sx * (W / 2 - PR), 0, sz * (D / 2 - PR)); g.add(m); }
  // rails between the posts
  const rx = W / 2 - 0.015 - RT / 2, rz = D / 2 - PR;
  for (const sx of [-1, 1]) g.add(boxB(RT, FT - RB, D - 2 * PR, paint, sx * rx, RB, 0));
  for (const sz of [-1, 1]) g.add(boxB(W - 2 * PR, FT - RB, RT, paint, 0, RB, sz * rz));
  // slatted base (one board is enough, it is only seen from below) and centre beam
  const MB = RB + 0.07 * k;
  g.add(boxB(2 * rx - RT - 0.002, 0.02, 2 * rz - RT - 0.002, wood('birch'), 0, MB - 0.022, 0));
  g.add(boxB(0.045, 0.045, 2 * rz - RT - 0.004, paint, 0, MB - 0.068, 0));

  // mattress with a white fitted sheet
  const MT = 0.465 * k, mw = 2 * rx - RT - 0.012, md = 2 * rz - RT - 0.03;
  const sheet = fabric(0xf7f6f4, { weave: 'plain', scale: 9 });
  g.add(roundBox(mw, MT - MB, md, 0.07, sheet, 0, MB, 0, 0.018));
  if (o.bedding === false) { g.add(boxB(0.01, H - MT, 0.01, sheet, 0, MT - 0.001, 0)); return finish(g, ctx.size); }

  // duvet: white with a dark blue-grey grid, lying from below the pillows to the foot end
  const hd = -md / 2, duv = texMat('bed:duvet', () => gridLinen([3.2, 4.6]), { side: THREE.DoubleSide, rough: 0.92 });
  const dz0 = hd + Math.min(0.56, md * 0.27), top = MT + 0.03 * k;
  const dhx = mw / 2 + 0.014, dz1 = md / 2 + 0.012;
  const duvY = sheetFn(dhx, dz0, dz1, 0.010, 5, { base: top, edgeX: mw / 2 - 0.07, edgeZ: md / 2 - 0.07, edgeZ0: dz0 + 0.09, drop: 0.06 * k });
  g.add(drape(dhx, dz0, dz1, 14, 18, duvY, duv));
  // fleece blanket over the duvet, slightly askew
  const fl = fabric(o.blanket ?? 0x288175, { weave: 'knit', scale: 4 }), flD = memo('bed:fl2:' + (o.blanket ?? 0), () => { const m = fl.clone(); m.side = THREE.DoubleSide; return m; });
  const bhx = mw / 2 - 0.10, bz0 = dz0 + 0.13, bz1 = md / 2 - 0.10, bdx = Math.min(0.03, mw * 0.025), bzc = (bz0 + bz1) / 2;
  // thrown on by hand: turned by a few degrees, wavy outline, soft folds; it follows the duvet under it
  const ca = Math.cos(0.045), sa = Math.sin(0.045), wv = Math.min(0.018, mw * 0.015);
  const warp = (x, z) => { const zz = z - bzc, x1 = x + wv * Math.sin(z * 7.3 + 0.6) + wv * 0.5 * Math.sin(z * 17 + 2), z1 = zz + wv * Math.sin(x * 8.1 + 1.9) + wv * 0.5 * Math.sin(x * 19 + 0.4); return [bdx + x1 * ca - z1 * sa, bzc + x1 * sa + z1 * ca]; };
  const blF = sheetFn(bhx, bz0, bz1, 0.010, 9, { base: 0.018, edgeX: bhx - 0.04, edgeZ: bz1 - 0.04, edgeZ0: bz0 + 0.04, drop: 0.014 });
  const bl = drape(bhx, bz0, bz1, 18, 22, blF, flD); bl.castShadow = false;   // no own shadow: a thin sheet 2 cm above the duvet would only produce shadow-map moire
  { const p = bl.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const [x, z] = warp(p.getX(i), p.getZ(i)); p.setXYZ(i, x, duvY(x, z) + p.getY(i), z); } weld(bl.geometry); }
  g.add(bl);

  // pillows and cushions at the head (-z); they lie flat so that the piece keeps the model height
  const pt = 0.07 * k, py = H - 0.046 * k;
  const pl = (w, d, m, x, z, ry, seed, amp = 0.006, tk = pt) => { const s = softBox(w, tk, d, tk * 0.42, [8, 2, 6], m, amp, seed); s.position.set(x * mw, py - (pt - tk) * 0.6, z); s.rotation.set(-0.03, ry, 0); g.add(s); };
  pl(0.50, 0.36, fabric(0xece6d6, { weave: 'linen', scale: 4 }), 0.24, hd + 0.19, 0.03, 51);               // cream pillow at the wall
  pl(0.42, 0.40, fabric(0x1f3d35, { weave: 'velvet', scale: 4 }), -0.30, hd + 0.21, 0.10, 52, 0.009);        // dark green velvet cushion
  pl(0.36, 0.34, fabric(0x18181a, { weave: 'boucle', scale: 4 }), 0.26, hd + 0.40, -0.12, 54, 0.011);        // black fluffy cushion
  pl(0.52, 0.42, fabric(0x44464c, { weave: 'plain', scale: 5 }), -0.08, hd + 0.38, -0.05, 53, 0.006);        // dark grey pillow
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// NIGHTSTAND: white drawer box with grey-edged top and bottom slabs on a thin square-tube frame with an open shelf
function nightstand(ctx) {
  const [W, D, H] = ctx.size, g = group('nightstand');
  const white = lacquer(0xf8f7f3, { rough: 0.4 }), steel = lacquer(0xf3f2ee, { rough: 0.5 }), edge = lacquer(0x8f8c87, { rough: 0.65 });
  const cream = plastic(0xefe7d2), dark = plastic(0x2a2b2d);
  const hd = 0.014, zf = D / 2 - hd, zb = -D / 2, SL = 0.016, boxH = Math.min(0.185, H * 0.36), y1 = H - boxH;
  // slabs: grey edge band all round, white faces
  const slab = y => { const sd = zf + 0.004 - zb, zc = (zf + 0.004 + zb) / 2; g.add(boxB(W, SL - 0.0012, sd, edge, 0, y + 0.0006, zc)); g.add(boxB(W - 0.003, SL, sd - 0.003, white, 0, y, zc)); };
  slab(y1); slab(H - SL);
  // carcass and drawer front (2 mm shadow gaps above and below)
  const ch = boxH - 2 * SL, cy = y1 + SL;
  g.add(boxB(W - 0.006, ch, zf - 0.018 - (zb + 0.003), white, 0, cy, (zf - 0.018 + zb + 0.003) / 2));
  g.add(boxB(W - 0.006, ch - 0.005, 0.016, white, 0, cy + 0.0025, zf - 0.008));
  // cream lip handle
  const hw = Math.min(0.125, W * 0.3), hy = cy + ch * 0.66;
  g.add(boxB(hw - 0.001, 0.0065, hd - 0.004, cream, 0, hy + 0.017, zf + (hd - 0.004) / 2));
  g.add(boxB(hw, 0.024, 0.004, cream, 0, hy, D / 2 - 0.002));
  // frame: four square legs, U-shaped floor rails (left, right, back), shelf rails
  const t = 0.02, tr = 0.014, lx = W / 2 - t / 2 - 0.003, lzf = zf - t / 2 - 0.002, lzb = zb + t / 2 + 0.003, lzc = (lzf + lzb) / 2, ld = lzf - lzb;
  for (const sx of [-1, 1]) for (const z of [lzf, lzb]) { g.add(boxB(t, y1 - 0.004, t, steel, sx * lx, 0.004, z)); g.add(boxB(t - 0.003, 0.0045, t - 0.003, dark, sx * lx, 0, z)); }
  for (const sx of [-1, 1]) g.add(boxB(tr, tr, ld - t, steel, sx * lx, 0.012, lzc));
  g.add(boxB(2 * lx - t, tr, tr, steel, 0, 0.012, lzb));
  const SH = y1 * 0.42, st = 0.014;
  for (const sx of [-1, 1]) g.add(boxB(tr, tr, ld - t, steel, sx * lx, SH - tr, lzc));
  g.add(boxB(2 * lx + t - 0.006, st, ld + t - 0.006, white, 0, SH, lzc));
  // things on the shelf: a black tablet with a remote on it, two paperbacks
  if (ctx.opts?.items !== false) {
    const sy = SH + st, kx = W / 0.44, kz = D / 0.40;
    const tab = boxB(0.19 * kx, 0.011, 0.24 * kz, dark, -0.07 * kx, sy, lzc + 0.01); tab.rotation.y = 0.06; g.add(tab);
    const rem = boxB(0.042, 0.013, 0.15, plastic(0x1b1b1d), -0.08 * kx, sy + 0.0112, lzc + 0.02); rem.rotation.y = 0.22; g.add(rem);
    const b1 = boxB(0.11, 0.022, 0.16, lacquer(0xc5d3bb, { rough: 0.9 }), 0.115 * kx, sy, lzc - 0.02); b1.rotation.y = -0.12; g.add(b1);
    const b2 = boxB(0.105, 0.018, 0.15, lacquer(0xd6c8a2, { rough: 0.9 }), 0.11 * kx, sy + 0.0222, lzc - 0.015); b2.rotation.y = 0.08; g.add(b2);
  }
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// GLOBE LAMP: flattened frosted glass globe with fine horizontal ribs on a small white base
function globe_lamp(ctx) {
  const [W, D, H] = ctx.size, g = group('globe_lamp');
  const R = Math.min(W, D) / 2, bh = Math.min(0.012, H * 0.06), cut = 0.86, b = (H - bh) / (1 + cut), cy = bh + cut * b;
  const shade = memo('globe:shade', () => {
    const m = glow(0xfff0dc, 0.34).clone();
    const bump = canvasTex(8, 512, (c, w, h) => { for (let y = 0; y < h; y += 8) { c.fillStyle = '#909090'; c.fillRect(0, y, w, 4); c.fillStyle = '#707070'; c.fillRect(0, y + 4, w, 4); } }); bump.colorSpace = THREE.NoColorSpace;
    m.bumpMap = bump; m.bumpScale = 0.5; m.roughness = 0.5; m.color.set(0xfffdf8); return m;
  });
  const pts = [], t0 = Math.asin(-cut), n = 18;
  for (let i = 0; i <= n; i++) { const t = t0 + (Math.PI / 2 - t0) * i / n; pts.push(new THREE.Vector2(Math.max(R * Math.cos(t), 0.0001), cy + b * Math.sin(t))); }
  const globe = shadow(new THREE.Mesh(new THREE.LatheGeometry(pts, 40), shade)); globe.scale.set(W / (2 * R), 1, D / (2 * R)); g.add(globe);
  const base = plastic(0xf3f2ee);
  const bs = cyl(R * 0.47, R * 0.49, bh + 0.001, base, 0, (bh + 0.001) / 2, 0, 28); bs.receiveShadow = false; g.add(bs);
  // translucent cable leaving at the back
  g.add(tube([[R * 0.2, 0.004, -R * 0.3], [R * 0.32, 0.0035, -R * 0.62], [R * 0.3, 0.0035, -D / 2 + 0.004]], 0.0028, plastic(0xdfe2e2), 8, 5));
  lampLight(g, 0, cy, 0, { power: 0.9, distance: 3.5 });
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// ARMCHAIR: charcoal boucle cushions in a grey tubular steel frame with armrests, grey sheepskin
function armchair(ctx) {
  const [W, D, H] = ctx.size, o = ctx.opts || {}, g = group('armchair');
  const ky = H / 0.80;
  const steel = lacquer(0xa4a7aa, { rough: 0.45 }), rubber = plastic(0x55585c);
  const cloth = fabric(o.color ?? 0x48484a, { weave: 'boucle', scale: 3 });
  const tr = 0.0125, SX = W / 2 - tr, FZ = D / 2 - 0.045, BZ = -(D / 2 - 0.02), AH = 0.60 * ky, AB = 0.565 * ky, topY = 0.715 * ky;
  // side frames: front leg -> armrest sloping back -> back leg, and the back upright above the armrest
  for (const sx of [-1, 1]) {
    g.add(tubePath([[sx * SX, 0.012, FZ], [sx * SX, AH, FZ], [sx * SX, AB, BZ], [sx * SX, 0.012, BZ]], 0.075, tr, steel));
    g.add(rod([sx * SX, AB - 0.03, BZ], [sx * SX, topY, BZ], tr, steel));
    g.add(sphere(tr, steel, sx * SX, topY, BZ, 10));
    for (const z of [FZ, BZ]) g.add(cyl(0.017, 0.02, 0.014, rubber, sx * SX, 0.007, z, 14));
  }
  // cross rails under the seat and behind the backrest
  const SY = 0.318 * ky;
  g.add(rod([-SX, SY - 0.018, FZ], [SX, SY - 0.018, FZ], 0.011, steel));
  g.add(rod([-SX, SY - 0.018, BZ], [SX, SY - 0.018, BZ], 0.011, steel));
  g.add(rod([-SX, topY - 0.05, BZ], [SX, topY - 0.05, BZ], 0.011, steel));
  // seat cushion
  const sw = 2 * SX - 0.03, sd = D - 0.10, st = 0.125 * ky;
  const seat = softBox(sw, st, sd, 0.032, [8, 2, 8], cloth, 0.003, 61, 0.06);
  seat.position.set(0, SY + st / 2, D / 2 - 0.003 - sd / 2); g.add(seat);
  // back cushion, leaning back slightly, its top is the top of the piece
  const bh = 0.40 * ky, bt = 0.095;
  const back = softBox(sw, bt, bh, 0.034, [8, 2, 8], cloth, 0.003, 62, 0.06);
  const bg = group('back'); back.rotation.x = Math.PI / 2; bg.add(back);
  bg.position.set(0, H - bh / 2 - 0.006, -D / 2 + bt / 2 + 0.052); bg.rotation.x = -0.09; g.add(bg);
  // grey long-haired sheepskin: ONE pelt lying down the front of the back cushion, round the corner and over the seat
  if (o.sheepskin !== false) {
    const furM = texMat('arm:fur2', furTex, { rough: 1, side: THREE.DoubleSide }), nzf = mkNoise(88, 8);
    // profile in (z, y): front face of the leaning back cushion, a rounded corner, the top of the seat cushion
    const tl = 0.09, zc = -D / 2 + bt / 2 + 0.052, yc = H - bh / 2 - 0.006, ySeat = SY + st * 1.02, zFront = D / 2 - 0.003;
    const face = yl => [zc + bt / 2 - yl * Math.sin(tl), yc + yl * Math.cos(tl) + bt / 2 * Math.sin(tl)];
    const A = face(bh / 2 - 0.035), J = face(ySeat - yc), C = [zFront - sd * 0.30, ySeat], rc = Math.min(0.07, (A[1] - J[1]) * 0.3);
    const dA = [A[0] - J[0], A[1] - J[1]], lA = Math.hypot(dA[0], dA[1]), J0 = [J[0] + dA[0] / lA * rc, J[1] + dA[1] / lA * rc], J1 = [J[0] + rc, J[1]];
    const poly = [A]; for (let i = 0; i <= 8; i++) { const t = i / 8, k0 = (1 - t) * (1 - t), k1 = 2 * t * (1 - t), k2 = t * t; poly.push([k0 * J0[0] + k1 * J[0] + k2 * J1[0], k0 * J0[1] + k1 * J[1] + k2 * J1[1]]); } poly.push(C);
    const cum = [0]; for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
    const Lp = cum[cum.length - 1];
    const at = sl => { let i = 1; while (i < poly.length - 1 && cum[i] < sl) i++; const f = (sl - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), tz = poly[i][0] - poly[i - 1][0], ty = poly[i][1] - poly[i - 1][1], tn = Math.hypot(tz, ty) || 1; return [poly[i - 1][0] + tz * f, poly[i - 1][1] + ty * f, -ty / tn, tz / tn]; };
    const NV = 20, NU = 8, Wh = sw / 2 - 0.022, T = 0.03, pos = [], uv = [], idx = [];
    for (let i = 0; i <= NV; i++) {
      const v = i / NV, [pz, py, nz0, ny0] = at(v * Lp), env = Math.pow(Math.sin(Math.PI * (0.07 + 0.88 * v)), 0.3);
      const wl = Wh * env * (0.86 + 0.09 * Math.sin(v * 9.5 + 1.0) + 0.05 * Math.sin(v * 21 + 2.2)), wr = Wh * env * (0.86 + 0.09 * Math.sin(v * 8.3 + 3.9) + 0.05 * Math.sin(v * 19 + 0.7)), xc = 0.012 * Math.sin(v * 4.4 + 0.5);
      for (let j = 0; j <= NU; j++) {
        const u = j / NU * 2 - 1, x = xc + (u < 0 ? u * wl : u * wr);
        const t = -0.005 + (T + 0.005) * Math.pow(1 - Math.pow(Math.abs(u), 3), 0.7) * Math.pow(Math.sin(Math.PI * (0.02 + 0.96 * v)), 0.35) * (1 + 0.3 * nzf(x * 3, v * 2.5, 1.3));
        pos.push(x, py + ny0 * t, pz + nz0 * t); uv.push(0.5 + x / (2.3 * Wh), v);
      }
    }
    for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) { const a0 = i * (NU + 1) + j, b0 = a0 + 1, c0 = a0 + NU + 1, d0 = c0 + 1; idx.push(a0, c0, b0, b0, c0, d0); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx); pg.computeVertexNormals();
    g.add(shadow(new THREE.Mesh(pg, furM)));
  }
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// RUGS
function fringes(g, bodyHalfX, len, zHalf, count, m, seed, splay = 0.14, wid = 0.0095) {
  const r = rng(seed);
  for (const sx of [-1, 1]) for (let i = 0; i < count; i++) {
    const z = -zHalf + (i + 0.5) * (2 * zHalf / count) + (r() - 0.5) * 0.003;
    let a = (r() - 0.5) * splay; const L = len * (0.6 + r() * 0.4);
    if (Math.abs(z - Math.sin(a) * L) > zHalf + 0.004) a = -a;                      // splayed tassels stay within the rug's width
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(L, wid * (0.7 + r() * 0.6)), m); pl.rotation.x = -Math.PI / 2;
    pl.position.set(sx * (bodyHalfX + L / 2 * Math.cos(a) - 0.002), 0.0015 + r() * 0.002, z - Math.sin(a) * L / 2);
    pl.rotation.z = sx * a;
    pl.receiveShadow = true; g.add(pl);
  }
}

// flat-woven runner: cream ground, groups of light blue and taupe bands across it, a few red thread dashes
function rug_runner(ctx) {
  const [W, D, H] = ctx.size, FL = Math.min(0.04, W * 0.03);
  const g = group('rug_runner'), bw = W - 2 * FL;
  const top = texMat('rug:runner2', () => canvasTex(2048, 1024, (c, w, h) => {
    const r = rng(17), COL = { c: '#efe8d9', b: '#a3b9cb', t: '#b0a493' };
    c.fillStyle = COL.c; c.fillRect(0, 0, w, h);
    // band sequence along the length: groups of blue / taupe bands between wide cream fields
    const grp = [['b', 5], ['t', 5], ['b', 5.5], ['t', 5], ['b', 5]], seq = [['c', 6]];
    for (let i = 0; i < 4; i++) { for (const q of grp) seq.push(q); seq.push(['c', i === 3 ? 6 : 12]); }
    const tot = seq.reduce((s, q) => s + q[1], 0); let x = 0;
    for (const [n, wd] of seq) { c.fillStyle = COL[n]; c.fillRect(x / tot * w, 0, wd / tot * w + 1, h); x += wd; }
    // weft threads and wear
    for (let i = 0; i < w; i += 2) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,50,40'},${r() * 0.07})`; c.fillRect(i, 0, 1.5, h); }
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,30,20'},${r() * 0.10})`; c.fillRect(r() * w, r() * h, 2 + r() * 8, 1 + r() * 3); }
    // red jagged thread dashes in the cream fields
    c.fillStyle = '#b13a47';
    for (const [px, from, len] of [[0.262, 0, 0.20], [0.50, 1, 0.24], [0.745, 0, 0.30]]) for (let j = 0; j < 3; j++) { const L = len * h * (1 - j * 0.28); c.fillRect(px * w + j * 5, from ? h - L : 0, 6, L); }
  }), { rough: 1 });
  const side = lacquer(0xdad2c0, { rough: 1 });
  g.add(box(bw, H, D, [side, side, top, side, side, side], 0, H / 2, 0));
  fringes(g, bw / 2, FL, D / 2 - 0.012, Math.max(8, Math.round(D / 0.023)), memo('rug:fr1', () => new THREE.MeshStandardMaterial({ color: 0xe6ddc9, roughness: 1, side: THREE.DoubleSide })), 3);
  return finish(g, ctx.size);
}

// white cotton loop rug with a black diamond lattice and tassels
function rug_diamond(ctx) {
  const [W, D, H] = ctx.size, FL = Math.min(0.085, W * 0.09);
  const g = group('rug_diamond'), bw = W - 2 * FL;
  const top = texMat('rug:diamond2', () => canvasTex(1024, 760, (c, w, h) => {
    const r = rng(23);
    c.fillStyle = '#faf8f2'; c.fillRect(0, 0, w, h);
    const nx = 3, nz = 2, px = w / nx, py = h / nz;
    c.strokeStyle = '#1d1d1f'; c.lineCap = 'round'; c.lineJoin = 'round';
    const seg = (x0, y0, x1, y1) => {
      for (let pass = 0; pass < 3; pass++) {
        c.lineWidth = 9 + r() * 5; c.globalAlpha = pass ? 0.35 : 0.95; c.beginPath();
        c.moveTo(x0 + (r() - 0.5) * 4, y0 + (r() - 0.5) * 4);
        for (let i = 1; i <= 14; i++) { const t = i / 14; c.lineTo(x0 + (x1 - x0) * t + (r() - 0.5) * 6, y0 + (y1 - y0) * t + (r() - 0.5) * 6); }
        c.stroke();
      }
      c.globalAlpha = 1;
    };
    for (let i = -1; i <= nx; i++) for (let j = -1; j <= nz; j++) {
      const cx = (i + 0.5) * px, cy = (j + 0.5) * py;
      seg(cx - px / 2, cy, cx, cy - py / 2); seg(cx, cy - py / 2, cx + px / 2, cy);
      seg(cx - px / 2, cy, cx, cy + py / 2); seg(cx, cy + py / 2, cx + px / 2, cy);   // lower half: the zigzags cross to a diamond lattice
    }
    // cotton loop pile
    for (let i = 0; i < 26000; i++) {
      const x = r() * w, y = r() * h;
      c.strokeStyle = r() < 0.5 ? `rgba(255,255,255,${0.2 + r() * 0.35})` : `rgba(80,75,65,${0.08 + r() * 0.2})`;
      c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 1 + r() * 2.6, r() * 6, r() * 6 + 3); c.stroke();
    }
  }), { rough: 1 });
  const side = lacquer(0xe6e3d8, { rough: 1 });
  g.add(box(bw, H, D, [side, side, top, side, side, side], 0, H / 2, 0));
  fringes(g, bw / 2, FL, D / 2 - 0.012, Math.max(8, Math.round(D / 0.017)), memo('rug:fr2', () => new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 1, side: THREE.DoubleSide })), 8, 0.5, 0.012);
  return finish(g, ctx.size);
}

export const builders = { bed, nightstand, globe_lamp, armchair, rug_runner, rug_diamond };

export const catalog = [
  { key: 'bed', label: 'Bed 120x200, round posts, with bedding', category: 'bed', size: [1.3, 2.19, 0.55], opts: { blanket: '#288175' }, choices: { blanket: ['#288175', '#c9b79c', '#7a8c7e', '#b5533c', '#4a5a78'], bedding: [true, false] }, price: 280, ref: 'white lacquered bed frame with round corner posts, 120x200 mattress', note: 'head end at -z, foot end at +z' },
  { key: 'nightstand', label: 'Nightstand with drawer', category: 'storage', size: [0.44, 0.40, 0.52], opts: {}, choices: { items: [true, false] }, price: 40, ref: 'IKEA TRYSIL bedside table-like' },
  { key: 'globe_lamp', label: 'Glass globe table lamp', category: 'lamp', size: [0.26, 0.26, 0.24], small: true, opts: {}, price: 35, ref: 'IKEA FADO / frosted glass globe table lamp-like' },
  { key: 'armchair', label: 'Tubular steel armchair with sheepskin', category: 'seating', size: [0.63, 0.67, 0.80], opts: { color: '#44474c', sheepskin: true }, choices: { color: ['#44474c', '#7a8c7e', '#c9b79c', '#8a4b3a'], sheepskin: [true, false] }, price: 160, ref: 'tubular steel armchair with boucle cushions, sheepskin throw' },
  { key: 'rug_runner', label: 'Striped flat-woven runner', category: 'rug', size: [1.5, 0.73, 0.01], opts: {}, price: 35, ref: 'cotton kilim runner 70x150, blue / taupe stripes' },
  { key: 'rug_diamond', label: 'Cotton rug, black diamonds', category: 'rug', size: [0.94, 0.68, 0.01], opts: {}, price: 25, ref: 'Berber-style cotton rug 65x90 with tassels' },
];
