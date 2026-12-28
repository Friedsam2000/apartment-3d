// Balcony: wooden folding chairs and table, white planter trough on legs, plus extras for a designer (rug, lantern,
// railing planter, lounge chair, festoon lights, storage bench, plant tub).
// Contract: origin = bottom centre of the footprint, +x width, +z FRONT, +y up, bbox = ctx.size.
import * as THREE from 'three';
import { box, boxB, cyl, sphere, roundBox, group, canvasTex, rng, wood, fabric, metal, plastic, glass, glow, leaf, lampLight, tube, fit } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
const sh = m => { m.castShadow = true; m.receiveShadow = true; return m; };
const WOODS = { teak: 'teak', acacia: 0xb9834f, eucalyptus: 0x9c6846, weathered: 0x9d968c, white: 'white', black: 'black' };
const timber = (kind, vertical) => wood(WOODS[kind] ?? kind ?? 'teak', vertical ? { vertical: true } : {});

// bar with horizontal end cuts from (x, y0, z0) to (x1 ?? x, y1, z1); section tx (x) by tz (z, measured horizontally)
function skew(x, tx, z0, y0, z1, y1, tz, m, x1) {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position, xe = x1 ?? x;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) + 0.5; p.setXYZ(i, x + (xe - x) * t + p.getX(i) * tx, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + p.getZ(i) * tz); }
  g.computeVertexNormals(); return sh(new THREE.Mesh(g, m));
}
function bar(a, b, r, m, seg = 10) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const mesh = sh(new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), m));
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}
// rounded rectangle ring (counter-clockwise seen from above, starting at the front centre)
function ringRect(wr, dr, r, cz = 0) {
  const hx = wr / 2, hz = dr / 2, p = [[0, cz + hz]], k = 4; r = Math.min(r, hx * 0.95, hz * 0.95);
  const corner = (cx, czz, a0) => { for (let i = 0; i <= k; i++) { const a = a0 - i / k * Math.PI / 2; p.push([cx + r * Math.cos(a), cz + czz + r * Math.sin(a)]); } };
  corner(hx - r, hz - r, Math.PI / 2); corner(hx - r, -hz + r, 0); corner(-hx + r, -hz + r, -Math.PI / 2); corner(-hx + r, hz - r, Math.PI);
  return p;
}
function ringCircle(r, n = 24) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push([r * Math.sin(a), r * Math.cos(a)]); } return p; }
// skin through closed rings: sections = [{ y, pts }]
function loft(sections, m, capTop = true, capBottom = true) {
  const n = sections[0].pts.length, pos = [], idx = [];
  for (const s of sections) for (const p of s.pts) pos.push(p[0], s.y, p[1]);
  for (let j = 0; j < sections.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
  const cap = (s, up) => {
    const base = pos.length / 3; let cx = 0, cz = 0; for (const p of s.pts) { cx += p[0] / n; cz += p[1] / n; }
    for (const p of s.pts) pos.push(p[0], s.y, p[1]); pos.push(cx, s.y, cz);
    for (let i = 0; i < n; i++) { const a = base + i, b = base + (i + 1) % n; if (up) idx.push(base + n, a, b); else idx.push(base + n, b, a); }
  };
  if (capTop) cap(sections[sections.length - 1], true);
  if (capBottom) cap(sections[0], false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return sh(new THREE.Mesh(g, m));
}
// collects many small geometries (leaves, petals) into one flat-shaded mesh
function bag() {
  const pos = [], v = new THREE.Vector3();
  return {
    add(geo, m) { const p = geo.attributes.position, ix = geo.index, put = i => { v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); }; if (ix) for (let i = 0; i < ix.count; i++) put(ix.getX(i)); else for (let i = 0; i < p.count; i++) put(i); },
    mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return sh(new THREE.Mesh(g, mat)); },
  };
}
// leaf along +y (tip at y = len), folded along its midrib: 4 triangles
function leafGeo(len, wid, fold = 0.3) {
  const a = [0, 0, 0], l = [-wid / 2, len * 0.45, wid * fold], r = [wid / 2, len * 0.45, wid * fold], c = [0, len * 0.5, 0], t = [0, len, 0];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...c, ...l, ...l, ...c, ...t, ...a, ...r, ...c, ...c, ...r, ...t], 3)); return g;
}
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();
// place geo with its +y axis along (azimuth az, tilt from vertical), rolled so that the leaf face looks outward
function place(b, geo, x, y, z, az, tilt, s = 1) {
  const dir = new THREE.Vector3(Math.sin(tilt) * Math.sin(az), Math.cos(tilt), Math.sin(tilt) * Math.cos(az));
  _q2.setFromAxisAngle(_up, az); _q.setFromUnitVectors(_up, dir); _q.multiply(_q2);
  b.add(geo, _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(s, s, s)));
}
// a clump of leaves growing from around (x, y, z)
function clump(b, R, geo, x, y, z, n, rad, tiltMax, sMin = 0.7) {
  for (let i = 0; i < n; i++) { const az = R() * 6.283, rr = Math.sqrt(R()) * rad, t = (rr / (rad || 1)) * tiltMax * (0.6 + R() * 0.5) + R() * 0.15; place(b, geo, x + Math.sin(az) * rr * 0.6, y + R() * 0.01, z + Math.cos(az) * rr * 0.6, az, t, sMin + R() * (1 - sMin)); }
}
const texCache = new Map();
const once = (k, f) => { if (!texCache.has(k)) texCache.set(k, f()); return texCache.get(k); };
const soilMat = () => plastic(0x3a2c22, { rough: 0.95 });

// trough (rounded, slightly tapered, with rim lip and soil), bottom at y0, rim at y1
function trough(g, w, d, y0, y1, m, taper = 0.9) {
  const r = Math.min(0.03, d * 0.2), wall = 0.012, soilY = y1 - 0.018;
  g.add(loft([
    { y: y0, pts: ringRect(w * taper - 0.01, d * taper - 0.01, r) }, { y: y0 + 0.006, pts: ringRect(w * taper, d * taper, r) },
    { y: y1 - 0.022, pts: ringRect(w - 0.008, d - 0.008, r) }, { y: y1 - 0.018, pts: ringRect(w, d, r) }, { y: y1, pts: ringRect(w, d, r) },
    { y: y1, pts: ringRect(w - 2 * wall, d - 2 * wall, r - wall) }, { y: soilY - 0.002, pts: ringRect(w - 2 * wall - 0.002, d - 2 * wall - 0.002, r - wall) },
  ], m, false, true));
  g.add(loft([{ y: soilY - 0.004, pts: ringRect(w - 2 * wall, d - 2 * wall, r - wall) }, { y: soilY, pts: ringRect(w - 2 * wall - 0.004, d - 2 * wall - 0.004, r - wall) }], soilMat(), true, false));
  return soilY;
}

function foldingTop(g, w, d, y0, tt, round, wd) {            // slats along x, 5 mm gaps
  const n = Math.max(4, Math.round(d / 0.072)), gap = 0.005, sw = (d - (n - 1) * gap) / n, R = Math.min(w, d) / 2;
  for (let i = 0; i < n; i++) {
    const z0 = -d / 2 + i * (sw + gap), z1 = z0 + sw;
    if (!round) { g.add(boxB(w, tt, sw, wd, 0, y0, (z0 + z1) / 2)); continue; }
    const s = new THREE.Shape(), k = 6, pts = [];
    for (let j = 0; j <= k; j++) { const z = z0 + (z1 - z0) * j / k; pts.push([Math.sqrt(Math.max(R * R - z * z, 0)), z]); }
    pts.forEach((p, j) => (j ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1])));
    for (let j = k; j >= 0; j--) s.lineTo(-pts[j][0], -pts[j][1]);
    const geo = new THREE.ExtrudeGeometry(s, { depth: tt, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, y0, 0);
    g.add(sh(new THREE.Mesh(geo, wd)));
  }
}

function conifer(b, R, r, y0, y1) {                           // columnar thuja: lumpy cone + sprays of foliage
  const H = y1 - y0, geo = new THREE.ConeGeometry(r, H, 12, 9, true).toNonIndexed(), p = geo.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; if (!seen.has(key)) seen.set(key, 0.82 + R() * 0.3);
    const k = seen.get(key), t = (p.getY(i) + H / 2) / H, bulge = 1 + 0.55 * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t);
    p.setXYZ(i, p.getX(i) * k * bulge, p.getY(i), p.getZ(i) * k * bulge);
  }
  b.add(geo, _m.makeTranslation(0, y0 + H / 2, 0));
  const spray = leafGeo(0.075, 0.035, 0.5);
  for (let i = 0; i < 240; i++) { const t = R(), az = R() * 6.283, rr = r * (1 - t) * (1 + 0.55 * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t)) * 0.93; place(b, spray, Math.sin(az) * rr, y0 + t * H * 0.96, Math.cos(az) * rr, az, 0.35 + R() * 0.5, 0.7 + R() * 0.6); }
}

export const builders = {
  // wooden slatted folding bistro chair
  folding_chair(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('folding_chair');
    const wv = timber(o.wood, true), wh = timber(o.wood, false), st = metal('steel');
    const seatY = h * 0.56, tx = 0.022, tz = 0.042, st_ = 0.014;
    const xo = w / 2 - tx / 2, xi = xo - tx - 0.003;
    const zf = d * 0.33, zt = -d / 2 + tz / 2, zr = -d / 2 + tz / 2 + 0.01, zs = d / 2 - 0.075, ys = seatY - st_ - 0.002;
    for (const sx of [-1, 1]) { g.add(skew(sx * xo, tx, zf, 0, zt, h, tz, wv)); g.add(skew(sx * xi, tx, zr, 0, zs, ys, tz, wv)); }
    // seat: rails inside the short legs, six slats, rounded front
    const zl = zf + (zt - zf) * seatY / h, zb = zl - 0.085, zF = d / 2, xr = xi - tx - 0.003, sl = 2 * (xo - tx / 2 - 0.003);
    for (const sx of [-1, 1]) g.add(box(tx, 0.03, zF - zb - 0.03, wv, sx * xr, seatY - st_ - 0.015, (zF + zb) / 2));
    const n = 6, gap = 0.011, sw = (zF - zb - (n - 1) * gap) / n;
    for (let i = 0; i < n; i++) g.add(boxB(sl, st_, sw, wh, 0, seatY - st_, zb + sw / 2 + i * (sw + gap)));
    // backrest slats between the long legs, following their slope
    const L = Math.hypot(zt - zf, h), ang = Math.atan2(zt - zf, h), bw = 0.062;
    for (const k of [0, 1]) {
      const t = 1 - (bw / 2 + 0.006 + k * (bw + 0.022)) / L, s = sh(new THREE.Mesh(new THREE.BoxGeometry(2 * (xo - tx / 2) + 0.002, bw, 0.014), wh));
      s.position.set(0, h * t, zf + (zt - zf) * t); s.rotation.x = ang; g.add(s);
    }
    // stretchers and pivot bolts
    g.add(bar([-xo, h * 0.14, zf + (zt - zf) * 0.14], [xo, h * 0.14, zf + (zt - zf) * 0.14], 0.009, wh));
    g.add(bar([-xi, ys * 0.22, zr + (zs - zr) * 0.22], [xi, ys * 0.22, zr + (zs - zr) * 0.22], 0.009, wh));
    const a = (zt - zf) / h, bb = (zs - zr) / ys, yc = (zf - zr) / (bb - a), zc = zf + a * yc;
    for (const sx of [-1, 1]) {
      g.add(bar([sx * (xi - tx / 2 - 0.002), yc, zc], [sx * (w / 2 - 0.0005), yc, zc], 0.004, st, 8));
      g.add(bar([sx * (xr - tx / 2), seatY - st_ - 0.015, zl], [sx * (w / 2 - 0.0005), seatY - st_ - 0.015, zl], 0.004, st, 8));
    }
    return fit(g, ctx.size);
  },

  // wooden slatted folding table (square, opts.round = round top)
  folding_table(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('folding_table');
    const wv = timber(o.wood, true), wh = timber(o.wood, false), st = metal('steel'), tt = 0.02, round = !!o.round;
    foldingTop(g, w, d, h - tt, tt, round, wh);
    // battens under the top (across the slats)
    const xb = w * 0.30, bl = (round ? 2 * Math.sqrt(Math.max((Math.min(w, d) / 2) ** 2 - xb * xb, 0.01)) : d) - 0.05;
    for (const sx of [-1, 1]) g.add(box(0.035, 0.022, bl, wv, sx * xb, h - tt - 0.011, 0));
    // two leg frames crossing in an X (seen from the side)
    const tx = 0.022, tz = 0.04, xo = xb - 0.035 / 2 - tx / 2 - 0.002, xi = xo - tx - 0.003, yT = h - tt - 0.022, zf = d / 2 - 0.05 - tz / 2, zt = d / 2 - 0.13;
    for (const sx of [-1, 1]) { g.add(skew(sx * xo, tx, zf, 0, -zt, yT, tz, wv)); g.add(skew(sx * xi, tx, -zf, 0, zt, yT, tz, wv)); }
    g.add(bar([-xo, yT * 0.12, zf - (zf + zt) * 0.12], [xo, yT * 0.12, zf - (zf + zt) * 0.12], 0.009, wh));
    g.add(bar([-xi, yT * 0.12, -zf + (zf + zt) * 0.12], [xi, yT * 0.12, -zf + (zf + zt) * 0.12], 0.009, wh));
    g.add(box(2 * xo - tx, 0.03, 0.018, wh, 0, yT - 0.02, -zt + 0.0)); g.add(box(2 * xi - tx, 0.03, 0.018, wh, 0, yT - 0.02, zt));
    const yc = yT / 2;
    for (const sx of [-1, 1]) g.add(bar([sx * (xi - tx / 2 - 0.002), yc, 0], [sx * (xo + tx / 2 + 0.002), yc, 0], 0.004, st, 8));
    return g;
  },

  // white planter trough on four thin legs with herbs
  planter_box(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('planter_box');
    const y0 = h * 0.42, y1 = h * 0.76, legs = o.legs ?? 'white';
    const tm = plastic(o.color ?? 0xf7f6f1, { rough: 0.45 }), lm = legs === 'black' ? metal('black') : legs === 'wood' ? timber('acacia', true) : plastic(0xf2f1ec, { rough: 0.4 });
    const soilY = trough(g, w, d, y0, y1, tm, 0.9);
    const lr = 0.009;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(bar([sx * (w * 0.45 - 0.03), y0 + 0.004, sz * (d * 0.45 - 0.03)], [sx * (w / 2 - lr), 0, sz * (d / 2 - lr)], lr, lm, 10));
    for (const sx of [-1, 1]) g.add(bar([sx * (w * 0.46 - 0.025), y0 * 0.55, -(d * 0.47 - 0.022)], [sx * (w * 0.46 - 0.025), y0 * 0.55, d * 0.47 - 0.022], lr * 0.7, lm, 8));
    g.add(bar([-(w * 0.46 - 0.025), y0 * 0.55, 0], [w * 0.46 - 0.025, y0 * 0.55, 0], lr * 0.7, lm, 8));
    // herbs: basil, chives, a low thyme cushion, sage
    const R = rng(7), top = h - soilY, x = i => (i - 1.5) * w * 0.235;
    const basil = bag(), basilLeaf = leafGeo(top * 0.5, top * 0.34, 0.25);
    for (let k = 0; k < 9; k++) { const sx = x(0) + (R() - 0.5) * w * 0.12, sz = (R() - 0.5) * d * 0.4, sy = soilY + top * (0.15 + R() * 0.42); for (let j = 0; j < 4; j++) place(basil, basilLeaf, sx, sy, sz, R() * 6.283, 0.5 + R() * 0.7, 0.6 + R() * 0.4); }
    g.add(basil.mesh(leaf(0x4f9a3e)));
    const chive = bag(), blade = new THREE.ConeGeometry(0.0028, 1, 4, 1, true);
    for (let k = 0; k < 46; k++) { const len = top * (0.62 + R() * 0.38); _m.compose(new THREE.Vector3(x(1) + (R() - 0.5) * w * 0.1, soilY + len / 2 - 0.003, (R() - 0.5) * d * 0.4), _q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.45, 0, (R() - 0.5) * 0.45)), new THREE.Vector3(1, len, 1)); chive.add(blade, _m); }
    g.add(chive.mesh(leaf(0x5d9c48)));
    const thyme = bag(), tiny = leafGeo(top * 0.2, top * 0.12, 0.3);
    clump(thyme, R, tiny, x(2), soilY, 0, 70, w * 0.1, 1.25, 0.6);
    for (let k = 0; k < 40; k++) place(thyme, tiny, x(2) + (R() - 0.5) * w * 0.16, soilY + top * (0.12 + R() * 0.28), (R() - 0.5) * d * 0.55, R() * 6.283, 0.3 + R() * 1.0, 0.7 + R() * 0.5);
    g.add(thyme.mesh(leaf(0x3f7d45)));
    const sage = bag(), sageLeaf = leafGeo(top * 0.62, top * 0.2, 0.2);
    clump(sage, R, sageLeaf, x(3), soilY, 0, 34, w * 0.07, 0.75, 0.75);
    for (let k = 0; k < 14; k++) place(sage, sageLeaf, x(3) + (R() - 0.5) * w * 0.1, soilY + top * (0.25 + R() * 0.2), (R() - 0.5) * d * 0.35, R() * 6.283, 0.2 + R() * 0.7, 0.7 + R() * 0.3);
    g.add(sage.mesh(leaf(0x7d9a7e)));
    return fit(g, ctx.size);
  },

  // flat-woven plastic outdoor rug with a geometric pattern
  outdoor_rug(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('outdoor_rug'), col = '#' + new THREE.Color(o.color ?? '#5f7f86').getHexString();
    const map = once(`rug:${col}:${(w / d).toFixed(2)}`, () => canvasTex(1024, Math.max(64, Math.round(1024 * d / w)), (c, W, H) => {
      c.fillStyle = '#ece6d8'; c.fillRect(0, 0, W, H); const u = H / 9;
      c.fillStyle = col; c.fillRect(0, 0, W, u * 0.55); c.fillRect(0, H - u * 0.55, W, u * 0.55); c.fillRect(0, 0, u * 0.55, H); c.fillRect(W - u * 0.55, 0, u * 0.55, H);
      c.strokeStyle = col; c.lineWidth = u * 0.26; c.lineJoin = 'miter';
      for (let row = 0; row < 3; row++) { const y0 = u * (1.45 + row * 2.45); c.beginPath(); for (let x = -u, i = 0; x < W + u; x += u * 1.2, i++) c[i ? 'lineTo' : 'moveTo'](x, y0 + (i % 2 ? u * 1.2 : 0)); c.stroke(); }
      c.lineWidth = u * 0.08; for (let row = 0; row < 4; row++) { const y = u * (0.95 + row * 2.45); c.beginPath(); c.moveTo(u * 0.9, y); c.lineTo(W - u * 0.9, y); c.stroke(); }
      c.globalAlpha = 0.10; c.fillStyle = '#000'; for (let x = 0; x < W; x += 4) c.fillRect(x, 0, 1, H); for (let y = 0; y < H; y += 4) c.fillRect(0, y, W, 1); c.globalAlpha = 1;
    }));
    const top = new THREE.MeshStandardMaterial({ map, roughness: 0.85 }), side = plastic(col, { rough: 0.85 });
    g.add(sh(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, top, side, side, side])).translateY(h / 2));
    return g;
  },

  // metal and glass lantern with an LED candle
  lantern(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('lantern');
    const fm = metal(o.finish ?? 'black'), gl = glass(0xe6eef0, 0.16), p = Math.min(0.009, w * 0.06), yb = h * 0.06, yt = h * 0.68, bw = w * 0.86, bd = d * 0.86;
    g.add(boxB(w, yb, d, fm, 0, 0, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(p, yt - yb, p, fm, sx * (bw / 2 - p / 2), (yt + yb) / 2, sz * (bd / 2 - p / 2)));
    for (const sz of [-1, 1]) { g.add(box(bw - 2 * p, yt - yb, 0.002, gl, 0, (yt + yb) / 2, sz * (bd / 2 - p / 2))); g.add(box(bw, p, p, fm, 0, yt - p / 2, sz * (bd / 2 - p / 2))); }
    for (const sx of [-1, 1]) { g.add(box(0.002, yt - yb, bd - 2 * p, gl, sx * (bw / 2 - p / 2), (yt + yb) / 2, 0)); g.add(box(p, p, bd - 2 * p, fm, sx * (bw / 2 - p / 2), yt - p / 2, 0)); }
    // roof: four-sided pyramid, vent cap, ring handle
    const roof = sh(new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), fm)); roof.scale.set(w, h * 0.16, d); roof.position.y = yt + h * 0.08; g.add(roof);
    g.add(cyl(w * 0.16, w * 0.2, h * 0.045, fm, 0, yt + h * 0.165, 0, 12));
    const rr = Math.min(w * 0.2, h * 0.06), ring = sh(new THREE.Mesh(new THREE.TorusGeometry(rr, 0.0035, 6, 20), fm)); ring.position.y = h - rr - 0.0035; g.add(ring);
    // candle with flame
    const cr = Math.min(w, d) * 0.2, ch = (yt - yb) * 0.42;
    g.add(cyl(cr, cr, ch, glow(0xffd9a0, 0.35), 0, yb + ch / 2, 0, 16));
    const fl = sh(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 8), glow(0xffb45a, 2.4))); fl.scale.set(cr * 0.28, cr * 0.62, cr * 0.28); fl.position.y = yb + ch + cr * 0.6; g.add(fl);
    lampLight(g, 0, yb + ch + cr * 0.6, 0, { power: 0.35, color: 0xffc27a, distance: 2.5 });
    return g;
  },

  // box planter with flowers for the railing
  railing_planter(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('railing_planter');
    const y1 = h * 0.62, tg = group('trough'), soilY = trough(tg, w, d - 0.004, 0, y1, plastic(o.color ?? 0x4a4d52, { rough: 0.6 }), 0.86); tg.position.z = 0.002; g.add(tg);
    // two hook plates on the wall/railing side
    for (const sx of [-1, 1]) g.add(box(0.03, y1 * 0.7, 0.004, metal('black'), sx * w * 0.3, y1 * 0.6, -d / 2 + 0.002));
    const R = rng(13), top = h - soilY, lf = bag(), fl = bag(), eye = bag();
    const lg = leafGeo(top * 0.55, top * 0.36, 0.25), petal = leafGeo(top * 0.26, top * 0.2, 0.1), dot = new THREE.SphereGeometry(top * 0.05, 5, 4);
    for (let i = 0; i < 150; i++) place(lf, lg, (R() - 0.5) * w * 0.86, soilY + R() * top * 0.28, (R() - 0.5) * d * 0.62 + (R() < 0.3 ? d * 0.12 : 0), R() * 6.283, 0.4 + R() * 1.0, 0.6 + R() * 0.5);
    for (let i = 0; i < 34; i++) {
      const fx = (R() - 0.5) * w * 0.84, fz = (R() - 0.5) * d * 0.66 + d * 0.04, fy = soilY + top * (0.5 + R() * 0.3), az0 = R() * 6.283, lean = (R() - 0.5) * 0.5;
      for (let k = 0; k < 5; k++) place(fl, petal, fx, fy, fz, az0 + k * 1.2566, 1.15 + lean * Math.cos(k), 0.8 + R() * 0.4);
      eye.add(dot, _m.makeTranslation(fx, fy + top * 0.03, fz));
    }
    g.add(lf.mesh(leaf(0x3f8440))); g.add(fl.mesh(leaf(new THREE.Color(o.flower ?? '#d9567c').getHex()))); g.add(eye.mesh(plastic(0xf3d45a)));
    return fit(g, ctx.size);
  },

  // low acacia lounge chair with seat and back cushions
  outdoor_lounge_chair(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('outdoor_lounge_chair');
    const wv = timber(o.wood ?? 'acacia', true), wh = timber(o.wood ?? 'acacia', false), fb = fabric(o.color ?? 0xe7e2d6, { weave: 'linen', scale: 5 });
    const lt = 0.05, armY = h * 0.72, aw = 0.07, at = 0.024, xs = w / 2 - aw / 2;
    const zF = d / 2 - lt / 2 - 0.01, zB = -d / 2 + lt / 2 + 0.11, seatF = h * 0.36, seatB = h * 0.29;
    for (const sx of [-1, 1]) {
      g.add(box(lt, armY, lt, wv, sx * xs, armY / 2, zF)); g.add(box(lt, armY, lt, wv, sx * xs, armY / 2, zB));
      g.add(roundBox(aw, at, d - 0.06, 0.012, wv, sx * xs, armY, 0.03 - 0.0, 0.004));
      g.add(box(0.026, 0.07, zF - zB, wv, sx * (xs - 0.004), (seatF + seatB) / 2 - 0.035, (zF + zB) / 2).rotateX(-Math.atan2(seatF - seatB, zF - zB)));
    }
    // seat slats (front to back slope), front rail
    const sl = w - aw - 0.03, n = 7, z0 = zB - 0.04, z1 = zF + lt / 2;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; g.add(box(sl, 0.018, (z1 - z0) / n - 0.012, wh, 0, seatB + (seatF - seatB) * t, z0 + (z1 - z0) * t).rotateX(-Math.atan2(seatF - seatB, z1 - z0))); }
    // reclined back: two stiles with horizontal slats
    const by0 = seatB - 0.01, bz0 = zB - 0.035, bzT = -d / 2 + 0.02, bh = h - 0.012, ang = Math.atan2(bzT - bz0, bh - by0), bL = Math.hypot(bzT - bz0, bh - by0);
    for (const sx of [-1, 1]) g.add(skew(sx * (sl / 2 - 0.02), 0.03, bz0, by0, bzT, bh, 0.036, wv));
    for (let i = 0; i < 5; i++) { const t = 0.2 + i * 0.185, s = sh(new THREE.Mesh(new THREE.BoxGeometry(sl, bL * 0.13, 0.016), wh)); s.position.set(0, by0 + (bh - by0) * t, bz0 + (bzT - bz0) * t + 0.022); s.rotation.x = ang; g.add(s); }
    // cushions
    const ct = 0.10, cw = sl - 0.02, sAng = -Math.atan2(seatF - seatB, z1 - z0);
    const sc = roundBox(cw, ct, (z1 - z0) - 0.07, 0.05, fb, 0, 0, 0, 0.022); sc.position.set(0, (seatF + seatB) / 2 + 0.012, (z0 + z1) / 2 + 0.035); sc.rotation.x = sAng; g.add(sc);
    const bcH = Math.min(0.42, (bh - by0) * 0.86), bc = roundBox(cw, bcH, ct, 0.04, fb, 0, 0, 0, 0.022);
    bc.position.set(0, seatB + ct + 0.005, bz0 + 0.105 + (bzT - bz0) * 0.2); bc.rotation.x = ang; g.add(bc);
    return fit(g, ctx.size);
  },

  // festoon string lights along a wall or the balcony ceiling edge
  string_lights_outdoor(ctx) {
    const [w, d, h] = ctx.size, g = group('string_lights_outdoor');
    const cable = plastic(0x151515, { rough: 0.7 }), bulb = glow(0xffcf8a, 1.9), br = Math.min(d / 2, 0.024), sock = br * 0.62, drop = br * 2 + 0.03;
    const swags = Math.max(1, Math.round(w / 1.5)), sw = (w - 0.02) / swags, sag = Math.max(0.02, h - drop - 0.008), n = Math.max(3, Math.round(sw / 0.26));
    const yOf = u => h - 0.006 - sag * 4 * u * (1 - u);
    for (let s = 0; s < swags; s++) {
      const x0 = -w / 2 + 0.01 + s * sw, pts = [];
      for (let i = 0; i <= 16; i++) { const u = i / 16; pts.push([x0 + u * sw, yOf(u), 0]); }
      g.add(tube(pts, 0.004, cable, 32, 6));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, x = x0 + u * sw, y = yOf(u);
        g.add(cyl(sock, sock * 0.9, 0.028, cable, x, y - 0.016, 0, 10));
        const b = new THREE.Mesh(new THREE.SphereGeometry(br, 10, 8), bulb); b.scale.y = 1.12; b.position.set(x, y - 0.028 - br * 1.0, 0); g.add(b);
      }
    }
    for (let s = 0; s <= swags; s++) { const x = -w / 2 + 0.01 + s * sw; g.add(bar([x, h - 0.006, -d / 2], [x, h - 0.006, 0.004], 0.003, metal('steel'), 6)); g.add(cyl(0.01, 0.01, 0.003, metal('steel'), x, h - 0.006, -d / 2 + 0.0015, 10).rotateX(Math.PI / 2)); }
    lampLight(g, 0, h * 0.4, 0.05, { power: 0.9, color: 0xffcf8a, distance: 5 });
    return fit(g, ctx.size);
  },

  // wooden storage bench with a seat cushion
  balcony_bench(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('balcony_bench');
    const wv = timber(o.wood ?? 'acacia', true), wh = timber(o.wood ?? 'acacia', false), fb = fabric(o.color ?? 0x8c9a8a, { weave: 'linen', scale: 6 });
    const ct = Math.min(0.055, h * 0.13), lid = 0.022, yL = h - ct - lid, post = 0.045, foot = 0.035, ins = 0.012;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(post, yL, post, wv, sx * (w / 2 - ins - post / 2), yL / 2, sz * (d / 2 - ins - post / 2)));
    const nb = 3, gap = 0.006, bh = (yL - foot - 0.006 - (nb - 1) * gap) / nb, bt = 0.016;
    for (let i = 0; i < nb; i++) {
      const y = foot + i * (bh + gap) + bh / 2;
      for (const sz of [-1, 1]) g.add(box(w - 2 * ins - 2 * post + 0.004, bh, bt, wh, 0, y, sz * (d / 2 - ins - bt / 2 - 0.006)));
      for (const sx of [-1, 1]) g.add(box(bt, bh, d - 2 * ins - 2 * post + 0.004, wv, sx * (w / 2 - ins - bt / 2 - 0.006), y, 0));
    }
    g.add(boxB(w - 2 * ins - 0.03, 0.012, d - 2 * ins - 0.03, wh, 0, foot + 0.004, 0));
    // lid of three boards with battens, hinges at the back
    const lb = 3, lw = (d - (lb - 1) * 0.004) / lb;
    for (let i = 0; i < lb; i++) g.add(boxB(w, lid, lw, wh, 0, yL, -d / 2 + lw / 2 + i * (lw + 0.004)));
    for (const sx of [-1, 1]) g.add(box(0.05, 0.004, 0.03, metal('steel'), sx * w * 0.32, yL - 0.002, -d / 2 + 0.006));
    const cu = roundBox(w - 0.03, ct, d - 0.03, 0.04, fb, 0, yL + lid - 0.001, 0, 0.018); g.add(cu);
    for (const sx of [-0.25, 0.25]) for (const sz of [0]) g.add(sphere(0.008, fb, sx * w, h - 0.004, sz, 8).translateY(-0.002));
    return fit(g, ctx.size);
  },

  // terracotta tub with a small conifer (default) or bamboo
  plant_tub(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('plant_tub'), kind = o.kind ?? 'conifer';
    const terra = plastic(o.pot ?? 0xb5653f, { rough: 0.85 }), R = rng(kind === 'bamboo' ? 31 : 17), r = Math.min(w, d) / 2;
    const ph = Math.min(h * 0.32, r * 1.7), prof = [[r * 0.70, 0], [r * 0.74, 0.008], [r * 0.93, ph * 0.80], [r * 0.93, ph * 0.84], [r, ph * 0.86], [r, ph], [r * 0.9, ph], [r * 0.88, ph * 0.9]];
    g.add(loft(prof.map(p => ({ y: p[1], pts: ringCircle(p[0], 28) })), terra, false, true));
    g.add(loft([{ y: ph * 0.88, pts: ringCircle(r * 0.89, 28) }, { y: ph * 0.9, pts: ringCircle(r * 0.86, 28) }], soilMat(), true, false));
    if (kind === 'bamboo') {
      const cane = plastic(0x8fa04e, { rough: 0.5 }), lf = bag(), blade = leafGeo(0.13, 0.022, 0.15);
      for (let i = 0; i < 8; i++) {
        const a = R() * 6.283, rr = r * 0.5 * Math.sqrt(R()), x0 = Math.sin(a) * rr, z0 = Math.cos(a) * rr, hh = (h - ph) * (0.72 + R() * 0.28), lx = Math.sin(a) * r * 0.42 * R(), lz = Math.cos(a) * r * 0.42 * R();
        g.add(bar([x0, ph * 0.88, z0], [x0 + lx, ph * 0.88 + hh, z0 + lz], 0.0065, cane, 6));
        for (let k = 1; k < 7; k++) {
          const t = k / 7, px = x0 + lx * t, py = ph * 0.88 + hh * t, pz = z0 + lz * t;
          g.add(cyl(0.0078, 0.0078, 0.004, cane, px, py, pz, 6));
          if (t > 0.3) for (let j = 0; j < 7; j++) { const az = R() * 6.283, off = 0.02 + R() * 0.05; place(lf, blade, px + Math.sin(az) * off, py + (R() - 0.3) * 0.05, pz + Math.cos(az) * off, az, 1.0 + R() * 1.0, 0.7 + R() * 0.6); }
        }
        for (let j = 0; j < 8; j++) { const az = R() * 6.283; place(lf, blade, x0 + lx, ph * 0.88 + hh - R() * 0.05, z0 + lz, az, 0.3 + R() * 0.9, 0.8 + R() * 0.4); }
      }
      g.add(lf.mesh(leaf(0x5f9a44)));
    } else {
      const b = bag(); conifer(b, R, r * 0.78, ph * 0.98, h); g.add(b.mesh(leaf(0x2f6b3a)));
      g.add(cyl(0.012, 0.016, ph * 0.2, plastic(0x5a4030, { rough: 0.9 }), 0, ph * 0.97, 0, 8));
    }
    return fit(g, ctx.size);
  },
};

const WOOD_CHOICES = ['teak', 'acacia', 'eucalyptus', 'weathered', 'white', 'black'];
export const catalog = [
  { key: 'folding_chair', label: 'Wooden folding chair', category: 'outdoor', size: [0.44, 0.50, 0.80], opts: { wood: 'teak' }, choices: { wood: WOOD_CHOICES }, price: 35, ref: 'IKEA ASKHOLMEN / acacia folding bistro chair' },
  { key: 'folding_table', label: 'Wooden folding table', category: 'outdoor', size: [0.60, 0.60, 0.72], opts: { wood: 'teak', round: false }, choices: { wood: WOOD_CHOICES, round: [false, true] }, price: 45, ref: 'IKEA ASKHOLMEN 60x62-like acacia folding table' },
  { key: 'planter_box', label: 'Planter trough on legs', category: 'plant', size: [0.60, 0.22, 0.55], opts: { legs: 'white' }, choices: { legs: ['white', 'black', 'wood'], color: ['#f7f6f1', '#4a4d52', '#b5653f'] }, price: 35, ref: 'White raised planter trough 60 cm with herbs (basil, chives, thyme, sage)' },
  { key: 'outdoor_rug', label: 'Outdoor rug, flat-woven', category: 'rug', size: [2.0, 0.9, 0.01], opts: { color: '#5f7f86' }, choices: { color: ['#5f7f86', '#3d4a57', '#b0674a', '#7c8f6b', '#2c2c2e', '#c8a66a'] }, price: 40, ref: 'Recycled-plastic outdoor rug 90x200 (IKEA SOMMAR / Fab Hab-like)', note: 'Lies flat; frees the stone floor visually and is barefoot-friendly.' },
  { key: 'lantern', label: 'Lantern with LED candle', category: 'lamp', size: [0.16, 0.16, 0.30], small: true, opts: { finish: 'black' }, choices: { finish: ['black', 'brass', 'white'] }, price: 20, ref: 'Metal and glass lantern 30 cm with LED candle' },
  { key: 'railing_planter', label: 'Railing planter with flowers', category: 'plant', size: [0.60, 0.20, 0.20], small: true, opts: { color: '#4a4d52', flower: '#d9567c' }, choices: { color: ['#4a4d52', '#f7f6f1', '#b5653f'], flower: ['#d9567c', '#f4f1ea', '#8a6fc0', '#e8a53a', '#c93a3a'] }, price: 25, ref: 'Balcony box 60 cm with railing hooks (Lechuza Balconera-like), petunias', note: 'Origin at the bottom centre; set it at railing height, hooks at the back (-z).' },
  { key: 'outdoor_lounge_chair', label: 'Lounge chair, acacia', category: 'outdoor', size: [0.65, 0.75, 0.75], opts: { wood: 'acacia', color: '#e7e2d6' }, choices: { wood: WOOD_CHOICES, color: ['#e7e2d6', '#8c9a8a', '#5d6f86', '#3c3f44', '#c9836a'] }, price: 150, ref: 'Low acacia lounge armchair with cushions (IKEA NÄMMARÖ-like)' },
  { key: 'string_lights_outdoor', label: 'Festoon string lights', category: 'lamp', size: [3.0, 0.05, 0.30], mount: 'wall', price: 30, ref: 'Outdoor LED festoon lights, warm white, about 4 bulbs per metre' },
  { key: 'balcony_bench', label: 'Storage bench with cushion', category: 'outdoor', size: [1.1, 0.40, 0.45], opts: { wood: 'acacia', color: '#8c9a8a' }, choices: { wood: WOOD_CHOICES, color: ['#8c9a8a', '#e7e2d6', '#5d6f86', '#3c3f44', '#c9836a'] }, price: 110, ref: 'Acacia storage bench 110 cm with seat pad (IKEA NÄMMARÖ box-like)' },
  { key: 'plant_tub', label: 'Plant tub (conifer / bamboo)', category: 'plant', size: [0.40, 0.40, 1.0], opts: { kind: 'conifer' }, choices: { kind: ['conifer', 'bamboo'], pot: ['#b5653f', '#4a4d52', '#f2f1ec'] }, price: 60, ref: 'Terracotta tub 40 cm with a thuja Smaragd or a fargesia bamboo, 1 m' },
];
