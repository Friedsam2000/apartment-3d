// Furniture catalog for redesigning the flat: real, buyable kinds of furniture at real product sizes (IKEA / JYSK / Muji / HAY-like),
// restrained Scandinavian-Japandi look (warm wood, linen, boucle, matt black / brass accents).
// Contract (README): origin = bottom centre of the footprint, +x width, +z FRONT, +y up, bounding box = ctx.size [w, d, h].
// Every builder derives all dimensions from ctx.size, reads its options from ctx.opts (with defaults) and ends with finish(),
// which bakes all transforms into the geometry and makes the bounding box exact.
import * as THREE from 'three';
import { box, cyl, sphere, group, canvasTex, rng, tube, wood, fabric, metal, lacquer, plastic, ceramic, glass, glow, stone, paper } from '../common.js';

const B = {};
const PI = Math.PI, WHITE = '#f6f5f1', DARK = '#2b2926';
const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const _memo = new Map();
const memo = (k, f) => { if (!_memo.has(k)) _memo.set(k, f()); return _memo.get(k); };
const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.position.set(x, y, z); return o; };
const boxB = (w, h, d, m, x = 0, y0 = 0, z = 0) => box(w, h, d, m, x, y0 + h / 2, z);       // box standing on y0
const args = ctx => ({ w: ctx.size[0], d: ctx.size[1], h: ctx.size[2], o: ctx.opts || (ctx.item && ctx.item.opts) || {} });

// ------------------------------------------------------------------------------------------------------------ materials
const WOODS = ['oak', 'greige', 'walnut', 'birch', 'beech', 'pine', 'black', 'teak', 'ash'];
// surface finish of carcasses, tops and fronts: a wood kind (with grain), 'white' (matt white lacquer) or any '#hex' (matt lacquer)
function fin(kind = 'oak', vertical = false) {
  if (kind === 'white') return lacquer(WHITE, { rough: 0.5 });
  if (WOODS.includes(kind)) return wood(kind, { vertical });
  return lacquer(kind, { rough: 0.5 });
}
const frameM = k => k === 'white' ? lacquer(WHITE, { rough: 0.45 }) : metal(k);   // powder-coated steel: white must stay white
const dark = () => lacquer(DARK, { rough: 0.9 });                        // shadow gaps, interiors
const felt = (c = '#1c1c1c') => plastic(c, { rough: 0.9 });                // feet, glides, rubber
// open-weave cane / rattan webbing.  rep = repeats per UV unit (extrusions and quads: UV in metres; soft()/tub(): 0.6 m)
function cane(rep = 28, color = '#d6b983') {
  return memo(`cane:${rep}:${color}`, () => {
    const map = canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = color; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(120,84,44,0.55)'; g.lineWidth = 2.5;
      for (const k of [-64, 0, 64]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke(); g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke(); }
      g.strokeStyle = 'rgba(255,238,200,0.6)'; g.lineWidth = 4;
      for (const p of [0, 32, 64]) { g.beginPath(); g.moveTo(0, p); g.lineTo(64, p); g.stroke(); g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 64); g.stroke(); }
      g.fillStyle = 'rgba(58,40,22,0.8)';
      for (const [x, y] of [[16, 16], [48, 16], [16, 48], [48, 48]]) { g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); }
    }, [rep, rep]);
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
  });
}
// woven paper-cord seat (chairs, benches).  UV unit of soft() = 0.6 m
function cord(rep = 14, color = '#d9c39a') {
  return memo(`cord:${rep}:${color}`, () => {
    const draw = (g, w, h, grey) => {
      g.fillStyle = grey ? '#777' : color; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const hor = ((x >> 1) + (y >> 1)) % 2 === 0, v = grey ? (hor ? 200 : 120) : 0;
        g.fillStyle = grey ? `rgb(${v},${v},${v})` : (hor ? 'rgba(255,245,215,0.35)' : 'rgba(110,80,40,0.28)');
        if (hor) g.fillRect(x * 8, y * 8 + 1, 8, 6); else g.fillRect(x * 8 + 1, y * 8, 6, 8);
      }
    };
    const map = canvasTex(64, 64, (g, w, h) => draw(g, w, h, false), [rep, rep]);
    const bump = canvasTex(64, 64, (g, w, h) => draw(g, w, h, true), [rep, rep]); bump.colorSpace = THREE.NoColorSpace;
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, bumpMap: bump, bumpScale: 1.2, roughness: 0.9, metalness: 0 });
  });
}
const screenM = () => memo('screen', () => new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.1, metalness: 0.2 }));

// ------------------------------------------------------------------------------------------------------------- geometry
// Smooth the normals of a faceted geometry across edges flatter than `deg`.  capZ: faces perpendicular to z (the caps of an
// extrusion) keep their flat normal and do not bend the neighbouring faces, so large flat tops stay flat.
function smooth(geo, deg = 50, capZ = false) {
  const g = geo.index ? geo.toNonIndexed() : geo; g.computeVertexNormals();
  const p = g.attributes.position, nr = g.attributes.normal, map = new Map(), cosT = Math.cos(deg * PI / 180);
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    let l = map.get(k); if (!l) map.set(k, l = []); l.push(i);
  }
  const out = new Float32Array(p.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), s = new THREE.Vector3();
  const cap = i => capZ && Math.abs(nr.getZ(i)) > 0.9995;
  for (const list of map.values()) for (const i of list) {
    a.fromBufferAttribute(nr, i); s.set(0, 0, 0);
    if (cap(i)) s.copy(a); else for (const j of list) { if (cap(j)) continue; b.fromBufferAttribute(nr, j); if (a.dot(b) >= cosT) s.add(b); }
    s.normalize(); out[i * 3] = s.x; out[i * 3 + 1] = s.y; out[i * 3 + 2] = s.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
// rounded rectangle centred at the origin; r = one radius or [bottom-left, bottom-right, top-right, top-left]
function rrShape(w, h, r = 0) {
  const s = new THREE.Shape(), a = w / 2, b = h / 2, lim = Math.min(a, b) - 1e-4;
  const R = (Array.isArray(r) ? r : [r, r, r, r]).map(v => cl(v, 0, lim));
  s.moveTo(-a + R[0], -b); s.lineTo(a - R[1], -b); if (R[1] > 1e-4) s.absarc(a - R[1], -b + R[1], R[1], -PI / 2, 0, false);
  s.lineTo(a, b - R[2]); if (R[2] > 1e-4) s.absarc(a - R[2], b - R[2], R[2], 0, PI / 2, false);
  s.lineTo(-a + R[3], b); if (R[3] > 1e-4) s.absarc(-a + R[3], b - R[3], R[3], PI / 2, PI, false);
  s.lineTo(-a, -b + R[0]); if (R[0] > 1e-4) s.absarc(-a + R[0], -b + R[0], R[0], PI, 1.5 * PI, false);
  return s;
}
// Rounded slab with softened edges, standing on y0 at (x, z); always w = x extent, h = y extent, d = z extent.
//   axis 'y' (default): the footprint is the rounded rectangle (tops, boards; radii [back-left, back-right, front-right, front-left])
//   axis 'z': the front face is the rounded rectangle (doors, panels; radii [bottom-left, bottom-right, top-right, top-left])
//   axis 'x': the side face is the rounded rectangle (side panels)
//   o.bevel = edge softening, o.cs / o.bs = curve / bevel segments, o.fab = UVs in the 0.6 m units of soft() (upholstery)
function slab(w, h, d, r, m, x = 0, y0 = 0, z = 0, o = {}) {
  const axis = o.axis || 'y', [a, b, t] = axis === 'y' ? [w, d, h] : axis === 'z' ? [w, h, d] : [d, h, w];
  const bv = Math.max(Math.min(o.bevel ?? 0.003, t / 2 - 2e-4, a / 2 - 2e-4, b / 2 - 2e-4), 0);
  const rr = Array.isArray(r) ? r.map(v => Math.max(v - bv, 0)) : Math.max(r - bv, 0);
  const geo = new THREE.ExtrudeGeometry(rrShape(a - 2 * bv, b - 2 * bv, rr), { depth: t - 2 * bv, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: o.bs ?? 2, curveSegments: o.cs ?? 5 });
  geo.translate(0, 0, -(t - 2 * bv) / 2);
  if (o.fab) { const u = geo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 0.6, u.getY(i) / 0.6); }   // weave scale of soft()
  const sg = smooth(geo, o.crease ?? 55, true);
  if (axis === 'y') sg.rotateX(PI / 2); else if (axis === 'x') sg.rotateY(PI / 2);
  sg.translate(0, h / 2, 0);
  return mesh(sg, m, x, y0, z);
}
// round top / disc with a softened edge (planar UVs in metres, so wood grain runs straight across it)
function disc(r, t, m, x = 0, y0 = 0, z = 0, o = {}) {
  const bv = Math.min(o.bevel ?? t * 0.3, t / 2 - 2e-4, r / 2), s = new THREE.Shape(); s.absarc(0, 0, r - bv, 0, 2 * PI, false);
  const geo = new THREE.ExtrudeGeometry(s, { depth: t - 2 * bv, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: o.bs ?? 3, curveSegments: o.seg ?? 40 });
  geo.translate(0, 0, -(t - 2 * bv) / 2);
  const sg = smooth(geo, 55, true); sg.rotateX(PI / 2); sg.translate(0, t / 2, 0);
  return mesh(sg, m, x, y0, z);
}
// Cushion-like box standing on y0: all twelve edges rounded with radius r.  o.crown = bulge of the top (adds to h),
// o.round = [fraction of the depth at the back that narrows in plan, width factor at the very back] (seat cushions of tub chairs),
// o.seg 6 (default, round) or 4 (cheaper).  UVs in units of 0.6 m, so fabric(…) has the same weave size on every cushion.
function soft(w, h, d, r, m, x = 0, y0 = 0, z = 0, o = {}) {
  const n = o.seg ?? 6, k = n >= 6 ? 2 : 1, hw = w / 2, hh = h / 2, hd = d / 2, crown = o.crown ?? 0, rd = o.round;
  r = Math.max(Math.min(r, hw, hh, hd), 0.001);
  const geo = new THREE.BoxGeometry(1, 1, 1, n, n, n), P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
  const mp = (t, half) => { const i = Math.round((t + 0.5) * n), j = Math.min(i, n - i), inner = half - r;
    return j >= k ? (n > 2 * k ? -inner + (i - k) / (n - 2 * k) * 2 * inner : 0) : (i * 2 < n ? -1 : 1) * (inner + r * (k - j) / k); };
  const per = (n + 1) * (n + 1), v = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.set(mp(P.getX(i), hw), mp(P.getY(i), hh), mp(P.getZ(i), hd));
    const face = i / per | 0;
    U.setXY(i, (face < 2 ? v.z : v.x) / 0.6, (face === 2 || face === 3 ? v.z : v.y) / 0.6);
    c.set(cl(v.x, -hw + r, hw - r), cl(v.y, -hh + r, hh - r), cl(v.z, -hd + r, hd - r));
    nn.copy(v).sub(c); if (nn.lengthSq() < 1e-12) nn.set(0, 1, 0); nn.normalize(); v.copy(c).addScaledVector(nn, r);
    if (crown) {
      const fx = 1 - (v.x / hw) ** 2, fz = 1 - (v.z / hd) ** 2, ty = (v.y + hh) / h;
      const gx = crown * ty * (-2 * v.x / (hw * hw)) * fz, gy = crown * fx * fz / h, gz = crown * ty * fx * (-2 * v.z / (hd * hd)), q = nn.y / (1 + gy);
      v.y += crown * fx * fz * ty; nn.set(nn.x - gx * q, nn.y - gy * q, nn.z - gz * q).normalize();
    }
    if (rd) {
      const len = rd[0] * d, u = cl((-hd + len - v.z) / len, 0, 1), f = Math.sqrt(1 - (1 - rd[1] * rd[1]) * u * u), df = (u > 0 && u < 1) ? (1 - rd[1] * rd[1]) * u / (f * len) : 0;
      nn.set(nn.x / f, nn.y, nn.z - nn.x * v.x * df / f).normalize(); v.x *= f;
    }
    P.setXYZ(i, v.x, v.y + hh, v.z); N.setXYZ(i, nn.x, nn.y, nn.z);
  }
  return mesh(geo, m, x, y0, z);
}
// surface of revolution around y.  pts = [[radius, y], ...] from bottom to top; o.mod(theta, v) = radial factor (ribs)
function revolved(pts, m, x = 0, y = 0, z = 0, o = {}) {
  const seg = o.seg ?? 32, n = pts.length, pos = [], uv = [], idx = [];
  let len = 0; const L = pts.map((p, j) => (len += j ? Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1]) : 0));
  const rmax = Math.max(...pts.map(p => p[0]));
  for (let j = 0; j < n; j++) for (let i = 0; i <= seg; i++) {
    const th = i / seg * 2 * PI, k = o.mod ? o.mod(th, j / (n - 1)) : 1;
    pos.push(Math.cos(th) * pts[j][0] * k, pts[j][1], Math.sin(th) * pts[j][0] * k); uv.push(i / seg * 2 * PI * rmax / 0.6, L[j] / 0.6);
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, e = c + 1; idx.push(a, c, b, b, c, e); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  geo.computeVertexNormals();
  const N = geo.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j < n; j++) {                                                       // close the seam and the poles
    const i0 = j * (seg + 1), i1 = i0 + seg;
    if (pts[j][0] < 1e-5) { const s = j < n / 2 ? -1 : 1; for (let i = 0; i <= seg; i++) N.setXYZ(i0 + i, 0, s, 0); continue; }
    a.fromBufferAttribute(N, i0); b.fromBufferAttribute(N, i1); a.add(b).normalize(); N.setXYZ(i0, a.x, a.y, a.z); N.setXYZ(i1, a.x, a.y, a.z);
  }
  return mesh(geo, m, x, y, z);
}
// smooth profile through control points [[r, y], ...] (for revolved)
function spline2(pts, n = 20) { const c = new THREE.SplineCurve(pts.map(p => new THREE.Vector2(p[0], p[1]))); return c.getPoints(n).map(p => [Math.max(p.x, 0), p.y]); }
// round leg from a (bottom) to b (top) with horizontal cuts (sheared, not rotated), radii ra / rb
function leg(a, b, ra, rb, m, seg = 14) {
  const geo = new THREE.CylinderGeometry(rb, ra, 1, seg), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, lerp(a[0], b[0], t) + p.getX(i), lerp(a[1], b[1], t), lerp(a[2], b[2], t) + p.getZ(i)); }
  geo.computeVertexNormals(); return mesh(geo, m);
}
// square leg from a (bottom) to b (top) with horizontal cuts, section sa = [sx, sz] at the bottom, sb at the top
function skew(a, b, sa, sb, m) {
  const geo = new THREE.BoxGeometry(1, 1, 1), p = geo.attributes.position; sb = sb || sa;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, lerp(a[0], b[0], t) + p.getX(i) * lerp(sa[0], sb[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t) + p.getZ(i) * lerp(sa[1], sb[1], t)); }
  geo.computeVertexNormals(); return mesh(geo, m);
}
// round rod between two points (rotated, square cuts)
function rod(a, b, r, m, seg = 10, r2) {
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), len = D.length();
  const o = mesh(new THREE.CylinderGeometry(r2 ?? r, r, len, seg), m); o.position.copy(A).addScaledVector(D, 0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()); return o;
}
// rectangular bar between two points (section sx x sz before the rotation)
function bar(a, b, sx, sz, m) {
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), len = D.length();
  const o = mesh(new THREE.BoxGeometry(sx, len, sz), m); o.position.copy(A).addScaledVector(D, 0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()); return o;
}
// crisp board with a tiny chamfer on every edge (carcass boards): w x h x d standing on y0
const brd = (w, h, d, m, x = 0, y0 = 0, z = 0, axis = 'y') => slab(w, h, d, 0.002, m, x, y0, z, { axis, bevel: 0.0015, cs: 1, bs: 1 });
// flat rectangle facing +z with UVs in metres (cane, paper, screens)
function quad(w, h, m, x = 0, y = 0, z = 0) {
  const geo = new THREE.PlaneGeometry(w, h), u = geo.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w, u.getY(i) * h);
  return mesh(geo, m, x, y, z);
}
// board bent in plan: w wide, hh high, t thick, the middle pushed back (-z) by sag (chair backs)
function bent(w, hh, t, sag, m, x = 0, y0 = 0, z = 0, seg = 10) {
  const geo = new THREE.BoxGeometry(w, hh, t, seg, 1, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = 2 * p.getX(i) / w; p.setZ(i, p.getZ(i) - sag * (1 - u * u)); }
  return mesh(smooth(geo, 40), m, x, y0 + hh / 2, z);
}
// Horseshoe shell (back and arms in one sweep, open towards +z) for tub chairs.  w, d = outer extents, t = wall thickness,
// standing on y0; hb / ha = height at the back / at the arm fronts; leanB / leanA = outward flare (m per m of height).
// userData.rim = top line (for a rim tube), userData.inner(y) = inner half width at height y above y0, userData.zc = centre of the arc.
function tub(w, d, t, y0, hb, ha, m, o = {}) {
  const leanB = o.leanB ?? 0.16, leanA = o.leanA ?? 0.05, nA = o.nArc ?? 16, nS = o.nStr ?? 3, rt = t / 2;
  const R = w / 2 - rt - leanA * (ha - rt), zc = -d / 2 + rt + R + leanB * (hb - rt), zf = d / 2 - (o.front ?? 0), path = [];
  for (let i = 0; i < nS; i++) path.push([R, lerp(zf, zc, i / nS), 1, 0, 0]);
  for (let i = 0; i <= nA; i++) { const a = i / nA * PI; path.push([R * Math.cos(a), zc - R * Math.sin(a), Math.cos(a), -Math.sin(a), Math.sin(a)]); }
  for (let i = 1; i <= nS; i++) path.push([-R, lerp(zc, zf, i / nS), -1, 0, 0]);
  const M = 10, pos = [], uv = [], idx = [], rim = []; let s = 0;
  path.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    const k = sstep(o.rise0 ?? 0.1, o.rise1 ?? 0.95, p[4]), H = lerp(ha, hb, k), ln = lerp(leanA, leanB, p[4] * p[4]);
    const prof = [[-rt, 0]]; for (let j = 0; j <= 6; j++) { const a = PI - j / 6 * PI; prof.push([rt * Math.cos(a), H - rt + rt * Math.sin(a)]); } prof.push([rt, 0], [-rt, 0]);
    let pl = 0;
    prof.forEach((q, j) => { if (j) pl += Math.hypot(q[0] - prof[j - 1][0], q[1] - prof[j - 1][1]); const off = q[0] + ln * q[1];
      pos.push(p[0] + p[2] * off, y0 + q[1], p[1] + p[3] * off); uv.push(s / 0.6, pl / 0.6); });
    rim.push([p[0] + p[2] * ln * H, y0 + H, p[1] + p[3] * ln * H]);
  });
  const np = path.length;
  for (let i = 0; i < np - 1; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + M, c = a + 1, e = b + 1; idx.push(a, c, b, b, c, e); }
  for (const [i, flip] of [[0, true], [np - 1, false]]) {                                // caps of the arm fronts, slightly domed
    let cx = 0, cy = 0, cz = 0; for (let j = 0; j < M - 1; j++) { cx += pos[(i * M + j) * 3]; cy += pos[(i * M + j) * 3 + 1]; cz += pos[(i * M + j) * 3 + 2]; }
    const ci = pos.length / 3; pos.push(cx / (M - 1), cy / (M - 1), cz / (M - 1) + rt * 0.35); uv.push(0, 0);
    for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + 1; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  geo.computeVertexNormals();
  const N = geo.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();          // seam of the cross-section (j = 0 and j = M - 1)
  for (let i = 0; i < np; i++) { a.fromBufferAttribute(N, i * M); b.fromBufferAttribute(N, i * M + M - 1); a.add(b).normalize(); N.setXYZ(i * M, a.x, a.y, a.z); N.setXYZ(i * M + M - 1, a.x, a.y, a.z); }
  const out = mesh(geo, m); out.userData = { rim, zc, R, base: path.map(p => [p[0], y0, p[1]]), inner: y => R - rt + leanA * y, back: y => zc - (R - rt) - leanB * y }; return out;
}
// Bake every transform into the geometry, then scale / shift so that the bounding box is exactly size [w, d, h] with the origin
// at the bottom centre.  The builders construct to size, so the scale is a correction of a few millimetres at most.
function finish(g, size) {
  g.updateMatrixWorld(true);
  const list = [], seen = new Set(), bb = new THREE.Box3();
  g.traverse(o => { if (o.isMesh) list.push(o); });
  for (const o of list) { if (seen.has(o.geometry)) o.geometry = o.geometry.clone(); seen.add(o.geometry); }
  for (const o of list) { o.geometry.applyMatrix4(o.matrixWorld); o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox); }
  const s = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), out = group(g.name);
  const M = new THREE.Matrix4().makeScale(size[0] / (s.x || 1), size[2] / (s.y || 1), size[1] / (s.z || 1)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -bb.min.y, -c.z));
  for (const o of list) { o.geometry.applyMatrix4(M); o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); o.updateMatrix(); out.add(o); }
  out.userData.prefit = [s.x - size[0], s.z - size[1], s.y - size[2]];
  return out;
}

// --------------------------------------------------------------------------------------------------------- small parts
// knob / button pointing along +z (dir 'z'), +x or -x
function knob(m, x, y, z, r = 0.011, dir = 'z', len = 0.018) {
  const o = mesh(new THREE.CylinderGeometry(r, r * 0.6, len, 14), m, x, y, z);
  if (dir === 'z') { o.rotation.x = PI / 2; o.position.z += len / 2; } else { o.rotation.z = dir === 'x' ? -PI / 2 : PI / 2; o.position.x += (dir === 'x' ? 1 : -1) * len / 2; }
  return o;
}
// castor of total height hh under (x, hh, z)
function castor(g, x, z, hh, m, wheelM) {
  const r = hh * 0.4;
  const wl = mesh(new THREE.CylinderGeometry(r, r, 0.02, 14), wheelM || felt('#2a2a2b'), x, r, z); wl.rotation.z = PI / 2; g.add(wl);
  g.add(box(0.028, hh * 0.22, r * 1.7, m, x, 2 * r + hh * 0.05, z), cyl(0.005, 0.005, hh * 0.2, m, x, hh * 0.9, z, 8));
}
// four legs at the corners: kind 'round' (tapered, splayed by `splay`) or 'square'
function legs4(g, w, d, y1, m, o = {}) {
  const ix = o.inset ?? 0.05, iz = o.insetZ ?? ix, sp = o.splay ?? 0.015, r1 = o.r ?? 0.02, r0 = o.r0 ?? r1 * 0.65, y0 = o.y0 ?? 0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * (w / 2 - ix - sp), tz = sz * (d / 2 - iz - sp), bx = sx * (w / 2 - ix), bz = sz * (d / 2 - iz);
    g.add(o.square ? skew([bx, y0, bz], [tx, y1, tz], [r0 * 2, r0 * 2], [r1 * 2, r1 * 2], m) : leg([bx, y0, bz], [tx, y1, tz], r0, r1, m));
  }
}
// --- things that fill shelves --------------------------------------------------------------------------------------
const BOOKS = ['#d9cfc0', '#8a9184', '#b5694f', '#30353a', '#c7aa78', '#6f8291'];
const bookM = i => lacquer(BOOKS[(i | 0) % BOOKS.length], { rough: 0.85 });
// row of standing books from x0 to x1 on y, backs at zb, at most dMax deep and hMax high
function bookRow(g, x0, x1, y, zb, dMax, hMax, R, o = {}) {
  let x = x0, last = 0; const pal = o.pal ?? 6;
  for (;;) {
    const t = 0.017 + R() * 0.028, hh = Math.min(hMax, (o.h ?? 0.24) * (0.72 + R() * 0.36)), dd = Math.min(dMax, 0.14 + R() * 0.09);
    if (x + t > x1) break;
    g.add(box(t - 0.0012, hh, dd, bookM(R() * pal), x + t / 2, y + hh / 2, zb + dd / 2)); x += t; last = hh;
  }
  const gap = x1 - x;
  if (o.lean !== false && gap > 0.03 && last) {                                           // one book leaning against the row
    const t = 0.022, hh = last * 0.95, a = Math.min(0.5, Math.asin(cl((gap - t - 0.004) / hh, 0.05, 0.45)));
    if (hh * Math.sin(a) + t * Math.cos(a) <= gap + 0.005) {
      const geo = new THREE.BoxGeometry(t, hh, Math.min(dMax, 0.17)); geo.translate(t / 2, hh / 2, 0);
      const bk = mesh(geo, bookM(R() * pal), x + hh * Math.sin(a), y, zb + Math.min(dMax, 0.17) / 2); bk.rotation.z = a; g.add(bk);
    }
  }
  return x;
}
// pile of lying books centred at (x, z), returns its top
function bookStack(g, x, y, z, n, R, o = {}) {
  for (let i = 0; i < n; i++) { const t = 0.018 + R() * 0.022, bw = (o.w ?? 0.2) * (0.8 + R() * 0.2), bd = (o.d ?? 0.15) * (0.85 + R() * 0.15);
    const bk = box(bw, t - 0.001, bd, bookM(R() * (o.pal ?? 6)), x + (R() - 0.5) * 0.012, y + t / 2, z); bk.rotation.y = (R() - 0.5) * 0.25; g.add(bk); y += t; }
  return y;
}
// vase / pot standing on y
function vase(g, x, y, z, hh, m, o = {}) {
  const r = o.r ?? hh * 0.3;
  g.add(revolved(spline2(o.bowl ? [[0, 0], [r * 0.55, 0], [r * 0.9, hh * 0.45], [r, hh], [r * 0.93, hh * 0.98], [r * 0.5, hh * 0.3], [0, hh * 0.22]]
    : [[0, 0], [r * 0.6, 0], [r, hh * 0.3], [r * 0.85, hh * 0.62], [r * 0.38, hh * 0.86], [r * 0.45, hh], [r * 0.3, hh * 0.985], [0, hh * 0.9]], o.bowl ? 8 : 11), m, x, y, z, { seg: o.seg ?? 12 }));
}
// storage box (fabric / felt insert) standing on y with a grip on the front
function bin(g, w, hh, d, m, x, y, z) {
  g.add(soft(w, hh, d, 0.012, m, x, y, z, { seg: 4 }));
  g.add(slab(Math.min(0.09, w * 0.4), 0.022, 0.004, 0.011, lacquer('#7a5a3c', { rough: 0.7 }), x, y + hh * 0.66, z + d / 2 + 0.0005, { axis: 'z', bevel: 0.001, cs: 3, bs: 1 }));
}
// small framed print leaning or hanging (frame w x hh, facing +z, standing on y)
function framed(g, w, hh, x, y, z, frameM, R, tilt = 0) {
  const f = group(); f.position.set(x, y, z); f.rotation.x = -tilt;
  f.add(boxB(w, hh, 0.014, frameM, 0, 0, 0), boxB(w - 0.03, hh - 0.03, 0.002, paper('#f4f0e6'), 0, 0.015, 0.0075));
  f.add(boxB((w - 0.03) * (0.35 + R() * 0.3), (hh - 0.03) * (0.3 + R() * 0.35), 0.001, bookM(1 + R() * 5), (R() - 0.5) * w * 0.15, hh * (0.25 + R() * 0.15), 0.009));
  g.add(f);
}
// one shoe (toe towards +z) standing on y
function shoe(g, x, y, z, len, m, rot = 0) {
  const s = group(); s.position.set(x, y, z); s.rotation.y = rot; const sw = len * 0.36;
  s.add(slab(sw, 0.022, len, sw * 0.48, lacquer('#efece6', { rough: 0.7 }), 0, 0, 0, { cs: 3, bs: 1, bevel: 0.004 }));
  s.add(soft(sw * 0.94, 0.05, len * 0.97, 0.024, m, 0, 0.018, 0, { seg: 4, crown: 0.006 }));
  s.add(soft(sw * 0.9, 0.085, len * 0.5, 0.03, m, 0, 0.02, -len * 0.235, { seg: 4 }));
  g.add(s);
}

// =====================================================================================================================
// SEATING
// =====================================================================================================================
// loose back cushion leaning against a back plane: bottom edge at yb, the top touches z = zBack; returns the mesh
function backCushion(cw, bT, top, yb, zBack, a, m, x, o = {}) {
  const bH = (top - yb - bT * Math.sin(a)) / Math.cos(a) + 0.008;
  const c = soft(cw, bT, bH, o.r ?? 0.045, m, 0, 0, 0, { crown: o.crown ?? 0.028, seg: o.seg });
  c.rotation.x = PI / 2 - a; c.position.set(x, yb + bH / 2 * Math.cos(a), zBack + bH / 2 * Math.sin(a)); return c;
}

B.sofa = ctx => {
  const { w, d, h, o } = args(ctx), g = group('sofa');
  const f = fabric(o.color ?? '#b9b2a3', { weave: o.weave ?? 'boucle' }), lm = fin(o.legs ?? 'oak', true);
  const legH = Math.min(0.12, h * 0.16), armW = cl(w * 0.1, 0.09, 0.16), backT = cl(d * 0.19, 0.11, 0.17);
  const seatH = cl(h * 0.56, 0.34, 0.46), armH = Math.min(seatH + 0.16, h - 0.08), baseH = Math.min(0.13, (seatH - legH) * 0.45);
  const inner = w - 2 * armW, n = cl(Math.round(inner / 0.62), 1, 4), cw = inner / n;
  g.add(soft(inner + 0.04, baseH, d - 0.035, 0.022, f, 0, legH, 0.004, { seg: 4 }));                              // seat frame
  g.add(soft(inner + 0.04, h * 0.9 - legH, backT, 0.05, f, 0, legH, -d / 2 + backT / 2, { seg: 4 }));           // back frame
  for (const s of [-1, 1]) g.add(soft(armW, armH - legH, d, 0.045, f, s * (w / 2 - armW / 2), legH, 0));          // arms
  const sd = d - backT + 0.02, st = seatH - legH - baseH;
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    g.add(soft(cw - 0.006, st - 0.012, sd, 0.04, f, x, legH + baseH - 0.004, d / 2 - sd / 2 - 0.004, { crown: 0.02 }));
    g.add(backCushion(cw - 0.012, 0.14, h, seatH - 0.03, -d / 2 + backT - 0.012, 0.2, f, x));
  }
  legs4(g, w, d, legH + 0.012, lm, { inset: 0.07, splay: 0.012, r: 0.023, r0: 0.014 });
  if (w > 2.0) for (const sz of [-1, 1]) g.add(leg([0, 0, sz * (d / 2 - 0.07)], [0, legH + 0.012, sz * (d / 2 - 0.08)], 0.014, 0.023, lm));
  return finish(g, ctx.size);
};

B.sofa_bed = ctx => {
  const { w, d, h, o } = args(ctx), g = group('sofa_bed');
  const f = fabric(o.color ?? '#8f9294', { weave: o.weave ?? 'linen' }), strap = lacquer('#7a5236', { rough: 0.65 });
  const footH = 0.035, armW = cl(w * 0.065, 0.07, 0.11), backT = 0.15, seatH = cl(h * 0.54, 0.36, 0.45), mT = 0.15, baseH = seatH - footH - mT, armH = Math.min(seatH + 0.14, h - 0.1);
  const inner = w - 2 * armW;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(boxB(0.07, footH + 0.004, 0.07, felt(), sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07)));
  g.add(soft(inner + 0.03, baseH, d - 0.07, 0.012, f, 0, footH, -0.015, { seg: 4 }));                            // box with the folded mattress frame
  const pw = inner - 0.024, ph = baseH - 0.03;
  g.add(slab(pw, ph, 0.022, 0.012, f, 0, footH + 0.012, d / 2 - 0.045 + 0.009, { axis: 'z', bevel: 0.005, cs: 3 }));   // pull-out front
  const loop = mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 18, PI), strap, 0, footH + 0.012 + ph - 0.03, d / 2 - 0.015); loop.rotation.z = PI; loop.scale.set(1, 0.75, 0.9); g.add(loop);
  for (const s of [-1, 1]) g.add(boxB(0.03, 0.022, 0.008, strap, s * 0.06, footH + 0.012 + ph - 0.036, d / 2 - 0.022));
  g.add(soft(inner + 0.03, h * 0.86 - footH, backT, 0.04, f, 0, footH, -d / 2 + backT / 2, { seg: 4 }));        // back
  for (const s of [-1, 1]) g.add(soft(armW, armH - footH, d, 0.03, f, s * (w / 2 - armW / 2), footH, 0));
  const sd = d - backT + 0.01;                                                                                  // seat = the mattress folded double
  g.add(soft(inner - 0.004, mT / 2 - 0.002, sd, 0.03, f, 0, footH + baseH - 0.003, d / 2 - sd / 2 - 0.006, { seg: 4 }));
  g.add(soft(inner - 0.004, mT / 2 - 0.008, sd, 0.03, f, 0, footH + baseH + mT / 2 - 0.004, d / 2 - sd / 2 - 0.006, { crown: 0.014 }));
  const n = inner > 1.5 ? 3 : 2, cw = inner / n;
  for (let i = 0; i < n; i++) g.add(backCushion(cw - 0.012, 0.15, h, seatH - 0.03, -d / 2 + backT - 0.012, 0.17, f, -inner / 2 + cw * (i + 0.5)));
  return finish(g, ctx.size);
};

B.daybed = ctx => {
  const { w, d, h, o } = args(ctx), g = group('daybed'), wk = o.wood ?? 'oak';
  const wm = fin(wk), wv = fin(wk, true), cov = fabric(o.cover ?? '#ece6d9', { weave: 'linen' }), f = fabric(o.color ?? '#b9b2a3', { weave: o.weave ?? 'linen' });
  const p = 0.045, railY = Math.min(0.19, h * 0.25), railH = 0.1, mT = 0.15, mY = railY + railH - 0.03, mTop = mY + mT;
  const backH = Math.max(h - 0.1, mTop + 0.1), armH = Math.min(backH, mTop + 0.17), rt = 0.028;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - p / 2);
    g.add(slab(p, backH, p, 0.006, wv, x, 0, -d / 2 + p / 2, { cs: 2, bs: 1 }), slab(p, armH, p, 0.006, wv, x, 0, d / 2 - p / 2, { cs: 2, bs: 1 }));
    g.add(boxB(rt, railH, d - 2 * p, wm, x, railY, 0));                                         // side rail
    g.add(box(p * 0.8, 0.032, d - 2 * p, wm, x, armH - 0.03, 0));                                // arm rail
    g.add(box(0.016, armH - railY - railH - 0.03, 0.05, wv, x, (armH - 0.046 + railY + railH) / 2, 0));   // one slim baluster
  }
  for (const s of [-1, 1]) g.add(boxB(w - 2 * p, railH, rt, wm, 0, railY, s * (d / 2 - p / 2)));  // front / back rail
  g.add(box(w - 2 * p, 0.04, rt, wm, 0, backH - 0.035, -d / 2 + p / 2));                         // back top rail
  g.add(box(w - 2 * p, 0.035, rt * 0.8, wm, 0, mTop + 0.07, -d / 2 + p / 2));                    // back mid rail
  g.add(soft(w - 2 * p - 0.012, mT - 0.012, d - p - rt - 0.012, 0.04, cov, 0, mY, 0, { crown: 0.012 }));   // mattress
  const n = cl(Math.round((w - 2 * p) / 0.64), 1, 4), cw = (w - 2 * p - 0.03) / n;
  for (let i = 0; i < n; i++) g.add(backCushion(cw - 0.012, 0.13, h, mTop - 0.015, -d / 2 + p / 2 + rt / 2, 0.17, f, -(w - 2 * p - 0.03) / 2 + cw * (i + 0.5)));
  return finish(g, ctx.size);
};

B.lounge_chair = ctx => {
  const { w, d, h, o } = args(ctx), g = group('lounge_chair');
  const f = fabric(o.color ?? '#b7ad9c', { weave: o.weave ?? 'boucle' }), lm = fin(o.legs ?? 'oak', true);
  const legH = cl(h * 0.21, 0.12, 0.2), t = cl(w * 0.15, 0.08, 0.115), seatH = cl(h * 0.48, 0.34, 0.43), armH = Math.min(seatH + 0.16, h - 0.12), dz = -0.02;
  const sh = tub(w, d - 0.04, t, legH, h - legH, armH - legH, f, { leanB: 0.2, leanA: 0.04, rise0: 0.2, rise1: 0.9 }); sh.position.z = dz; g.add(sh);
  const u = sh.userData, iw = u.inner(seatH - legH), zb = u.back(0) + dz, rb = u.R - t / 2;
  const zf = d / 2 - 0.045, D1 = zf - zb, bh = seatH - legH - 0.11;
  g.add(soft(2 * iw + 0.03, bh, D1, 0.03, f, 0, legH, (zf + zb) / 2, { seg: 6, round: [cl(rb / D1, 0.2, 0.9), 0.3] }));                 // seat frame
  const D2 = d / 2 - zb - 0.02;
  g.add(soft(2 * iw - 0.006, 0.105, D2, 0.05, f, 0, legH + bh - 0.004, d / 2 - D2 / 2, { crown: 0.025, round: [cl(rb / D2, 0.2, 0.9), 0.32] }));   // seat cushion
  const a = 0.3, yb = seatH - 0.02;
  const ct = Math.min(h - 0.1, yb + 0.4);
  g.add(backCushion(iw * 1.35, 0.12, ct, yb, u.back(ct - legH) + dz + 0.012, a, f, 0, { crown: 0.035 }));
  for (const sx of [-1, 1]) {
    g.add(leg([sx * (w / 2 - 0.085), 0, d / 2 - 0.1], [sx * (w / 2 - 0.14), legH + 0.03, d / 2 - 0.15], 0.013, 0.024, lm));
    g.add(leg([sx * (w / 2 - 0.13), 0, zb - 0.1], [sx * (w / 2 - 0.19), legH + 0.03, zb - 0.03], 0.013, 0.024, lm));
  }
  return finish(g, ctx.size);
};

B.accent_chair_rattan = ctx => {
  const { w, d, h, o } = args(ctx), g = group('accent_chair_rattan');
  const pole = lacquer('#c9a56e', { rough: 0.6 }), lk = o.legs ?? 'black', lm = lk === 'black' ? metal('black') : fin(lk, true);
  const seatH = cl(h * 0.5, 0.34, 0.44), y0 = seatH - 0.05, ha = Math.min(0.26, h - y0 - 0.1), pr = 0.012;
  const sh = tub(w, d - 0.02, 0.02, y0, h - y0 - pr, ha, cane(17), { leanB: 0.24, leanA: 0.1, rise0: 0.05, rise1: 0.9, nArc: 20 }); sh.position.z = -0.01; g.add(sh);
  const u = sh.userData, off = p => [p[0], p[1], p[2] + sh.position.z];
  g.add(tube(u.rim.map(off), pr, pole, 56, 6), tube(u.base.map(off), pr * 0.9, pole, 40, 6));
  const iw = u.inner(0.03), zb = u.back(0) + sh.position.z, zf = d / 2, D = zf - zb, rb = u.R;
  g.add(slab(2 * iw + 0.02, 0.028, D, [rb, rb, 0.05, 0.05], pole, 0, y0 - 0.006, (zf + zb) / 2, { cs: 8, bevel: 0.008 }));     // seat pan
  g.add(soft(2 * iw - 0.03, 0.045, D - 0.04, 0.022, fabric(o.color ?? '#ebe4d6', { weave: 'linen' }), 0, y0 + 0.02, (zf + zb) / 2 + 0.008, { crown: 0.022, round: [cl(rb / D, 0.2, 0.9), 0.3] }));
  const lr = lk === 'black' ? 0.009 : 0.014, top = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => [sx * iw * 0.62, y0, (zf + zb) / 2 + sz * D * 0.28]);
  const bot = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => [sx * (w / 2 - 0.1), 0, sz > 0 ? d / 2 - 0.1 : -d / 2 + 0.17]);
  top.forEach((tp, i) => g.add(rod(bot[i], tp, lr, lm, 8)));
  const ry = y0 * 0.45, mid = top.map((tp, i) => [lerp(bot[i][0], tp[0], 0.45), ry, lerp(bot[i][2], tp[2], 0.45)]);
  mid.forEach((p, i) => g.add(rod(p, mid[(i + 1) % 4], lr * 0.75, lm, 6)));                                                       // stretcher ring
  return finish(g, ctx.size);
};

B.pouf = ctx => {
  const { w, h, o } = args(ctx), g = group('pouf'), wv = o.weave ?? 'knit', R = w / 2 / (wv === 'knit' ? 1.022 : 1), n = 2.5;
  const f = fabric(o.color ?? '#c9c1b2', { weave: wv }), pts = [];
  for (let j = 0; j <= 16; j++) { const a = j / 16 * PI, c = -Math.cos(a); pts.push([R * Math.pow(Math.sin(a), 2 / n), h / 2 + h / 2 * Math.sign(c) * Math.pow(Math.abs(c), 2 / n)]); }
  pts[0][0] = pts[16][0] = 0;
  g.add(revolved(pts, f, 0, 0, 0, { seg: 60, mod: wv === 'knit' ? (th, v) => 1 + 0.022 * Math.cos(th * 20) * Math.sin(v * PI) ** 0.5 : null }));
  g.add(cyl(R * 0.1, R * 0.1, 0.006, f, 0, h + 0.001, 0, 16));
  return finish(g, ctx.size);
};

B.bench = ctx => {
  const { w, d, h, o } = args(ctx), g = group('bench'), wk = o.wood ?? 'oak', wm = fin(wk), wv = fin(wk, true);
  const cT = o.cushion ? 0.04 : 0, tT = 0.04, topY = h - cT, y1 = topY - tT;
  g.add(slab(w, tT, d, 0.014, wm, 0, y1, 0, { bevel: 0.006 }));
  const ix = cl(w * 0.11, 0.07, 0.14);
  for (const sx of [-1, 1]) {
    g.add(box(0.07, 0.026, d - 0.07, wm, sx * (w / 2 - ix), y1 - 0.013, 0));                                   // batten under the top
    for (const sz of [-1, 1]) g.add(leg([sx * (w / 2 - ix + 0.045), 0, sz * (d / 2 - 0.03)], [sx * (w / 2 - ix), y1 - 0.02, sz * (d / 2 - 0.06)], 0.015, 0.024, wv));
    g.add(rod([sx * (w / 2 - ix + 0.03), y1 * 0.34, -(d / 2 - 0.042)], [sx * (w / 2 - ix + 0.03), y1 * 0.34, d / 2 - 0.042], 0.01, wm, 8));
  }
  g.add(rod([-(w / 2 - ix + 0.03), y1 * 0.34, 0], [w / 2 - ix + 0.03, y1 * 0.34, 0], 0.011, wm, 8));           // long stretcher
  if (o.cushion) {
    g.add(soft(w - 0.02, cT - 0.008, d - 0.014, 0.016, fabric(o.color ?? '#d9d1c1', { weave: 'linen' }), 0, topY - 0.001, 0, { crown: 0.009 }));
    for (const sx of [-1, 1]) g.add(boxB(0.022, cT - 0.004, d + 0.002, lacquer('#7a5236', { rough: 0.65 }), sx * (w / 2 - ix), topY - 0.001, 0));
  }
  return finish(g, ctx.size);
};

B.stool = ctx => {
  const { w, h, o } = args(ctx), g = group('stool'), wk = o.wood ?? 'oak', wm = fin(wk), wv = fin(wk, true), R = w / 2, sT = 0.034;
  g.add(disc(R, sT, wm, 0, h - sT, 0, { bevel: 0.012 }));
  g.add(cyl(R * 0.66, R * 0.6, 0.022, wm, 0, h - sT - 0.011, 0, 24));
  for (let k = 0; k < 3; k++) { const a = PI / 2 + k * 2 * PI / 3, c = Math.cos(a), s = Math.sin(a);
    g.add(leg([c * (R - 0.018), 0, s * (R - 0.018)], [c * R * 0.5, h - sT - 0.004, s * R * 0.5], 0.012, 0.019, wv)); }
  return finish(g, ctx.size);
};

B.bar_stool = ctx => {
  const { w, d, h, o } = args(ctx), g = group('bar_stool'), wk = o.wood ?? 'oak', wm = fin(wk);
  const metalLegs = (o.legs ?? 'wood') === 'black', lm = metalLegs ? metal('black') : fin(wk, true), r0 = metalLegs ? 0.008 : 0.012, r1 = metalLegs ? 0.009 : 0.017;
  const Rs = Math.min(w, d) / 2 - 0.025, sT = 0.03, y1 = h - sT - (o.cushion ? 0.019 : 0), fy = h * 0.3;
  g.add(disc(Rs, sT, wm, 0, y1, 0, { bevel: 0.01 }));
  if (o.cushion) g.add(disc(Rs - 0.006, 0.02, fabric(o.color ?? '#d9d1c1', { weave: 'boucle' }), 0, h - 0.02, 0, { bevel: 0.009 }));
  g.add(cyl(Rs * 0.8, Rs * 0.74, 0.02, metalLegs ? lm : wm, 0, y1 - 0.01, 0, 24));
  const P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => ({ b: [sx * (w / 2 - r0 - 0.002), 0, sz * (d / 2 - r0 - 0.002)], t: [sx * Rs * 0.5, y1 - 0.005, sz * Rs * 0.5] }));
  for (const p of P) g.add(leg(p.b, p.t, r0, r1, lm, 12));
  const at = (p, y) => { const t = y / p.t[1]; return [lerp(p.b[0], p.t[0], t), y, lerp(p.b[2], p.t[2], t)]; };
  P.forEach((p, i) => { const q = P[(i + 1) % 4], y = i % 2 ? fy + 0.05 : fy; g.add(rod(at(p, y), at(q, y), metalLegs ? 0.007 : 0.009, lm, 8)); });
  return finish(g, ctx.size);
};

B.dining_chair_wood = ctx => {
  const { w, d, h, o } = args(ctx), g = group('dining_chair_wood'), wk = o.wood ?? 'oak', wm = fin(wk), wv = fin(wk, true);
  const sh = cl(h * 0.56, 0.38, 0.47), xr = w / 2 - 0.03, zr0 = -d / 2 + 0.012, zr1 = -d / 2 + 0.075, zr2 = -d / 2 + 0.05;
  const xf = w / 2 - 0.014, zf = d / 2 - 0.02, R = [], F = [];
  for (const s of [-1, 1]) {
    g.add(leg([s * xr, 0, zr0], [s * xr, sh, zr1], 0.012, 0.017, wv), leg([s * xr, sh, zr1], [s * (xr - 0.01), h - 0.012, zr2], 0.017, 0.012, wv));
    g.add(leg([s * xf, 0, zf], [s * (xf - 0.02), sh - 0.012, zf - 0.025], 0.012, 0.018, wv));
    R.push(y => [s * xr, y, lerp(zr0, zr1, y / sh)]); F.push(y => [s * lerp(xf, xf - 0.02, y / sh), y, lerp(zf, zf - 0.025, y / sh)]);
    g.add(rod(R[R.length - 1](0.2), F[F.length - 1](0.2), 0.008, wm, 8));                                     // side stretcher
    g.add(box(0.02, 0.04, zf - zr1 - 0.02, wm, s * (xf - 0.02), sh - 0.035, (zf + zr1) / 2 - 0.012));          // side seat rail
  }
  g.add(rod(R[0](0.29), R[1](0.29), 0.008, wm, 8), rod(F[0](0.29), F[1](0.29), 0.008, wm, 8));
  g.add(box(2 * xf - 0.05, 0.04, 0.02, wm, 0, sh - 0.035, zf - 0.03), box(2 * xr - 0.02, 0.04, 0.02, wm, 0, sh - 0.035, zr1));
  const sw = w - 0.004, sd = d / 2 - zr1 + 0.012, sz = d / 2 - sd / 2;
  if ((o.seat ?? 'woven') === 'woven') g.add(soft(sw, 0.03, sd, 0.013, cord(14), 0, sh - 0.03, sz, { seg: 4, crown: 0.003 }));
  else g.add(soft(sw, 0.036, sd, 0.018, fabric(o.color ?? '#d9d1c1', { weave: 'linen' }), 0, sh - 0.042, sz, { crown: 0.012 }));
  g.add(bent(2 * xr - 0.004, 0.085, 0.019, 0.036, wm, 0, h - 0.085, zr2 - 0.002, 12));                         // curved top rail
  g.add(bent(2 * xr - 0.006, 0.036, 0.014, 0.03, wm, 0, sh + (h - sh) * 0.4, lerp(zr1, zr2, 0.45), 10));
  return finish(g, ctx.size);
};

B.desk_chair = ctx => {
  const { w, d, h, o } = args(ctx), g = group('desk_chair');
  const f = fabric(o.color ?? '#3d4046', { weave: 'plain' }), bk = plastic('#1e1f21', { rough: 0.55 }), ch = metal('chrome');
  const R = Math.min(w, d) / 2 - 0.024, seatY = cl(h * 0.5, 0.38, 0.5), cH = 0.06;
  for (let k = 0; k < 5; k++) {
    const a = PI / 2 + k * 2 * PI / 5, c = Math.cos(a), s = Math.sin(a);
    g.add(rod([c * 0.025, 0.115, s * 0.025], [c * R, cH + 0.012, s * R], 0.02, bk, 8, 0.013));
    castor(g, c * R, s * R, cH, bk);
  }
  g.add(cyl(0.032, 0.042, 0.07, bk, 0, 0.115, 0, 16), cyl(0.026, 0.026, seatY - 0.33, bk, 0, 0.15 + (seatY - 0.33) / 2, 0, 14));
  g.add(cyl(0.015, 0.015, 0.2, ch, 0, seatY - 0.17, 0, 12), box(0.2, 0.03, 0.22, bk, 0, seatY - 0.075, 0));
  const sw = w * 0.8, sd = d * 0.77;
  g.add(soft(sw, 0.06, sd, 0.03, f, 0, seatY - 0.062, 0.035, { crown: 0.014 }));
  const zb = -d / 2 + 0.04, a = 0.12, bT = 0.05;
  g.add(tube([[0, seatY - 0.078, -0.04], [0, seatY - 0.078, zb + 0.07], [0, seatY - 0.03, zb + 0.012], [0, seatY + 0.12, zb - 0.008], [0, seatY + 0.26, zb - 0.02]], 0.015, bk, 20, 8));
  g.add(backCushion(w * 0.72, bT, h, seatY + 0.1, zb - 0.02, a, f, 0, { crown: 0.014, r: 0.025 }));
  if (o.arms ?? true) for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.03);
    g.add(tube([[s * 0.09, seatY - 0.07, 0.02], [x - s * 0.03, seatY - 0.07, 0.02], [x, seatY - 0.04, 0.02], [x, seatY + 0.16, 0.02]], 0.011, bk, 14, 6));
    g.add(soft(0.055, 0.026, 0.24, 0.013, bk, x, seatY + 0.155, 0.02, { seg: 4 }));
  }
  return finish(g, ctx.size);
};

B.floor_cushion = ctx => {
  const { w, d, h, o } = args(ctx), g = group('floor_cushion'), col = o.color ?? '#c8b79e';
  const f = fabric(col, { weave: o.weave ?? 'linen' }), tr = fabric(new THREE.Color(col).multiplyScalar(0.78).getStyle(), { weave: 'plain' });
  if ((o.shape ?? 'square') === 'round') {
    const pts = []; for (let j = 0; j <= 14; j++) { const a = j / 14 * PI, c = -Math.cos(a); pts.push([w / 2 * Math.pow(Math.sin(a), 2 / 3.2), h / 2 + h / 2 * Math.sign(c) * Math.pow(Math.abs(c), 2 / 3.2)]); }
    pts[0][0] = pts[14][0] = 0; g.add(revolved(pts, f, 0, 0, 0, { seg: 44 }));
    g.add(mesh(new THREE.TorusGeometry(w / 2 - 0.003, 0.005, 6, 44), tr, 0, h / 2, 0)); g.children[1].rotation.x = PI / 2;
  } else {
    const cr = h * 0.22, bh = h - cr;
    g.add(soft(w - 0.006, bh, d - 0.006, bh / 2, f, 0, 0, 0, { crown: cr }));
    g.add(slab(w, 0.008, d, bh / 2 + 0.003, tr, 0, bh / 2 - 0.004, 0, { bevel: 0.003, cs: 6, bs: 1 }));        // piping
    g.add(boxB(0.14, 0.03, 0.006, tr, 0, bh / 2 - 0.015, d / 2 - 0.001));                                      // carrying strap
  }
  g.add(cyl(0.014, 0.014, 0.006, tr, 0, h - 0.002, 0, 14));                                                    // tuft button
  return finish(g, ctx.size);
};

// =====================================================================================================================
// TABLES
// =====================================================================================================================
const topM = (kind, wk) => kind === 'glass' ? glass(0xd6e6ea, 0.3) : kind === 'stone' ? stone('light') : fin(wk);
const ring = (R, r, m, x, y, z, seg = 30) => { const o = mesh(new THREE.TorusGeometry(R, r, 5, seg), m, x, y, z); o.rotation.x = PI / 2; return o; };
// slim metal frame: two side loops (leg - top bar - leg) of square tube s, joined by one rail under the top
function frameLegs(g, w, d, y1, m, s = 0.025, ix = 0.03, iz = ix, o = {}) {
  const lx = w / 2 - ix - s / 2, lz = d / 2 - iz - s / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) g.add(boxB(s, y1 - s - 0.004, s, m, sx * lx, 0.004, sz * lz), cyl(s * 0.45, s * 0.45, 0.004, felt(), sx * lx, 0.002, sz * lz, 10));
    g.add(box(s, s, 2 * lz + s, m, sx * lx, y1 - s / 2, 0));
    if (o.floor) g.add(box(s, s, 2 * lz - s, m, sx * lx, 0.004 + s / 2, 0));
  }
  g.add(box(2 * lx - s, s, s, m, 0, y1 - s / 2, o.railZ ?? -lz));
}
// wooden aprons between four legs (set back by `inset` from the edges), under y1
function aprons(g, w, d, y1, m, inset, hh = 0.06, t = 0.02) {
  for (const s of [-1, 1]) g.add(box(w - 2 * inset - t, hh, t, m, 0, y1 - hh / 2, s * (d / 2 - inset)), box(t, hh, d - 2 * inset - t, m, s * (w / 2 - inset), y1 - hh / 2, 0));
}

B.desk = ctx => {
  const { w, d, h, o } = args(ctx), g = group('desk'), wk = o.wood ?? 'oak', lk = o.legs ?? 'black', tT = 0.026, y1 = h - tT, wm = fin(wk);
  g.add(slab(w, tT, d, 0.014, wm, 0, y1, 0, { bevel: 0.004 }));
  if (lk === 'wood') { legs4(g, w, d, y1, fin(wk, true), { inset: 0.065, splay: 0.022, r: 0.025, r0: 0.014 }); aprons(g, w, d, y1, wm, 0.1, 0.055); }
  else frameLegs(g, w, d, y1, frameM(lk), 0.028, 0.035, 0.04);
  if (o.drawer) {
    const dw = w - 0.34, dh = 0.085, dd = d - 0.13, zf = d / 2 - 0.055, km = lk === 'wood' ? metal('brass') : frameM(lk);
    g.add(box(dw, dh, dd, wm, 0, y1 - dh / 2 - 0.0005, zf - dd / 2));
    for (const s of [-1, 1]) { g.add(slab(dw / 2 - 0.003, dh - 0.006, 0.016, 0.003, wm, s * dw / 4, y1 - dh + 0.002, zf + 0.008, { axis: 'z', bevel: 0.002, cs: 2, bs: 1 })); g.add(knob(km, s * dw / 4, y1 - dh / 2, zf + 0.016, 0.009, 'z', 0.016)); }
  }
  return finish(g, ctx.size);
};

B.standing_desk = ctx => {
  const { w, d, h, o } = args(ctx), g = group('standing_desk'), fm = frameM(o.legs ?? 'black'), tT = 0.025, y1 = h - tT, cx = cl(w / 2 - 0.17, 0.18, 0.62);
  g.add(slab(w, tT, d, 0.02, fin(o.wood ?? 'oak'), 0, y1, 0, { bevel: 0.004 }));
  const yc = y1 - 0.04, L = yc - 0.032;
  for (const s of [-1, 1]) {
    g.add(slab(0.075, 0.026, d - 0.03, 0.012, fm, s * cx, 0.006, 0, { cs: 3 }));
    for (const sz of [-1, 1]) g.add(cyl(0.018, 0.018, 0.006, felt(), s * cx, 0.003, sz * (d / 2 - 0.05), 12));
    g.add(boxB(0.085, L * 0.42, 0.055, fm, s * cx, 0.032, 0), boxB(0.072, L * 0.34, 0.044, fm, s * cx, 0.032 + L * 0.42, 0), boxB(0.06, L * 0.24 + 0.001, 0.034, fm, s * cx, 0.032 + L * 0.76, 0));
    g.add(box(0.05, 0.04, d - 0.14, fm, s * cx, y1 - 0.02, 0), box(0.1, 0.05, 0.13, fm, s * (cx - 0.02), yc - 0.03, 0));
  }
  g.add(box(2 * cx - 0.14, 0.035, 0.07, fm, 0, yc - 0.03, 0));
  g.add(box(0.12, 0.018, 0.04, plastic('#232427'), w / 2 - 0.2, y1 - 0.009, d / 2 - 0.035));                  // keypad
  g.add(box(w * 0.5, 0.008, 0.11, fm, 0, y1 - 0.11, -d / 2 + 0.1), box(w * 0.5, 0.05, 0.006, fm, 0, y1 - 0.085, -d / 2 + 0.152));   // cable tray
  for (const s of [-1, 1]) g.add(box(0.006, 0.11, 0.11, fm, s * w * 0.25, y1 - 0.055, -d / 2 + 0.1));
  return finish(g, ctx.size);
};

B.drawing_desk = ctx => {
  const { w, d, h, o } = args(ctx), g = group('drawing_desk'), wk = o.wood ?? 'birch', wm = fin(wk), wv = fin(wk, true), tT = 0.024;
  const topY = Math.min(h - 0.07, 0.72), y1 = topY - tT;
  g.add(slab(w, tT, d, 0.012, wm, 0, y1, 0, { bevel: 0.004 }));
  legs4(g, w, d, y1, wv, { inset: 0.06, splay: 0.025, r: 0.024, r0: 0.014 }); aprons(g, w, d, y1, wm, 0.1, 0.055);
  const bw = w * 0.64, bd = d - 0.07, bt = 0.018, th = Math.asin(cl((h - topY - bt - 0.004) / bd, 0, 0.9)), bx = -w / 2 + bw / 2 + 0.02, zh = d / 2 - 0.035;
  const bg = group(); bg.position.set(bx, topY + 0.003, zh); bg.rotation.x = th; g.add(bg);
  bg.add(slab(bw, bt, bd, 0.01, lacquer(WHITE, { rough: 0.6 }), 0, 0, -bd / 2, { bevel: 0.003 }));              // tilted board
  bg.add(box(bw, 0.014, 0.018, wm, 0, bt + 0.007, -0.012));                                                      // pencil ledge
  const sheet = box(Math.min(0.42, bw - 0.08), 0.0012, Math.min(0.297, bd - 0.1), paper('#fbf8f0'), -0.02, bt + 0.0012, -bd * 0.52); sheet.rotation.y = 0.05; bg.add(sheet);
  const sk = box(0.16, 0.0012, 0.11, lacquer('#c9b9a0', { rough: 0.9 }), bw * 0.28, bt + 0.0026, -bd * 0.74); sk.rotation.y = -0.2; bg.add(sk);
  const pc = cyl(0.0035, 0.0035, 0.17, lacquer('#c7aa78', { rough: 0.6 }), bw * 0.15, bt + 0.004, -0.026, 6); pc.rotation.z = PI / 2; bg.add(pc);
  const zs = zh - bd * 0.82 * Math.cos(th), ys = topY + 0.003 + bd * 0.82 * Math.sin(th);
  if (th > 0.03) for (const s of [-1, 1]) g.add(bar([bx + s * bw * 0.36, topY, zs + 0.05], [bx + s * bw * 0.36, ys, zs], 0.022, 0.012, wm));   // props
  const tx = w / 2 - (w - bw - 0.02) / 2;
  g.add(slab(0.075, 0.016, 0.23, 0.01, wm, tx, topY, 0.03, { bevel: 0.003, cs: 3 }));                           // pencil tray
  ['#30353a', '#b5694f', '#6f8291'].forEach((c, i) => { const p = cyl(0.0035, 0.0035, 0.175, lacquer(c, { rough: 0.6 }), tx - 0.018 + i * 0.018, topY + 0.02, 0.03 + i * 0.008, 6); p.rotation.x = PI / 2; g.add(p); });
  return finish(g, ctx.size);
};

B.wall_desk = ctx => {
  const { w, d, h, o } = args(ctx), g = group('wall_desk'), wk = o.wood ?? 'oak', wm = fin(wk), wv = fin(wk, true), t = 0.018;
  const cd = cl(d * 0.3, 0.1, 0.17), zc = -d / 2 + cd / 2, fl = d - cd, iw = w - 2 * t;
  for (const s of [-1, 1]) g.add(brd(t, h, cd, wv, s * (w / 2 - t / 2), 0, zc, 'x'));
  g.add(brd(iw, t, cd, wm, 0, h - t, zc), brd(iw, t, cd, wm, 0, 0, zc), boxB(iw, h - 2 * t, 0.005, wm, 0, t, -d / 2 + 0.0035));
  const fh = h - t - fl - 0.004; if (fh > 0.015) g.add(brd(iw - 0.002, fh, 0.016, wm, 0, h - t - fh, -d / 2 + cd - 0.009, 'z'));
  const dx = -iw * 0.16;
  g.add(boxB(0.012, h - 2 * t, cd - 0.03, wm, dx, t, zc - 0.008), box(iw / 2 - dx - 0.006, 0.012, cd - 0.03, wm, (iw / 2 + dx + 0.006) / 2, h * 0.52, zc - 0.008));
  g.add(slab(iw - 0.004, t, fl, 0.008, wm, 0, 0, -d / 2 + cd + fl / 2, { bevel: 0.003, cs: 3 }));                // flap (open, horizontal)
  for (const s of [-1, 1]) g.add(rod([s * (iw / 2 - 0.008), h * 0.72, -d / 2 + cd - 0.03], [s * (iw / 2 - 0.008), t, d / 2 - fl * 0.3], 0.003, metal('black'), 6));
  if (o.fill ?? true) {
    const R = rng(7); bookRow(g, -iw / 2 + 0.004, dx - 0.012, t, -d / 2 + 0.008, cd - 0.035, h - 2 * t - 0.03, R, { h: Math.min(0.23, h - 2 * t - 0.04) });
    bookStack(g, (iw / 2 + dx) / 2, h * 0.52 + 0.006, zc - 0.012, 2, R, { w: 0.17, d: cd - 0.05 });
    const lx = Math.min(0.31, iw * 0.5), lz = Math.min(0.215, fl * 0.75);
    g.add(slab(lx, 0.016, lz, 0.012, metal('alu'), iw * 0.12, t + 0.0005, d / 2 - 0.05 - lz / 2, { bevel: 0.003, cs: 3 }));   // closed laptop
  }
  return finish(g, ctx.size);
};

function roundTable(g, cx, cz, R, H, top, wk, rot = 0) {
  const tm = topM(top, wk), tT = top === 'glass' ? 0.01 : top === 'stone' ? 0.02 : 0.024, y1 = H - tT;
  g.add(disc(R, tT, tm, cx, y1, cz, top === 'wood' ? { bevel: 0.008, seg: 44 } : { bevel: 0.003, seg: 40, bs: 1 }));
  if (top === 'wood') {
    const wv = fin(wk, true); g.add(cyl(R * 0.7, R * 0.66, 0.03, fin(wk), cx, y1 - 0.015, cz, 28));
    for (let k = 0; k < 3; k++) { const a = PI / 2 + k * 2 * PI / 3 + rot, c = Math.cos(a), s = Math.sin(a);
      g.add(leg([cx + c * R * 0.85, 0, cz + s * R * 0.85], [cx + c * R * 0.58, y1 - 0.004, cz + s * R * 0.58], 0.012, 0.02, wv)); }
  } else {
    const fm = metal('black'), r = 0.007;
    g.add(ring(R * 0.9, r, fm, cx, y1 - r, cz), ring(R * 0.9, r * 0.8, fm, cx, Math.min(0.09, H * 0.25), cz));
    for (let k = 0; k < 4; k++) { const a = PI / 4 + k * PI / 2 + rot; g.add(cyl(r, r, y1 - r, fm, cx + Math.cos(a) * R * 0.9, (y1 - r) / 2, cz + Math.sin(a) * R * 0.9, 8)); }
  }
}
B.coffee_table = ctx => {
  const { w, d, h, o } = args(ctx), g = group('coffee_table'), wk = o.wood ?? 'oak', top = o.top ?? 'wood', shape = o.shape ?? 'round', wm = fin(wk);
  if (shape === 'round') roundTable(g, 0, 0, w / 2, h, top, wk);
  else if (shape === 'nest') { const m = Math.min(w, d), R1 = m * 0.36, R2 = m * 0.26; roundTable(g, -w / 2 + R1, -d / 2 + R1, R1, h, top, wk); roundTable(g, w / 2 - R2, d / 2 - R2, R2, h * 0.8, top, wk, PI / 3); }
  else {
    const tT = top === 'glass' ? 0.01 : top === 'stone' ? 0.02 : 0.025, y1 = h - tT, sy = Math.min(0.14, h * 0.32);
    g.add(slab(w, tT, d, 0.035, topM(top, wk), 0, y1, 0, { bevel: top === 'wood' ? 0.006 : 0.003, cs: 6 }));
    if (top === 'wood') {
      legs4(g, w, d, y1, fin(wk, true), { inset: 0.07, splay: 0.018, r: 0.022, r0: 0.014 }); aprons(g, w, d, y1, wm, 0.1, 0.045);
      const n = Math.max(3, Math.floor((d - 0.2) / 0.06)), pitch = (d - 0.2) / n;
      for (let i = 0; i < n; i++) g.add(box(w - 0.17, 0.014, pitch * 0.68, wm, 0, sy + 0.007, -(d - 0.2) / 2 + pitch * (i + 0.5)));
      for (const s of [-1, 1]) g.add(box(0.03, 0.026, d - 0.16, wm, s * (w / 2 - 0.085), sy - 0.013, 0));
    } else {
      const fm = metal('black'); frameLegs(g, w, d, y1, fm, 0.018, 0.03, 0.03, { railZ: 0 });
      for (const s of [-1, 1]) g.add(box(w - 0.096, 0.018, 0.018, fm, 0, y1 - 0.009, s * (d / 2 - 0.039)), box(w - 0.096, 0.018, 0.018, fm, 0, sy - 0.009, s * (d / 2 - 0.039)));
      g.add(slab(w - 0.1, 0.016, d - 0.062, 0.004, wm, 0, sy, 0, { bevel: 0.002, cs: 2 }));
    }
  }
  return finish(g, ctx.size);
};

B.side_table = ctx => {
  const { w, h, o } = args(ctx), g = group('side_table'), fk = o.finish ?? 'oak', R = w / 2, isWood = WOODS.includes(fk) && fk !== 'black';
  const fm = isWood ? metal('black') : metal(fk), tripod = (o.base ?? 'stem') === 'tripod';
  let y1;
  if (isWood) { y1 = h - 0.02; g.add(disc(R, 0.02, fin(fk), 0, y1, 0, { bevel: 0.007 })); }
  else { y1 = h - 0.028; g.add(revolved([[0, 0], [R - 0.006, 0], [R, 0.006], [R, 0.028], [R - 0.005, 0.028], [R - 0.005, 0.007], [0, 0.007]], fm, 0, y1, 0, { seg: 44 })); }
  if (tripod) {
    const lm = isWood ? fin(fk, true) : fm; g.add(cyl(R * 0.4, R * 0.34, 0.03, lm, 0, y1 - 0.015, 0, 20));
    for (let k = 0; k < 3; k++) { const a = PI / 2 + k * 2 * PI / 3, c = Math.cos(a), s = Math.sin(a); g.add(leg([c * R * 0.9, 0, s * R * 0.9], [c * R * 0.26, y1 - 0.004, s * R * 0.26], 0.01, 0.016, lm)); }
  } else {
    g.add(disc(R * 0.64, 0.012, fm, 0, 0, 0, { bevel: 0.004 }), cyl(0.011, 0.011, y1 - 0.01, fm, 0, 0.01 + (y1 - 0.01) / 2, 0, 12), cyl(0.045, 0.03, 0.014, fm, 0, y1 - 0.007, 0, 16));
  }
  return finish(g, ctx.size);
};

B.console_table = ctx => {
  const { w, d, h, o } = args(ctx), g = group('console_table'), wk = o.wood ?? 'oak', lk = o.legs ?? 'black', wm = fin(wk), tT = 0.022, y1 = h - tT, sy = Math.min(0.17, h * 0.25);
  g.add(slab(w, tT, d, 0.008, wm, 0, y1, 0, { bevel: 0.004 }));
  if (lk === 'wood') {
    legs4(g, w, d, y1, fin(wk, true), { inset: 0.03, splay: 0, r: 0.016, r0: 0.012, square: true }); aprons(g, w, d, y1, wm, 0.03, 0.05, 0.016);
    for (const s of [-1, 1]) g.add(box(0.016, 0.03, d - 0.076, wm, s * (w / 2 - 0.03), sy - 0.015, 0));
    g.add(slab(w - 0.08, 0.018, d - 0.04, 0.004, wm, 0, sy, 0, { bevel: 0.003, cs: 2 }));
  } else {
    const fm = frameM(lk), s = 0.02; frameLegs(g, w, d, y1, fm, s, 0.012, 0.012, { railZ: 0 });
    for (const sx of [-1, 1]) g.add(box(s, s, d - 0.024 - 2 * s, fm, sx * (w / 2 - 0.012 - s / 2), sy - s / 2, 0));
    g.add(slab(w - 0.024 - 2 * s - 0.002, 0.018, d - 0.03, 0.003, wm, 0, sy - 0.019, 0, { bevel: 0.002, cs: 2 }));
  }
  return finish(g, ctx.size);
};

B.dining_table_round = ctx => {
  const { w, h, o } = args(ctx), g = group('dining_table_round'), tk = o.wood ?? 'oak', bk = o.base ?? 'black', R = w / 2, tT = 0.026, y1 = h - tT;
  g.add(disc(R, tT, fin(tk), 0, y1, 0, { bevel: 0.009, seg: 56 }));
  const bm = bk === 'wood' ? fin(tk, true) : bk === 'white' ? lacquer(WHITE, { rough: 0.4 }) : lacquer('#202123', { rough: 0.45 }), Rb = Math.min(R * 0.6, 0.3);
  const pts = [[0, 0], [Rb, 0], [Rb, 0.01], ...spline2([[Rb * 0.93, 0.02], [Rb * 0.5, 0.045], [0.07, 0.13], [0.045, 0.3], [0.04, y1 * 0.6], [0.05, y1 - 0.14], [0.1, y1 - 0.04], [0.17, y1 - 0.008]], 22), [0.17, y1]];
  g.add(revolved(pts, bm, 0, 0, 0, { seg: 36 }));
  return finish(g, ctx.size);
};

B.dining_table_rect = ctx => {
  const { w, d, h, o } = args(ctx), g = group('dining_table_rect'), wk = o.wood ?? 'oak', wm = fin(wk), tT = 0.028, y1 = h - tT;
  g.add(slab(w, tT, d, 0.02, wm, 0, y1, 0, { bevel: 0.005 }));
  const lk = o.legs ?? 'wood';
  if (lk === 'wood') { legs4(g, w, d, y1, fin(wk, true), { inset: 0.055, splay: 0.012, r: 0.027, r0: 0.018, square: true }); aprons(g, w, d, y1, wm, 0.075, 0.07); }
  else frameLegs(g, w, d, y1, frameM(lk), 0.035, 0.05, 0.05, { railZ: 0 });
  return finish(g, ctx.size);
};

B.bar_table = ctx => {
  const { w, d, h, o } = args(ctx), g = group('bar_table'), fm = frameM(o.legs ?? 'black'), tT = 0.03, y1 = h - tT, s = 0.03, lz = d / 2 - 0.02 - s / 2;
  g.add(slab(w, tT, d, 0.01, fin(o.wood ?? 'oak'), 0, y1, 0, { bevel: 0.005 }));
  frameLegs(g, w, d, y1, fm, s, 0.05, 0.02, { floor: true, railZ: 0 });
  const rl = w - 0.1 - 2 * s;
  g.add(box(rl, s * 0.8, s * 0.8, fm, 0, h * 0.25, lz), box(rl, s * 0.8, s * 0.8, fm, 0, h * 0.25, -lz));     // footrests
  return finish(g, ctx.size);
};

B.kitchen_cart = ctx => {
  const { w, d, h, o } = args(ctx), g = group('kitchen_cart'), ck = o.color ?? 'white', wk = o.wood ?? 'oak', wm = fin(wk), fm = fin(ck, true), fh = fin(ck);
  const cH = 0.075, hw = 0.04, bw = w - hw, bx = -hw / 2, ps = 0.028, tT = 0.03, y1 = h - tT, px = bw / 2 - ps / 2 - 0.012, pz = d / 2 - ps / 2 - 0.012, st = metal('steel');
  g.add(slab(bw, tT, d, 0.012, wm, bx, y1, 0, { bevel: 0.005 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { g.add(boxB(ps, y1 - cH, ps, fm, bx + sx * px, cH, sz * pz)); castor(g, bx + sx * px, sz * (pz - 0.005), cH, st); }
  const ym = cH + (y1 - cH) * 0.5, yb = cH + 0.035;
  for (const y of [y1 - 0.025, ym, yb]) {
    for (const s of [-1, 1]) g.add(box(2 * px - ps, 0.04, 0.016, fh, bx, y, s * pz), box(0.016, 0.04, 2 * pz - ps, fh, bx + s * px, y, 0));
  }
  g.add(boxB(2 * px - ps, 0.014, 2 * pz - 0.016, fh, bx, yb - 0.012, 0));                                         // bottom shelf
  const n = 5, pitch = (2 * pz - 0.016) / n;
  for (let i = 0; i < n; i++) g.add(box(2 * px - ps, 0.012, pitch * 0.72, wm, bx, ym - 0.008, -(2 * pz - 0.016) / 2 + pitch * (i + 0.5)));   // slatted middle shelf
  const hx = w / 2 - 0.011, hy = y1 - 0.06;
  g.add(rod([hx, hy, -pz + 0.02], [hx, hy, pz - 0.02], 0.009, st, 10));
  for (const s of [-1, 1]) g.add(rod([bx + px, hy, s * (pz - 0.03)], [hx, hy, s * (pz - 0.03)], 0.006, st, 8));
  return finish(g, ctx.size);
};

B.bedside_shelf = ctx => {
  const { w, h, o } = args(ctx), d = ctx.size[1] - (o.drawer ? 0.012 : 0), g = group('bedside_shelf'), wk = o.wood ?? 'oak', wm = fin(wk), t = Math.min(0.015, h * 0.12);
  for (const s of [-1, 1]) g.add(brd(t, h, d, fin(wk, true), s * (w / 2 - t / 2), 0, 0, 'x'));
  g.add(brd(w - 2 * t, t, d, wm, 0, h - t, 0), brd(w - 2 * t, t, d, wm, 0, 0, 0), boxB(w - 2 * t, h - 2 * t, 0.006, wm, 0, t, -d / 2 + 0.004));
  if (o.drawer) { g.add(brd(w - 2 * t - 0.004, h - 2 * t - 0.004, 0.014, wm, 0, t + 0.002, d / 2 - 0.009, 'z')); g.add(knob(metal('brass'), 0, h / 2, d / 2 - 0.002, 0.008, 'z', 0.012)); }
  return finish(g, ctx.size);
};

// =====================================================================================================================
// STORAGE
// =====================================================================================================================
const binM = () => fabric('#a59e91', { weave: 'plain' });
const pot = () => ceramic('#ebe5d8');
// contents of one compartment (x0..x1, standing on y, zb..zf deep, ch clear height), chosen by the random stream R
function fillCell(g, x0, x1, y, zb, zf, ch, R, o = {}) {
  const k = R(), cw = x1 - x0, cx = (x0 + x1) / 2, dz = zf - zb, zc = (zb + zf) / 2, bd = Math.min(dz - 0.03, 0.24);
  if (k < (o.empty ?? 0.15)) return;
  const zbk = o.center ? zc - bd / 2 : zb + 0.03;
  if (k < 0.56) {
    const end = bookRow(g, x0 + 0.004, x0 + Math.min(cw * (0.55 + R() * 0.43), 0.34), y, zbk, bd, ch - 0.02, R, { h: Math.min(0.27, ch - 0.03), pal: 5 });
    if (x1 - end > 0.14 && R() < 0.5) vase(g, (end + x1) / 2 + 0.02, y, zc, Math.min(ch * 0.5, 0.15), pot(), { bowl: R() < 0.4 });
  } else if (k < 0.74) bin(g, cw - 0.02, ch - 0.04, dz - 0.03, binM(), cx, y, zc);
  else if (k < 0.88) {
    const top = bookStack(g, cx - cw * 0.14, y, zc, 2 + (R() * 3 | 0), R, { w: Math.min(0.21, cw * 0.6), d: Math.min(0.27, dz * 0.72) });
    if (R() < 0.6 && ch > 0.2) vase(g, cx + cw * 0.26, y, zc, Math.min(ch * 0.55, 0.17), bookM(2));
    else if (ch - (top - y) > 0.1) vase(g, cx - cw * 0.14, top, zc, 0.05, pot(), { bowl: true, r: 0.06 });
  } else vase(g, cx, y, zc, Math.min(ch * 0.72, 0.24), R() < 0.5 ? pot() : bookM(2), { r: Math.min(ch * 0.2, 0.075) });
}
// KALLAX-like cube shelf: thick outer frame, thin dividers, open from both sides (opts.frame / opts.inner: board thickness in metres)
function cubeShelf(ctx, name, dflt) {
  const { w, d, h, o } = args(ctx), g = group(name), ck = o.color ?? 'white', hm = fin(ck), vm = fin(ck, true);
  const cols = Math.max(1, Math.round(o.cols ?? dflt.cols)), rows = Math.max(1, Math.round(o.rows ?? dflt.rows));
  const to = o.frame ?? cl(Math.min(w / cols, h / rows) * 0.1, 0.02, 0.039), ti = o.inner ?? 0.016, cw = (w - 2 * to - (cols - 1) * ti) / cols, ch = (h - 2 * to - (rows - 1) * ti) / rows;
  g.add(brd(w, to, d, hm, 0, h - to, 0), brd(w, to, d, hm, 0, 0, 0));
  for (const s of [-1, 1]) g.add(brd(to, h - 2 * to, d, vm, s * (w / 2 - to / 2), to, 0, 'x'));
  for (let r = 1; r < rows; r++) g.add(boxB(w - 2 * to, ti, d - 0.004, hm, 0, to + r * ch + (r - 1) * ti, 0));
  for (let c = 1; c < cols; c++) g.add(boxB(ti, h - 2 * to, d - 0.007, vm, -w / 2 + to + c * cw + (c - 1) * ti + ti / 2, to, 0));
  if (o.fill ?? dflt.fill) {
    const R = rng(o.seed ?? (cols * 31 + rows * 7 + 5));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x0 = -w / 2 + to + c * (cw + ti);
      fillCell(g, x0, x0 + cw, to + r * (ch + ti), -d / 2 + 0.006, d / 2 - 0.006, ch, R, { center: dflt.both, empty: dflt.both ? 0.3 : 0.15 }); }
  }
  return finish(g, ctx.size);
}
B.shelf_unit = ctx => cubeShelf(ctx, 'shelf_unit', { cols: 2, rows: 4, fill: true });
B.room_divider_shelf = ctx => cubeShelf(ctx, 'room_divider_shelf', { cols: 4, rows: 4, fill: true, both: true });

B.bookcase = ctx => {
  const { w, d, h, o } = args(ctx), g = group('bookcase'), ck = o.color ?? 'white', hm = fin(ck), vm = fin(ck, true), t = 0.018, pl = Math.min(0.07, h * 0.1);
  for (const s of [-1, 1]) g.add(brd(t, h, d, vm, s * (w / 2 - t / 2), 0, 0, 'x'));
  const iw = w - 2 * t, ih = h - pl - t, n = Math.max(1, Math.round(o.shelves ?? ih / 0.325)), pitch = ih / n;
  g.add(brd(iw, t, d - 0.002, hm, 0, h - t, -0.001), boxB(iw, pl, 0.016, hm, 0, 0, d / 2 - 0.03), boxB(iw, ih, 0.004, hm, 0, pl, -d / 2 + 0.006));
  for (let i = 0; i < n; i++) g.add(boxB(iw, t, d - 0.02, hm, 0, pl + i * pitch, -0.003));
  if (o.fill ?? true) {
    const R = rng(o.seed ?? 11), x0 = -iw / 2 + 0.003, x1 = iw / 2 - 0.003, zb = -d / 2 + 0.03, bd = d - 0.06;
    for (let i = 0; i < n; i++) {
      const y = pl + i * pitch + t, ch = pitch - t, k = R();
      if (k < 0.7) {
        const end = bookRow(g, x0, x0 + Math.min((x1 - x0) * (0.55 + R() * 0.45), 0.78), y, zb, bd, ch - 0.02, R, { h: Math.min(0.27, ch - 0.035), pal: 5 });
        if (x1 - end > 0.16) { if (R() < 0.5) vase(g, (end + x1) / 2 + 0.02, y, 0, Math.min(ch * 0.55, 0.17), R() < 0.5 ? pot() : bookM(2)); else bookStack(g, x1 - 0.12, y, 0, 2 + (R() * 2 | 0), R, { w: 0.19, d: Math.min(0.24, bd) }); }
      } else if (k < 0.85) { bin(g, iw * 0.42, Math.min(ch - 0.06, 0.2), d - 0.06, binM(), -iw * 0.24, y, 0); vase(g, iw * 0.25, y, 0, Math.min(ch * 0.6, 0.2), pot()); }
      else { const top = bookStack(g, -iw * 0.2, y, 0, 3, R, { w: 0.21, d: Math.min(0.25, bd) }); vase(g, -iw * 0.2, top, 0, 0.05, pot(), { bowl: true, r: 0.065 }); framed(g, 0.18, Math.min(0.24, ch - 0.04), iw * 0.2, y, -0.02, fin('black'), R, 0.12); }
    }
  }
  return finish(g, ctx.size);
};

// door / drawer front; cane = wooden frame with cane webbing
function front(g, fw, fh, m, x, y0, zc, o = {}) {
  if (o.cane) {
    const s = Math.min(0.045, fw * 0.2), t = 0.018;
    for (const k of [-1, 1]) g.add(brd(s, fh, t, o.vm, x + k * (fw / 2 - s / 2), y0, zc, 'z'));
    g.add(brd(fw - 2 * s, s, t, o.hm, x, y0, zc, 'z'), brd(fw - 2 * s, s, t, o.hm, x, y0 + fh - s, zc, 'z'));
    g.add(quad(fw - 2 * s, fh - 2 * s, cane(28), x, y0 + fh / 2, zc + 0.003));
  } else g.add(slab(fw, fh, 0.018, 0.003, m, x, y0, zc, { axis: 'z', bevel: 0.002, cs: 2, bs: 1 }));
}
B.sideboard = ctx => {
  const { w, h, o } = args(ctx), d = ctx.size[1] - 0.017, g = group('sideboard'), wk = o.wood ?? 'oak', fk = o.fronts ?? 'wood', hm = fin(wk), vm = fin(wk, true), t = 0.02, gap = 0.003;
  const legH = cl(h * 0.2, 0.08, 0.17), bh = h - legH, n = Math.max(1, Math.round(o.doors ?? (w >= 1.5 ? 4 : w >= 1.0 ? 3 : 2)));
  g.add(slab(w, t, d, 0.004, hm, 0, h - t, 0, { bevel: 0.003, cs: 2 }), brd(w - 2 * t, t, d - 0.004, hm, 0, legH, 0));
  for (const s of [-1, 1]) g.add(brd(t, bh - t, d, vm, s * (w / 2 - t / 2), legH, 0, 'x'));
  g.add(boxB(w - 2 * t, bh - 2 * t, d - 0.034, dark(), 0, legH + t, -0.004), boxB(w - 2 * t, bh - 2 * t, 0.006, hm, 0, legH + t, -d / 2 + 0.005));
  const dw = (w - 2 * t - gap * (n + 1)) / n, dh = bh - 2 * t - 2 * gap, y0 = legH + t + gap, zc = d / 2 - 0.01, fm = fk === 'white' ? fin('white') : vm, km = metal('brass');
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + t + gap + dw / 2 + i * (dw + gap), side = (n % 2 && i === n - 1) ? -1 : (i % 2 ? -1 : 1);
    front(g, dw, dh, fm, x, y0, zc, { cane: fk === 'cane', vm, hm });
    g.add(knob(km, x + side * (dw / 2 - 0.026), y0 + dh * 0.6, zc + 0.009, 0.01));
  }
  if ((o.legs ?? 'wood') === 'black') { const fmm = metal('black'); frameLegs(g, w - 0.12, d - 0.08, legH, fmm, 0.02, 0, 0, { floor: true, railZ: 0 }); }
  else {
    const xs = w > 1.3 ? [-(w / 2 - 0.1), 0, w / 2 - 0.1] : [-(w / 2 - 0.1), w / 2 - 0.1];
    for (const x of xs) for (const sz of [-1, 1]) g.add(leg([x + Math.sign(x) * 0.022, 0, sz * (d / 2 - 0.05)], [x, legH, sz * (d / 2 - 0.075)], 0.013, 0.021, vm));
    for (const sz of [-1, 1]) g.add(box(w - 0.2, 0.028, 0.022, hm, 0, legH - 0.014, sz * (d / 2 - 0.075)));
  }
  return finish(g, ctx.size);
};

B.tv_bench = ctx => {
  const { w, d, h, o } = args(ctx), g = group('tv_bench'), wk = o.wood ?? 'oak', fk = o.fronts ?? 'wood', hm = fin(wk), vm = fin(wk, true), t = 0.018, gap = 0.003;
  const legH = cl(h * 0.24, 0.04, 0.1), bh = h - legH, iw = w - 2 * t, ih = bh - 2 * t, nw = iw * 0.36, yb = legH + t;
  g.add(slab(w, t, d, 0.004, hm, 0, h - t, 0, { bevel: 0.003, cs: 2 }), brd(iw, t, d - 0.004, hm, 0, legH, 0), boxB(iw, ih, 0.006, hm, 0, yb, -d / 2 + 0.005));
  for (const s of [-1, 1]) {
    g.add(brd(t, bh - t, d, vm, s * (w / 2 - t / 2), legH, 0, 'x'), boxB(t, ih, d - 0.02, vm, s * (nw / 2 + t / 2), yb, -0.004));
    const fw = (iw - nw) / 2 - t - 2 * gap, xc = s * (nw / 2 + t + gap + fw / 2);
    g.add(boxB(fw + 2 * gap, ih, d - 0.036, dark(), xc, yb, -0.005));
    front(g, fw, ih - 2 * gap - 0.014, fk === 'white' ? fin('white') : fk === 'black' ? fin('black') : hm, xc, yb + gap, d / 2 - 0.01, { cane: fk === 'cane', vm, hm });
  }
  g.add(boxB(nw, 0.014, d - 0.05, hm, 0, yb + ih * 0.5 - 0.007, -0.012));                                          // niche shelf
  g.add(slab(nw * 0.62, Math.min(0.04, ih * 0.3), d * 0.5, 0.008, plastic('#17181a'), -nw * 0.1, yb + 0.001, 0, { bevel: 0.003, cs: 3 }));   // receiver
  bookStack(g, nw * 0.12, yb + ih * 0.5 + 0.007, 0, 2, rng(4), { w: Math.min(0.2, nw * 0.5), d: Math.min(0.15, d * 0.4) });
  const xs = w > 1.3 ? [-(w / 2 - 0.09), 0, w / 2 - 0.09] : [-(w / 2 - 0.09), w / 2 - 0.09];
  for (const x of xs) for (const sz of [-1, 1]) g.add(leg([x + Math.sign(x) * 0.012, 0, sz * (d / 2 - 0.05)], [x, legH + 0.004, sz * (d / 2 - 0.065)], 0.013, 0.02, vm));
  return finish(g, ctx.size);
};

// MALM-like chest: sides to the floor, recessed plinth, inset drawer fronts with a grip gap (or knobs)
function chest(ctx, name, nDflt) {
  const { w, h, o } = args(ctx), d = ctx.size[1] - ((o.handles ?? 'grip') === 'grip' ? 0 : 0.017), g = group(name), ck = o.color ?? 'white', hm = fin(ck), vm = fin(ck, true), t = 0.02, pl = Math.min(0.06, h * 0.08), gap = 0.004;
  const n = Math.max(1, Math.round(o.drawers ?? nDflt(h))), grip = (o.handles ?? 'grip') === 'grip', av = h - t - pl;
  g.add(slab(w, t, d, 0.004, hm, 0, h - t, 0, { bevel: 0.003, cs: 2 }));
  for (const s of [-1, 1]) g.add(brd(t, h - t, d - 0.002, vm, s * (w / 2 - t / 2), 0, -0.001, 'x'));
  g.add(boxB(w - 2 * t, pl, 0.016, hm, 0, 0, d / 2 - 0.04), boxB(w - 2 * t, av, d - 0.032, dark(), 0, pl, -0.005), boxB(w - 2 * t, av, 0.006, hm, 0, pl, -d / 2 + 0.004));
  const fh = (av - (n + 1) * gap) / n, fw = w - 2 * t - 2 * gap, km = metal('brass');
  for (let i = 0; i < n; i++) {
    const y0 = pl + gap + i * (fh + gap);
    g.add(slab(fw, fh - (grip ? 0.016 : 0), 0.018, 0.003, hm, 0, y0, d / 2 - 0.01, { axis: 'z', bevel: 0.002, cs: 2, bs: 1 }));
    if (!grip) for (const x of (fw > 0.6 ? [-fw * 0.27, fw * 0.27] : [0])) g.add(knob(km, x, y0 + fh / 2, d / 2 - 0.001, 0.01));
  }
  return finish(g, ctx.size);
}
B.dresser = ctx => chest(ctx, 'dresser', h => (h - 0.08) / 0.23);
B.drawer_tower = ctx => chest(ctx, 'drawer_tower', h => (h - 0.08) / 0.19);

B.wall_shelf = ctx => {
  const { w, d, h, o } = args(ctx), g = group('wall_shelf'), r = Math.min(0.014, d * 0.1);
  g.add(slab(w, h, d, [0.002, 0.002, r, r], fin(o.wood ?? 'oak'), 0, 0, 0, { bevel: Math.min(0.004, h * 0.2), cs: 6, bs: 3 }));
  const out = finish(g, ctx.size);
  if (o.fill) {
    const ex = group('fill'), R = rng(5), x0 = -w / 2 + Math.min(0.06, w * 0.08);
    const end = bookRow(ex, x0, x0 + Math.min(0.3, w * 0.38), h, -d / 2 + 0.012, d - 0.03, 0.26, R, { h: 0.22 });
    if (w / 2 - end > 0.3) { vase(ex, w * 0.3, h, 0, 0.15, pot()); bookStack(ex, (end + w * 0.3) / 2 + 0.02, h, 0, 2, R, { w: 0.18, d: Math.min(0.14, d - 0.03) }); }
    else if (w / 2 - end > 0.12) vase(ex, (end + w / 2) / 2, h, 0, 0.13, pot());
    out.add(ex);
  }
  return out;
};

B.picture_ledge = ctx => {
  const { w, d, h, o } = args(ctx), g = group('picture_ledge'), m = fin(o.color ?? 'white'), t = Math.min(0.012, h * 0.3);
  g.add(slab(w, t, d, 0.003, m, 0, 0, 0, { bevel: 0.002, cs: 2 }), slab(w, h - t, t, 0.003, m, 0, t - 0.001, -d / 2 + t / 2, { axis: 'z', bevel: 0.002, cs: 2 }), slab(w, Math.min(0.02, (h - t) * 0.45), t * 0.8, 0.003, m, 0, t - 0.001, d / 2 - t * 0.4, { axis: 'z', bevel: 0.002, cs: 2 }));
  g.add(box(w - 0.02, 0.0015, 0.006, dark(), 0, t + 0.0003, d / 2 - t * 0.8 - 0.012));                                        // groove that holds the frames
  const out = finish(g, ctx.size);
  if (o.fill) {
    const ex = group('fill'), R = rng(8), zf = d / 2 - t * 0.8 - 0.016, fm = [fin('black'), fin('oak'), fin('white')];
    let x = -w / 2 + 0.06;
    for (let i = 0; x < w / 2 - 0.2 && i < 6; i++) { const fw = 0.18 + R() * 0.16, fh = fw * (1.25 + R() * 0.2); if (x + fw > w / 2 - 0.04) break;
      framed(ex, fw, fh, x + fw / 2, t, zf, fm[i % 3], R, Math.asin(cl((zf + d / 2 - t - 0.014) / fh, 0, 0.5))); x += fw + 0.03 + R() * 0.06; }
    out.add(ex);
  }
  return out;
};

B.wall_cabinet = ctx => {
  const { w, h, o } = args(ctx), d = ctx.size[1] - ((o.knobs ?? true) ? 0.014 : 0), g = group('wall_cabinet'), ck = o.color ?? 'white', hm = fin(ck), vm = fin(ck, true), gap = 0.003, n = w > 0.55 ? 2 : 1;
  g.add(brd(w, h, d - 0.021, hm, 0, 0, -0.0105), boxB(w - 0.02, h - 0.004, 0.002, dark(), 0, 0.002, d / 2 - 0.02));
  const dw = (w - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) { const x = -w / 2 + dw / 2 + i * (dw + gap);
    g.add(slab(dw, h, 0.018, 0.003, vm, x, 0, d / 2 - 0.009, { axis: 'z', bevel: 0.002, cs: 2, bs: 1 }));
    if (o.knobs ?? true) g.add(knob(metal('brass'), x + (n === 1 ? 1 : i ? -1 : 1) * (dw / 2 - 0.03), Math.min(0.05, h * 0.2), d / 2, 0.008, 'z', 0.014)); }
  return finish(g, ctx.size);
};

B.string_shelf = ctx => {
  const { w, d, h, o } = args(ctx), g = group('string_shelf'), mk = o.metal ?? 'white', m = mk === 'white' ? lacquer(WHITE, { rough: 0.45 }) : metal(mk), wm = fin(o.wood ?? 'oak');
  const n = Math.max(3, Math.round(h / 0.1)), ry = i => 0.004 + i * (h - 0.008) / n, s = 0.008;
  for (const k of [-1, 1]) {
    const x = k * (w / 2 - s / 2);
    g.add(boxB(s, h, s, m, x, 0, -d / 2 + s / 2), boxB(s, h, s, m, x, 0, d / 2 - s / 2));
    for (let i = 0; i <= n; i++) g.add(box(0.005, s, d - 2 * s, m, x, ry(i), 0));
  }
  const lev = [0.04, 0.37, 0.7].map(f => ry(Math.round(f * n))), sw = w - 2 * s - 0.004, st = 0.016;
  for (const y of lev) { g.add(slab(sw, st, d - 0.004, 0.003, wm, 0, y + 0.004, 0, { bevel: 0.002, cs: 2 })); for (const k of [-1, 1]) g.add(boxB(0.003, 0.03, d - 0.004, m, k * (sw / 2 - 0.0015), y + 0.004 + st, 0)); }
  if (o.fill ?? true) {
    const R = rng(3), x0 = -sw / 2 + 0.008, x1 = sw / 2 - 0.008, zb = -d / 2 + 0.02, ch = Math.min(lev[1] - lev[0] - 0.03, 0.29), top = y => y + 0.004 + st;
    const e0 = bookRow(g, x0, x0 + (x1 - x0) * 0.6, top(lev[0]), zb, d - 0.06, ch, R, { h: Math.min(0.25, ch), pal: 4 });
    if (x1 - e0 > 0.2) bin(g, Math.min(0.24, x1 - e0 - 0.04), Math.min(0.16, ch), d - 0.08, binM(), x1 - Math.min(0.24, x1 - e0 - 0.04) / 2 - 0.01, top(lev[0]), 0);
    const tp = bookStack(g, x0 + 0.12, top(lev[1]), 0, 3, R, { w: 0.2, d: Math.min(0.24, d - 0.06), pal: 4 });
    vase(g, x0 + 0.12, tp, 0, 0.045, pot(), { bowl: true, r: 0.06 });
    bookRow(g, x1 - (x1 - x0) * 0.42, x1, top(lev[1]), zb, d - 0.06, ch, R, { h: Math.min(0.23, ch), lean: false, pal: 4 });
    framed(g, Math.min(0.2, sw * 0.3), Math.min(0.26, h - top(lev[2]) - 0.02), x0 + sw * 0.2, top(lev[2]), -d / 2 + 0.07, fin('black'), R, 0.16);
    vase(g, sw * 0.12, top(lev[2]), 0, Math.min(0.2, h - top(lev[2]) - 0.02), pot());
    vase(g, sw * 0.32, top(lev[2]), 0.02, Math.min(0.1, h - top(lev[2]) - 0.02), bookM(2), { r: 0.045 });
  }
  return finish(g, ctx.size);
};

// garment on a hanger: the fabric hangs in the y/z plane (seen from the side of the rail), shoulders at yTop
function garment(g, x, yTop, len, wd, thick, m, rot = 0) {
  const s = new THREE.Shape(), a = wd / 2;
  s.moveTo(-0.035, 0); s.lineTo(-a, -0.075); s.lineTo(-a * 0.93, -len); s.lineTo(a * 0.93, -len); s.lineTo(a, -0.075); s.lineTo(0.035, 0); s.quadraticCurveTo(0, -0.045, -0.035, 0);
  const bv = Math.min(0.012, thick / 2 - 0.001), geo = new THREE.ExtrudeGeometry(s, { depth: thick - 2 * bv, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 2, curveSegments: 4 });
  geo.translate(0, 0, -(thick - 2 * bv) / 2); const sg = smooth(geo, 62); sg.rotateY(PI / 2);
  const o = mesh(sg, m, x, yTop - bv, 0); o.rotation.y = rot; g.add(o);
}
B.clothes_rail = ctx => {
  const { w, d, h, o } = args(ctx), g = group('clothes_rail'), fm = frameM(o.color ?? 'black'), wm = fin(o.wood ?? 'oak'), r = 0.0125, px = w / 2 - r, yr = h - r - 0.006, st = metal('steel');
  for (const s of [-1, 1]) { g.add(cyl(r, r, yr - r, fm, s * px, (yr + r) / 2, 0, 12), rod([s * px, r, -d / 2], [s * px, r, d / 2], r, fm, 12), sphere(r, fm, s * px, yr, 0, 10)); }
  g.add(rod([-px, yr, 0], [px, yr, 0], r, fm, 12));
  const sy = Math.min(0.16, h * 0.12);
  for (const sz of [-1, 1]) g.add(rod([-px, sy - 0.008, sz * (d / 2 - 0.08)], [px, sy - 0.008, sz * (d / 2 - 0.08)], 0.008, fm, 8));
  g.add(slab(2 * px - 2 * r - 0.004, 0.018, d - 0.07, 0.006, wm, 0, sy, 0, { bevel: 0.003, cs: 2 }));
  if (o.fill ?? true) {
    const R = rng(9), wd = Math.min(0.44, d - 0.015), yT = yr - r - 0.04, maxLen = yT - sy - 0.1;
    const items = [['#ece6d9', 0.72, 0.03, 'linen'], ['#30353a', 0.64, 0.035, 'plain'], ['#b89a74', 1.02, 0.05, 'plain'], ['#8a9184', 0.68, 0.03, 'linen'], ['#5f7389', 0.74, 0.03, 'plain']];
    let x = -px + 0.1;
    items.forEach(([c, len, th, wv], i) => {
      if (x > px - 0.16) return;
      garment(g, x, yT, Math.min(len, maxLen), wd * (0.94 + R() * 0.06), th, fabric(c, { weave: wv }), (R() - 0.5) * 0.14);
      const hk = mesh(new THREE.TorusGeometry(r + 0.004, 0.002, 5, 10, PI * 1.15), st, x, yr, 0); hk.rotation.y = PI / 2; g.add(hk);
      g.add(cyl(0.002, 0.002, 0.045, st, x, yT + 0.02, 0, 6));
      x += 0.075 + th + R() * 0.02;
    });
    const hx = Math.min(px - 0.1, x + 0.12);                                                                    // an empty wooden hanger
    for (const sz of [-1, 1]) g.add(rod([hx, yT + 0.01, 0], [hx, yT - 0.035, sz * wd * 0.48], 0.006, wm, 6));
    g.add(cyl(0.002, 0.002, 0.04, st, hx, yT + 0.025, 0, 6));
    const bw = Math.min(0.34, w * 0.34);
    bin(g, bw, 0.2, Math.min(0.3, d - 0.1), binM(), px - bw / 2 - 0.05, sy + 0.018, 0);
    for (const k of [-1, 1]) shoe(g, -px + 0.16 + k * 0.055, sy + 0.018, 0, 0.27, fabric('#e9e4da', { weave: 'plain' }), k * 0.05);
  }
  return finish(g, ctx.size);
};

B.shoe_cabinet = ctx => {
  const { w, d, h, o } = args(ctx), g = group('shoe_cabinet'), ck = o.color ?? 'white', hm = fin(ck), vm = fin(ck, true), t = 0.018, pl = Math.min(0.05, h * 0.06), gap = 0.004;
  const n = Math.max(1, Math.round(o.flaps ?? (h - 0.07) / 0.46)), av = h - t - pl, fh = (av - (n + 1) * gap) / n, fw = w - 2 * t - 2 * gap;
  g.add(slab(w, t, d, 0.004, hm, 0, h - t, 0, { bevel: 0.003, cs: 2 }));
  for (const s of [-1, 1]) g.add(brd(t, h - t, d - 0.002, vm, s * (w / 2 - t / 2), 0, -0.001, 'x'));
  g.add(boxB(w - 2 * t, pl, 0.014, hm, 0, 0, d / 2 - 0.035), boxB(w - 2 * t, av, d - 0.032, dark(), 0, pl, -0.005), boxB(w - 2 * t, av, 0.006, hm, 0, pl, -d / 2 + 0.004));
  for (let i = 0; i < n; i++) {
    const y0 = pl + gap + i * (fh + gap);
    g.add(slab(fw, fh, 0.018, 0.003, hm, 0, y0, d / 2 - 0.01, { axis: 'z', bevel: 0.002, cs: 2, bs: 1 }));
    g.add(slab(Math.min(0.14, fw * 0.3), 0.02, 0.003, 0.01, dark(), 0, y0 + fh - 0.05, d / 2 - 0.0012, { axis: 'z', bevel: 0.001, cs: 4, bs: 1 }));   // grip cut-out
  }
  return finish(g, ctx.size);
};

B.shoe_bench = ctx => {
  const { w, d, h, o } = args(ctx), g = group('shoe_bench'), wk = o.wood ?? 'oak', wm = fin(wk), wv = fin(wk, true), tT = 0.03, cT = o.cushion ? 0.035 : 0, y1 = h - cT - tT, sy = Math.min(0.14, h * 0.3);
  g.add(slab(w, tT, d, 0.012, wm, 0, y1, 0, { bevel: 0.005 }));
  if (o.cushion) g.add(soft(w - 0.02, cT - 0.008, d - 0.014, 0.014, fabric(o.color ?? '#d9d1c1', { weave: 'linen' }), 0, y1 + tT - 0.001, 0, { crown: 0.009 }));
  legs4(g, w, d, y1, wv, { inset: 0.035, splay: 0, r: 0.017, r0: 0.014, square: true }); aprons(g, w, d, y1, wm, 0.035, 0.04, 0.016);
  const sd = d - 0.07, n = Math.max(3, Math.floor(sd / 0.05)), pitch = sd / n;
  for (let i = 0; i < n; i++) g.add(box(w - 0.07, 0.014, pitch * 0.7, wm, 0, sy + 0.007, -sd / 2 + pitch * (i + 0.5)));
  for (const s of [-1, 1]) g.add(box(0.018, 0.03, sd, wm, s * (w / 2 - 0.035), sy - 0.015, 0));
  if (o.fill ?? true) {
    const len = Math.min(0.27, d - 0.03), m1 = fabric('#e9e4da', { weave: 'plain' }), m2 = lacquer('#6b4a32', { rough: 0.6 });
    for (const k of [-1, 1]) { shoe(g, -w * 0.22 + k * 0.055, sy + 0.014, 0, len, m1, k * 0.04); shoe(g, w * 0.2 + k * 0.055, sy + 0.014, 0.005, len, m2, k * 0.03); }
  }
  return finish(g, ctx.size);
};

B.underbed_box = ctx => {
  const { w, d, h, o } = args(ctx), g = group('underbed_box'), ck = o.color ?? 'white', m = fin(ck), cH = Math.min(0.03, h * 0.2), lt = 0.012, bd = d - 0.008, zo = -0.004;
  g.add(slab(w, h - cH - lt - 0.002, bd, 0.014, m, 0, cH, zo, { bevel: 0.004, cs: 3 }));
  for (const s of [-1, 1]) {
    g.add(slab(w, lt, bd / 2 - 0.002, 0.012, m, 0, h - lt - 0.001, zo + s * bd / 4, { bevel: 0.003, cs: 3 }));                // two lid halves
    g.add(cyl(0.013, 0.013, 0.002, dark(), 0, h - 0.001, zo + s * bd * 0.12, 14));                                           // finger holes
    for (const sx of [-1, 1]) { const wl = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12), felt('#2a2a2b'), sx * (w / 2 - 0.07), 0.016, zo + s * (bd / 2 - 0.07)); wl.rotation.z = PI / 2; g.add(wl); }
  }
  g.add(slab(Math.min(0.18, w * 0.3), 0.032, 0.005, 0.004, lacquer('#7a5236', { rough: 0.65 }), 0, cH + (h - cH - lt) * 0.5 - 0.016, d / 2 - 0.0045, { axis: 'z', bevel: 0.0015, cs: 2, bs: 1 }));
  return finish(g, ctx.size);
};

B.slat_divider = ctx => {
  const { w, d, h, o } = args(ctx), g = group('slat_divider'), wk = o.wood ?? 'oak', hm = fin(wk), vm = fin(wk, true), bT = 0.03, sw = 0.03, sd = Math.min(0.045, d * 0.5), rT = 0.035;
  g.add(slab(w, bT, d, 0.012, hm, 0, 0, 0, { bevel: 0.004 }));
  const n = Math.max(3, Math.floor((w - sw) / 0.075) + 1), span = w - sw - 0.01;
  for (let i = 0; i < n; i++) g.add(brd(sw, h - bT - rT, sd, vm, -span / 2 + i * span / (n - 1), bT, 0));
  g.add(brd(w, rT, sd + 0.012, hm, 0, h - rT, 0));
  return finish(g, ctx.size);
};

B.folding_screen = ctx => {
  const { w, d, h, o } = args(ctx), g = group('folding_screen'), style = o.style ?? 'rattan', wk = o.wood ?? 'oak', hm = fin(wk), vm = fin(wk, true);
  const n = Math.max(2, Math.round(o.panels ?? 3)), ft = 0.024, fw = 0.035, yb = Math.min(0.09, h * 0.06);
  let dx = w / n, dz = Math.max(d - ft, 0.01), ang = Math.atan2(dz, dx);
  for (let k = 0; k < 4; k++) { dx = (w - ft * Math.sin(ang)) / n; dz = Math.max(d - ft * Math.cos(ang), 0.01); ang = Math.atan2(dz, dx); }
  const L = Math.hypot(dx, dz) - 0.004;
  for (let i = 0; i < n; i++) {
    const p = group(); p.position.set(-n * dx / 2 + dx * (i + 0.5), 0, 0); p.rotation.y = (i % 2 ? 1 : -1) * ang; g.add(p);
    for (const k of [-1, 1]) p.add(brd(fw, h, ft, vm, k * (L / 2 - fw / 2), 0, 0));
    const iw = L - 2 * fw, y0 = yb + fw, ih = h - fw - y0;
    p.add(brd(iw, fw, ft, hm, 0, h - fw, 0, 'z'), brd(iw, fw, ft, hm, 0, yb, 0, 'z'));
    if (style === 'wood') { const m = Math.max(2, Math.floor(ih / 0.06)); for (let j = 0; j < m; j++) { const s = box(iw, 0.05, 0.007, hm, 0, y0 + ih * (j + 0.5) / m, 0); s.rotation.x = 0.55; p.add(s); } }
    else {
      p.add(quad(iw, ih, style === 'paper' ? paper('#f7f2e6') : cane(28), 0, y0 + ih / 2, 0));
      if (style === 'paper') { for (const k of [-1, 1]) p.add(box(0.008, ih, 0.01, vm, k * iw / 6, y0 + ih / 2, 0)); const m = Math.max(2, Math.round(ih / 0.3)); for (let j = 1; j < m; j++) p.add(box(iw, 0.008, 0.011, hm, 0, y0 + ih * j / m, 0)); }
      else p.add(brd(iw, fw * 0.8, ft * 0.9, hm, 0, y0 + ih / 2, 0, 'z'));
    }
  }
  for (let j = 1; j < n; j++) for (const f of [0.22, 0.78]) g.add(cyl(0.005, 0.005, 0.05, metal('brass'), -n * dx / 2 + dx * j, h * f, (j % 2 ? 1 : -1) * dz / 2, 8));
  return finish(g, ctx.size);
};

B.coat_stand = ctx => {
  const { w, d, h, o } = args(ctx), g = group('coat_stand'), wk = o.wood ?? 'oak', vm = fin(wk, true), yj = Math.min(0.45, h * 0.26);
  g.add(leg([0, yj - 0.12, 0], [0, h - 0.018, 0], 0.021, 0.016, vm, 16), sphere(0.019, vm, 0, h - 0.019, 0, 12));
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) g.add(leg([sx * (w / 2 - 0.014), 0, sz * (d / 2 - 0.014)], [sx * 0.012, yj, sz * 0.012], 0.012, 0.017, vm, 12));
  for (let k = 0; k < 8; k++) {
    const up = k < 4, a = k * PI / 2 + (up ? 0 : PI / 4), c = Math.cos(a), s = Math.sin(a), y = h - (up ? 0.13 : 0.33), len = up ? 0.14 : 0.115;
    g.add(rod([c * 0.01, y, s * 0.01], [c * len, y + len * 0.62, s * len], 0.009, vm, 8, 0.007), sphere(0.012, vm, c * len, y + len * 0.62, s * len, 8));
  }
  return finish(g, ctx.size);
};

// flat TV panel: screen w x hh standing on y0, front glass at zf; 3 cm deep plus a 2 cm bulge at the back
function tvPanel(g, w, hh, y0, zf) {
  const t = 0.03, bz = plastic('#141517', { rough: 0.5 });
  g.add(slab(w, hh, t, 0.008, bz, 0, y0, zf - t / 2, { axis: 'z', bevel: 0.003, cs: 3 }));
  g.add(boxB(w - 0.014, hh - 0.022, 0.002, screenM(), 0, y0 + 0.015, zf - 0.0005));
  g.add(slab(w * 0.55, hh * 0.52, 0.02, 0.03, bz, 0, y0 + hh * 0.1, zf - t - 0.01 + 0.001, { axis: 'z', bevel: 0.006, cs: 4 }));
  g.add(boxB(0.012, 0.003, 0.002, glow(0xff5544, 0.5), w / 2 - 0.04, y0 + 0.005, zf - 0.0005));
}
B.tv_wall_mount = ctx => {
  const { w, d, h } = args(ctx), g = group('tv_wall_mount'), bm = metal('black');
  tvPanel(g, w, h, 0, d / 2 - 0.0005);
  const zb = d / 2 - 0.05, bd = Math.max(d - 0.054, 0.004);
  g.add(boxB(Math.min(0.45, w * 0.4), Math.min(0.32, h * 0.5), 0.004, bm, 0, h * 0.5 - Math.min(0.16, h * 0.25), -d / 2 + 0.002));
  for (const s of [-1, 1]) g.add(boxB(0.03, Math.min(0.4, h * 0.6), bd, bm, s * Math.min(0.15, w * 0.14), h * 0.5 - Math.min(0.2, h * 0.3), -d / 2 + 0.004 + bd / 2));
  return finish(g, ctx.size);
};
B.tv_floor_stand = ctx => {
  const { w, d, h, o } = args(ctx), g = group('tv_floor_stand'), wk = o.wood ?? 'oak', vm = fin(wk, true), hm = fin(wk), bm = metal('black');
  const hh = Math.min(w * 0.577, h * 0.62), y0 = h - hh, zf = Math.min(0.09, d * 0.2), yj = y0 + hh * 0.42, lx = Math.min(w * 0.34, 0.45);
  tvPanel(g, w, hh, y0, zf);
  g.add(boxB(0.075, h * 0.5, 0.03, bm, 0, yj - h * 0.3, zf - 0.065));                                              // spine with the VESA plate
  g.add(boxB(0.24, 0.24, 0.006, bm, 0, y0 + hh * 0.5 - 0.12, zf - 0.047));
  const F = s => t => [s * lerp(lx, 0.045, t), yj * t, lerp(d / 2 - 0.014, zf - 0.07, t)];
  for (const s of [-1, 1]) g.add(leg(F(s)(0), F(s)(1), 0.014, 0.021, vm));
  g.add(leg([0, 0, -d / 2 + 0.014], [0, yj, zf - 0.09], 0.014, 0.021, vm));
  const ts = Math.min(0.3, 0.32 / h), a = F(-1)(ts), b = F(1)(ts);
  g.add(rod(a, b, 0.011, vm, 8), slab((b[0] - a[0]) * 0.8, 0.018, Math.min(0.2, d * 0.4), 0.01, hm, 0, a[1] + 0.008, a[2] - Math.min(0.2, d * 0.4) / 2 + 0.03, { bevel: 0.003, cs: 3 }));
  g.add(rod([0, a[1] + 0.004, a[2] - Math.min(0.2, d * 0.4) + 0.05], [0, a[1] + 0.004 , lerp(-d / 2 + 0.02, zf - 0.09, ts)], 0.009, vm, 8));
  return finish(g, ctx.size);
};

// =====================================================================================================================
// BEDS
// =====================================================================================================================
// pillows, duvet with a turned-down fold and an optional throw on a mattress (top at yTop, head edge at zHead, mw x ml)
function bedding(g, mw, ml, yTop, zHead, o = {}) {
  const lin = fabric(o.bedding ?? '#f1ece1', { weave: 'linen' }), white = fabric('#f7f4ee', { weave: 'plain' }), zFoot = zHead + ml, over = o.over ?? 0.03;
  const np = mw >= 1.15 ? 2 : 1, pw = Math.min(0.72, (mw - 0.06) / np - 0.02), pd = Math.min(0.42, ml * 0.22);
  for (let i = 0; i < np; i++) {
    const p = soft(pw, o.flat ? 0.08 : 0.1, pd, 0.04, white, 0, 0, 0, { crown: o.flat ? 0.035 : 0.04 });
    p.position.set((i - (np - 1) / 2) * (pw + 0.03), yTop + (o.flat ? 0.002 : 0.014), zHead + 0.05 + pd / 2); p.rotation.x = o.flat ? 0 : 0.09; g.add(p);
  }
  const L = ml - pd - 0.1, dw = mw + 2 * over;
  g.add(soft(dw, 0.07, L, 0.035, lin, 0, yTop - 0.004, zFoot - L / 2 + 0.004, { crown: 0.03 }));                       // duvet
  g.add(soft(dw + 0.004, 0.034, Math.min(0.26, L * 0.2), 0.016, white, 0, yTop + 0.05, zFoot - L + Math.min(0.26, L * 0.2) / 2 - 0.01, { crown: 0.012, seg: 4 }));   // turned-down fold
  if (o.throw && o.throw !== 'none') {
    const tm = fabric(o.throw, { weave: 'knit' }), tl = Math.min(0.5, L * 0.36), tz = zFoot - tl / 2 - 0.14, hang = o.hang ?? 0.12;
    g.add(soft(dw + 0.014, 0.03, tl, 0.014, tm, 0, yTop + 0.06, tz, { crown: 0.034, seg: 4 }));
    for (const s of [-1, 1]) g.add(slab(0.02, hang + 0.03, tl, 0.008, tm, s * (dw / 2 + 0.001), yTop + 0.078 - hang - 0.03, tz, { axis: 'x', bevel: 0.006, cs: 2, bs: 1, fab: true }));
  }
}
// drawer fronts along one face of a bed base.  face 'z' (foot end, at z = pos) or 'x' (long side, at x = pos, facing sign(pos))
function bedDrawers(g, face, pos, a0, a1, y0, fh, n, m) {
  const gap = 0.004, len = (a1 - a0 - gap * (n - 1)) / n, t = 0.016, sg = Math.sign(pos) || 1;
  for (let i = 0; i < n; i++) {
    const c = a0 + len / 2 + i * (len + gap), gw = Math.min(0.16, len * 0.3);
    if (face === 'z') { g.add(brd(len, fh, t, m, c, y0, pos - t / 2, 'z'), slab(gw, 0.022, 0.003, 0.011, dark(), c, y0 + fh - 0.05, pos - 0.0012, { axis: 'z', bevel: 0.001, cs: 2, bs: 1 })); }
    else { g.add(brd(t, fh, len, m, pos - sg * t / 2, y0, c, 'x'), slab(0.003, 0.022, gw, 0.011, dark(), pos - sg * 0.0012, y0 + fh - 0.05, c, { axis: 'x', bevel: 0.001, cs: 2, bs: 1 })); }
  }
}

B.bed_double = ctx => {
  const { w, d, h, o } = args(ctx), g = group('bed_double'), fk = o.frame ?? 'oak', up = fk === 'upholstered', st = !!o.storage;
  const rt = up ? 0.05 : 0.035, hbT = up ? 0.1 : 0.04, ins = st ? 0.017 : 0, mw = w - 2 * rt - 0.012, ml = d - hbT - rt - 0.012, zHead = -d / 2 + hbT + 0.006;
  const legH = st ? 0.03 : Math.min(0.14, h * 0.16), railTop = Math.min(st ? 0.36 : 0.32, h * 0.42), mT = 0.2, yTop = railTop - 0.05 + mT, rh = railTop - legH;
  const fm = up ? fabric(o.color ?? '#a9a295', { weave: 'boucle' }) : fin(fk), fv = up ? fm : fin(fk, true), rl = d - hbT;
  for (const s of [-1, 1]) {                                                                                           // side rails
    const x = s * (w / 2 - rt / 2 - ins);
    g.add(up ? slab(rt, rh, rl, 0.016, fm, x, legH, hbT / 2, { axis: 'x', bevel: 0.012, cs: 2, bs: 1, fab: true }) : brd(rt, rh, rl, fm, x, legH, hbT / 2, 'x'));
    if (st) bedDrawers(g, 'x', s * w / 2, -d / 2 + hbT + 0.05, d / 2 - 0.05, legH + 0.004, rh - 0.07, 2, fm);
  }
  g.add(up ? slab(w - 2 * rt - 2 * ins, rh, rt, 0.016, fm, 0, legH, d / 2 - rt / 2, { axis: 'z', bevel: 0.012, cs: 2, bs: 1, fab: true }) : brd(w - 2 * rt - 2 * ins, rh, rt, fm, 0, legH, d / 2 - rt / 2, 'z'));   // foot rail
  if (up) {                                                                                                            // padded headboard with vertical channels
    g.add(boxB(w - 0.004, h - legH - 0.006, 0.045, fm, 0, legH, -d / 2 + 0.0225));
    const n = Math.max(3, Math.round(w / 0.3)), cw = (w - 0.002) / n, ct = hbT - 0.035;
    for (let i = 0; i < n; i++) g.add(soft(cw - 0.003, h - railTop + 0.03, ct, Math.min(0.03, ct / 2), fm, -(w - 0.002) / 2 + cw * (i + 0.5), railTop - 0.035, -d / 2 + 0.04 + ct / 2, { seg: 4 }));
  } else g.add(slab(w, h - legH, hbT, [0, 0, 0.035, 0.035], fm, 0, legH, -d / 2 + hbT / 2, { axis: 'z', bevel: 0.005, cs: 5 }));
  if (st) g.add(boxB(w - 0.08, legH + 0.002, d - 0.1, dark(), 0, 0, 0.01));                                            // recessed plinth
  else if (up) legs4(g, w, d, legH + 0.01, plastic('#1c1c1d'), { inset: 0.05, splay: 0, r: 0.022, r0: 0.018 });
  else legs4(g, w, d, legH + 0.004, fv, { inset: 0.04, splay: 0.006, r: 0.03, r0: 0.02 });
  g.add(boxB(w - 2 * rt - 2 * ins, 0.02, rl - rt, dark(), 0, railTop - 0.075, hbT / 2 - rt / 2));                        // slatted base (seen from below)
  g.add(soft(mw, mT, ml, 0.04, fabric('#f4f1ea', { weave: 'plain' }), 0, railTop - 0.05, zHead + ml / 2, { crown: 0.004, seg: 4 }));   // mattress
  bedding(g, mw, ml, yTop, zHead, { bedding: o.bedding, throw: o.throw ?? '#b9a88f', hang: Math.min(0.13, yTop - railTop - 0.012) });
  return finish(g, ctx.size);
};

B.bed_platform_storage = ctx => {
  const { w, d, h, o } = args(ctx), g = group('bed_platform_storage'), wk = o.wood ?? 'oak', hm = fin(wk), where = o.drawers ?? 'front', pl = 0.025, tb = 0.022;
  const thr = (o.throw ?? 'none') !== 'none', mT = Math.min(0.2, h * 0.38), yTop = h - (thr ? 0.125 : 0.117), baseTop = yTop - mT, F = where === 'front' || where === 'all', Lx = where === 'left' || where === 'sides' || where === 'all', Rx = where === 'right' || where === 'sides' || where === 'all';
  const zi = F ? 0.017 : 0.002, xl = Lx ? 0.017 : 0.002, xr = Rx ? 0.017 : 0.002, bh = baseTop - tb - pl;
  g.add(boxB(w - xl - xr, bh, d - zi - 0.002, hm, (xl - xr) / 2, pl, (0.002 - zi) / 2), boxB(w - 0.08, pl + 0.002, d - 0.08, dark(), 0, 0, 0));
  g.add(slab(w, tb, d, 0.008, hm, 0, baseTop - tb, 0, { bevel: 0.004, cs: 3 }));
  if (F) bedDrawers(g, 'z', d / 2, -w / 2 + 0.003, w / 2 - 0.003, pl + 0.004, bh - 0.008, w > 1.0 ? 2 : 1, hm);
  if (Lx) bedDrawers(g, 'x', -w / 2, -d / 2 + 0.003, d / 2 - 0.003 - zi, pl + 0.004, bh - 0.008, 2, hm);
  if (Rx) bedDrawers(g, 'x', w / 2, -d / 2 + 0.003, d / 2 - 0.003 - zi, pl + 0.004, bh - 0.008, 2, hm);
  const mw = w - 0.03, ml = Math.min(d - 0.03, Math.max(d - 0.1, 1.9)), zHead = d / 2 - 0.015 - ml;
  g.add(soft(mw, mT, ml, 0.04, fabric('#f4f1ea', { weave: 'plain' }), 0, baseTop - 0.001, zHead + ml / 2, { crown: 0.004, seg: 4 }));
  bedding(g, mw, ml, yTop, zHead, { bedding: o.bedding, throw: o.throw ?? 'none', over: -0.004, hang: 0.1, flat: true });
  return finish(g, ctx.size);
};

B.headboard_panel = ctx => {
  const { w, d, h, o } = args(ctx), g = group('headboard_panel'), style = o.style ?? 'upholstered', wk = o.wood ?? 'oak', hm = fin(wk), vm = fin(wk, true), bt = Math.min(0.012, d * 0.25);
  if (style === 'upholstered') {
    const f = fabric(o.color ?? '#b9b2a3', { weave: o.weave ?? 'boucle' }), n = Math.max(2, Math.round(w / 0.2)), cw = w / n, ct = d - bt;
    g.add(boxB(w - 0.012, h - 0.012, bt, fin('black'), 0, 0.006, -d / 2 + bt / 2));
    for (let i = 0; i < n; i++) g.add(soft(cw - 0.003, h, ct, Math.min(0.024, ct / 2), f, -w / 2 + cw * (i + 0.5), 0, -d / 2 + bt + ct / 2, { seg: n > 8 ? 4 : 6 }));
  } else if (style === 'slat') {
    g.add(boxB(w, h, bt, felt('#34322f'), 0, 0, -d / 2 + bt / 2));
    const pitch = 0.042, n = Math.max(2, Math.floor((w + 0.014) / pitch)), sw = 0.028, span = w - sw;
    for (let i = 0; i < n; i++) g.add(boxB(sw, h, d - bt, vm, -span / 2 + i * span / (n - 1), 0, -d / 2 + bt + (d - bt) / 2));
  } else {
    const s = 0.05, t = d, np = Math.max(1, Math.round(w / 0.75)), pw = (w - s * (np + 1)) / np;
    for (let i = 0; i <= np; i++) g.add(brd(s, h, t, vm, -w / 2 + s / 2 + i * (pw + s), 0, 0, 'z'));
    for (let i = 0; i < np; i++) { const x = -w / 2 + s + pw / 2 + i * (pw + s);
      g.add(brd(pw, s, t, hm, x, 0, 0, 'z'), brd(pw, s, t, hm, x, h - s, 0, 'z'), quad(pw, h - 2 * s, cane(28), x, h / 2, d / 2 - 0.012), boxB(pw, h - 2 * s, 0.004, hm, x, s, -d / 2 + 0.002)); }
  }
  return finish(g, ctx.size);
};

// =====================================================================================================================
// WORK / ART
// =====================================================================================================================
const artM = () => memo('art', () => {
  const map = canvasTex(256, 360, (g, w, h) => {
    const R = rng(21); g.fillStyle = '#f4efe3'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d7ddd0'; g.fillRect(0, h * 0.58, w, h * 0.42);
    g.fillStyle = '#d9a982'; g.beginPath(); g.arc(w * 0.66, h * 0.34, w * 0.16, 0, 7); g.fill();
    g.fillStyle = '#8a9684'; g.beginPath(); g.moveTo(0, h * 0.62); g.bezierCurveTo(w * 0.3, h * 0.42, w * 0.5, h * 0.7, w, h * 0.5); g.lineTo(w, h * 0.8); g.lineTo(0, h * 0.8); g.fill();
    g.fillStyle = '#c9b085'; g.beginPath(); g.moveTo(0, h * 0.78); g.bezierCurveTo(w * 0.4, h * 0.68, w * 0.7, h * 0.86, w, h * 0.74); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.strokeStyle = 'rgba(48,53,58,0.5)'; g.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) { g.beginPath(); const x = R() * w, y = h * (0.15 + R() * 0.75); g.moveTo(x, y); g.bezierCurveTo(x + (R() - 0.5) * 90, y + (R() - 0.5) * 50, x + (R() - 0.5) * 90, y + (R() - 0.5) * 50, x + (R() - 0.5) * 120, y + (R() - 0.5) * 70); g.stroke(); }
  });
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.9 });
});

B.easel = ctx => {
  const { w, d, h, o } = args(ctx), g = group('easel'), wk = o.wood ?? 'beech', hm = fin(wk), vm = fin(wk, true), br = metal('brass'), lt = 0.024;
  const zF = d / 2 - 0.014, a = Math.min(Math.atan2(zF - 0.02, h), 0.3), ca = Math.cos(a), sa = Math.sin(a), LM = (h - 0.012) / ca, LA = LM * 0.8, bx = w / 2 - 0.02;
  const W = (x, y, z) => [x, y * ca + z * sa, zF - y * sa + z * ca];                                                 // frame coordinates -> piece
  const fr = group(); fr.position.set(0, 0, zF); fr.rotation.x = -a; g.add(fr);
  for (const s of [-1, 1]) g.add(skew(W(s * bx, 0, 0), W(s * 0.055, LA, 0), [0.038, lt / ca], [0.038, lt / ca], vm));    // A legs
  const yc = Math.min(0.34, h * 0.2), xw = lerp(bx, 0.055, yc / LA), z0 = lt / 2 + 0.023;
  fr.add(box(2 * xw + 0.036, 0.05, lt * 0.9, hm, 0, yc, 0), box(0.19, 0.08, lt + 0.004, hm, 0, LA - 0.04, 0));        // cross-bar, top block
  fr.add(box(0.05, LM - 0.22, 0.022, vm, 0, (LM + 0.22) / 2, lt / 2 + 0.0115));                                       // mast
  for (let i = 0; i < 7; i++) fr.add(box(0.012, 0.012, 0.002, dark(), 0, LM * 0.42 + i * LM * 0.07, z0 - 0.0005));     // peg holes
  const yT = LM * 0.36, tw = Math.min(0.62, w - 0.01);
  fr.add(box(0.12, 0.08, 0.03, hm, 0, yT - 0.05, z0 + 0.015), box(tw, 0.022, 0.085, hm, 0, yT - 0.011, z0 + 0.0425), box(tw, 0.016, 0.01, hm, 0, yT + 0.008, z0 + 0.08));   // canvas tray
  for (const s of [-1, 1]) fr.add(knob(br, s * 0.04, yT - 0.055, z0 + 0.03, 0.009, 'z', 0.016));
  let top = yT + Math.min(0.75, (LM - yT) * 0.7);
  if (o.canvas ?? true) {
    const cw = Math.min(0.5, w - 0.08), ch = Math.min(0.7, (LM - yT) * 0.68), pine = fin('pine'), sb = 0.04, st = 0.016; top = yT + ch;
    for (const s of [-1, 1]) fr.add(boxB(sb, ch, st, pine, s * (cw / 2 - sb / 2), yT, z0 + st / 2 + 0.001));               // stretcher frame (seen from behind)
    for (const y of [0, ch / 2 - sb / 2, ch - sb]) fr.add(boxB(cw - 2 * sb, sb, st - 0.002, pine, 0, yT + y, z0 + st / 2 + 0.001));
    fr.add(boxB(cw + 0.002, ch + 0.002, 0.005, paper('#ece5d5'), 0, yT - 0.001, z0 + st + 0.0035));
    fr.add(mesh(new THREE.PlaneGeometry(cw, ch), artM(), 0, yT + ch / 2, z0 + st + 0.0065));
  }
  fr.add(box(0.1, 0.045, 0.05, hm, 0, top + 0.0225, z0 + 0.012), box(0.1, 0.016, 0.008, hm, 0, top - 0.008, z0 + 0.033), knob(br, 0, top + 0.024, z0 + 0.037, 0.009, 'z', 0.016));   // top clamp
  const rt = W(0, LA - 0.07, -lt / 2 - 0.013), rb = [0, 0, -d / 2 + 0.013];
  g.add(skew(rb, rt, [0.036, 0.026], [0.036, 0.026], vm));                                                           // rear leg
  g.add(rod([-0.05, rt[1] + 0.012, rt[2] + 0.006], [0.05, rt[1] + 0.012, rt[2] + 0.006], 0.006, br, 8));              // hinge pin
  const k = Math.min(0.32, (yc * ca) / rt[1]), rm = [0, lerp(rb[1], rt[1], k), lerp(rb[2], rt[2], k) + 0.014];
  g.add(rod(rm, W(0, rm[1] / ca, -lt / 2), 0.003, br, 6));                                                            // spreader
  return finish(g, ctx.size);
};

B.art_trolley = ctx => {
  const { w, d, h, o } = args(ctx), g = group('art_trolley'), m = lacquer(o.color ?? '#2b2c2e', { rough: 0.45 }), cH = Math.min(0.085, h * 0.12), tw = w - 0.012, th = 0.07, r = Math.min(0.035, d * 0.12);
  const tray = y => {
    g.add(slab(tw, 0.004, d, r, m, 0, y, 0, { bevel: 0.001, cs: 4, bs: 1 }));
    const s = rrShape(tw, d, r); s.holes.push(rrShape(tw - 0.008, d - 0.008, r - 0.004));
    const geo = new THREE.ExtrudeGeometry(s, { depth: th - 0.004, bevelEnabled: false, curveSegments: 4 }); geo.rotateX(-PI / 2);
    g.add(mesh(smooth(geo, 50), m, 0, y + 0.004, 0));
  };
  const ys = [cH, cH + (h - th - cH) / 2, h - th]; ys.forEach(tray);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { g.add(boxB(0.004, h - cH, 0.03, m, sx * (w / 2 - 0.002), cH, sz * (d / 2 - Math.min(0.07, d * 0.2)))); castor(g, sx * (w / 2 - 0.05), sz * (d / 2 - 0.05), cH, m); }
  for (const sz of [-1, 1]) g.add(box(w - 0.1, 0.012, 0.02, m, 0, cH - 0.006, sz * (d / 2 - 0.05)));
  if (o.fill ?? true) {
    const R = rng(13), [y0, y1, y2] = ys.map(y => y + 0.004);
    bookStack(g, -tw * 0.2, y2, 0.01, 2, R, { w: Math.min(0.2, tw * 0.42), d: Math.min(0.27, d * 0.72), pal: 3 });   // sketchbooks
    for (let i = 0; i < 5; i++) { const t = cyl(0.011, 0.009, 0.085, bookM(i % 3), tw * 0.12 + (i % 3) * 0.03, y2 + 0.011, -d * 0.18 + (i / 3 | 0) * 0.1 + i * 0.012, 8); t.rotation.x = PI / 2; t.rotation.z = (R() - 0.5) * 0.5; g.add(t); }   // paint tubes
    g.add(boxB(Math.min(0.13, tw * 0.3), 0.025, 0.08, pot(), tw * 0.22, y2, d * 0.22));                                  // tin of pencils
    const wd = lacquer('#c7aa78', { rough: 0.6 });
    for (const [jx, jz, jr] of [[-tw * 0.24, 0.03, 0.036], [tw * 0.02, -0.04, 0.03]]) {                                // jars with brushes
      g.add(cyl(jr, jr * 0.9, 0.1, pot(), jx, y1 + 0.05, jz, 16));
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + jx * 9, lean = 0.012 + R() * 0.018, len = 0.15 + R() * 0.05;
        g.add(rod([jx + Math.cos(a) * jr * 0.4, y1 + 0.02, jz + Math.sin(a) * jr * 0.4], [jx + Math.cos(a) * (jr * 0.4 + lean), y1 + 0.02 + len, jz + Math.sin(a) * (jr * 0.4 + lean)], 0.003, i % 2 ? wd : bookM(1), 5)); }
    }
    g.add(cyl(0.022, 0.022, 0.13, glass(0xbcd3d8, 0.45), tw * 0.27, y1 + 0.065, 0.05, 12), cyl(0.009, 0.009, 0.02, felt('#2a2a2b'), tw * 0.27, y1 + 0.14, 0.05, 8));   // bottle
    for (const [rx, rr] of [[-tw * 0.22, 0.032], [-tw * 0.06, 0.026]]) { const p = cyl(rr, rr, d * 0.78, paper('#f4efe3'), rx, y0 + rr, 0, 14); p.rotation.x = PI / 2; g.add(p); }   // paper rolls
    bin(g, Math.min(0.16, tw * 0.36), 0.1, d * 0.6, binM(), tw * 0.24, y0, 0);
  }
  return finish(g, ctx.size);
};

B.monitor = ctx => {
  const { w, d, h, o } = args(ctx), g = group('monitor'), bz = plastic('#141517', { rough: 0.5 }), sm = (o.color ?? 'black') === 'black' ? plastic('#1b1c1e', { rough: 0.45 }) : metal('alu');
  const ph = Math.min(w * 0.585, h - 0.05), y0 = h - ph, t = 0.012, zf = Math.min(0.035, d * 0.22);
  g.add(slab(w, ph, t, 0.006, bz, 0, y0, zf - t / 2, { axis: 'z', bevel: 0.002, cs: 3 }), boxB(w - 0.012, ph - 0.02, 0.0016, screenM(), 0, y0 + 0.014, zf - 0.0004));
  g.add(slab(w * 0.42, ph * 0.5, 0.024, 0.02, bz, 0, y0 + ph * 0.22, zf - t - 0.011, { axis: 'z', bevel: 0.005, cs: 3 }));
  g.add(boxB(0.055, y0 + ph * 0.45, 0.014, sm, 0, 0.006, zf - t - 0.03), slab(Math.min(0.26, w * 0.44), 0.008, d, 0.014, sm, 0, 0, 0, { bevel: 0.002, cs: 3 }));
  return finish(g, ctx.size);
};

B.pc_tower = ctx => {
  const { w, d, h, o } = args(ctx), g = group('pc_tower'), white = (o.color ?? 'black') === 'white', cm = white ? lacquer(WHITE, { rough: 0.45 }) : plastic('#2a2b2e', { rough: 0.45 });
  const gs = (o.glass ?? 'left') === 'left' ? -1 : 1, fH = 0.012, bh = h - fH, inr = plastic('#0e0f11', { rough: 0.7 }), led = glow(0xd6e4ff, 0.9);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(boxB(0.03, fH, 0.045, felt(), sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.05)));
  g.add(boxB(w, 0.008, d - 0.012, cm, 0, fH, -0.006), boxB(w, 0.008, d - 0.012, cm, 0, h - 0.008, -0.006), boxB(w - 0.008, bh - 0.016, 0.004, cm, 0, fH + 0.008, -d / 2 + 0.002));
  g.add(slab(w, bh, 0.012, 0.006, cm, 0, fH, d / 2 - 0.006, { axis: 'z', bevel: 0.003, cs: 3 }));                         // front panel
  g.add(boxB(0.004, bh - 0.016, d - 0.016, cm, -gs * (w / 2 - 0.002), fH + 0.008, -0.004));                              // closed side
  g.add(boxB(0.004, bh - 0.016, d - 0.016, glass(0x1f262c, 0.4), gs * (w / 2 - 0.002), fH + 0.008, -0.004));             // tempered glass side
  const y0 = fH + 0.008, ih = bh - 0.016;
  g.add(boxB(0.003, ih - 0.004, d - 0.03, inr, -gs * (w / 2 - 0.02), y0 + 0.002, -0.004));                               // mainboard tray
  g.add(boxB(w - 0.014, ih * 0.22, d - 0.03, inr, 0, y0 + 0.001, -0.004));                                              // PSU shroud
  g.add(boxB(w * 0.5, 0.045, d * 0.6, plastic('#25272b', { rough: 0.4 }), -gs * w * 0.1, y0 + ih * 0.4, -d * 0.08), boxB(0.004, 0.008, d * 0.5, led, gs * (w * 0.15 + 0.002) - gs * w * 0.0, y0 + ih * 0.4 + 0.018, -d * 0.08));   // graphics card
  const fan = (x, y, z, r, ax) => { const c = mesh(new THREE.CylinderGeometry(r, r, 0.025, 20), plastic('#1c1d20', { rough: 0.5 }), x, y, z), t = mesh(new THREE.TorusGeometry(r * 0.9, 0.004, 5, 24), led, x, y, z);
    if (ax === 'x') { c.rotation.z = PI / 2; t.rotation.y = PI / 2; t.position.x += gs * 0.014; } else { c.rotation.x = PI / 2; t.position.z += 0.014; } g.add(c, t); };
  const fr = Math.min(0.055, w * 0.25, ih * 0.14);
  fan(-gs * (w / 2 - 0.06), y0 + ih * 0.7, -d * 0.1, fr, 'x'); fan(0, y0 + ih * 0.72, -d / 2 + 0.03, fr, 'z');
  for (let i = 0; i < 2; i++) g.add(boxB(0.03, ih * 0.16, 0.006, plastic('#2a2c31'), -gs * (w / 2 - 0.04), y0 + ih * 0.62, d * 0.1 + i * 0.014));   // RAM
  g.add(cyl(0.008, 0.008, 0.002, metal('steel'), -w * 0.25, h, d / 2 - 0.04, 12), boxB(0.03, 0.0015, 0.008, inr, w * 0.1, h - 0.001, d / 2 - 0.04));   // power button, ports
  g.add(boxB(w * 0.62, bh * 0.8, 0.0015, inr, -w * 0.08, fH + bh * 0.1, d / 2 + 0.0002));                                // mesh intake on the front
  const nv = Math.max(4, Math.round(bh * 0.8 / 0.03)); for (let i = 1; i < nv; i++) g.add(boxB(w * 0.62, 0.003, 0.0012, cm, -w * 0.08, fH + bh * 0.1 + bh * 0.8 * i / nv, d / 2 + 0.0012));
  g.add(boxB(0.005, bh * 0.8, 0.0015, led, w * 0.34, fH + bh * 0.1, d / 2 + 0.0002));                                    // light strip
  return finish(g, ctx.size);
};

// =====================================================================================================================
export const builders = B;

const WOOD5 = ['oak', 'walnut', 'birch', 'white', 'black', 'greige'];
const FAB = ['#b9b2a3', '#e6dfd0', '#8f9294', '#7a8c7e', '#b98a6a', '#3d4046'];
export const catalog = [
  // ---- seating
  { key: 'sofa', label: 'Loveseat sofa, 2 seats', category: 'seating', size: [1.45, 0.82, 0.78], opts: { color: '#b9b2a3', weave: 'boucle', legs: 'oak' }, choices: { color: FAB, weave: ['boucle', 'linen', 'velvet'], legs: ['oak', 'walnut', 'black'] }, price: 549, ref: 'compact 2-seat sofa 145 cm, e.g. IKEA LINANÄS / JYSK loveseat-like' },
  { key: 'sofa_bed', label: 'Sofa bed, compact', category: 'seating', size: [1.40, 0.90, 0.80], opts: { color: '#8f9294', weave: 'linen' }, choices: { color: FAB, weave: ['linen', 'boucle', 'velvet'] }, price: 449, ref: '2-seat pull-out sleeper sofa 140 cm (bed about 120 x 200), e.g. IKEA LYCKSELE / HAMMARN-like', note: 'pulled out it needs about 2.0 m of depth' },
  { key: 'daybed', label: 'Daybed with mattress', category: 'seating', size: [2.00, 0.90, 0.75], opts: { wood: 'oak', color: '#b9b2a3', cover: '#ece6d9' }, choices: { wood: WOOD5, color: FAB }, price: 480, ref: 'wooden daybed 80 x 200 incl. mattress, e.g. IKEA HEMNES / Karup-like', note: 'sofa by day, guest bed (80 x 200) by night; back cushions along the long back side (-z)' },
  { key: 'lounge_chair', label: 'Lounge chair', category: 'seating', size: [0.72, 0.80, 0.86], opts: { color: '#b7ad9c', weave: 'boucle', legs: 'oak' }, choices: { color: FAB, weave: ['boucle', 'linen', 'velvet'], legs: ['oak', 'walnut', 'black'] }, price: 349, ref: 'upholstered tub reading chair on wooden legs, e.g. IKEA OSKARSHAMN / JYSK-like' },
  { key: 'accent_chair_rattan', label: 'Rattan shell chair', category: 'seating', size: [0.65, 0.70, 0.80], opts: { legs: 'black', color: '#ebe4d6' }, choices: { legs: ['black', 'oak'], color: ['#ebe4d6', '#b9b2a3', '#7a8c7e'] }, price: 149, ref: 'rattan / cane tub chair with seat pad, e.g. IKEA BUSKBO / AGEN-like' },
  { key: 'pouf', label: 'Pouf', category: 'seating', size: [0.50, 0.50, 0.38], opts: { color: '#c9c1b2', weave: 'knit' }, choices: { color: ['#c9c1b2', '#e6dfd0', '#7a8c7e', '#b98a6a', '#6f7478'], weave: ['knit', 'boucle'] }, price: 59, ref: 'round knitted / boucle pouf 50 cm' },
  { key: 'bench', label: 'Wooden bench', category: 'seating', size: [1.00, 0.35, 0.45], opts: { wood: 'oak', cushion: false }, choices: { wood: WOOD5, cushion: [false, true] }, price: 119, ref: 'solid wood bench 100 cm, e.g. JYSK / IKEA SKOGSTA-like' },
  { key: 'stool', label: 'Stool', category: 'seating', size: [0.35, 0.35, 0.45], opts: { wood: 'oak' }, choices: { wood: WOOD5 }, price: 39, ref: 'round three-legged wooden stool, e.g. IKEA KYRRE-like' },
  { key: 'bar_stool', label: 'Bar stool', category: 'seating', size: [0.38, 0.38, 0.74], opts: { wood: 'oak', legs: 'wood', cushion: false }, choices: { wood: WOOD5, legs: ['wood', 'black'], cushion: [false, true] }, price: 79, ref: 'bar stool with footrest, seat height 74 cm (for a 100-105 cm counter)' },
  { key: 'dining_chair_wood', label: 'Wooden dining chair', category: 'seating', size: [0.45, 0.50, 0.80], opts: { wood: 'oak', seat: 'woven' }, choices: { wood: WOOD5, seat: ['woven', 'upholstered'] }, price: 99, ref: 'wooden chair with paper-cord or upholstered seat, e.g. IKEA / JYSK J39-style' },
  { key: 'desk_chair', label: 'Desk chair', category: 'seating', size: [0.60, 0.60, 0.95], opts: { color: '#3d4046', arms: true }, choices: { color: ['#3d4046', '#8f9294', '#b9b2a3', '#7a8c7e'], arms: [true, false] }, price: 189, ref: 'swivel office chair on castors, e.g. IKEA LÅNGFJÄLL / FLINTAN-like' },
  { key: 'floor_cushion', label: 'Floor cushion', category: 'seating', size: [0.60, 0.60, 0.14], opts: { color: '#c8b79e', shape: 'square' }, choices: { color: ['#c8b79e', '#e6dfd0', '#7a8c7e', '#b98a6a', '#6f7478'], shape: ['square', 'round'] }, price: 35, ref: 'floor / meditation cushion 60 x 60' },
  // ---- tables
  { key: 'desk', label: 'Desk', category: 'table', size: [1.20, 0.60, 0.74], opts: { wood: 'oak', legs: 'black', drawer: false }, choices: { wood: WOOD5, legs: ['black', 'white', 'wood'], drawer: [false, true] }, price: 169, ref: 'desk 120 x 60 with wood top on slim legs, e.g. IKEA LAGKAPTEN / MITTCIRKEL / HAY CPH-like' },
  { key: 'standing_desk', label: 'Standing desk (raised)', category: 'table', size: [1.20, 0.60, 1.10], opts: { wood: 'oak', legs: 'black' }, choices: { wood: WOOD5, legs: ['black', 'white'] }, price: 349, ref: 'electric sit-stand desk 120 x 60 (65-125 cm), e.g. IKEA MITTZON / Flexispot-like', note: 'shown at standing height; set the height to 0.72 for sitting' },
  { key: 'drawing_desk', label: 'Drawing desk, tilting board', category: 'table', size: [1.00, 0.60, 0.78], opts: { wood: 'birch' }, choices: { wood: WOOD5 }, price: 199, ref: 'illustrator / drafting table 100 x 60 with a tilting board' , note: 'a higher box tilts the board more' },
  { key: 'wall_desk', label: 'Fold-down wall desk (open)', category: 'table', mount: 'wall', size: [0.80, 0.45, 0.40], opts: { wood: 'oak', fill: true }, choices: { wood: WOOD5, fill: [true, false] }, price: 139, ref: 'wall-mounted fold-down secretary 80 cm; closed it is about 15 cm deep', note: 'mount with the flap (box bottom) at 0.72-0.75 m' },
  { key: 'coffee_table', label: 'Coffee table', category: 'table', size: [0.70, 0.70, 0.40], opts: { shape: 'round', wood: 'oak', top: 'wood' }, choices: { shape: ['round', 'rect', 'nest'], wood: WOOD5, top: ['wood', 'glass', 'stone'] }, price: 129, ref: 'coffee table 70 cm, e.g. IKEA LISTERBY / JYSK-like; nest = set of two round tables' },
  { key: 'side_table', label: 'Side table', category: 'table', size: [0.40, 0.40, 0.50], opts: { finish: 'oak', base: 'stem' }, choices: { finish: ['oak', 'walnut', 'black', 'white', 'brass'], base: ['stem', 'tripod'] }, price: 59, ref: 'small round side table 40 cm, e.g. IKEA GLADOM / HAY DLM-like' },
  { key: 'console_table', label: 'Console table', category: 'table', size: [1.00, 0.30, 0.76], opts: { wood: 'oak', legs: 'black' }, choices: { wood: WOOD5, legs: ['black', 'white', 'wood'] }, price: 119, ref: 'slim console / hallway table 100 x 30 with a low shelf' },
  { key: 'dining_table_round', label: 'Round dining table', category: 'table', size: [0.90, 0.90, 0.74], opts: { wood: 'oak', base: 'black' }, choices: { wood: WOOD5, base: ['black', 'white', 'wood'] }, price: 229, ref: 'round pedestal table 90 cm for 2-4, e.g. IKEA DOCKSTA-like' },
  { key: 'dining_table_rect', label: 'Dining table', category: 'table', size: [1.20, 0.75, 0.74], opts: { wood: 'oak', legs: 'wood' }, choices: { wood: WOOD5, legs: ['wood', 'black', 'white'] }, price: 249, ref: 'dining table 120 x 75 for 4, e.g. IKEA LISABO / JYSK-like' },
  { key: 'bar_table', label: 'Bar table / counter', category: 'table', size: [1.20, 0.40, 1.00], opts: { wood: 'oak', legs: 'black' }, choices: { wood: WOOD5, legs: ['black', 'white'] }, price: 179, ref: 'narrow high table 120 x 40 x 100 for two bar stools; also as window or wall bar' },
  { key: 'kitchen_cart', label: 'Kitchen trolley', category: 'table', size: [0.60, 0.40, 0.86], opts: { color: 'white', wood: 'oak' }, choices: { color: ['white', 'black', 'oak', 'birch'], wood: WOOD5 }, price: 119, ref: 'kitchen trolley with three tiers on castors, e.g. IKEA FÖRHÖJA / BEKVÄM-like' },
  { key: 'bedside_shelf', label: 'Floating bedside shelf', category: 'table', mount: 'wall', size: [0.35, 0.25, 0.15], opts: { wood: 'oak', drawer: false }, choices: { wood: WOOD5, drawer: [false, true] }, price: 35, ref: 'wall-mounted bedside cube 35 x 25 x 15' },
  // ---- storage
  { key: 'shelf_unit', label: 'Cube shelf 2 x 4', category: 'storage', size: [0.77, 0.39, 1.47], opts: { cols: 2, rows: 4, color: 'white', fill: true }, choices: { color: ['white', 'oak', 'black', 'birch', 'walnut'], fill: [true, false], cols: [1, 2, 3, 4], rows: [1, 2, 3, 4] }, price: 69, ref: 'IKEA KALLAX 77 x 147-like (lying: size 1.47 x 0.39 x 0.77 with cols 4, rows 2; 2 x 2: 0.77 x 0.39 x 0.77)', note: 'set cols / rows together with the size; fill = books, boxes and objects in some cubes' },
  { key: 'bookcase', label: 'Bookcase 80 x 202', category: 'storage', size: [0.80, 0.28, 2.02], opts: { color: 'white', fill: true }, choices: { color: ['white', 'oak', 'black', 'birch', 'walnut'], fill: [true, false] }, price: 69, ref: 'IKEA BILLY 80 x 28 x 202-like (also 40 wide, 106 high)' },
  { key: 'sideboard', label: 'Sideboard', category: 'storage', size: [1.60, 0.42, 0.75], opts: { wood: 'oak', fronts: 'wood', legs: 'wood' }, choices: { wood: WOOD5, fronts: ['wood', 'white', 'cane'], legs: ['wood', 'black'] }, price: 399, ref: 'sideboard 160 cm with four doors on legs, e.g. JYSK / IKEA STOCKHOLM-like' },
  { key: 'tv_bench', label: 'TV bench', category: 'storage', size: [1.60, 0.40, 0.42], opts: { wood: 'oak', fronts: 'wood' }, choices: { wood: WOOD5, fronts: ['wood', 'white', 'black', 'cane'] }, price: 179, ref: 'low media bench 160 cm with two flaps and an open niche, e.g. IKEA BESTÅ / JYSK-like' },
  { key: 'dresser', label: 'Chest of 3 drawers', category: 'storage', size: [0.80, 0.48, 0.78], opts: { color: 'white', handles: 'grip' }, choices: { color: ['white', 'oak', 'black', 'birch', 'walnut'], handles: ['grip', 'knob'] }, price: 99, ref: 'IKEA MALM 80 x 48 x 78-like (4 drawers: height 1.00)' },
  { key: 'drawer_tower', label: 'Narrow chest of 6 drawers', category: 'storage', size: [0.40, 0.48, 1.20], opts: { color: 'white', handles: 'grip' }, choices: { color: ['white', 'oak', 'black', 'birch', 'walnut'], handles: ['grip', 'knob'] }, price: 119, ref: 'IKEA MALM 40 x 48 x 123-like' },
  { key: 'wall_shelf', label: 'Floating wall shelf', category: 'storage', mount: 'wall', size: [0.80, 0.20, 0.04], opts: { wood: 'oak', fill: false }, choices: { wood: WOOD5, fill: [false, true] }, price: 25, ref: 'floating shelf 80 x 20, e.g. IKEA LACK / BERGSHULT-like', note: 'fill adds books and a vase ON the shelf (they rise about 0.26 m above the box)' },
  { key: 'picture_ledge', label: 'Picture ledge', category: 'storage', mount: 'wall', size: [1.15, 0.10, 0.07], opts: { color: 'white', fill: false }, choices: { color: ['white', 'oak', 'black'], fill: [false, true] }, price: 12, ref: 'IKEA MOSSLANDA 115-like', note: 'fill adds leaning framed prints (they rise up to 0.45 m above the box)' },
  { key: 'wall_cabinet', label: 'Wall cabinet', category: 'storage', mount: 'wall', size: [0.80, 0.35, 0.40], opts: { color: 'white' }, choices: { color: ['white', 'oak', 'black', 'greige', '#7a8c7e'] }, price: 79, ref: 'closed wall cabinet 80 x 35 x 40, e.g. IKEA METOD / EKET-like' },
  { key: 'string_shelf', label: 'Wall shelf system', category: 'storage', mount: 'wall', size: [0.80, 0.30, 1.00], opts: { wood: 'oak', metal: 'white', fill: true }, choices: { wood: WOOD5, metal: ['white', 'black', 'brass'], fill: [true, false] }, price: 250, ref: 'String-like wall system: 2 ladder panels + 3 shelves 78 x 30 (lookalikes from about 90 EUR)' },
  { key: 'clothes_rail', label: 'Clothes rail', category: 'storage', size: [1.00, 0.45, 1.60], opts: { color: 'black', wood: 'oak', fill: true }, choices: { color: ['black', 'white', 'brass'], wood: WOOD5, fill: [true, false] }, price: 79, ref: 'open garment rack 100 cm with a shelf, e.g. IKEA NIKKEBY / JYSK-like' },
  { key: 'shoe_cabinet', label: 'Shoe cabinet, 2 flaps', category: 'storage', size: [0.80, 0.24, 1.00], opts: { color: 'white' }, choices: { color: ['white', 'oak', 'black', 'greige'] }, price: 89, ref: 'slim tilt-out shoe cabinet, e.g. IKEA STÄLL / BISSA-like (about 8 pairs)' },
  { key: 'shoe_bench', label: 'Shoe bench', category: 'storage', size: [0.80, 0.32, 0.48], opts: { wood: 'oak', fill: true, cushion: false }, choices: { wood: WOOD5, fill: [true, false], cushion: [false, true] }, price: 69, ref: 'hallway bench with a shoe shelf, 80 cm' },
  { key: 'underbed_box', label: 'Under-bed storage box', category: 'storage', size: [0.65, 0.70, 0.18], opts: { color: 'white' }, choices: { color: ['white', 'oak', 'birch', 'black', '#8f8f8b'] }, price: 39, ref: 'flat storage box on castors with a lid, e.g. IKEA VARDÖ-like' },
  { key: 'room_divider_shelf', label: 'Cube shelf 4 x 4 (room divider)', category: 'storage', size: [1.47, 0.39, 1.47], opts: { cols: 4, rows: 4, color: 'white', fill: true }, choices: { color: ['white', 'oak', 'black', 'birch', 'walnut'], fill: [true, false] }, price: 149, ref: 'IKEA KALLAX 147 x 147-like, open from both sides' },
  { key: 'slat_divider', label: 'Wooden slat screen', category: 'decor', size: [1.20, 0.30, 2.00], opts: { wood: 'oak' }, choices: { wood: WOOD5 }, price: 199, ref: 'free-standing vertical slat room divider on a base plate, 120 x 200' },
  { key: 'folding_screen', label: 'Folding screen, 3 panels', category: 'decor', size: [1.50, 0.30, 1.70], opts: { style: 'rattan', wood: 'oak' }, choices: { style: ['rattan', 'paper', 'wood'], wood: WOOD5 }, price: 149, ref: 'three-panel folding screen 170 cm (rattan / shoji paper / louvre)' },
  { key: 'coat_stand', label: 'Coat stand', category: 'storage', size: [0.45, 0.45, 1.75], opts: { wood: 'oak' }, choices: { wood: WOOD5 }, price: 59, ref: 'wooden coat stand with eight pegs' },
  { key: 'tv_wall_mount', label: 'TV 55 inch, wall-mounted', category: 'appliance', mount: 'wall', size: [1.23, 0.08, 0.71], opts: {}, choices: {}, price: 599, ref: '55 inch flat TV (about 550 EUR) on a flat wall bracket (about 40 EUR)', note: 'screen centre at about 1.0-1.1 m for sofa viewing' },
  { key: 'tv_floor_stand', label: 'TV 55 inch on tripod stand', category: 'appliance', size: [1.23, 0.50, 1.35], opts: { wood: 'oak' }, choices: { wood: WOOD5 }, price: 699, ref: '55 inch flat TV on a wooden tripod / easel floor stand (stand about 150 EUR)' },
  // ---- beds
  { key: 'bed_double', label: 'Double bed 140 x 200', category: 'bed', size: [1.48, 2.10, 0.95], opts: { frame: 'oak', bedding: '#f1ece1', throw: '#b9a88f', storage: false }, choices: { frame: ['oak', 'white', 'upholstered', 'black', 'walnut'], bedding: ['#f1ece1', '#d9d2c3', '#c9cfc4', '#aeb6bd', '#d6b9a6'], throw: ['#b9a88f', '#7a8c7e', '#b5694f', '#6f7478', 'none'], storage: [false, true], color: FAB }, price: 399, ref: 'bed frame with slats for a 140 x 200 mattress, e.g. IKEA TONSTAD / JYSK-like (mattress about 300 EUR extra)', note: 'headboard at -z; other mattresses: 1.68 x 2.10 (160), 1.30 x 2.19 (existing 130 x 219); color = fabric of the upholstered frame' },
  { key: 'bed_platform_storage', label: 'Platform bed with drawers', category: 'bed', size: [1.40, 2.10, 0.55], opts: { wood: 'oak', drawers: 'front', bedding: '#f1ece1', throw: 'none' }, choices: { wood: WOOD5, drawers: ['front', 'left', 'right', 'sides', 'all'], bedding: ['#f1ece1', '#d9d2c3', '#c9cfc4', '#aeb6bd'], throw: ['none', '#b9a88f', '#7a8c7e', '#b5694f'] }, price: 449, ref: 'platform storage bed base 140 x 200 without headboard, e.g. IKEA NORDLI / PLATSA-like', note: 'the height includes mattress and pillows (mattress top = h - 0.12); front = foot end (+z); for a 35 cm base use h = 0.67' },
  { key: 'headboard_panel', label: 'Wall headboard', category: 'bed', mount: 'wall', size: [1.40, 0.06, 0.80], opts: { style: 'upholstered', color: '#b9b2a3', wood: 'oak' }, choices: { style: ['upholstered', 'slat', 'cane'], color: FAB, wood: WOOD5 }, price: 149, ref: 'wall-hung headboard 140 x 80 (channel-upholstered, slatted or cane)' },
  // ---- work / art
  { key: 'easel', label: 'Studio easel', category: 'decor', size: [0.60, 0.65, 1.75], opts: { canvas: true, wood: 'beech' }, choices: { canvas: [true, false], wood: ['beech', 'oak', 'walnut', 'black'] }, price: 139, ref: 'wooden A-frame studio easel with a 50 x 70 canvas' },
  { key: 'art_trolley', label: 'Art supply trolley', category: 'storage', size: [0.45, 0.35, 0.78], opts: { color: '#2b2c2e', fill: true }, choices: { color: ['#2b2c2e', '#f6f5f1', '#7a8c7e', '#d9cfc0'], fill: [true, false] }, price: 45, ref: 'IKEA RÅSKOG 35 x 45 x 78-like three-tier metal trolley' },
  { key: 'monitor', label: 'Monitor 27 inch', category: 'appliance', small: true, size: [0.61, 0.20, 0.45], opts: { color: 'black' }, choices: { color: ['black', 'silver'] }, price: 229, ref: '27 inch monitor on its stand' },
  { key: 'pc_tower', label: 'PC tower with glass side', category: 'appliance', size: [0.22, 0.45, 0.46], opts: { color: 'black', glass: 'left' }, choices: { color: ['black', 'white'], glass: ['left', 'right'] }, price: 1200, ref: 'mid-tower desktop PC with a tempered-glass side panel', note: 'glass left = on the -x side (the usual one, seen from the front)' },
  // @@END
];
