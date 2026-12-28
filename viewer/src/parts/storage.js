// Storage and hall pieces: PAX-like wardrobe (single unit and run), tall panel radiator, chest of 8 drawers, open shoe
// shelf with shoes, leaning towel ladder, leaning floor mirror.
// Contract: builder(ctx) -> THREE.Group, origin = footprint centre at floor level, +x width, +z front, +y up,
// bounding box = ctx.size [w, d, h].  Every builder ends with finish() (bake, merge per material, exact fit).
import * as THREE from 'three';
import { box, boxB, cyl, group, canvasTex, rng, wood, fabric, lacquer, plastic } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// kit
const _memo = new Map();
const memo = (k, f) => { if (!_memo.has(k)) _memo.set(k, f()); return _memo.get(k); };
const shadow = m => { m.castShadow = m.receiveShadow = true; return m; };
// satin aluminium / matt chrome for small fittings: only half metallic, so it stays silver-grey without an environment map and in evening mode
const satin = (c = 0xcdd0d3) => memo('satin:' + c, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.4 }));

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

// prism: polygon given in (z, y), extruded along x (width wx, centred at x)
function prismZY(pts, wx, m, x = 0, bevel = 0) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: wx - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  geo.rotateY(-Math.PI / 2);                 // shape x -> +z, extrusion -> -x
  geo.translate(x + wx / 2 - bevel, 0, 0);
  return shadow(new THREE.Mesh(geo, m));
}
const cylX = (r, len, m, x, y, z, seg = 16) => { const c = cyl(r, r, len, m, x, y, z, seg); c.rotation.z = Math.PI / 2; return c; };
const cylZ = (r, len, m, x, y, z, seg = 16) => { const c = cyl(r, r, len, m, x, y, z, seg); c.rotation.x = Math.PI / 2; return c; };

// ---------------------------------------------------------------------------------------------------------------------
// WARDROBE: free-standing PAX-like unit with two tall flat doors that meet in the middle
function addWardrobeUnit(g, x0, w, d, h, o = {}) {
  const white = lacquer(0xf7f6f2, { rough: 0.45 }), doorM = lacquer(o.color ?? 0xf8f7f3, { rough: 0.38 }), alu = satin();
  const t = 0.018, ph = Math.min(0.07, h * 0.04), hp = 0.012, dt = 0.018, gap = 0.002;
  const zDF = d / 2 - hp, zDB = zDF - dt, zc = zDB - gap, cd = zc + d / 2, cz = (zc - d / 2) / 2;
  // carcass: sides to the floor, top, bottom, back, recessed plinth
  for (const s of [-1, 1]) g.add(boxB(t, h, cd, white, x0 + s * (w / 2 - t / 2), 0, cz));
  g.add(boxB(w - 2 * t, t, cd, white, x0, h - t, cz));
  g.add(boxB(w - 2 * t, t, cd, white, x0, ph, cz));
  g.add(boxB(w - 2 * t, h - ph - 2 * t, 0.012, white, x0, ph + t, -d / 2 + 0.007));
  g.add(boxB(w - 2 * t, ph, t, white, x0, 0, zc - 0.045));
  // doors: pivot at the outer edge, slim aluminium edge-profile handles where they meet
  const dh = h - ph - 0.004, y0 = ph + 0.002, dw = w / 2 - 0.0025, open = o.open ? 1 : 0;
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(x0 + s * (w / 2 - 0.001), 0, zDB); piv.rotation.y = s * open * Math.PI / 2 * 0.98;
    piv.add(boxB(dw, dh, dt, doorM, -s * dw / 2, y0, dt / 2));
    piv.add(boxB(0.007, dh - 0.03, hp, alu, -s * (dw - 0.0045), y0 + 0.015, dt + hp / 2 - 0.0005));
    // hinge cups, only seen when open
    if (open) for (const f of [0.1, 0.5, 0.9]) piv.add(boxB(0.05, 0.06, 0.012, alu, -s * 0.03, y0 + dh * f - 0.03, -0.006));
    g.add(piv);
  }
  if (!open) return;
  // interior: hat shelf, clothes rail with garments, two lower shelves with folded stacks
  const iw = w - 2 * t, sd = cd - 0.03, sz = cz - 0.012, shelf = y => g.add(boxB(iw, t, sd, white, x0, y, sz));
  const yTop = h - Math.min(0.42, h * 0.18); shelf(yTop);
  const yRail = yTop - 0.06, R = rng(11 + Math.round(x0 * 7));
  g.add(cylX(0.0125, iw, satin(0xd2d5d8), x0, yRail, cz, 12));
  const cols = [0xf1efe9, 0x26344d, 0x8a8d92, 0x2f6f73, 0xcdb99a, 0x1e1f22, 0x9a4a3c, 0x5d6f58, 0xe6dfd0];
  const gz = Math.min(0.46, cd - 0.10), n = Math.max(2, Math.floor((iw - 0.08) / 0.078)), lowest = yRail - Math.min(1.15, (yRail - ph) * 0.62);
  for (let i = 0; i < n; i++) {
    const x = x0 - iw / 2 + 0.07 + (i + 0.5) * (iw - 0.14) / n + (R() - 0.5) * 0.02, th = 0.048 + R() * 0.022, gh = (yRail - lowest) * (0.62 + R() * 0.38), ys = yRail - 0.055;
    const sl = 0.05, hz = gz / 2 * (0.9 + R() * 0.1);
    const gar = prismZY([[-hz, ys - gh], [hz, ys - gh], [hz, ys - sl], [0.035, ys], [-0.035, ys], [-hz, ys - sl]], th, fabric(cols[(i * 5 + Math.round(x0 * 3 + 9)) % cols.length], { weave: 'plain', scale: 3 }), x, 0.008);
    gar.position.z = cz; g.add(gar);
    g.add(cyl(0.002, 0.002, 0.06, satin(0xd2d5d8), x, yRail - 0.02, cz, 6));
    g.add(box(0.012, 0.012, 0.07, wood('beech'), x, ys + 0.004, cz));
  }
  const ys1 = ph + (lowest - ph) * 0.52, ys2 = ph + (lowest - ph) * 0.02 + t;
  if (lowest - ph > 0.5) shelf(ys1);
  const stack = (x, y, cs) => { let yy = y; for (const c of cs) { const hh = 0.03 + R() * 0.012; g.add(boxB(0.27 + R() * 0.03, hh, Math.min(0.36, sd - 0.08), fabric(c, { weave: 'knit', scale: 2 }), x + (R() - 0.5) * 0.012, yy, sz + 0.02 + (R() - 0.5) * 0.02)); yy += hh + 0.001; } };
  const sx = iw / 4;
  if (lowest - ph > 0.5) { stack(x0 - sx, ys1 + t, [0x8a8d92, 0xf1efe9, 0x26344d, 0xcdb99a]); stack(x0 + sx, ys1 + t, [0x1e1f22, 0x5d6f58, 0xe6dfd0]); }
  stack(x0 - sx, ys2, [0x3f5a7a, 0x3a4f6c, 0x7f93ad]); stack(x0 + sx, ys2, [0xe6dfd0, 0x9a4a3c]);
  // two grey fabric boxes on the hat shelf
  const bxh = Math.min(0.24, h - yTop - t - 0.06);
  for (const s of [-1, 1]) g.add(boxB(iw / 2 - 0.06, bxh, Math.min(0.40, sd - 0.06), fabric(s < 0 ? 0x9a9da1 : 0xb9b2a4, { weave: 'linen', scale: 3 }), x0 + s * iw / 4, yTop + t, sz));
}

function wardrobe_unit(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('wardrobe_unit');
  addWardrobeUnit(g, 0, w, d, h, o);
  return finish(g, ctx.size, { fit: !o.open });
}
// run of units (about 1 m each) side by side
function wardrobe(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('wardrobe');
  const n = Math.max(1, Math.round(w / 1.0)), uw = w / n;
  for (let i = 0; i < n; i++) addWardrobeUnit(g, -w / 2 + (i + 0.5) * uw, uw, d, h, o);
  return finish(g, ctx.size, { fit: !o.open });
}

// ---------------------------------------------------------------------------------------------------------------------
// RADIATOR: tall vertical panel radiator, profiled front, top grille, thermostat valve set underneath.
// The box includes the valve set below the body; the back of the box is the wall.
function radiator(ctx) {
  const [w, d, h] = ctx.size, g = group('radiator');
  const paint = lacquer(0xf6f4ec, { rough: 0.4 }), chrome = satin(0xd2d5d8), headM = plastic(0xf5f4ef), ring = plastic(0x8d9094);
  const yv = 0.022, y0 = Math.min(0.064, h * 0.05), bodyH = h - y0;
  const zr = -d / 2 + Math.min(0.03, d * 0.23), zf = d / 2, side = 0.012, pb = zf - 0.022, zg = zf - 0.007;
  // profiled front panel: flat ribs with narrow V grooves, polygon in (x, z) extruded along y
  const xa = -w / 2 + side, xb = w / 2 - side, n = Math.max(3, Math.round((xb - xa) / 0.046)), p = (xb - xa) / n, g2 = 0.0015, sl = 0.0045;
  const pts = [[xa, pb], [xa, zg]];
  for (let i = 0; i < n; i++) { const x = xa + i * p; pts.push([x + g2, zg], [x + g2 + sl, zf], [x + p - g2 - sl, zf], [x + p - g2, zg]); }
  pts.push([xb, zg], [xb, pb]);
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: bodyH - 0.0015, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const panel = shadow(new THREE.Mesh(geo, paint)); panel.position.y = y0; g.add(panel);
  // plain lip across the foot of the panel, where the grooves end
  g.add(boxB(xb - xa - 0.001, 0.026, 0.004, paint, 0, y0 - 0.0004, zf - 0.0012));
  // core (convector) with rear panel, side covers
  g.add(boxB(xb - xa - 0.002, bodyH - 0.014, pb + 0.002 - zr - 0.001, paint, 0, y0 + 0.001, (pb + 0.002 + zr + 0.001) / 2));
  for (const s of [-1, 1]) g.add(boxB(side, bodyH - 0.0015, zf - 0.004 - zr, paint, s * (w / 2 - side / 2), y0, (zf - 0.004 + zr) / 2));
  // top grille with slots
  const slots = memo('rad:slots', () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, map: canvasTex(256, 64, (c, W, H) => {
    c.fillStyle = '#f3f1e9'; c.fillRect(0, 0, W, H); c.fillStyle = '#5f5e5a';
    const sw = W / 24; for (let i = 0; i < 24; i++) { c.fillRect(i * sw + sw * 0.28, 8, sw * 0.44, H / 2 - 12); c.fillRect(i * sw + sw * 0.28, H / 2 + 4, sw * 0.44, H / 2 - 12); }
  }) }));
  g.add(box(xb - xa, 0.012, pb - zr - 0.004, [paint, paint, slots, paint, paint, paint], 0, h - 0.006, (pb + zr + 0.004) / 2));
  // wall brackets
  for (const s of [-1, 1]) for (const f of [0.15, 0.85]) g.add(boxB(0.03, 0.05, zr + d / 2 + 0.002, paint, s * w * 0.27, y0 + bodyH * f, (-d / 2 + zr + 0.002) / 2));
  // valve set under the body, left of the middle: two connections, chrome H block, pipes into the wall, thermostat head pointing left
  const zv = Math.min(0.012, zf - 0.03), x1 = Math.max(-w * 0.22, -w / 2 + 0.125), x2 = x1 + 0.05;
  for (const x of [x1, x2]) {
    g.add(cyl(0.009, 0.009, y0 - yv, chrome, x, (y0 + yv) / 2, zv, 12));
    g.add(cyl(0.0145, 0.0145, 0.013, chrome, x, y0 - 0.0075, zv, 6));
    g.add(cylZ(0.0075, zv + d / 2 - 0.003, chrome, x, yv, (zv - d / 2 + 0.003) / 2, 10));
    g.add(cylZ(0.021, 0.004, headM, x, yv, -d / 2 + 0.002, 16));
  }
  g.add(cylX(0.0125, x2 - x1 + 0.034, chrome, (x1 + x2) / 2, yv, zv, 14));
  const hx = x1 - 0.017;
  g.add(cylX(0.011, 0.012, chrome, hx - 0.006, yv, zv, 12));
  g.add(cylX(0.016, 0.006, ring, hx - 0.015, yv, zv, 18));
  g.add(cylX(0.0195, 0.036, headM, hx - 0.036, yv, zv, 20));
  g.add(cylX(0.022, 0.026, headM, hx - 0.067, yv, zv, 20));
  const cap = cyl(0.014, 0.022, 0.006, headM, hx - 0.083, yv, zv, 20); cap.rotation.z = Math.PI / 2; g.add(cap);
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// CHEST OF DRAWERS: two columns of four drawers, white laminate, birch plywood edges, small metal knobs
function shoe_chest(ctx) {
  const [w, d, h] = ctx.size, g = group('shoe_chest');
  const white = lacquer(0xf8f7f3, { rough: 0.42 }), birch = wood('birch'), knobM = satin(0xb9bdc1), inner = lacquer(0xd9d6cd, { rough: 0.8 });
  const t = 0.016, foot = Math.min(0.05, h * 0.06), topT = 0.018, rail = 0.018, eb = 0.012, kp = 0.02;
  const zf = d / 2 - kp, zb = -d / 2, fl = Math.min(0.06, (zf - zb) * 0.2);
  // side panels with a trapezoid notch between the feet, birch front edge and top edge
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - t / 2), ze = zf - eb;
    g.add(prismZY([[zb, 0], [zb + fl, 0], [zb + fl + 0.02, foot - 0.008], [ze - fl - 0.02, foot - 0.008], [ze - fl, 0], [ze, 0], [ze, h - 0.002], [zb, h - 0.002]], t, white, x));
    g.add(boxB(t, h - 0.002, eb, birch, x, 0, zf - eb / 2));
    g.add(boxB(t, 0.002, zf - zb, birch, x, h - 0.002, (zf + zb) / 2));
  }
  // top panel between the sides with a birch front edge, bottom panel, birch bottom rail and centre divider
  const iw = w - 2 * t, md = zf - eb - zb;
  g.add(boxB(iw, topT, md, white, 0, h - topT, zb + md / 2));
  g.add(boxB(iw, topT, eb, birch, 0, h - topT, zf - eb / 2));
  g.add(boxB(iw, rail, eb, birch, 0, foot, zf - eb / 2));
  const y0 = foot + rail, y1 = h - topT, divW = 0.016;
  g.add(boxB(divW, y1 - y0, eb, birch, 0, y0, zf - eb / 2));
  // inside: back, bottom and a body behind the drawer fronts
  g.add(boxB(iw, y1 - foot, md - 0.014, inner, 0, foot, zb + 0.004 + (md - 0.014) / 2));
  // drawers
  const rows = Math.max(2, Math.round((y1 - y0) / 0.2)), gp = 0.0025, colW = (iw - divW) / 2, rh = (y1 - y0) / rows;
  for (const c of [-1, 1]) for (let r = 0; r < rows; r++) {
    const cx = c * (divW / 2 + colW / 2), fw = colW - 2 * gp, fh = rh - 2 * gp, yb = y0 + r * rh + gp;
    g.add(boxB(fw, fh, 0.014, birch, cx, yb, zf - 0.0085));                         // plywood edge of the front
    g.add(boxB(fw - 0.003, fh - 0.003, 0.003, white, cx, yb + 0.0015, zf - 0.0015)); // white laminate face
    g.add(cylZ(0.0042, 0.012, knobM, cx, yb + fh / 2, zf + 0.006, 10));
    g.add(cylZ(0.0085, kp - 0.011, knobM, cx, yb + fh / 2, zf + 0.011 + (kp - 0.011) / 2, 16));
  }
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// SHOES (for the open shelf): lofted upper on an extruded sole
function shoeParts(o) {
  const { L = 0.26, W = 0.095, H = 0.075, boot = false } = o, N = 10, M = 8, soleH = 0.022;
  const prof = u => (0.80 + 0.20 * Math.exp(-Math.pow((u - 0.66) / 0.22, 2))) * Math.min(1, Math.sqrt(u / 0.10)) * Math.min(1, Math.sqrt((1 - u) / 0.16));
  const toeH = 0.034, top = u => { const s = Math.min(1, Math.max(0, (0.84 - u) / (boot ? 0.36 : 0.46))); return (toeH + (H - toeH) * Math.pow(s, boot ? 0.7 : 1.15)) * (u > 0.9 ? 1 - (u - 0.9) * 4.5 : 1); };
  const flat = u => 1 + 0.6 * Math.min(1, Math.max(0, (0.6 - u) / 0.25));
  // upper
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = Math.min(0.995, Math.max(0.004, i / N)), a = W / 2 * prof(u) * 0.96, b = top(u), F = flat(u), z = -L / 2 + u * L;
    for (let j = 0; j <= M; j++) { const tt = Math.PI * j / M; pos.push(a * Math.cos(tt), soleH - 0.002 + b * Math.pow(Math.min(1, F * Math.sin(tt)), 0.8), z); uv.push(i / N, j / M); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, dd = c + 1; idx.push(a, b, c, b, dd, c); }
  const upper = new THREE.BufferGeometry(); upper.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); upper.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); upper.setIndex(idx); upper.computeVertexNormals();
  // sole: outline extruded upwards
  const out = [];
  for (let i = 0; i <= 11; i++) { const u = i / 11; out.push([W / 2 * prof(Math.min(0.995, Math.max(0.005, u))) * 1.03 + 0.001, -L / 2 + u * L]); }
  const sh = new THREE.Shape(); sh.moveTo(out[0][0], -out[0][1]); for (let i = 1; i < out.length; i++) sh.lineTo(out[i][0], -out[i][1]); for (let i = out.length - 1; i >= 0; i--) sh.lineTo(-out[i][0], -out[i][1]);
  const sole = new THREE.ExtrudeGeometry(sh, { depth: soleH, bevelEnabled: false }); sole.rotateX(-Math.PI / 2);
  return { upper, sole, top, prof, soleH, L, W, H };
}
function makeShoe(o) {
  const s = new THREE.Group(), P = shoeParts(o);
  const um = fabric(o.upper, { weave: 'knit', scale: 2 }), sm = plastic(o.sole, { rough: 0.7 }), lm = plastic(o.lace ?? 0xf2f2f0, { rough: 0.8 }), inside = plastic(0x1c1c1e, { rough: 0.9 });
  s.add(shadow(new THREE.Mesh(P.upper, um))); s.add(shadow(new THREE.Mesh(P.sole, sm)));
  // opening (dark) on the flat collar top
  const op = cyl(1, 1, 0.002, inside, 0, P.soleH + P.H - 0.0005, -P.L / 2 + P.L * 0.22, 14); op.scale.set(P.W * 0.27, 1, P.L * 0.13); s.add(op);
  // laces over the instep
  for (const u of [0.47, 0.54, 0.61, 0.68]) { const z = -P.L / 2 + u * P.L, y = P.soleH - 0.002 + P.top(u), l = box(P.W * 0.42, 0.004, 0.007, lm, 0, y + 0.0015, z); l.rotation.x = 0.5; s.add(l); }
  if (o.accent) { const ac = box(P.W * 0.5, 0.01, P.L * 0.3, plastic(o.accent), 0, P.soleH + 0.012, P.L * 0.05); s.add(ac); const ac2 = box(P.W * 1.02 * P.prof(0.55), 0.006, P.L * 0.4, plastic(o.accent), 0, P.soleH + 0.001, -P.L * 0.02); s.add(ac2); }
  return s;
}

// OPEN SHOE SHELF: narrow white shelf unit with pairs of shoes
function shoe_shelf(ctx) {
  const [w, d, h] = ctx.size, g = group('shoe_shelf');
  const white = lacquer(0xf8f7f3, { rough: 0.45 }), back = lacquer(0xecebe5, { rough: 0.7 }), cap = plastic(0x1a1a1c);
  const t = 0.016;
  for (const s of [-1, 1]) g.add(boxB(t, h - 0.0006, d - 0.0006, white, s * (w / 2 - t / 2 - 0.0003), 0, 0));
  g.add(boxB(w - 2 * t, t, d - 0.002, white, 0, h - t - 0.0006, 0));
  g.add(boxB(w - 2 * t, t, d - 0.008, white, 0, 0.02, -0.003));
  g.add(boxB(w - 2 * t, 0.02, t, white, 0, 0, d / 2 - 0.03));                      // plinth strip
  g.add(boxB(w - 2 * t, h - t - 0.02, 0.005, back, 0, 0.02, -d / 2 + 0.004));
  const n = Math.max(2, Math.round((h - 0.02) / 0.255)), clear = (h - 0.02 - t - n * t) / n, bases = [];
  for (let i = 0; i < n; i++) bases.push(0.02 + t + i * (clear + t));
  for (let i = 1; i < n; i++) g.add(boxB(w - 2 * t, t, d - 0.012, white, 0, bases[i] - t, -0.004));
  // black plastic corner caps at the top front corners
  for (const s of [-1, 1]) g.add(box(0.015, 0.015, 0.015, cap, s * (w / 2 - 0.0075), h - 0.0075, d / 2 - 0.0075));
  if (ctx.opts?.shoes !== false) {
    const pairs = [
      { upper: 0xf3f2ee, sole: 0xe9e8e2, lace: 0xffffff, L: 0.25, W: 0.094, H: 0.07 },                                  // white sneakers
      { upper: 0xeeeeea, sole: 0xdedcd4, lace: 0xffffff, accent: 0x9a9da1, L: 0.25, W: 0.094, H: 0.072 },                // white / grey sneakers
      { upper: 0x1d1e20, sole: 0x2b2c2e, lace: 0x3a3b3e, boot: true, L: 0.255, W: 0.098, H: 0.15 },                      // black boots
      { upper: 0x22346e, sole: 0xf0eee2, lace: 0x16254f, accent: 0x7fa6d8, L: 0.255, W: 0.098, H: 0.078 },               // blue running shoes
      { upper: 0x8a6240, sole: 0xc9b08a, lace: 0xe8dfcc, L: 0.245, W: 0.092, H: 0.068 },                                 // brown suede
    ];
    const iw = w - 2 * t, per = Math.max(1, 2 * Math.floor(iw / 0.21)), R = rng(5), maxL = d - 0.034;
    for (let i = 0; i < n; i++) {
      const sp = { ...pairs[i % pairs.length] }; if (sp.L > maxL) { sp.W *= Math.max(0.85, maxL / sp.L); sp.L = maxL; }
      if (sp.H + 0.03 > clear || maxL < 0.16) continue;
      for (let k = 0; k < per; k++) {
        const sh = makeShoe(sp);
        sh.position.set(-iw / 2 + (k + 0.5) * iw / per + (R() - 0.5) * 0.012, bases[i], 0.003 + (R() - 0.5) * 0.004); sh.rotation.y = (R() - 0.5) * 0.12; g.add(sh);
      }
    }
  }
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// TOWEL LADDER: white leaning ladder rack with wooden rungs; feet at the front, top at the wall (-z)
function towel_ladder(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('towel_ladder');
  const white = lacquer(0xf8f7f3, { rough: 0.42 }), wd = wood(o.wood ?? 'pine');
  const rw = Math.min(0.068, w * 0.155), rt = 0.02, st = 0.009;   // rails are wide flat boards (about 7 cm x 2 cm), slats lie on their front faces
  let a = Math.atan2(d - rt, h), tz = rt; for (let i = 0; i < 4; i++) { tz = rt / Math.cos(a); a = Math.atan2(d - tz, h); }
  // side rails: parallelograms with horizontal cuts at the floor and at the top
  const bv = 0.003, bz = bv / Math.cos(a);
  for (const s of [-1, 1]) {
    g.add(prismZY([[d / 2 - tz + bz, 0.004 + bv], [d / 2 - bz, 0.004 + bv], [-d / 2 + tz - bz, h - bv], [-d / 2 + bz, h - bv]], rw, white, s * (w / 2 - rw / 2), bv));
    g.add(boxB(rw - 0.004, 0.005, tz - 0.004, plastic(0x55585c), s * (w / 2 - rw / 2), 0, d / 2 - tz / 2));
  }
  const at = f => [d / 2 - tz / 2 - f * (d - tz), f * h];
  const bar = (f, hh, th, m, len, off = 0) => { const [z, y] = at(f); const b = box(len, hh, th, m, 0, y + off * Math.sin(a), z + off * Math.cos(a)); b.rotation.x = -a; g.add(b); };
  bar(1 - (rw / 2 + 0.008) / h, rw, rt - 0.002, white, w - 2 * rw + 0.012);   // white top piece, as wide as the rails: the rack reads as a frame
  const n = o.rungs ?? Math.max(2, Math.round(h / 0.42));
  for (let i = 0; i < n; i++) bar(0.14 + (i / n) * 0.80, 0.027, st, wd, w - rw * 0.9, rt / 2 + st / 2);   // thin wooden slats fixed onto the rails
  if (o.towel) {                                                            // a towel over the second rung from the top
    const f = 0.14 + ((n - 2) / n) * 0.80, [z, y] = at(f), tw = (w - 2 * rw) * 0.8, tm = fabric(o.towel === true ? 0x7a8c7e : o.towel, { weave: 'boucle', scale: 4 });
    const fr = box(tw, 0.40, 0.012, tm, 0, y - 0.19, z + 0.03); fr.rotation.x = -a * 0.3; g.add(fr);
    const bk = box(tw, 0.28, 0.012, tm, 0, y - 0.13, z - 0.016); bk.rotation.x = -a * 0.6; g.add(bk);
    const tp = cylX(0.022, tw, tm, 0, y + 0.006, z + 0.008, 10); g.add(tp);
  }
  return finish(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// STANDING MIRROR: tall white-framed mirror leaning against the wall; the glass faces +z, the top leans back to -z
function standing_mirror(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('standing_mirror');
  const frame = o.frame && o.frame !== 'white' ? (o.frame === 'black' ? lacquer(0x1d1e20, { rough: 0.5 }) : wood(o.frame)) : lacquer(0xf8f7f3, { rough: 0.42 });
  const glassM = memo('mirror', () => new THREE.MeshStandardMaterial({ color: 0xf5f7f7, metalness: 1, roughness: 0.05 }));
  const ft = Math.min(0.024, d * 0.4), fw = Math.min(0.032, w * 0.1);
  let a = Math.atan2(d - ft, h), L = h; for (let i = 0; i < 6; i++) { L = (h - ft * Math.sin(a)) / Math.cos(a); a = Math.asin(Math.min(0.9, (d - ft * Math.cos(a)) / L)); }
  const P = new THREE.Group(); P.rotation.x = -a; g.add(P);
  const bv = 0.003, rect = (y0, y1) => [[-ft / 2 + bv, y0 + bv], [ft / 2 - bv, y0 + bv], [ft / 2 - bv, y1 - bv], [-ft / 2 + bv, y1 - bv]];
  for (const s of [-1, 1]) P.add(prismZY(rect(0, L), fw, frame, s * (w / 2 - fw / 2), bv));     // side bars with eased edges
  P.add(boxB(w - 2 * fw + 0.004, fw - 0.001, ft - 0.002, frame, 0, 0.0005, 0)); P.add(boxB(w - 2 * fw + 0.004, fw - 0.001, ft - 0.002, frame, 0, L - fw + 0.0005, 0));
  for (const s of [-1, 1]) P.add(boxB(fw * 0.8, 0.004, ft * 0.8, plastic(0x8a8d90), s * (w / 2 - fw / 2), -0.0005, 0));   // felt pads under the frame
  P.add(boxB(w - 2 * fw + 0.006, L - 2 * fw + 0.006, 0.004, glassM, 0, fw - 0.003, ft / 2 - 0.007));
  P.add(boxB(w - 2 * fw + 0.006, L - 2 * fw + 0.006, 0.004, lacquer(0xcfc6b4, { rough: 0.9 }), 0, fw - 0.003, -ft / 2 + 0.005));
  return finish(g, ctx.size);
}

export const builders = { wardrobe, wardrobe_unit, radiator, shoe_chest, shoe_shelf, towel_ladder, standing_mirror };

export const catalog = [
  { key: 'wardrobe_unit', label: 'Wardrobe 100 cm, 2 doors', category: 'storage', size: [1.0, 0.60, 2.36], opts: { color: '#f8f7f3', open: false }, choices: { color: ['#f8f7f3', '#e9e2d3', '#b9bfb4', '#8a8d92', '#3a3d42', '#c9a06a'], open: [false, true] }, price: 330, ref: 'IKEA PAX 100x60x236 with flat doors and edge-profile handles-like', note: 'open: true draws the doors open by 90 degrees (they then reach about 0.5 m in front of the box)' },
  { key: 'wardrobe', label: 'Wardrobe run 200 cm, 4 doors', category: 'storage', size: [2.0, 0.60, 2.36], opts: { color: '#f8f7f3', open: false }, choices: { color: ['#f8f7f3', '#e9e2d3', '#b9bfb4', '#8a8d92', '#3a3d42', '#c9a06a'], open: [false, true] }, price: 660, ref: 'two IKEA PAX 100x60x236 units side by side-like', note: 'one unit per metre of width' },
  { key: 'shoe_chest', label: 'Chest of 8 small drawers', category: 'storage', size: [0.57, 0.37, 0.90], opts: {}, price: 80, ref: 'white 8-drawer chest with birch plywood edges' },
  { key: 'shoe_shelf', label: 'Open shoe shelf', category: 'storage', size: [0.38, 0.27, 1.03], opts: { shoes: true }, choices: { shoes: [true, false] }, price: 30, ref: 'narrow white shelf unit with 4 compartments' },
  { key: 'towel_ladder', label: 'Leaning ladder rack', category: 'decor', size: [0.45, 0.25, 1.80], opts: { wood: 'pine', towel: false }, choices: { wood: ['pine', 'birch', 'oak', 'walnut'], towel: [false, true] }, price: 45, ref: 'white leaning towel / blanket ladder with wooden rungs', note: 'feet at +z, the top rests on the wall at -z' },
  { key: 'standing_mirror', label: 'Leaning floor mirror', category: 'decor', size: [0.42, 0.12, 1.65], opts: { frame: 'white' }, choices: { frame: ['white', 'black', 'oak', 'walnut'] }, price: 50, ref: 'IKEA-style floor mirror 40x165 leaning against the wall', note: 'glass faces +z, the top rests on the wall at -z' },
];
