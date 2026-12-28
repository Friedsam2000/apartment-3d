// Warm light layers: floor, table, pendant, wall, strip, desk and clamp lamps.
// Every lamp: shade with glow(), exactly one lampLight at the bulb (the app switches it on in evening mode).
// Contract: origin = bottom centre of the footprint, +x width, +z FRONT, +y up, bbox = ctx.size.
// mount 'wall': back at -z.  mount 'ceiling': the top of the box is the ceiling.
import * as THREE from 'three';
import { box, boxB, cyl, sphere, roundBox, group, canvasTex, rng, wood, fabric, metal, lacquer, plastic, ceramic, glow, stone, lampLight, tube, fit } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
const sh = m => { m.castShadow = true; m.receiveShadow = true; return m; };
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const WARM = 0xffdcaa;
const fin = name => name === 'white' ? lacquer(0xf6f5f1, { rough: 0.4 }) : metal(['black', 'brass', 'chrome', 'steel', 'copper', 'alu', 'gold'].includes(name) ? name : 'black');
// glow material seen from both sides (thin shades)
const glow2 = (color = WARM, strength = 1.0) => once(`g2:${color}:${strength}`, () => { const m = glow(color, strength).clone(); m.side = THREE.DoubleSide; return m; });
// coloured translucent shade (opal acrylic / glass): keeps its colour and glows a little
const tint = (color, strength = 0.5) => once(`tint:${new THREE.Color(color).getHexString()}:${strength}`, () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength, roughness: 0.35 }));
// rice paper with bamboo ribs (ribs = number of rings along the profile)
const ribPaper = (ribs, strength = 0.85, around = 1) => once(`rib:${ribs}:${strength}:${around}`, () => {
  const R = rng(ribs * 7 + 1), map = canvasTex(256, 512, (c, W, H) => {
    c.fillStyle = '#fbf2de'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 500; i++) { c.strokeStyle = `rgba(${R() < 0.5 ? '255,255,250' : '205,185,150'},${0.05 + R() * 0.12})`; c.lineWidth = 0.6 + R(); const x = R() * W, y = R() * H; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 50, y + (R() - 0.5) * 16); c.stroke(); }
    c.fillStyle = 'rgba(150,120,80,0.55)'; for (let k = 0; k < ribs; k++) c.fillRect(0, Math.round((k + 0.5) * H / ribs) - 1, W, 2);
    c.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < ribs; k++) c.fillRect(0, Math.round((k + 0.5) * H / ribs) + 1, W, 2);
  }, [around, 1]);
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map, emissive: WARM, emissiveMap: map, emissiveIntensity: strength, roughness: 0.95, side: THREE.DoubleSide });
});
// open rattan weave (alpha-tested)
const rattan = () => once('rattan', () => {
  const map = canvasTex(128, 128, (c, W, H) => {
    c.clearRect(0, 0, W, H); c.lineCap = 'butt';
    for (const [col, dx] of [['#b98d57', 1], ['#a67c49', -1]]) { c.strokeStyle = col; c.lineWidth = 9; for (let k = -4; k < 8; k++) { c.beginPath(); c.moveTo(k * 32, 0); c.lineTo(k * 32 + dx * H, H); c.stroke(); } }
    c.strokeStyle = '#c69a62'; c.lineWidth = 7; for (let y = 16; y < H; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  }, [10, 4]);
  return new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, transparent: false, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x6b4a22, emissiveIntensity: 0.25 });
});
// surface of revolution; pts = [[r, y], ...] bottom to top = faces outward, top to bottom = faces inward
function lathe(pts, m, seg = 32, y = 0) {
  const mesh = sh(new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(p[0], 0.0001), p[1])), seg), m)); mesh.position.y = y; return mesh;
}
function bar(a, b, r, m, seg = 10, r2) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const mesh = sh(new THREE.Mesh(new THREE.CylinderGeometry(r2 ?? r, r, L, seg), m));
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}
const bulb = (g, x, y, z, r = 0.03) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), glow(0xffe9c4, 2.2)); b.position.set(x, y, z); g.add(b); return b; };
// smooth profile through control points [[r, t]] -> [[r, y]]
function profile(ctrl, y0, y1, n = 28, R = 1) {
  const c = new THREE.SplineCurve(ctrl.map(p => new THREE.Vector2(p[0] * R, y0 + p[1] * (y1 - y0))));
  return c.getPoints(n).map(p => [Math.min(p.x, R), Math.min(Math.max(p.y, y0), y1)]);
}
// dome shade (opening down) with a glowing inside; rim at y0, top at y1
function dome(g, r, y0, y1, outer, x = 0, z = 0, innerGlow = glow(WARM, 1.1)) {
  const H = y1 - y0, p = [[r, 0], [r * 0.985, H * 0.18], [r * 0.93, H * 0.42], [r * 0.80, H * 0.66], [r * 0.58, H * 0.86], [r * 0.3, H * 0.97], [r * 0.08, H]];
  const o = lathe(p, outer, 36, y0), i = lathe(p.map(q => [q[0] * 0.975, q[1] * 0.975]).reverse(), innerGlow, 36, y0);
  o.position.x = i.position.x = x; o.position.z = i.position.z = z; g.add(o); g.add(i);
}

function tableLamp(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('table_lamp'), style = o.style ?? 'mushroom', r = Math.min(w, d) / 2;
  if (style === 'shade') {                                    // ceramic vase base, tapered linen shade
    const col = o.color ?? '#7f9a8f', shH = h * 0.42, y0 = h - shH;
    g.add(lathe(profile([[0.42, 0], [0.50, 0.02], [0.62, 0.30], [0.50, 0.66], [0.22, 0.90], [0.20, 1]], 0, y0 - 0.02, 24, r), ceramic(col), 28));
    g.add(cyl(0.012, 0.012, 0.07, metal('brass'), 0, y0 + 0.012, 0, 10));
    g.add(lathe([[r, 0], [r * 0.72, shH]], glow2(0xffe0b0, 0.95), 36, y0));
    for (const [rr, yy] of [[r, y0 + 0.002], [r * 0.72, h - 0.002]]) g.add(sh(new THREE.Mesh(new THREE.TorusGeometry(rr - 0.002, 0.002, 4, 36).rotateX(Math.PI / 2), fabric(0xd9cdb6, { weave: 'linen' }))).translateY(yy));
    bulb(g, 0, y0 + shH * 0.45, 0, 0.026); lampLight(g, 0, y0 + shH * 0.45, 0, { power: 0.8 });
  } else if (style === 'globe') {                             // opal glass ball on a small metal foot
    const m = fin(o.finish ?? 'brass'), fh = h - 2 * r > 0.02 ? h - 2 * r : h * 0.18, R2 = (h - fh) / 2;
    g.add(lathe([[r * 0.50, 0], [r * 0.52, 0.006], [r * 0.34, fh * 0.5], [r * 0.30, fh + R2 * 0.12]], m, 28));
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), glow(0xffe6c2, 1.0)); s.scale.set(r, R2, r); s.position.y = fh + R2; g.add(s);
    lampLight(g, 0, fh + R2, 0, { power: 0.8 });
  } else if (style === 'cube') {                              // paper cube on a wooden plinth
    const ph = Math.min(0.03, h * 0.1), wd = wood(o.wood ?? 'oak');
    g.add(boxB(w * 0.9, ph, d * 0.9, wd, 0, 0, 0));
    g.add(roundBox(w - 0.012, h - ph - 0.006, d - 0.012, 0.012, glow(0xffe2b4, 0.95), 0, ph, 0, 0.003));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.012, h - ph, 0.012, wd, sx * (w / 2 - 0.006), ph + (h - ph) / 2, sz * (d / 2 - 0.006)));
    for (const sz of [-1, 1]) g.add(box(w - 0.024, 0.012, 0.012, wd, 0, h - 0.006, sz * (d / 2 - 0.006)));
    for (const sx of [-1, 1]) g.add(box(0.012, 0.012, d - 0.024, wd, sx * (w / 2 - 0.006), h - 0.006, 0));
    lampLight(g, 0, h * 0.55, 0, { power: 0.7 });
  } else {                                                    // mushroom: trumpet foot, wide dome (Panthella-like)
    const col = new THREE.Color(o.color ?? '#f3efe4'), light = col.getHSL({}).l > 0.8, dh = h * 0.40, y0 = h - dh;
    const body = light ? lacquer(col.getHex(), { rough: 0.3 }) : lacquer(col.getHex(), { rough: 0.3 });
    g.add(lathe(profile([[0.56, 0], [0.57, 0.02], [0.36, 0.10], [0.17, 0.36], [0.12, 0.70], [0.13, 1]], 0, y0 + dh * 0.3, 26, r), body, 32));
    const p = [[r, 0], [r * 0.99, dh * 0.12], [r * 0.93, dh * 0.38], [r * 0.80, dh * 0.62], [r * 0.58, dh * 0.84], [r * 0.3, dh * 0.96], [0.001, dh]];
    g.add(lathe(p, light ? glow(0xffe6c0, 0.75) : tint(col.getHex(), 0.42), 40, y0));
    g.add(lathe(p.map(q => [q[0] * 0.97, q[1] * 0.97]).reverse(), glow(WARM, 1.2), 40, y0));
    lampLight(g, 0, y0 + dh * 0.25, 0, { power: 0.8 });
  }
  return g;
}

function pendant(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('pendant_lamp'), style = o.style ?? 'paper', r = Math.min(w, d) / 2;
  const cordM = plastic(0x1c1c1e, { rough: 0.6 }), canopy = o.style === 'dome' || o.style === 'globe' ? fin(o.finish ?? 'black') : plastic(0xf4f2ec);
  g.add(lathe([[0.05, 0], [0.05, 0.018], [0.02, 0.03], [0.006, 0.032]].map(p => [p[0], -p[1]]).reverse(), canopy, 24, h));
  let top, by;
  if (style === 'dome') {                                     // spun metal dome, coloured outside, glowing inside
    const dh = Math.min(r * 1.05, h * 0.5); top = dh + 0.03; by = dh * 0.45;
    dome(g, r, 0, dh, lacquer(o.color ?? '#2f4a45', { rough: 0.4 }));
    g.add(cyl(0.02, 0.026, 0.04, fin(o.finish ?? 'brass'), 0, dh + 0.012, 0, 16)); bulb(g, 0, by, 0, Math.min(0.04, r * 0.25));
  } else if (style === 'globe') {                             // opal glass sphere with a metal neck
    const R2 = Math.min(r, (h - 0.1) / 2); top = 2 * R2 + 0.04; by = R2;
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), glow(0xffe8c8, 1.0)); s.scale.set(r, R2, r); s.position.y = R2; g.add(s);
    g.add(cyl(r * 0.2, r * 0.26, 0.05, fin(o.finish ?? 'brass'), 0, 2 * R2 + 0.012, 0, 20));
  } else if (style === 'rattan') {                            // woven bell
    const bh = Math.min(r * 1.25, h * 0.6); top = bh + 0.01; by = bh * 0.45;
    const p = profile([[1, 0], [0.985, 0.06], [0.93, 0.36], [0.74, 0.66], [0.42, 0.90], [0.16, 1]], 0, bh, 22, r);
    g.add(lathe(p, rattan(), 36));
    for (const [rr, yy] of [[r - 0.005, 0.005], [r * 0.16, bh]]) g.add(sh(new THREE.Mesh(new THREE.TorusGeometry(rr, 0.005, 6, 36).rotateX(Math.PI / 2), plastic(0xa67c49, { rough: 0.8 }))).translateY(yy));
    g.add(cyl(0.018, 0.018, 0.06, plastic(0xf2f0ea), 0, by + 0.06, 0, 12)); bulb(g, 0, by, 0, Math.min(0.045, r * 0.3));
  } else {                                                    // round rice-paper lantern
    const R2 = Math.min(r, (h - 0.08) / 2) * 0.94; top = 2 * R2; by = R2;
    const p = []; for (let i = 0; i <= 24; i++) { const a = -Math.PI / 2 + 0.28 + (Math.PI - 0.56) * i / 24; p.push([Math.cos(a) * r, R2 + Math.sin(a) * R2]); }
    const lift = p[0][1]; p.forEach(q => { q[1] -= lift; }); by -= lift;
    g.add(lathe(p, ribPaper(16, 0.9), 40));
    const wire = metal('steel'), rr = Math.cos(Math.PI / 2 - 0.28) * r;
    for (const yy of [p[0][1] + 0.003, p[24][1]]) g.add(sh(new THREE.Mesh(new THREE.TorusGeometry(rr, 0.003, 5, 28).rotateX(Math.PI / 2), wire)).translateY(yy));
    g.add(bar([-rr, p[24][1], 0], [rr, p[24][1], 0], 0.002, wire, 6)); bulb(g, 0, by, 0, Math.min(0.04, r * 0.2));
    g.add(cyl(0.015, 0.015, p[24][1] - by - 0.03, plastic(0xf2f0ea), 0, (p[24][1] + by + 0.03) / 2, 0, 10));
    top = p[24][1];
  }
  g.add(cyl(0.0028, 0.0028, Math.max(h - 0.03 - top, 0.001), cordM, 0, (h - 0.03 + top) / 2, 0, 6));
  lampLight(g, 0, by, 0, { power: 1.4 });
  return g;
}

export const builders = {
  // arc floor lamp: heavy round base at the back, arc reaching forward, dome shade
  floor_lamp_arc(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('floor_lamp_arc'), f = o.finish ?? 'black', m = fin(f);
    const br = Math.min(w * 0.42, d * 0.2), bh = 0.045, zb = -d / 2 + br, sr = w / 2, dh = sr * 0.62, zs = d / 2 - sr, tr = 0.011;
    // the rod: one sweep of an ellipse, vertical at the base, apex at the full height, coming down onto the shade
    const te = 2.18, A = (zs - zb) / (1 - Math.cos(te)), B = h - tr - bh, arc = [];
    for (let i = 0; i <= 18; i++) { const a = te * i / 18; arc.push([0, bh + B * Math.sin(a), zb + A * (1 - Math.cos(a))]); }
    const y1 = arc[18][1] - 0.045;
    const base = f === 'black' ? m : stone('light');
    g.add(lathe([[br, 0], [br, bh - 0.008], [br - 0.008, bh], [0.001, bh]], base, 40).translateZ(zb));
    g.add(cyl(0.02, 0.024, 0.05, m, 0, bh + 0.025, zb, 16));
    g.add(tube(arc, tr, m, 48, 8));
    dome(g, sr, y1 - dh, y1, m, 0, zs); g.add(cyl(0.022, 0.026, 0.05, m, 0, y1 + 0.02, zs, 14)); bulb(g, 0, y1 - dh * 0.6, zs, 0.035);
    lampLight(g, 0, y1 - dh * 0.7, zs, { power: 1.4 });
    return fit(g, ctx.size);
  },

  // wooden tripod with a linen drum shade
  floor_lamp_tripod(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('floor_lamp_tripod'), wd = wood(o.wood ?? 'oak', { vertical: true });
    const sr = Math.min(w, d) / 2, shH = Math.min(0.32, h * 0.22), y0 = h - shH, hubY = y0 - 0.14, fr = sr * 0.9, brass = fin(o.finish ?? 'black');
    for (let k = 0; k < 3; k++) {
      const a = k * 2.0944, sx = Math.sin(a), cz = Math.cos(a);
      g.add(bar([sx * fr, 0, cz * fr], [sx * 0.022, hubY + 0.02, cz * 0.022], 0.013, wd, 10, 0.016));
      g.add(bar([sx * fr, 0, cz * fr], [sx * fr * 0.985, 0.012, cz * fr * 0.985], 0.014, plastic(0x1a1a1a), 8));
    }
    g.add(cyl(0.042, 0.042, 0.05, brass, 0, hubY + 0.005, 0, 20)); g.add(cyl(0.011, 0.011, y0 - hubY + 0.05, brass, 0, (y0 + hubY) / 2 + 0.04, 0, 10));
    g.add(cyl(0.02, 0.02, 0.06, plastic(0xf1efe8), 0, y0 + 0.085, 0, 12)); bulb(g, 0, y0 + shH * 0.55, 0, 0.034);
    g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(sr - 0.002, sr - 0.002, shH - 0.004, 44, 1, true), glow2(0xffe0b2, 0.9))).translateY(y0 + shH / 2));
    const trim = fabric(0xe4d9c4, { weave: 'linen' });
    for (const yy of [y0 + 0.003, h - 0.003]) g.add(sh(new THREE.Mesh(new THREE.TorusGeometry(sr - 0.003, 0.003, 4, 44).rotateX(Math.PI / 2), trim)).translateY(yy));
    for (let k = 0; k < 3; k++) { const a = k * 2.0944 + 1.047; g.add(bar([0, y0 + 0.11, 0], [Math.sin(a) * (sr - 0.004), y0 + 0.02, Math.cos(a) * (sr - 0.004)], 0.002, metal('steel'), 5)); }
    lampLight(g, 0, y0 + shH * 0.55, 0, { power: 1.3 });
    return fit(g, ctx.size);
  },

  // slim reading floor lamp with a small adjustable head
  floor_lamp_slim(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('floor_lamp_slim'), m = fin(o.finish ?? 'black'), br = Math.min(w, d) / 2;
    g.add(lathe([[br, 0], [br, 0.012], [br - 0.006, 0.018], [0.02, 0.022], [0.012, 0.05]], m, 36));
    const jy = h - 0.016;
    g.add(cyl(0.0075, 0.0075, jy - 0.04, m, 0, (jy + 0.04) / 2, 0, 10)); g.add(sphere(0.016, m, 0, jy, 0, 12));
    // head: short neck forward, then a small cylinder shade pointing forward and down
    const hl = Math.min(0.14, d * 0.5), tilt = 0.9, hr = 0.038, head = group('head');
    head.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.72, hr, hl, 20, 1, true), m)).translateY(-hl / 2));
    head.add(sh(new THREE.Mesh(new THREE.CircleGeometry(hr * 0.72, 20).rotateX(-Math.PI / 2), m)));
    head.add(new THREE.Mesh(new THREE.CircleGeometry(hr * 0.94, 20).rotateX(Math.PI / 2), glow(WARM, 1.6)).translateY(-hl + 0.004));
        const zmax = d / 2 - hr * Math.cos(tilt) - 0.002, hz = Math.min(0.03 + hl * Math.sin(tilt), zmax) - hl * Math.sin(tilt);
    head.rotation.x = -tilt; head.position.set(0, jy - 0.012, Math.max(hz, 0.012)); g.add(head);
    g.add(bar([0, jy, 0], [0, jy - 0.012, Math.max(hz, 0.012)], 0.006, m, 8));
    lampLight(g, 0, jy - 0.012 - hl * Math.cos(tilt) - 0.02, Math.max(hz, 0.012) + hl * Math.sin(tilt) + 0.015, { power: 0.9 });
    return fit(g, ctx.size);
  },

  // sculptural rice-paper floor lantern on thin wire feet (Akari-like)
  floor_lamp_paper(ctx) {
    const [w, d, h] = ctx.size, g = group('floor_lamp_paper'), R = Math.min(w, d) / 2, y0 = h * 0.085, wire = metal('black');
    const p = profile([[0.34, 0], [0.80, 0.05], [1.0, 0.20], [0.86, 0.36], [0.60, 0.48], [0.70, 0.60], [0.84, 0.74], [0.66, 0.90], [0.34, 1]], y0, h, 30, R);
    const mx = Math.max(...p.map(q => q[0])); p.forEach(q => { q[0] *= R / mx; });
    g.add(lathe(p, ribPaper(34, 0.85), 32));
    for (const yy of [y0, h]) g.add(sh(new THREE.Mesh(new THREE.TorusGeometry(R * 0.34, 0.0028, 5, 24).rotateX(Math.PI / 2), wire)).translateY(yy));
    for (let k = 0; k < 3; k++) { const a = k * 2.0944 + 0.5; g.add(bar([Math.sin(a) * R * 0.62, 0, Math.cos(a) * R * 0.62], [Math.sin(a) * R * 0.34, y0, Math.cos(a) * R * 0.34], 0.003, wire, 6)); g.add(bar([Math.sin(a) * R * 0.34, y0, Math.cos(a) * R * 0.34], [0, y0 + 0.03, 0], 0.0025, wire, 6)); }
    g.add(cyl(0.014, 0.014, 0.07, plastic(0xf2f0ea), 0, y0 + 0.065, 0, 10)); bulb(g, 0, y0 + 0.13, 0, 0.03);
    lampLight(g, 0, h * 0.45, 0, { power: 1.2 });
    return fit(g, ctx.size);
  },

  table_lamp: tableLamp,
  pendant_lamp: pendant,

  // plug-in wall lamp with a small fabric shade and a hanging cable
  wall_sconce(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('wall_sconce'), m = fin(o.finish ?? 'brass');
    const sr = Math.min(w / 2, d * 0.36), shH = Math.min(h * 0.46, 0.13), y0 = h - shH, zs = d / 2 - sr, py = h * 0.36, pr = Math.min(w * 0.3, 0.045);
    g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 0.012, 24).rotateX(Math.PI / 2), m)).translateY(py).translateZ(-d / 2 + 0.006));
    g.add(tube([[0, py, -d / 2 + 0.01], [0, py, -d / 2 + 0.04], [0, py + 0.01, zs - 0.03], [0, y0 - 0.02, zs], [0, y0 + 0.03, zs]], 0.006, m, 20, 8));
    g.add(cyl(0.013, 0.013, 0.035, m, 0, y0 + 0.03, zs, 12));
    g.add(lathe([[sr, 0], [sr * 0.74, shH]], glow2(0xffe0b0, 0.95), 32, y0).translateZ(zs));
    bulb(g, 0, y0 + shH * 0.5, zs, Math.min(0.022, sr * 0.4));
    // cable to the socket
    g.add(tube([[0, py - pr * 0.8, -d / 2 + 0.008], [0.004, py * 0.5, -d / 2 + 0.006], [-0.003, 0.0, -d / 2 + 0.006]], 0.0025, plastic(0xf1efe8), 10, 5));
    g.add(cyl(0.006, 0.006, 0.02, plastic(0xf1efe8), 0.0, py * 0.55, -d / 2 + 0.007, 8));
    lampLight(g, 0, y0 + shH * 0.5, zs, { power: 0.7 });
    return fit(g, ctx.size);
  },

  // warm LED strip in an aluminium profile
  light_strip(ctx) {
    const [w, d, h] = ctx.size, g = group('light_strip'), alu = metal('alu'), t = Math.min(0.0025, h * 0.15);
    g.add(box(w, h, d * 0.3, alu, 0, h / 2, -d / 2 + d * 0.15));
    for (const sy of [0, 1]) g.add(box(w, t, d * 0.7 - 0.0005, alu, 0, sy ? h - t / 2 : t / 2, -d / 2 + d * 0.3 + (d * 0.7 - 0.0005) / 2));
    g.add(box(w - 0.004, h - 2 * t - 0.0006, d * 0.7 - 0.0015, glow(0xffd9a0, 1.8), 0, h / 2, -d / 2 + d * 0.3 + (d * 0.7 - 0.0015) / 2));
    for (const sx of [-1, 1]) g.add(box(0.002, h, d, plastic(0xdadada), sx * (w / 2 - 0.001), h / 2, 0));
    lampLight(g, 0, h / 2, d / 2 + 0.03, { power: 0.9, color: 0xffd39a });
    return g;
  },

  // articulated architect desk lamp
  desk_lamp(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('desk_lamp'), m = fin(o.finish ?? 'black'), st = metal('steel');
    const br = Math.min(w / 2, d * 0.22), zb = -d / 2 + br, e = [0, h * 0.60, -d / 2 + 0.025], s = [0, 0.035, zb], hd = [0, h * 0.84, d * 0.18];
    g.add(lathe([[br, 0], [br, 0.012], [br - 0.006, 0.018], [0.018, 0.022]], m, 32).translateZ(zb)); g.add(cyl(0.014, 0.016, 0.03, m, 0, 0.03, zb, 12));
    for (const sx of [-1, 1]) {
      const x = sx * 0.012;
      g.add(bar([x, s[1], s[2]], [x, e[1], e[2]], 0.004, m, 6)); g.add(bar([x, e[1], e[2]], [x, hd[1], hd[2]], 0.004, m, 6));
      g.add(bar([x * 1.6, s[1] + 0.02, s[2] - 0.004], [x * 1.6, s[1] + (e[1] - s[1]) * 0.5, s[2] + (e[2] - s[2]) * 0.5 - 0.004], 0.0028, st, 6));
      g.add(bar([x * 1.6, e[1] + 0.012, e[2] + 0.012], [x * 1.6, e[1] + (hd[1] - e[1]) * 0.5 + 0.008, e[2] + (hd[2] - e[2]) * 0.5], 0.0028, st, 6));
    }
    for (const p of [s, e, hd]) g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.034, 12).rotateZ(Math.PI / 2), m)).translateX(p[0]).translateY(p[1]).translateZ(p[2]));
    // conical head pointing down and slightly forward
    const head = group('head'), hr = Math.min(w / 2, 0.075), hl = hr * 1.25;
    head.add(lathe([[hr, 0], [hr * 0.94, hl * 0.3], [hr * 0.62, hl * 0.72], [hr * 0.34, hl * 0.9], [hr * 0.3, hl * 1.12], [0.001, hl * 1.14]], m, 28));
    head.add(lathe([[hr * 0.3, hl * 0.88], [hr * 0.6, hl * 0.7], [hr * 0.92, hl * 0.3], [hr * 0.97, 0.002]], glow(WARM, 1.2), 28));
    head.add(new THREE.Mesh(new THREE.SphereGeometry(hr * 0.3, 12, 8), glow(0xffe9c4, 2.2)).translateY(hl * 0.35));
    head.rotation.x = -0.5; head.position.set(0, hd[1] - hl * 0.88 * 1.05, hd[2] + hl * 0.48 * 1.05 + 0.02); g.add(head);
    g.add(bar(hd, [0, hd[1] - 0.004, hd[2] + 0.03], 0.006, m, 8));
    lampLight(g, 0, hd[1] - hl * 0.8, hd[2] + 0.07, { power: 0.7 });
    return fit(g, ctx.size);
  },

  // clamp spotlight for a shelf board or the bed head
  clamp_spot(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('clamp_spot'), m = fin(o.finish ?? 'white'), dark = plastic(0x2b2c2e, { rough: 0.6 });
    const jw = Math.min(w * 0.42, 0.045), cz = -d * 0.12;
    // spring clamp: two jaws opening to the back (-z ... it grips a board coming from +z? no: from below), handles down-front
    const jaw = (y, tilt) => { const j = sh(new THREE.Mesh(new THREE.BoxGeometry(jw, 0.007, d * 0.5), m)); j.position.set(0, y, cz); j.rotation.x = tilt; return j; };
    g.add(jaw(h * 0.20, 0.16)); g.add(jaw(h * 0.07, -0.16));
    for (const [y, zz] of [[h * 0.235, cz - d * 0.2], [h * 0.035, cz - d * 0.2]]) g.add(box(jw, 0.01, 0.02, dark, 0, y, zz));
    g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, jw + 0.006, 12).rotateZ(Math.PI / 2), metal('steel'))).translateY(h * 0.135).translateZ(cz + d * 0.05));
    // gooseneck and head
    const hr = w / 2, hy = h - hr, hl = Math.min(d * 0.45, hr * 1.5);
    g.add(tube([[0, h * 0.2, cz + d * 0.08], [0, h * 0.42, cz - d * 0.06], [0, h * 0.66, cz - d * 0.1], [0, hy, cz + d * 0.02]], 0.006, metal('steel'), 16, 8));
    const head = group('head');
    head.add(lathe([[hr, 0], [hr * 0.95, hl * 0.35], [hr * 0.7, hl * 0.8], [hr * 0.4, hl], [0.001, hl * 1.02]], m, 24));
    head.add(lathe([[hr * 0.4, hl * 0.96], [hr * 0.68, hl * 0.78], [hr * 0.92, hl * 0.34], [hr * 0.97, 0.002]], glow(WARM, 1.2), 24));
    head.add(new THREE.Mesh(new THREE.SphereGeometry(hr * 0.36, 12, 8), glow(0xffe9c4, 2.2)).translateY(hl * 0.3));
    head.rotation.x = -Math.PI / 2 + 0.35; head.position.set(0, hy - hl * 0.34, cz + d * 0.02 + hl * 0.94); g.add(head);
    lampLight(g, 0, hy - 0.03, d / 2, { power: 0.6 });
    return fit(g, ctx.size);
  },
};

const FIN = ['black', 'brass', 'chrome', 'white'];
export const catalog = [
  { key: 'floor_lamp_arc', label: 'Arc floor lamp', category: 'lamp', size: [0.40, 1.40, 1.90], opts: { finish: 'black' }, choices: { finish: ['black', 'brass', 'chrome'] }, price: 150, ref: 'Arc floor lamp with dome shade (Arco-style, e.g. made.com Bow / IKEA SKAFTET arc)', note: 'Base stands at the back, the shade hangs 1.2 m in front of it at about 1.3 m: over a sofa, bed head or table.' },
  { key: 'floor_lamp_tripod', label: 'Tripod floor lamp', category: 'lamp', size: [0.50, 0.50, 1.50], opts: { wood: 'oak' }, choices: { wood: ['oak', 'walnut', 'birch', 'black'] }, price: 90, ref: 'Wooden tripod floor lamp with linen drum shade' },
  { key: 'floor_lamp_slim', label: 'Slim reading floor lamp', category: 'lamp', size: [0.25, 0.25, 1.55], opts: { finish: 'black' }, choices: { finish: FIN }, price: 60, ref: 'IKEA HEKTAR / NYMÅNE-like reading floor lamp' },
  { key: 'floor_lamp_paper', label: 'Paper floor lantern', category: 'lamp', size: [0.38, 0.38, 1.30], price: 120, ref: 'Rice-paper floor lantern (Noguchi Akari-style)' },
  { key: 'table_lamp', label: 'Table lamp', category: 'lamp', size: [0.25, 0.25, 0.40], small: true, opts: { style: 'mushroom', color: '#f3efe4' }, choices: { style: ['mushroom', 'shade', 'globe', 'cube'], color: ['#f3efe4', '#d98a3a', '#7f9a8f', '#2f4a45', '#c96a55', '#e9c46a'] }, price: 60, ref: 'Mushroom table lamp (Panthella-style) / ceramic lamp with shade / opal globe / paper cube' },
  { key: 'pendant_lamp', label: 'Pendant lamp', category: 'lamp', size: [0.50, 0.50, 0.90], mount: 'ceiling', opts: { style: 'paper' }, choices: { style: ['paper', 'dome', 'globe', 'rattan'], color: ['#2f4a45', '#1d1e20', '#f2efe6', '#c96a55', '#d9a441'] }, price: 40, ref: 'Rice-paper lantern (IKEA REGOLIT 45-like) / metal dome / opal globe / rattan bell', note: 'The top of the box is the ceiling; height = drop of the cord plus shade.' },
  { key: 'wall_sconce', label: 'Plug-in wall lamp', category: 'lamp', size: [0.14, 0.20, 0.28], mount: 'wall', opts: { finish: 'brass' }, choices: { finish: FIN }, price: 35, ref: 'Plug-in wall lamp with fabric shade (no wiring needed in a rented flat)' },
  { key: 'light_strip', label: 'LED strip, warm white', category: 'lamp', size: [1.5, 0.02, 0.02], mount: 'wall', price: 25, ref: 'LED strip 2700 K in an aluminium profile (behind bed head, under shelf, on top of wardrobe)' },
  { key: 'desk_lamp', label: 'Architect desk lamp', category: 'lamp', size: [0.18, 0.40, 0.45], small: true, opts: { finish: 'black' }, choices: { finish: FIN }, price: 30, ref: 'IKEA FORSÅ / TERTIAL-like architect lamp' },
  { key: 'clamp_spot', label: 'Clamp spotlight', category: 'lamp', size: [0.12, 0.20, 0.25], small: true, opts: { finish: 'white' }, choices: { finish: FIN }, price: 15, ref: 'IKEA NÄVLINGE-like clamp spotlight' },
];
