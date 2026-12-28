// Kitchen pieces: base run (sink + portable hob), wall cabinets with open shelves and light strip, utensil rail,
// end panel, steel rack with mini oven, pedal bin.
// Contract: origin = footprint centre at the bottom, +x width, +z FRONT, +y up, bounding box = ctx.size [w, d, h].
import * as THREE from 'three';
import { box, boxB, cyl, sphere, group, canvasTex, rng, tube, wood, fabric, metal, lacquer, plastic, ceramic, glass, glow, lampLight } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// local helpers
const _memo = new Map();
const memo = (k, make) => { if (!_memo.has(k)) _memo.set(k, make()); return _memo.get(k); };
function mk(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.position.set(x, y, z); return o; }
function rbox(w, h, d, r, m, x = 0, y0 = 0, z = 0, bevel = 0.002, cs = 3) {
  const s = new THREE.Shape(), hw = w / 2 - bevel, hd = d / 2 - bevel; r = Math.max(0.0005, Math.min(r, hw, hd));
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(h - 2 * bevel, 0.0005), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: cs });
  geo.rotateX(-Math.PI / 2); geo.translate(0, bevel, 0);
  return mk(geo, m, x, y0, z);
}
// superellipse outline point (n = 2 ellipse, larger = squarer)
const sePt = (a, rx, rz, n) => { const c = Math.cos(a), s = Math.sin(a), e = 2 / n; return [Math.sign(c) * Math.abs(c) ** e * rx, Math.sign(s) * Math.abs(s) ** e * rz]; };
// loft of horizontal superellipse sections [y, zc, rx, rz, n]; caps: 'both' | 'bottom' | 'top' | 'none'
function loft(st, m, seg = 28, caps = 'both') {
  const pos = [], idx = [], uv = [], W = seg + 1, pt = (s, a) => { const q = sePt(a, s[2], s[3], s[4] ?? 2); return [q[0], s[0], s[1] + q[1]]; };
  st.forEach((s, k) => { for (let i = 0; i <= seg; i++) { pos.push(...pt(s, i / seg * Math.PI * 2)); uv.push(i / seg, k / (st.length - 1)); } });
  for (let k = 0; k < st.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * W + i, b = a + 1, c = a + W, e = c + 1; idx.push(a, c, b, b, c, e); }
  for (const [s, top] of [[st[0], false], [st[st.length - 1], true]]) {
    if (caps === 'none' || (top && caps === 'bottom') || (!top && caps === 'top')) continue;
    const c0 = pos.length / 3; pos.push(0, s[0], s[1]); uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) { pos.push(...pt(s, i / seg * Math.PI * 2)); uv.push(0.5, 0.5); }
    for (let i = 0; i < seg; i++) top ? idx.push(c0, c0 + 2 + i, c0 + 1 + i) : idx.push(c0, c0 + 1 + i, c0 + 2 + i);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals(); return mk(geo, m);
}
// lathe around the y axis from a profile [[r, y], ...]
function lathe(pts, m, x = 0, y = 0, z = 0, seg = 20) { return mk(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), m, x, y, z); }
const dbl = (key, m) => memo('dbl:' + key, () => { const c = m.clone(); c.side = THREE.DoubleSide; return c; });

// shared kitchen materials
const steelM = () => memo('steel', () => new THREE.MeshStandardMaterial({ color: 0xc6c9cd, roughness: 0.34, metalness: 0.6, side: THREE.DoubleSide, map: canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#e4e6e8'; g.fillRect(0, 0, w, h); const r = rng(5);
  for (let i = 0; i < 500; i++) { const v = 190 + r() * 60 | 0; g.strokeStyle = `rgba(${v},${v},${v + 3},0.4)`; g.beginPath(); const y = r() * h, x = r() * w; g.moveTo(x, y); g.lineTo(x + 20 + r() * 80, y); g.stroke(); }
}) }));
const chromeM = () => memo('chrome', () => new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.16, metalness: 0.75 }));
const aluM = () => memo('alu', () => new THREE.MeshStandardMaterial({ color: 0xbfc2c6, roughness: 0.4, metalness: 0.5 }));
const blackGlass = (rings) => memo('bglass' + rings.length, () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, ior: 1.8, map: canvasTex(256, 256 * 0.6, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1c1d21'); gr.addColorStop(0.5, '#0c0c0e'); gr.addColorStop(1, '#17181c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#6a6d73'; g.lineWidth = 1.5;
  for (const [cx, cy, rad] of rings) { g.beginPath(); g.arc(cx * w, cy * h, rad * h, 0, 7); g.stroke(); g.beginPath(); g.moveTo(cx * w - 5, cy * h); g.lineTo(cx * w + 5, cy * h); g.moveTo(cx * w, cy * h - 5); g.lineTo(cx * w, cy * h + 5); g.stroke(); }
  g.fillStyle = '#7d8086'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(w * (0.36 + i * 0.056), h * 0.93, 2.2, 0, 7); g.fill(); }
}) }));
const DOOR = 0xf8f6f0, CARC = 0xf1efe8;

// =====================================================================================================================
// kitchen_base: three handleless white doors with an aluminium grip profile, white worktop, inset steel sink (left),
// low mixer tap, bamboo board, portable 2-plate induction hob (right).  The worktop is a little lower than the box so
// that tap and hob stay inside it.
function kitchen_base(ctx) {
  const [W, D, H] = ctx.size, g = group('kitchen_base'), o = ctx.opts;
  const front = lacquer(DOOR, { rough: 0.5 }), carc = lacquer(CARC, { rough: 0.6 }), topM = lacquer(0xfbfaf7, { rough: 0.36 }), steel = steelM(), chrome = chromeM(), alu = aluM(), dark = plastic(0x3a3c3f, { rough: 0.9 });
  const plH = Math.min(0.1, H * 0.12), topT = 0.03, allow = Math.min(0.04, H * 0.045), topY = H - allow, ov = 0.015, dT = 0.018;
  const zDoor = D / 2 - ov, zCar = zDoor - dT - 0.002, carY = topY - topT;
  g.add(boxB(W - 0.006, plH, zDoor - 0.05 + D / 2, front, 0, 0, (zDoor - 0.05 - D / 2) / 2));                 // plinth block
  g.add(boxB(W - 0.004, carY - plH, zCar + D / 2, carc, 0, plH, (zCar - D / 2) / 2));                          // carcass
  // doors with the grip profile above them
  const n = o.doors ?? 3, gap = 0.003, gripH = 0.022, dW = (W - 0.004 - gap * (n - 1)) / n, dH = carY - plH - 0.004 - gripH;
  g.add(boxB(W - 0.006, gripH, 0.003, dark, 0, carY - gripH, zCar + 0.0016));                                  // shadow of the grip channel
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.002 + dW / 2 + i * (dW + gap);
    g.add(rbox(dW, dH, dT, 0.0015, front, x, plH + 0.004, zDoor - dT / 2, 0.001, 1));
    g.add(boxB(dW * 0.86, 0.004, dT + 0.004, alu, x, plH + 0.004 + dH + 0.001, zDoor - dT / 2 - 0.001));
  }
  // worktop with a superellipse sink cut-out
  const sW = Math.min(0.39, W * 0.3), sD = Math.min(0.3, D * 0.58), sCx = -W / 2 + Math.min(0.095, W * 0.05) + sW / 2, sCz = D * 0.06, sn = 6;
  const s = new THREE.Shape(); s.moveTo(-W / 2, -D / 2); s.lineTo(W / 2, -D / 2); s.lineTo(W / 2, D / 2); s.lineTo(-W / 2, D / 2); s.closePath();
  const hole = new THREE.Path(), ring = (rx, rz, k) => { const q = sePt(k / 40 * Math.PI * 2, rx, rz, sn); return [sCx + q[0], -(sCz + q[1])]; };
  for (let k = 0; k <= 40; k++) { const q = ring(sW / 2, sD / 2, 40 - k); k ? hole.lineTo(q[0], q[1]) : hole.moveTo(q[0], q[1]); }
  s.holes.push(hole);
  const tg = new THREE.ExtrudeGeometry(s, { depth: topT, bevelEnabled: false }); tg.rotateX(-Math.PI / 2);
  g.add(mk(tg, topM, 0, topY - topT, 0));
  // basin, flange, drain
  const bd = Math.min(0.15, carY - plH - 0.05);
  const basin = loft([[topY - bd, sCz, sW / 2 - 0.03, sD / 2 - 0.03, sn], [topY - bd + 0.012, sCz, sW / 2 - 0.012, sD / 2 - 0.012, sn], [topY - 0.0005, sCz, sW / 2 + 0.0005, sD / 2 + 0.0005, sn]], steel, 40, 'bottom');
  basin.position.x = sCx; g.add(basin);
  const fl = new THREE.Shape(), flh = new THREE.Path();
  for (let k = 0; k <= 40; k++) { const q = ring(sW / 2 + 0.012, sD / 2 + 0.012, k); k ? fl.lineTo(q[0], q[1]) : fl.moveTo(q[0], q[1]); }
  for (let k = 0; k <= 40; k++) { const q = ring(sW / 2 - 0.001, sD / 2 - 0.001, 40 - k); k ? flh.lineTo(q[0], q[1]) : flh.moveTo(q[0], q[1]); }
  fl.holes.push(flh); const fg = new THREE.ExtrudeGeometry(fl, { depth: 0.0015, bevelEnabled: false }); fg.rotateX(-Math.PI / 2); g.add(mk(fg, steel, 0, topY, 0));
  g.add(cyl(0.022, 0.022, 0.003, plastic(0x55585c, { rough: 0.4 }), sCx, topY - bd + 0.002, sCz, 16));
  // low mixer tap behind the sink
  const tZ = sCz - sD / 2 - 0.035, tX = sCx + sW * 0.12, th = allow - 0.004;
  g.add(cyl(0.02, 0.023, 0.006, chrome, tX, topY + 0.003, tZ, 18));
  g.add(cyl(0.014, 0.016, th - 0.006, chrome, tX, topY + 0.006 + (th - 0.006) / 2, tZ, 16));
  g.add(tube([[tX, topY + th - 0.009, tZ + 0.008], [tX, topY + th - 0.007, tZ + 0.05], [tX, topY + th - 0.009, tZ + 0.1], [tX, topY + th - 0.02, tZ + 0.115]], 0.007, chrome, 12, 8));
  const lever = rbox(0.012, 0.006, 0.055, 0.004, chrome, tX + 0.02, topY + th - 0.006, tZ - 0.004, 0.001, 2); lever.rotation.y = -0.6; g.add(lever);
  // bamboo chopping board
  if (o.board !== false) { const bw = Math.min(0.45, W * 0.24), bx = sCx + sW / 2 + 0.07 + bw / 2; g.add(rbox(bw, 0.016, Math.min(0.26, D * 0.5), 0.012, wood('#d8b77e', { rough: 0.55 }), bx, topY, D / 2 - 0.03 - Math.min(0.26, D * 0.5) / 2, 0.002, 3)); }
  // portable double induction hob
  if (o.hob !== false) {
    const hW = Math.min(0.6, W * 0.33), hD = Math.min(0.36, D * 0.68), hX = W / 2 - Math.min(0.17, W * 0.09) - hW / 2, hZ = -D * 0.02, hh = allow - 0.003, body = plastic(0x9a9da2, { rough: 0.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.012, 0.012, 0.006, plastic(0x1c1c1e), hX + sx * (hW / 2 - 0.04), topY + 0.003, hZ + sz * (hD / 2 - 0.04), 10));
    g.add(rbox(hW - 0.01, hh - 0.011, hD - 0.01, 0.018, body, hX, topY + 0.006, hZ, 0.003, 3));
    g.add(rbox(hW, 0.005, hD, 0.02, plastic(0x0e0e10, { rough: 0.3 }), hX, topY + hh - 0.005, hZ, 0.001, 3));
    const gl = mk(new THREE.PlaneGeometry(hW - 0.012, hD - 0.012), blackGlass([[0.27, 0.45, 0.33], [0.73, 0.45, 0.33]]), hX, topY + hh + 0.0005, hZ); gl.rotation.x = -Math.PI / 2; gl.castShadow = false; g.add(gl);
  }
  return g;
}

// =====================================================================================================================
// kitchen_upper: closed cabinet left, open shelf block in the middle, flap door over an open niche right,
// LED strip under the cabinets.
function kitchen_upper(ctx) {
  const [W, D, H] = ctx.size, g = group('kitchen_upper'), o = ctx.opts;
  const door = lacquer(DOOR, { rough: 0.5 }), body = lacquer(CARC, { rough: 0.62 }), inner = lacquer(0xf6f4ee, { rough: 0.6 }), back = lacquer(0xe6e5e1, { rough: 0.8 });
  const white = ceramic(0xf8f7f3), ls = 0.008, CH = H - ls, t = 0.018, dT = 0.018, x0 = -W / 2;
  const wL = W * 0.356, wM = W * 0.293, wR = W - wL - wM, cD = D - dT - 0.002, cz = -D / 2 + cD / 2;
  // left closed cabinet
  g.add(boxB(wL - 0.001, CH, cD, body, x0 + wL / 2, ls, cz));
  g.add(rbox(wL - 0.004, CH - 0.004, dT, 0.0015, door, x0 + wL / 2, ls + 0.002, D / 2 - dT / 2, 0.001, 1));
  // middle open block
  const mx = x0 + wL + wM / 2, sy = [ls + CH * 0.3, ls + CH * 0.62];
  for (const s of [-1, 1]) g.add(boxB(t, CH, cD, inner, mx + s * (wM / 2 - t / 2), ls, cz));
  g.add(boxB(wM - 2 * t, t, cD, inner, mx, ls, cz)); g.add(boxB(wM - 2 * t, t, cD, inner, mx, H - t, cz));
  g.add(boxB(wM - 2 * t, CH - 2 * t, 0.006, back, mx, ls + t, -D / 2 + 0.003));
  for (const y of sy) g.add(boxB(wM - 2 * t, 0.016, cD - 0.012, inner, mx, y, cz + 0.002));
  // right: flap door above, open niche below
  const rx = x0 + wL + wM + wR / 2, nH = CH * 0.45;
  g.add(boxB(wR - 0.001, CH - nH, cD, body, rx, ls + nH, cz));
  g.add(rbox(wR - 0.004, CH - nH - 0.004, dT, 0.0015, door, rx, ls + nH + 0.002, D / 2 - dT / 2, 0.001, 1));
  g.add(boxB(wR * 0.9, 0.005, 0.012, aluM(), rx, ls + nH - 0.0035, D / 2 - 0.007));                          // grip lip of the flap
  for (const s of [-1, 1]) g.add(boxB(t, nH, cD, inner, rx + s * (wR / 2 - t / 2 - 0.0005), ls, cz));
  g.add(boxB(wR - 2 * t - 0.001, t, cD, inner, rx, ls, cz));
  g.add(boxB(wR - 2 * t - 0.001, nH - t, 0.006, back, rx, ls + t, -D / 2 + 0.003));
  // LED strip under the cabinets
  g.add(boxB(W * 0.86, ls - 0.003, 0.022, aluM(), 0, 0.003, D / 2 - 0.07));
  g.add(boxB(W * 0.86 - 0.004, 0.003, 0.016, glow(0xfff1d6, 1.6), 0, 0, D / 2 - 0.07));
  lampLight(g, 0, -0.08, D / 2 - 0.07, { power: 1.0, distance: 2.2 });
  if (o.contents === false) return g;

  // ---- things on the shelves ----
  const plates = (x, y, z, r, n) => { for (let i = 0; i < n; i++) g.add(lathe([[0, 0], [r * 0.6, 0], [r, 0.012], [r * 0.58, 0.004], [0, 0.004]], white, x, y + i * 0.0095, z, 14)); };
  const bowls = (x, y, z, r, n) => { for (let i = 0; i < n; i++) g.add(lathe([[0, 0], [r * 0.45, 0], [r * 0.85, 0.028], [r, 0.05], [r * 0.8, 0.026], [r * 0.4, 0.006], [0, 0.006]], white, x, y + i * 0.016, z, 12)); };
  const mug = (x, y, z, m, a = 0.6) => { g.add(lathe([[0, 0], [0.036, 0], [0.04, 0.09], [0.037, 0.09], [0.034, 0.006], [0, 0.006]], m, x, y, z, 12));
    const hd = mk(new THREE.TorusGeometry(0.024, 0.005, 5, 8, Math.PI), m, x + Math.cos(a) * 0.04, y + 0.047, z + Math.sin(a) * 0.04); hd.rotation.order = 'YZX'; hd.rotation.set(0, -a, -Math.PI / 2); g.add(hd); };
  const zs = cz + 0.01, r = rng(7), fy = ls + t;
  // bottom shelf: plates, mugs, a small jar
  plates(mx - wM * 0.2, fy, zs, Math.min(0.125, wM * 0.24), 6);
  mug(mx + wM * 0.12, fy, zs + 0.05, ceramic(0x2f5f8f)); mug(mx + wM * 0.3, fy, zs + 0.02, white, 1.2);
  g.add(cyl(0.035, 0.035, 0.07, ceramic(0xb8642e), mx + wM * 0.22, fy + 0.035, zs - 0.08, 14));
  // middle shelf: glasses and spice jars
  const gm = glass(0xdfeef2, 0.3), y1 = sy[0] + 0.016, y2 = sy[1] + 0.016;
  for (let i = 0; i < 3; i++) g.add(mk(new THREE.CylinderGeometry(0.031, 0.024, 0.11, 14, 1, true), gm, mx - wM * 0.36 + i * 0.062, y1 + 0.055, zs + (i % 2) * 0.05 - 0.02));
  const lids = [0xb3261e, 0x1c1c1e, 0x1c1c1e, 0x2e7d4f, 0xb3261e, 0x1c1c1e, 0xd9d2c0], fill = [0x8a3a22, 0x4a3b2a, 0xc9a14a, 0x55693b, 0xa8562a, 0x2f2a25, 0xd8d2c2];
  for (let i = 0; i < 7; i++) {
    const jx = mx - wM * 0.02 + i * 0.036, jz = zs + (i % 2 ? 0.045 : -0.02), jh = 0.085 + (i % 3) * 0.012;
    g.add(cyl(0.0165, 0.0165, jh, plastic(fill[i], { rough: 0.6 }), jx, y1 + jh / 2, jz, 8)); g.add(cyl(0.0175, 0.0175, 0.016, plastic(lids[i]), jx, y1 + jh + 0.008, jz, 8));
    g.add(mk(new THREE.CylinderGeometry(0.0168, 0.0168, jh * 0.45, 8, 1, true), plastic(0xf2efe6), jx, y1 + jh * 0.45, jz));
  }
  // top shelf: toast bag, a box, a bottle
  g.add(rbox(Math.min(0.24, wM * 0.45), 0.085, 0.11, 0.03, plastic(0x3f5f9c, { rough: 0.5 }), mx - wM * 0.2, y2, zs + 0.03, 0.012, 3));
  g.add(boxB(0.04, 0.17, 0.11, plastic(0xd8a8a0, { rough: 0.7 }), mx + wM * 0.22, y2, zs));
  g.add(cyl(0.021, 0.024, 0.15, plastic(0x7a5a2a, { rough: 0.3 }), mx + wM * 0.34, y2 + 0.075, zs + 0.02, 12)); g.add(cyl(0.011, 0.011, 0.04, plastic(0xc9a23a), mx + wM * 0.34, y2 + 0.17, zs + 0.02, 8));
  // right niche: bowls, plates, sugar pot, egg cup, a white board leaning at the side
  bowls(rx - wR * 0.3, fy, zs + 0.02, 0.075, 3); plates(rx - wR * 0.02, fy, zs + 0.03, 0.1, 5);
  g.add(lathe([[0, 0], [0.04, 0], [0.052, 0.035], [0.045, 0.075], [0, 0.075]], white, rx + wR * 0.2, fy, zs, 16)); g.add(lathe([[0, 0], [0.047, 0], [0.03, 0.012], [0.012, 0.016], [0.014, 0.03], [0, 0.032]], white, rx + wR * 0.2, fy + 0.075, zs, 16));
  mug(rx + wR * 0.32, fy, zs + 0.07, white, 0.3);
  g.add(boxB(0.012, nH * 0.72, cD * 0.62, lacquer(0xf3f1ea, { rough: 0.5 }), rx + wR / 2 - t - 0.012, fy, cz - 0.02));
  return g;
}

// =====================================================================================================================
// kitchen_rail (wall): two steel rails on the backsplash with hanging utensil cups, whisk and scissors
function kitchen_rail(ctx) {
  const [W, D, H] = ctx.size, g = group('kitchen_rail'), steel = steelM(), chrome = chromeM();
  const rr = 0.006, ry = H - 0.016, rz = -D / 2 + Math.min(0.035, D * 0.45), gapX = 0.015, L = (W - gapX) / 2;
  for (const s of [-1, 1]) {
    const cx = s * (gapX / 2 + L / 2);
    const rod = cyl(rr, rr, L - 0.012, steel, cx, ry, rz, 10); rod.rotation.z = Math.PI / 2; g.add(rod);
    for (const e of [-1, 1]) { const bx = cx + e * (L / 2 - 0.008); g.add(box(0.016, 0.032, 0.004, steel, bx, ry, -D / 2 + 0.002)); g.add(box(0.012, 0.012, rz + D / 2, steel, bx, ry, (rz - D / 2) / 2)); }
  }
  if (ctx.opts.items === false) return g;
  const hook = (x, len) => { g.add(tube([[x, ry - rr, rz - 0.004], [x, ry + rr + 0.003, rz - 0.002], [x, ry + rr + 0.002, rz + 0.008], [x, ry - 0.01, rz + 0.011], [x, ry - len, rz + 0.011]], 0.0022, chrome, 10, 5)); };
  // two steel utensil cups
  const cr = Math.max(0.02, Math.min(0.045, (D - (rz + D / 2) - 0.014) / 2 + 0.006)), ch = Math.min(0.11, H * 0.5), cy = Math.max(0, ry - 0.03 - ch), x1 = gapX / 2 + L * 0.52;
  for (const dx of [0, cr * 2 + 0.012]) {
    hook(x1 + dx, 0.03);
    g.add(mk(new THREE.CylinderGeometry(cr, cr, ch, 20, 1, true), steel, x1 + dx, cy + ch / 2, rz + 0.008 + cr - 0.006)); g.add(cyl(cr, cr, 0.003, steel, x1 + dx, cy + 0.0015, rz + 0.008 + cr - 0.006, 20));
  }
  const zc = rz + 0.008 + cr - 0.006;
  // scissors in the second cup, wooden spoon in the first
  g.add(mk(new THREE.TorusGeometry(0.014, 0.004, 5, 12), plastic(0x2f7fd0), x1 + cr * 2 + 0.004, cy + ch + 0.012, zc)); g.add(mk(new THREE.TorusGeometry(0.014, 0.004, 5, 12), plastic(0xe7c23a), x1 + cr * 2 + 0.028, cy + ch + 0.016, zc));
  const spoon = cyl(0.005, 0.005, ch * 0.8, wood('beech'), x1 - 0.012, cy + ch * 0.75, zc, 6); spoon.rotation.z = 0.2; g.add(spoon);
  // whisk on a hook
  const wx = x1 + cr * 4 + 0.06; hook(wx, 0.02);
  g.add(cyl(0.006, 0.005, 0.07, steel, wx, ry - 0.055, rz + 0.011, 8));
  const wt = ry - 0.09, wb = 0.003, wm = (wt + wb) / 2 - 0.01, wz = rz + 0.011, wr = Math.min(0.028, D * 0.28);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4, c = Math.cos(a) * wr, sn = Math.sin(a) * wr * 0.6; g.add(tube([[wx, wt, wz], [wx + c, wm, wz + sn], [wx, wb, wz], [wx - c, wm, wz - sn], [wx, wt, wz]], 0.0012, chrome, 16, 4)); }
  return g;
}

// =====================================================================================================================
// kitchen_end_panel: white wall stub at the end of the kitchen with a skirting board
function kitchen_end_panel(ctx) {
  const [W, D, H] = ctx.size, g = group('kitchen_end_panel');
  const wall = lacquer(0xf4f2ec, { rough: 0.9 }), skirt = lacquer(0xf8f7f3, { rough: 0.45 }), ins = Math.min(0.008, W * 0.05), sh = Math.min(0.07, H * 0.05);
  g.add(boxB(W - 2 * ins, H, D - ins, wall, 0, 0, -ins / 2));
  g.add(rbox(W, sh, D - 0.0005, 0.002, skirt, 0, 0, 0.00025, 0.0015, 1));
  return g;
}

// =====================================================================================================================
// rack: galvanised steel shelf rack, white top board with a black mini oven and a tea towel, two green shopping bags,
// clear drawers with bottles
function shoppingBag(w, h, d, seed) {
  const tex = memo('bag' + seed, () => new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide, map: canvasTex(256, 256, (g, x, y) => {
    g.fillStyle = '#a9d6b4'; g.fillRect(0, 0, x, y); const r = rng(seed);
    for (let i = 0; i < 16; i++) { const cx = r() * x, cy = r() * y, a = r() * 3; g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = '#3f6f35'; g.beginPath(); g.ellipse(0, 0, 13, 19, 0, 0, 7); g.fill(); g.fillStyle = '#e3e79a'; g.beginPath(); g.ellipse(0, 1, 9, 14, 0, 0, 7); g.fill(); g.fillStyle = '#8a5a2b'; g.beginPath(); g.arc(0, 5, 5, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = '#1d7a3c'; g.fillRect(x * 0.2, y * 0.2, x * 0.6, y * 0.62); g.fillStyle = '#f2f2f2'; g.fillRect(x * 0.4, y * 0.3, x * 0.2, y * 0.1); g.fillStyle = '#d8232a'; g.fillRect(x * 0.38, y * 0.62, x * 0.24, y * 0.09);
  }) }));
  const gg = group(), geo = new THREE.BoxGeometry(w, h, d, 1, 1, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * 0.86, p.getY(i), p.getZ(i) * 0.8);
  geo.computeVertexNormals(); const side = plastic(0x1d7a3c, { rough: 0.75 });
  gg.add(mk(geo, [tex, tex, plastic(0x14301c, { rough: 0.9 }), side, tex, tex], 0, h / 2, 0));
  for (const s of [-1, 1]) gg.add(tube([[-w * 0.22, h * 0.97, s * d * 0.48], [-w * 0.16, h * 1.16, s * d * 0.3], [w * 0.16, h * 1.16, s * d * 0.3], [w * 0.22, h * 0.97, s * d * 0.48]], 0.006, side, 12, 5));
  return gg;
}
function rack(ctx) {
  const [W, D, H] = ctx.size, g = group('rack'), o = ctx.opts;
  const galv = memo('galv', () => new THREE.MeshStandardMaterial({ color: 0xb4b8bb, roughness: 0.5, metalness: 0.45 })), white = lacquer(0xf7f6f2, { rough: 0.5 }), blk = plastic(0x151517, { rough: 0.45 }), chrome = chromeM();
  const withOven = o.oven !== false, ovenH = withOven ? Math.min(0.27, H * 0.26) : 0, topT = 0.018, topY = H - ovenH - topT, midY = topY * 0.52, lowY = Math.min(0.1, topY * 0.14);
  const pw = 0.024, pt = 0.003, px = W / 2, pz = D / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                                     // angle-profile posts
    g.add(boxB(pw, topY, pt, galv, sx * (px - pw / 2), 0, sz * (pz - pt / 2)));
    g.add(boxB(pt, topY, pw, galv, sx * (px - pt / 2), 0, sz * (pz - pw / 2)));
    g.add(boxB(pw + 0.002, 0.004, pw + 0.002, plastic(0x222224), sx * (px - pw / 2 - 0.001) , 0, sz * (pz - pw / 2 - 0.001)));
  }
  g.add(rbox(W, topT, D, 0.003, white, 0, topY, 0, 0.0015, 1));                                // white top board
  const wireShelf = (y) => {
    for (const s of [-1, 1]) { g.add(boxB(W - 2 * pt, 0.022, pt, galv, 0, y - 0.016, s * (pz - pt * 1.5 - 0.0005))); g.add(boxB(pt, 0.022, D - 2 * pt, galv, s * (px - pt * 1.5 - 0.0005), y - 0.016, 0)); }
    const nw = Math.max(6, Math.round(W / 0.04));
    for (let i = 0; i < nw; i++) g.add(boxB(0.003, 0.003, D - 0.014, galv, -W / 2 + 0.02 + (W - 0.04) * i / (nw - 1), y, 0));
    for (const zz of [-D * 0.3, 0, D * 0.3]) g.add(boxB(W - 0.014, 0.003, 0.003, galv, 0, y - 0.003, zz));
  };
  wireShelf(midY); wireShelf(lowY);
  for (const s of [-1, 1]) g.add(boxB(pt, 0.03, D - 2 * pw, galv, s * (px - pt / 2), topY - 0.034, 0));   // side stretchers under the board
  if (withOven) {
    const oW = W * 0.86, oD = D - 0.04, oY = topY + topT, fz = D / 2 - 0.028, oz = fz - oD / 2 - 0.004, fh = 0.016, bodyH = ovenH - fh;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(boxB(0.04, fh, 0.03, blk, sx * (oW / 2 - 0.05), oY, oz + sz * (oD / 2 - 0.04)));
    g.add(rbox(oW, bodyH, oD, 0.01, blk, 0, oY + fh, oz, 0.003, 3));
    const dw = oW * 0.68, dx = -oW / 2 + 0.012 + dw / 2, dh = bodyH - 0.03;
    g.add(boxB(dw, dh, 0.006, plastic(0x0b0b0d, { rough: 0.3 }), dx, oY + fh + 0.015, fz - 0.002));                                       // door frame
    const win = mk(new THREE.PlaneGeometry(dw - 0.05, dh - 0.07), memo('ovenwin', () => new THREE.MeshPhysicalMaterial({ color: 0x1a1d22, roughness: 0.08, ior: 1.7 })), dx, oY + fh + 0.015 + (dh - 0.07) / 2 + 0.018, fz + 0.0016); g.add(win);
    const hy = oY + fh + bodyH - 0.035;
    const bar = cyl(0.006, 0.006, dw - 0.03, chrome, dx, hy, fz + 0.016, 8); bar.rotation.z = Math.PI / 2; g.add(bar);
    for (const s of [-1, 1]) g.add(box(0.01, 0.01, 0.016, chrome, dx + s * (dw / 2 - 0.03), hy, fz + 0.008));
    const kx = oW / 2 - (oW - dw - 0.012) / 2 - 0.004;
    for (let i = 0; i < 3; i++) {
      const ky = oY + fh + bodyH * (0.2 + i * 0.3);
      const k = cyl(0.018, 0.02, 0.016, plastic(0x26262a, { rough: 0.4 }), kx, ky, fz + 0.009, 16); k.rotation.x = Math.PI / 2; g.add(k);
      const cap = cyl(0.011, 0.011, 0.002, chrome, kx, ky, fz + 0.018, 12); cap.rotation.x = Math.PI / 2; g.add(cap);
    }
    g.add(box(oW * 0.4, 0.001, oD * 0.25, plastic(0x050506, { rough: 0.9 }), 0, H + 0.0002, oz - oD * 0.15));                             // vent slots on the top
    if (o.towel !== false) {                                                                                                              // blue tea towel over the handle
      const tw = dw * 0.62, blue = fabric(0x2a55b8, { weave: 'knit', scale: 8 });
      g.add(box(tw, bodyH * 0.72, 0.004, blue, dx + 0.01, hy - bodyH * 0.36 + 0.008, fz + 0.0235));
      g.add(box(tw, 0.018, 0.02, blue, dx + 0.01, hy + 0.004, fz + 0.016));
      g.add(box(tw + 0.001, bodyH * 0.16, 0.001, memo('towelband', () => new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(128, 32, (c, w, h) => { c.fillStyle = '#f4f1e6'; c.fillRect(0, 0, w, h); c.fillStyle = '#e0b12c'; for (let i = 0; i < 8; i++) { c.save(); c.translate(8 + i * 16, 16); c.rotate(Math.PI / 4); c.fillRect(-6, -6, 12, 12); c.restore(); } c.fillStyle = '#f4f1e6'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(8 + i * 16, 16, 3, 0, 7); c.fill(); } }) })), dx + 0.01, hy - bodyH * 0.46, fz + 0.026));
    }
  }
  if (o.contents === false) return g;
  // mid tier: two shopping bags, cans in one of them
  const bw = W * 0.38, bh = Math.min(0.3, (topY - midY) * 0.72), bdp = Math.min(0.22, D * 0.62);
  const b1 = shoppingBag(bw, bh, bdp, 3); b1.position.set(-W * 0.22, midY + 0.004, 0); g.add(b1);
  const b2 = shoppingBag(bw, bh * 0.94, bdp, 9); b2.position.set(W * 0.22, midY + 0.004, 0.01); b2.rotation.y = 0.12; g.add(b2);
  const can = memo('can', () => new THREE.MeshStandardMaterial({ color: 0xd6d9dc, roughness: 0.35, metalness: 0.5 }));
  for (let i = 0; i < 3; i++) { const c = cyl(0.033, 0.033, 0.11, can, -W * 0.22 + (i - 1) * 0.062, midY + bh + 0.012, (i % 2) * 0.03 - 0.02, 12); c.rotation.z = 0.5 + i * 0.5; c.rotation.x = 0.4; g.add(c); }
  // low tier: two stacked clear drawers with bottles
  const clear = glass(0xe6eef0, 0.28), cw = W * 0.74, cd = D * 0.8, chh = Math.min(0.12, (midY - lowY - 0.05) / 2);
  for (let k = 0; k < 2; k++) {
    const y = lowY + 0.004 + k * (chh + 0.004);
    g.add(boxB(cw, 0.003, cd, clear, 0, y, 0));
    for (const s of [-1, 1]) { g.add(boxB(cw, chh, 0.003, clear, 0, y, s * cd / 2)); g.add(boxB(0.003, chh, cd - 0.004, clear, s * cw / 2, y, 0)); }
    for (let i = 0; i < 3; i++) {
      const col = [0x4a2a1c, 0x2e4a2a, 0x8a3b24, 0x1f3d2a][(i + k) % 4];
      const bt = cyl(0.028, 0.028, cw * 0.55, plastic(col, { rough: 0.2 }), (i - 1) * 0.012, y + 0.034, (i - 1) * cd * 0.3, 10); bt.rotation.z = Math.PI / 2; g.add(bt);
      const nk = cyl(0.011, 0.02, cw * 0.2, plastic(col, { rough: 0.2 }), cw * 0.37 + (i - 1) * 0.012, y + 0.034, (i - 1) * cd * 0.3, 8); nk.rotation.z = -Math.PI / 2; g.add(nk);
    }
  }
  return g;
}

// =====================================================================================================================
// bin: cream pedal bin with a domed lid and the liner bag showing under it
function bin(ctx) {
  const [W, D, H] = ctx.size, g = group('bin'), o = ctx.opts;
  const R = Math.min(W, D) / 2, bodyR = R - 0.017, lidR = R - 0.009, lidH = Math.min(0.05, H * 0.12), base = 0.012;
  const body = lacquer(o.color ?? 0xf1eee2, { rough: 0.42 }), lidM = lacquer(o.lid ?? 0xefe7cf, { rough: 0.38 }), black = plastic(0x1a1a1c, { rough: 0.5 });
  const zc = -(D / 2 - R);                                                                    // pedal uses the depth in front
  g.add(cyl(bodyR + 0.002, bodyR + 0.002, base, black, 0, base / 2, zc, 36));
  g.add(cyl(bodyR, bodyR - 0.004, H - lidH - base, body, 0, base + (H - lidH - base) / 2, zc, 40));
  if (o.bag !== false) {                                                                      // ruffled liner bag under the lid
    const bagM = dbl('binbag', plastic(0x8f9684, { rough: 0.5 })), bh = Math.min(0.07, H * 0.16), geo = new THREE.CylinderGeometry(1, 1, bh, 48, 4, true), p = geo.attributes.position, r = rng(4);
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), t = 0.5 - p.getY(i) / bh, rad = bodyR + 0.003 + (R - bodyR - 0.003) * Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.cos(a * 8 + Math.sin(a * 4) * 1.6)); p.setXYZ(i, Math.cos(a) * rad, p.getY(i) + Math.sin(a * 7) * 0.004 * t, Math.sin(a) * rad); }
    geo.computeVertexNormals(); g.add(mk(geo, bagM, 0, H - lidH - bh / 2 + 0.004, zc));
  }
  g.add(cyl(lidR, lidR, lidH * 0.5, lidM, 0, H - lidH + lidH * 0.25, zc, 40));
  const dome = mk(new THREE.SphereGeometry(1, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidM, 0, H - lidH * 0.5, zc); dome.scale.set(lidR, lidH * 0.5, lidR); g.add(dome);
  g.add(boxB(0.05, 0.035, 0.012, black, 0, H - lidH - 0.03, zc - bodyR - 0.002));                 // hinge
  const pz = zc + bodyR - 0.004, pd = D / 2 - pz;                                               // pedal
  g.add(boxB(0.07, 0.022, pd * 0.5, black, 0, 0.002, pz + pd * 0.25));
  const ped = boxB(0.075, 0.006, pd * 0.62, black, 0, 0.022, pz + pd * 0.66); g.add(ped);
  g.add(boxB(0.075, 0.03, 0.006, black, 0, 0, D / 2 - 0.003));
  return g;
}

export const builders = { kitchen_base, kitchen_upper, kitchen_rail, kitchen_end_panel, rack, bin };

export const catalog = [
  { key: 'kitchen_rail', label: 'Utensil rail with cups', category: 'wall', mount: 'wall', size: [1.35, 0.11, 0.24], opts: { items: true }, choices: { items: [true, false] }, price: 25, ref: 'IKEA KUNGSFORS / FINTORP-like steel rail with containers', note: 'hangs on the backsplash between worktop and wall cabinets (top at about 1.26 m)' },
  { key: 'rack', label: 'Steel rack with mini oven', category: 'storage', size: [0.58, 0.36, 1.05], opts: { oven: true, towel: true, contents: true }, choices: { oven: [true, false], contents: [true, false] }, price: 90, ref: 'galvanised shelf rack + 20 l mini oven' },
  { key: 'bin', label: 'Pedal bin 12 l', category: 'storage', size: [0.27, 0.32, 0.42], opts: { bag: true }, choices: { color: ['#f1eee2', '#2b2b2d', '#b9bdc2'], bag: [true, false] }, price: 25, ref: 'round pedal bin 12 l' },
];
