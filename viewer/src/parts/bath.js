// Bathroom pieces: floor-level walk-in shower with a fixed glass wall and a slot drain
// (the room's dark stone floor runs through it), washbasin on a two-door cabinet, mirror cabinet with two mirror doors,
// wall-hung toilet with a flush plate, small white side table with a drawer; also a floor-standing toilet, a frameless mirror
// and a towel radiator for designers.
// Contract: origin = bottom centre of the footprint, +x width, +z FRONT, +y up, bbox = ctx.size. Wall side = -z.
import * as THREE from 'three';
import { box, boxB, cyl, roundBox, group, canvasTex, rng, fabric, metal, lacquer, plastic, ceramic, glass, tube } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
const sh = m => { m.castShadow = true; m.receiveShadow = true; return m; };
const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

// rounded rectangle path in the floor plan (x, z); returns a THREE.Shape / Path drawn in (x, -z) for prismY
function rrect(P, x0, x1, z0, z1, r) {
  const a = -z1, b = -z0; r = Math.min(r, (x1 - x0) / 2, (b - a) / 2);
  P.moveTo(x0 + r, a); P.lineTo(x1 - r, a); P.quadraticCurveTo(x1, a, x1, a + r); P.lineTo(x1, b - r); P.quadraticCurveTo(x1, b, x1 - r, b);
  P.lineTo(x0 + r, b); P.quadraticCurveTo(x0, b, x0, b - r); P.lineTo(x0, a + r); P.quadraticCurveTo(x0, a, x0 + r, a); return P;
}
// extrude a plan shape (made with rrect) from y0 to y1
function prismY(shape, y0, y1, m, bevel = 0, curve = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: curve });
  g.rotateX(-Math.PI / 2); g.translate(0, y0 + bevel, 0);
  return sh(new THREE.Mesh(g, m));
}
// cylinder along an arbitrary segment
function bar(a, b, r, m, seg = 12) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const mesh = sh(new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), m));
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}
// skin through closed rings: sections = [{ y, pts: [[x, z], ...] }] (same count, counter-clockwise seen from above)
function loft(sections, m, capTop = true, capBottom = true) {
  const n = sections[0].pts.length, pos = [], idx = [];
  for (const s of sections) for (const p of s.pts) pos.push(p[0], s.y, p[1]);
  for (let j = 0; j < sections.length - 1; j++) for (let i = 0; i < n; i++) {
    const a = j * n + i, b = j * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, b, c, b, d, c);
  }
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
const mirrorMat = () => once('mirror', () => new THREE.MeshStandardMaterial({ color: 0xe8eef0, metalness: 0.78, roughness: 0.06, envMapIntensity: 1.7 }));   // a little diffuse, so the glass picks up the room light instead of reading as black
const whiteCer = () => ceramic(0xfbfaf6);

// toilet outline in the floor plan (x, z): straight back with rounded corners, long elliptical front
function ring(a, zBack, zFront, r) {
  const bf = Math.min(a * 1.45, (zFront - zBack) * 0.7), z0 = zFront - bf, p = []; r = Math.min(r, a * 0.9);
  for (let k = 0; k <= 8; k++) { const t = k / 8 * Math.PI / 2; p.push([a * Math.sin(t), z0 + bf * Math.cos(t)]); }
  for (let k = 0; k <= 3; k++) { const u = k / 3 * Math.PI / 2; p.push([a - r + r * Math.cos(u), zBack + r - r * Math.sin(u)]); }
  for (let k = 0; k <= 3; k++) { const u = k / 3 * Math.PI / 2; p.push([-a + r - r * Math.sin(u), zBack + r - r * Math.cos(u)]); }
  for (let k = 0; k < 8; k++) { const t = -Math.PI / 2 + k / 8 * Math.PI / 2; p.push([a * Math.sin(t), z0 + bf * Math.cos(t)]); }
  return p;
}
// soft-close seat ring and closed lid on a rim at rimY, seat back at sB, front at F; two hinge caps
function seatAndLid(g, w, rimY, sB, F) {
  const seatM = plastic(0xfdfcf8, { rough: 0.25 }), chrome = metal('chrome'), a = w / 2 - 0.006;
  g.add(loft([{ y: rimY + 0.001, pts: ring(a - 0.004, sB, F - 0.004, 0.03) }, { y: rimY + 0.005, pts: ring(a, sB, F, 0.03) }, { y: rimY + 0.017, pts: ring(a, sB, F, 0.03) }], seatM, false, true));
  g.add(loft([{ y: rimY + 0.019, pts: ring(a - 0.001, sB, F - 0.001, 0.03) }, { y: rimY + 0.03, pts: ring(a - 0.001, sB, F - 0.001, 0.03) }, { y: rimY + 0.037, pts: ring(a - 0.008, sB + 0.006, F - 0.01, 0.03) }, { y: rimY + 0.040, pts: ring(a - 0.03, sB + 0.02, F - 0.04, 0.03) }], seatM));
  for (const sx of [-1, 1]) g.add(bar([sx * w * 0.2 - 0.02, rimY + 0.02, sB - 0.004], [sx * w * 0.2 + 0.02, rimY + 0.02, sB - 0.004], 0.011, chrome, 12));
  return seatM;
}

export const builders = {
  // floor-level walk-in shower in a room corner (walls at -x and -z): the room's floor runs through it (no tray, no own tiles);
  // fixed glass wall on +x from the back wall, opts.glass metres long (default the whole depth); open at the front (+z) and
  // beside the glass; slot drain along the glass on the shower side
  shower(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('shower');
    const chrome = metal('chrome'), steel = metal('steel'), gl = glass(0xd4e8ee, 0.2), dark = plastic(0x1c1d1f, { rough: 0.6 });
    const zw = -d / 2, xw = -w / 2, gLen = Math.max(0.3, Math.min(d, o.glass ?? d));
    // slot drain: brushed steel strip with a dark slot, 7 cm inside the glass, along it
    const dl = Math.max(0.3, gLen - 0.12), dx = w / 2 - 0.016 - 0.075, dz = zw + 0.06 + dl / 2;
    g.add(boxB(0.045, 0.0016, dl, steel, dx, 0, dz)); g.add(boxB(0.011, 0.0008, dl - 0.02, dark, dx, 0.0016, dz));
    // fixed glass wall: wall profile, floor seal, stabiliser bar to the opposite wall
    const gt = 0.008, gx = w / 2 - 0.016;
    g.add(box(gt, h - 0.012, gLen - 0.012, gl, gx, 0.008 + (h - 0.012) / 2, zw + (gLen + 0.012) / 2));
    g.add(box(0.022, h, 0.014, chrome, gx, h / 2, zw + 0.007));
    g.add(box(0.016, 0.01, gLen - 0.014, chrome, gx, 0.011, zw + (gLen + 0.014) / 2));
    const sy = h - 0.04, sz = zw + gLen - 0.09;
    g.add(bar([xw, sy, sz], [gx + 0.004, sy, sz], 0.008, chrome, 10));
    g.add(box(0.032, 0.05, 0.03, chrome, gx, sy - 0.006, sz)); g.add(cyl(0.02, 0.02, 0.008, chrome, 0, 0, 0, 16).rotateZ(Math.PI / 2).translateY(-xw - 0.004).translateX(sy).translateZ(sz));
    if (o.door) {                                            // optional glass door on the open side
      g.add(box(w - 0.07, h - 0.03, gt, gl, -0.03, 0.02 + (h - 0.03) / 2, d / 2 - 0.02));
      for (const yy of [0.25, h - 0.3]) g.add(box(0.05, 0.07, 0.02, chrome, gx - 0.03, yy, d / 2 - 0.02));
      g.add(bar([xw + 0.09, 0.95, d / 2 - 0.008], [xw + 0.09, 1.25, d / 2 - 0.008], 0.008, chrome, 10));
    }
    // shower system on the -z wall: thermostat bar, riser with swivel arm and rain head, hand shower with hose
    const cx = -w * 0.06, z0 = zw + 0.055, my = Math.min(1.05, h * 0.52), topY = h - 0.045, reach = Math.min(0.36, d * 0.42);
    g.add(bar([cx - 0.15, my, z0], [cx + 0.15, my, z0], 0.021, chrome, 16));
    for (const sx of [-1, 1]) {
      g.add(bar([cx + sx * 0.15, my, z0], [cx + sx * 0.195, my, z0], 0.025, chrome, 16));
      g.add(bar([cx + sx * 0.075, my, zw], [cx + sx * 0.075, my, z0], 0.014, chrome, 12));
      g.add(bar([cx + sx * 0.075, my, zw], [cx + sx * 0.075, my, zw + 0.008], 0.031, chrome, 20));
    }
    g.add(bar([cx, my, z0], [cx, topY - 0.06, z0], 0.011, chrome, 12));
    g.add(tube([[cx, topY - 0.07, z0], [cx, topY - 0.02, z0 + 0.012], [cx, topY, z0 + 0.06], [cx, topY, z0 + reach]], 0.011, chrome, 16, 8));
    for (const yy of [my + (topY - my) * 0.55, topY - 0.12]) g.add(bar([cx, yy, zw], [cx, yy, z0], 0.009, chrome, 10));
    g.add(cyl(0.018, 0.018, 0.03, chrome, cx, topY - 0.022, z0 + reach, 14));
    g.add(cyl(0.115, 0.11, 0.009, chrome, cx, topY - 0.04, z0 + reach, 36));
    g.add(cyl(0.105, 0.105, 0.002, plastic(0x3a3c40, { rough: 0.7 }), cx, topY - 0.0452, z0 + reach, 36));
    // hand shower on a slider
    const hy = my + (topY - my) * 0.42, hs = group('hand');
    g.add(box(0.03, 0.035, 0.04, chrome, cx, hy, z0 + 0.012));
    hs.add(bar([0, -0.11, 0], [0, 0.07, 0], 0.0095, chrome, 10)); hs.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.014, 20).rotateX(Math.PI / 2), chrome)).translateY(0.085).translateZ(0.012));
    hs.position.set(cx, hy + 0.03, z0 + 0.045); hs.rotation.x = 0.35; g.add(hs);
    const hb = [cx, hy + 0.03 - 0.11 * Math.cos(0.35), z0 + 0.045 - 0.11 * Math.sin(0.35)];
    g.add(tube([hb, [cx + 0.03, hb[1] - 0.25, z0 + 0.03], [cx + 0.10, my - 0.36, z0 + 0.02], [cx + 0.14, my - 0.2, z0 + 0.01], [cx + 0.115, my - 0.02, z0]], 0.006, steel, 28, 6));
    return g;
  },

  // white washbasin over a white two-door wooden cabinet on short legs, chrome mixer tap; back at -z. The basin overhangs the
  // cabinet at the front and the sides
  bath_sink(ctx) {
    const [w, d, h] = ctx.size, g = group('bath_sink');
    const white = lacquer(0xf8f7f3, { rough: 0.3 }), cer = whiteCer(), chrome = metal('chrome'), inner = lacquer(0xe6e4de);
    const tapH = Math.min(0.09, h * 0.11), top = h - tapH, bh = Math.min(0.15, h * 0.18), y1 = top - bh, legH = Math.min(0.11, h * 0.13);
    // cabinet: carcass, two doors with a shadow gap and small round knobs near the middle, four short legs
    const cw = w - Math.min(0.07, w * 0.12), ft = 0.018, cz1 = d / 2 - Math.min(0.07, d * 0.16), cd = cz1 - ft + d / 2, cy0 = legH, ch = y1 - legH - 0.006;
    g.add(boxB(cw - 0.006, ch, cd, inner, 0, cy0, -d / 2 + cd / 2));
    for (const sx of [-1, 1]) {
      g.add(box(0.016, ch, cd + ft - 0.002, white, sx * (cw / 2 - 0.008), cy0 + ch / 2, -d / 2 + (cd + ft - 0.002) / 2));
      g.add(roundBox(cw / 2 - 0.004, ch - 0.004, ft, 0.002, white, sx * (cw / 4 + 0.0005), cy0 + 0.002, cz1 - ft / 2, 0.0015));
      g.add(cyl(0.011, 0.011, 0.016, metal('steel'), sx * 0.035, cy0 + ch - 0.07, cz1 + 0.008, 14).rotateX(Math.PI / 2));
      for (const zz of [-d / 2 + 0.05, cz1 - 0.04]) g.add(cyl(0.013, 0.011, legH, plastic(0x9a9c9f, { rough: 0.4 }), sx * (cw / 2 - 0.035), legH / 2, zz, 14));
    }
    // basin: rim ring with a rounded rectangular bowl, floor of the bowl, drain, overflow
    const rim = rrect(new THREE.Shape(), -w / 2, w / 2, -d / 2, d / 2, 0.022);
    const bx = w / 2 - 0.035, bz0 = -d / 2 + Math.min(0.105, d * 0.24), bz1 = d / 2 - 0.03;
    rim.holes.push(rrect(new THREE.Path(), -bx, bx, bz0, bz1, 0.06));
    g.add(prismY(rim, y1 - 0.004, top, cer, 0.004, 8));
    const floorY = top - Math.min(0.11, bh * 0.75);
    g.add(boxB(w - 0.03, floorY - y1, d - 0.03, cer, 0, y1, 0));
    const bzc = (bz0 + bz1) / 2;
    g.add(cyl(0.022, 0.022, 0.003, chrome, 0, floorY + 0.0015, bzc - 0.02, 20)); g.add(cyl(0.011, 0.011, 0.0034, plastic(0x2a2b2d), 0, floorY + 0.0016, bzc - 0.02, 12));
    // mixer tap on the rear ledge
    const tz = -d / 2 + Math.min(0.052, d * 0.12);
    g.add(cyl(0.026, 0.028, 0.006, chrome, 0, top + 0.003, tz, 20));
    g.add(cyl(0.019, 0.021, tapH - 0.02, chrome, 0, top + (tapH - 0.02) / 2, tz, 18));
    g.add(tube([[0, top + tapH * 0.52, tz + 0.012], [0, top + tapH * 0.62, tz + 0.06], [0, top + tapH * 0.5, tz + Math.min(0.125, d * 0.28)]], 0.011, chrome, 10, 8));
    const lever = sh(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.007, 0.07), chrome)); lever.position.set(0, top + tapH - 0.0105, tz + 0.024); lever.rotation.x = -0.1; g.add(lever);
    g.add(cyl(0.017, 0.019, 0.02, chrome, 0, top + tapH - 0.01, tz, 18));
    return g;
  },

  // frameless wall mirror (floating on a recessed backing)
  bath_mirror(ctx) {
    const [w, d, h] = ctx.size, g = group('bath_mirror');
    const t = Math.min(0.005, d * 0.3);
    g.add(box(w - 0.05, h - 0.05, d - t, plastic(0x55585c, { rough: 0.7 }), 0, h / 2, -d / 2 + (d - t) / 2));
    g.add(box(w, h, t - 0.0006, mirrorMat(), 0, h / 2, d / 2 - t / 2 - 0.0003));
    // polished edge: a hair-thin bright frame around the mirror plane
    const edge = plastic(0xdfe9ea, { rough: 0.2 });
    g.add(box(w, 0.0015, 0.0006, edge, 0, h - 0.00075, d / 2 - 0.0003)); g.add(box(w, 0.0015, 0.0006, edge, 0, 0.00075, d / 2 - 0.0003));
    for (const sx of [-1, 1]) g.add(box(0.0015, h - 0.003, 0.0006, edge, sx * (w / 2 - 0.00075), h / 2, d / 2 - 0.0003));
    return g;
  },

  // floor-standing close-coupled toilet, cistern at -z, lid closed
  toilet(ctx) {
    const [w, d, h] = ctx.size, g = group('toilet');
    const cer = whiteCer(), seatM = plastic(0xfdfcf8, { rough: 0.25 }), chrome = metal('chrome');
    const rimY = Math.min(0.40, h * 0.515), cd = Math.min(0.19, d * 0.28), cFront = -d / 2 + cd;
    const zB = -d / 2 + 0.015, F = d / 2;
    g.add(loft([
      { y: 0, pts: ring(w * 0.33, zB, F - d * 0.16, 0.04) }, { y: 0.012, pts: ring(w * 0.345, zB, F - d * 0.15, 0.04) },
      { y: rimY * 0.30, pts: ring(w * 0.335, zB, F - d * 0.145, 0.04) }, { y: rimY * 0.55, pts: ring(w * 0.37, zB, F - d * 0.11, 0.04) },
      { y: rimY * 0.78, pts: ring(w * 0.445, zB, F - d * 0.04, 0.045) }, { y: rimY * 0.93, pts: ring(w * 0.485, zB, F - 0.008, 0.05) },
      { y: rimY - 0.006, pts: ring(w * 0.49, zB, F - 0.005, 0.05) }, { y: rimY, pts: ring(w * 0.48, zB + 0.004, F - 0.012, 0.05) },
    ], cer));
    // seat ring and closed lid, hinge caps
    seatAndLid(g, w, rimY, cFront - 0.012, F);
    // cistern with lid and dual flush button
    const cy0 = rimY + 0.004, lidH = 0.028;
    g.add(roundBox(w - 0.016, h - cy0 - lidH, cd - 0.008, 0.035, cer, 0, cy0, -d / 2 + cd / 2, 0.006));
    g.add(roundBox(w, lidH, cd, 0.04, cer, 0, h - lidH - 0.002, -d / 2 + cd / 2, 0.006));
    g.add(cyl(0.024, 0.024, 0.004, chrome, 0, h - 0.002, -d / 2 + cd / 2, 24));
    g.add(box(0.0015, 0.0044, 0.046, plastic(0x777a7e), 0, h - 0.002, -d / 2 + cd / 2));
    // floor fixing caps
    for (const sx of [-1, 1]) g.add(cyl(0.008, 0.008, 0.006, seatM, sx * w * 0.36, 0.035, -d * 0.05, 10).rotateZ(Math.PI / 2));
    return g;
  },

  // wall-hung toilet (concealed cistern in the wall), seat and lid closed; white flush plate with two round buttons on the wall
  // above it. Back at -z; the height includes the plate
  toilet_wall(ctx) {
    const [w, d, h] = ctx.size, g = group('toilet_wall');
    const cer = whiteCer(), plate = plastic(0xf7f7f4, { rough: 0.3 });
    const rimY = 0.40, zB = -d / 2, F = d / 2;
    g.add(loft([
      { y: 0.175, pts: ring(w * 0.27, zB, F - d * 0.36, 0.03) }, { y: 0.19, pts: ring(w * 0.36, zB, F - d * 0.2, 0.035) },
      { y: 0.24, pts: ring(w * 0.43, zB, F - d * 0.09, 0.04) }, { y: 0.31, pts: ring(w * 0.475, zB, F - d * 0.03, 0.045) },
      { y: rimY - 0.006, pts: ring(w * 0.49, zB, F - 0.005, 0.05) }, { y: rimY, pts: ring(w * 0.48, zB + 0.004, F - 0.012, 0.05) },
    ], cer));
    seatAndLid(g, w, rimY, zB + Math.min(0.11, d * 0.2), F);
    g.add(roundBox(w * 0.8, 0.05, Math.min(0.1, d * 0.18), 0.02, cer, 0, rimY - 0.004, zB + Math.min(0.05, d * 0.09), 0.006));   // back block under the hinges
    // flush plate, about 25 x 16.5 cm, centre near 1.0 m
    const pw = Math.min(0.246, w * 0.7), ph = 0.165, py = Math.min(h - ph - 0.005, 0.94);
    g.add(roundBox(pw, ph, 0.012, 0.012, plate, 0, py, zB + 0.006, 0.003));
    for (const [bx, r] of [[-pw * 0.2, 0.04], [pw * 0.23, 0.032]]) {
      g.add(cyl(r, r, 0.004, plate, bx, py + ph / 2, zB + 0.0135, 32).rotateX(Math.PI / 2));
      g.add(cyl(r + 0.002, r + 0.002, 0.0008, plastic(0xc9cbcc, { rough: 0.4 }), bx, py + ph / 2, zB + 0.0121, 32).rotateX(Math.PI / 2));
    }
    return g;
  },

  // mirror cabinet: white body, two mirror doors, a small opal lamp on top at the front; back at -z
  bath_cabinet(ctx) {
    const [w, d, h] = ctx.size, g = group('bath_cabinet');
    const white = lacquer(0xf6f5f1, { rough: 0.35 }), lampH = Math.min(0.05, h * 0.08), bh = h - lampH, ft = 0.016;
    g.add(boxB(w, bh, d - ft - 0.002, white, 0, 0, -d / 2 + (d - ft - 0.002) / 2));
    for (const sx of [-1, 1]) {
      const dw = w / 2 - 0.003, x = sx * (w / 4);
      g.add(boxB(dw, bh - 0.004, ft - 0.004, white, x, 0.002, d / 2 - ft / 2 - 0.002));
      g.add(boxB(dw - 0.002, bh - 0.006, 0.004, mirrorMat(), x, 0.003, d / 2 - 0.002));
    }
    // lamp: white base and an opal shade on top at the front
    g.add(boxB(Math.min(0.32, w * 0.55), 0.012, 0.05, white, 0, bh, d / 2 - 0.05));
    g.add(roundBox(Math.min(0.3, w * 0.5), lampH - 0.012, 0.07, 0.02, plastic(0xfbf8f0, { rough: 0.6 }), 0, bh + 0.012, d / 2 - 0.045, 0.006));
    return g;
  },

  // small white wooden side table: top, apron with one drawer and a dark knob, four square legs, open lower shelf
  // (opposite the washbasin)
  bath_shelf(ctx) {
    const [w, d, h] = ctx.size, g = group('bath_shelf');
    const white = lacquer(0xf3f1eb, { rough: 0.45 }), tt = 0.02, leg = 0.034, ah = Math.min(0.12, h * 0.18), sy = Math.min(0.16, h * 0.24);
    const ax = w / 2 - 0.018 - leg / 2, az = d / 2 - 0.018 - leg / 2, ay = h - tt - ah;
    g.add(roundBox(w, tt, d, 0.004, white, 0, h - tt, 0, 0.002));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(boxB(leg, h - tt, leg, white, sx * ax, 0, sz * az));
    g.add(boxB(2 * ax, ah, 0.016, white, 0, ay, -az));
    for (const sx of [-1, 1]) g.add(boxB(0.016, ah, 2 * az, white, sx * ax, ay, 0));
    g.add(roundBox(2 * ax - leg - 0.006, ah - 0.012, 0.018, 0.002, white, 0, ay + 0.006, az + leg / 2 - 0.009, 0.0015));
    g.add(cyl(0.011, 0.009, 0.02, lacquer(0x3b3431, { rough: 0.4 }), 0, ay + ah / 2, az + leg / 2 + 0.01, 14).rotateX(Math.PI / 2));
    g.add(boxB(2 * ax - leg + 0.004, 0.016, 2 * az - leg + 0.004, white, 0, sy, 0));
    return g;
  },

  // ladder towel radiator with a towel over an upper rung; wall side -z
  towel_rail(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('towel_rail');
    const m = metal(o.finish === 'white' ? 'white' : 'chrome'), vr = Math.min(0.015, w * 0.035), rr = vr * 0.62;
    const zc = -d / 2 + Math.max(d * 0.55, vr + 0.03), xv = w / 2 - vr * 1.5;
    for (const sx of [-1, 1]) {
      g.add(bar([sx * xv, 0, zc], [sx * xv, h, zc], vr, m, 14));
      for (const yy of [0.08, h - 0.08]) { g.add(bar([sx * xv, yy, -d / 2], [sx * xv, yy, zc], vr * 0.7, m, 10)); g.add(bar([sx * xv, yy, -d / 2], [sx * xv, yy, -d / 2 + 0.006], vr * 1.5, m, 14)); }
    }
    // rungs in three groups
    const groups = [[0.06, 5], [0.40, 5], [0.72, 4]], pitch = Math.min(0.045, h * 0.055), ys = [];
    for (const [f, n] of groups) for (let k = 0; k < n; k++) ys.push(h * f + k * pitch);
    for (const y of ys) g.add(bar([-xv, y, zc], [xv, y, zc], rr, m, 8));
    g.add(cyl(vr * 0.9, vr * 0.9, 0.03, m, xv, 0.015, zc + 0, 12));
    // towel folded over the top rung of the middle group: long front flap, shorter back flap
    const tw = w * 0.62, tc = fabric(o.color ?? 0x8fb3ad, { weave: 'boucle', scale: 5 }), ty = ys[9] + rr, zf = d / 2, tt = Math.min(0.012, d * 0.14);
    const fl = Math.min(0.42, ty - 0.03), blen = fl * 0.55;
    g.add(roundBox(tw, fl, tt, 0.004, tc, 0, ty - fl, zf - tt / 2 - 0.0005, 0.003));
    g.add(roundBox(tw, blen, tt, 0.004, tc, 0, ty - blen, zc - rr - tt / 2 - 0.003, 0.003));
    const fold = sh(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, tw - 0.006, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), tc));
    const z0 = zc - rr - tt - 0.003, z1 = zf - 0.0005; fold.scale.set(1, 0.016, (z1 - z0) / 2); fold.position.set(0, ty - 0.001, (z0 + z1) / 2); g.add(fold);
    return g;
  },
};

export const catalog = [
  { key: 'shower', label: 'Walk-in shower with glass wall', category: 'bath', size: [0.9, 1.3, 2.0], opts: { door: false }, choices: { door: [false, true] }, price: 900, ref: 'Floor-level shower on the room floor with a slot drain, 8 mm fixed glass wall, thermostat shower system (Grohe Tempesta 210-like)', note: 'Stands in a room corner: walls at the left (-x) and back (-z), glass on the right (opts.glass = its length), entry from the front.' },
  { key: 'bath_sink', label: 'Washbasin on a two-door cabinet', category: 'bath', size: [0.6, 0.45, 0.85], price: 280, ref: 'Ceramic washbasin 60 x 45 on a white two-door vanity cabinet with legs, mixer tap', note: 'Height includes the tap; the basin rim is about 9 cm lower.' },
  { key: 'bath_mirror', label: 'Frameless mirror', category: 'bath', size: [0.6, 0.03, 0.7], mount: 'wall', price: 40, ref: 'Frameless wall mirror 60x70 (IKEA LÄRBRO-like)' },
  { key: 'bath_cabinet', label: 'Mirror cabinet with lamp', category: 'bath', size: [0.6, 0.15, 0.72], mount: 'wall', price: 150, ref: 'Mirror cabinet 60 cm, two mirror doors, small lamp on top' },
  { key: 'toilet_wall', label: 'Toilet, wall-hung', category: 'bath', size: [0.36, 0.54, 1.12], price: 350, ref: 'Wall-hung WC with soft-close seat on a concealed cistern, white flush plate', note: 'The height includes the flush plate on the wall.' },
  { key: 'bath_shelf', label: 'Small side table with drawer', category: 'storage', size: [0.46, 0.35, 0.70], price: 60, ref: 'IKEA HEMNES bedside table-like, white stained wood, one drawer, open shelf below' },
  { key: 'toilet', label: 'Toilet, floor-standing', category: 'bath', size: [0.38, 0.68, 0.78], price: 250, ref: 'Close-coupled floor-standing WC with cistern and soft-close seat' },
  { key: 'towel_rail', label: 'Towel radiator', category: 'bath', size: [0.5, 0.1, 0.8], mount: 'wall', opts: { finish: 'chrome', color: '#8fb3ad' }, choices: { finish: ['chrome', 'white'], color: ['#8fb3ad', '#f2efe8', '#c9836a', '#5d6f86'] }, price: 120, ref: 'Electric ladder towel radiator 50x80, chrome' },
];
