// Dining / media corner of the flat: table, shell chair, TV, step tiers, paper floor lamp, black drawer chest, Senseo,
// soundbar, subwoofer, toaster, welcome mat, oak slat panel.
// Contract: origin = footprint centre at the bottom, +x width, +z FRONT, +y up, bounding box = ctx.size [w, d, h].
import * as THREE from 'three';
import { box, boxB, cyl, sphere, group, canvasTex, rng, tube, fit, wood, fabric, metal, lacquer, plastic, glow, lampLight } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// local helpers
const _memo = new Map();
const memo = (k, make) => { if (!_memo.has(k)) _memo.set(k, make()); return _memo.get(k); };
function mk(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.position.set(x, y, z); return o; }

// rounded box (rounded rectangle in x/z, extruded along y), bottom at y0; cheap version of common.roundBox (cs curve segments)
function rbox(w, h, d, r, m, x = 0, y0 = 0, z = 0, bevel = 0.002, cs = 3) {
  const s = new THREE.Shape(), hw = w / 2 - bevel, hd = d / 2 - bevel; r = Math.max(0.0005, Math.min(r, hw, hd));
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(h - 2 * bevel, 0.0005), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: cs });
  geo.rotateX(-Math.PI / 2); geo.translate(0, bevel, 0);
  return mk(geo, m, x, y0, z);
}
// bar along x with a rounded (z, y) profile: width w (x), height h (y), depth d (z), bottom at y0
function rbar(w, h, d, r, m, x = 0, y0 = 0, z = 0, bevel = 0.002, cs = 4) {
  const o = rbox(h, w, d, r, m, 0, 0, 0, bevel, cs);
  o.rotation.z = -Math.PI / 2; o.position.set(x - w / 2, y0 + h / 2, z); return o;
}
// skewed prism: section sw (tangential) x st (radial) around the centre line from (bx, y0, bz) to (ax, y1, az); horizontal cuts
function skewLeg(ax, az, y1, bx, bz, y0, sw, st, m, tx = 1, tz = 0) {
  const geo = new THREE.BoxGeometry(1, 1, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const lx = p.getX(i) * sw, lz = p.getZ(i) * st, t = p.getY(i) + 0.5;
    p.setXYZ(i, bx + (ax - bx) * t + lx * tx - lz * tz, y0 + (y1 - y0) * t, bz + (az - bz) * t + lx * tz + lz * tx);
  }
  geo.computeVertexNormals(); return mk(geo, m);
}
// loft: stack of horizontal superellipse sections [y, zc, rx, rz, n] -> closed skin with flat caps (n = 2 ellipse, 4+ squarish)
function loft(st, m, seg = 28) {
  const pos = [], idx = [], uv = [], W = seg + 1, pt = (s, a) => { const c = Math.cos(a), sn = Math.sin(a), e = 2 / (s[4] ?? 2); return [Math.sign(c) * Math.abs(c) ** e * s[2], s[0], s[1] + Math.sign(sn) * Math.abs(sn) ** e * s[3]]; };
  st.forEach((s, k) => { for (let i = 0; i <= seg; i++) { pos.push(...pt(s, i / seg * Math.PI * 2)); uv.push(i / seg, k / (st.length - 1)); } });
  for (let k = 0; k < st.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * W + i, b = a + 1, c = a + W, e = c + 1; idx.push(a, c, b, b, c, e); }
  for (const [s, top] of [[st[0], false], [st[st.length - 1], true]]) {
    const c0 = pos.length / 3; pos.push(0, s[0], s[1]); uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) { pos.push(...pt(s, i / seg * Math.PI * 2)); uv.push(0.5, 0.5); }
    for (let i = 0; i < seg; i++) top ? idx.push(c0, c0 + 2 + i, c0 + 1 + i) : idx.push(c0, c0 + 1 + i, c0 + 2 + i);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals(); return mk(geo, m);
}
// thick curved sheet from a mid-surface f(u, v) -> [x, y, z], u, v in 0..1
function shellGeo(f, nu, nv, t) {
  const top = [], bot = [], e = 1e-3, V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv, p = V(f(u, v));
    const pu = V(f(Math.min(u + e, 1), v)).sub(V(f(Math.max(u - e, 0), v))), pv = V(f(u, Math.min(v + e, 1))).sub(V(f(u, Math.max(v - e, 0))));
    const n = new THREE.Vector3().crossVectors(pv, pu).normalize();
    top.push(p.clone().addScaledVector(n, t / 2)); bot.push(p.clone().addScaledVector(n, -t / 2));
  }
  const pos = [], idx = [], add = (q) => { pos.push(q.x, q.y, q.z); return pos.length / 3 - 1; }, W = nv + 1;
  const ti = top.map(add), bi = bot.map(add);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; idx.push(ti[a], ti[c], ti[b], ti[b], ti[c], ti[d], bi[a], bi[b], bi[c], bi[b], bi[d], bi[c]); }
  const rim = (ks, flip) => { for (let k = 0; k < ks.length - 1; k++) { const a = ti[ks[k]], b = bi[ks[k]], c = ti[ks[k + 1]], d = bi[ks[k + 1]]; flip ? idx.push(a, c, b, c, d, b) : idx.push(a, b, c, c, b, d); } };
  const e0 = [], e1 = [], f0 = [], f1 = [];
  for (let i = 0; i <= nu; i++) { e0.push(i * W); e1.push(i * W + nv); }
  for (let j = 0; j <= nv; j++) { f0.push(j); f1.push(nu * W + j); }
  rim(e0, false); rim(e1, true); rim(f0, true); rim(f1, false);
  for (let k = 0; k < idx.length; k += 3) { const q = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = q; }   // outward winding
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}
const WHITE = 0xfbfaf6;

// ---------------------------------------------------------------------------------------------------------------------
// table: white melamine top on a white steel frame, square legs flush with the corners (IKEA MELLTORP-like)
function table(ctx) {
  const [w, d, h] = ctx.size, g = group('table');
  const top = lacquer(WHITE, { rough: 0.42 }), steel = lacquer(0xf5f4f0, { rough: 0.5 }), foot = plastic(0xcfcdc6);
  const tt = Math.min(0.02, h * 0.06), leg = Math.min(0.04, w * 0.14, d * 0.14), ins = 0.004, ah = Math.min(0.04, h * 0.1), at = 0.02;
  const ly = h - tt, lx = w / 2 - ins - leg / 2, lz = d / 2 - ins - leg / 2;
  g.add(rbox(w, tt, d, 0.005, top, 0, ly, 0, 0.0015));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(rbox(leg, ly - 0.004, leg, 0.004, steel, sx * lx, 0.004, sz * lz, 0.0012, 2));
    g.add(boxB(leg - 0.006, 0.004, leg - 0.006, foot, sx * lx, 0, sz * lz));
  }
  for (const s of [-1, 1]) {                                   // frame rails under the top, 1 mm behind the leg faces
    g.add(box(at, ah, d - 2 * ins - 2 * leg, steel, s * (w / 2 - ins - at / 2 - 0.001), ly - ah / 2, 0));
    g.add(box(w - 2 * ins - 2 * leg, ah, at, steel, 0, ly - ah / 2, s * (d / 2 - ins - at / 2 - 0.001)));
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// chair: white moulded tulip shell, cream leatherette pad, four splayed flat beech legs
function chair(ctx) {
  const g = group('chair');
  const white = plastic(0xfaf9f5, { rough: 0.4 }), cream = plastic(ctx.opts.pad ?? 0xf1e8d0, { rough: 0.62 }), beech = wood('beech', { vertical: true }), dark = metal('black');
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const prof = new THREE.CatmullRomCurve3([[0.238, 0.447, 0], [0.205, 0.443, 0], [0.10, 0.427, 0], [-0.02, 0.419, 0], [-0.11, 0.428, 0], [-0.168, 0.468, 0],
    [-0.198, 0.55, 0], [-0.217, 0.65, 0], [-0.229, 0.74, 0], [-0.236, 0.80, 0], [-0.238, 0.821, 0]].map(V));
  // per station: half width, side lift, forward wrap of the rim
  const wid = new THREE.CatmullRomCurve3([[0.165, 0.0, 0], [0.218, 0.012, 0], [0.236, 0.028, 0], [0.237, 0.042, 0], [0.234, 0.062, 0.006], [0.23, 0.082, 0.03],
    [0.224, 0.058, 0.06], [0.213, 0.03, 0.07], [0.2, 0.012, 0.06], [0.176, 0.0, 0.04], [0.125, -0.004, 0.02]].map(V));
  const f = (u, v) => { const p = prof.getPoint(u), q = wid.getPoint(u), vv = v * 2 - 1, a = Math.abs(vv); return [vv * q.x, p.y + q.y * a ** 2.4, p.x + q.z * a * a]; };
  g.add(mk(shellGeo(f, 34, 16, 0.008), white));
  // seat pad: rounded, slightly domed
  const pad = rbox(0.37, 0.03, 0.365, 0.12, cream, 0, 0.437, 0.022, 0.012, 6); g.add(pad);
  g.add(rbox(0.376, 0.004, 0.371, 0.122, plastic(0xd9cfb4, { rough: 0.7 }), 0, 0.434, 0.022, 0.001, 6));   // welt seam under the pad
  // steel bracket under the shell and the legs
  g.add(cyl(0.085, 0.07, 0.012, dark, 0, 0.405, 0, 20));
  const k = Math.SQRT1_2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(skewLeg(sx * 0.04, sz * 0.04, 0.402, sx * 0.203, sz * 0.203, 0, 0.05, 0.027, beech, -sz * k, sx * k));
  }
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// tv: flat panel, thin bezel, glossy screen, two slim inverted-V feet
function tv(ctx) {
  const [w, d, h] = ctx.size, g = group('tv');
  const body = plastic(0x151517, { rough: 0.55 }), bez = plastic(0x0e0e10, { rough: 0.35 });
  const screen = memo('tvscreen', () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, ior: 1.9, reflectivity: 1, map: canvasTex(256, 144, (c, cw, ch) => {
    const gr = c.createLinearGradient(0, 0, cw, ch); gr.addColorStop(0, '#0b0d12'); gr.addColorStop(0.5, '#040507'); gr.addColorStop(1, '#090b10'); c.fillStyle = gr; c.fillRect(0, 0, cw, ch);
    const r2 = c.createLinearGradient(0, 0, cw * 0.6, ch); r2.addColorStop(0, 'rgba(130,150,180,0)'); r2.addColorStop(0.5, 'rgba(130,150,180,0.07)'); r2.addColorStop(1, 'rgba(130,150,180,0)');
    c.fillStyle = r2; c.beginPath(); c.moveTo(cw * 0.08, 0); c.lineTo(cw * 0.5, 0); c.lineTo(cw * 0.22, ch); c.lineTo(0, ch); c.lineTo(0, ch * 0.4); c.fill();
  }) }));
  const clear = Math.min(0.05, h * 0.075), ph = h - clear, th = Math.min(0.026, d * 0.3), b = 0.007, bb = 0.014;
  g.add(rbar(w, ph, th, 0.004, bez, 0, clear, 0, 0.0015, 2));
  const sc = mk(new THREE.PlaneGeometry(w - 2 * b, ph - b - bb), screen, 0, clear + bb + (ph - b - bb) / 2, th / 2 + 0.0006); sc.castShadow = false; g.add(sc);
  const rd = Math.min(0.032, d / 2 - th / 2 - 0.004);                       // rear electronics housing
  g.add(rbar(w * 0.72, ph * 0.56, rd + 0.004, 0.012, body, 0, clear + ph * 0.07, -th / 2 - rd / 2 + 0.002, 0.003, 3));
  for (let i = 0; i < 6; i++) g.add(box(w * 0.3, 0.003, 0.001, bez, 0, clear + ph * (0.5 + i * 0.015), -th / 2 - rd - 0.0003));   // vent slots
  g.add(box(Math.min(0.045, w * 0.04), 0.004, 0.0008, metal('alu'), 0, clear + bb / 2, th / 2 + 0.0006));    // logo
  g.add(box(0.004, 0.003, 0.0008, glow(0xff3020, 0.6), w * 0.42, clear + bb / 2, th / 2 + 0.0006));           // standby LED
  const fx = w * 0.345, fs = 0.011;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(skewLeg(sx * fx, sz * 0.004, clear + 0.012, sx * fx, sz * (d / 2 - fs / 2), 0, 0.014, fs, body));
  for (const sx of [-1, 1]) g.add(box(0.03, 0.012, th * 0.8, body, sx * fx, clear + 0.004, -0.002));
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// step tiers under the window: grey painted platform, tread with a small nosing, white base strip at the floor
function stepTier(ctx, name) {
  const [w, d, h] = ctx.size, g = group(name);
  const col = ctx.opts.color ?? '#787c83';
  const tread = wood(col, { rough: 0.6 }), riser = lacquer(new THREE.Color(col).multiplyScalar(0.93).getHex(), { rough: 0.7 }), white = lacquer(0xf6f5f1, { rough: 0.5 });
  const tb = Math.min(0.022, h * 0.25), no = Math.min(0.01, d * 0.1), ins = 0.006;
  g.add(boxB(w - 2 * ins, h - tb, d - no, riser, 0, 0, -no / 2));
  g.add(rbox(w, tb, d, 0.003, tread, 0, h - tb, 0, 0.0015, 2));
  if (ctx.opts.base !== false) {
    const bh = Math.min(0.045, (h - tb) * 0.36);
    g.add(boxB(w, bh, no, white, 0, 0, d / 2 - no / 2));
    for (const s of [-1, 1]) g.add(boxB(ins, bh, d - no, white, s * (w / 2 - ins / 2), 0, -no / 2));
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// lamp: white rice-paper cylinder floor lamp with two silver bands and a warm glow; Santa hat in December
function lamp(ctx) {
  const [w, d, h] = ctx.size, g = group('lamp');
  const santa = ctx.opts.santa !== false;
  const R = Math.min(w, d) / 2, Rc = R - (santa ? 0.01 : 0.003), zc = -(d - 2 * R) / 2, top = h - (santa ? 0.066 : 0);
  const tex = memo('ricepaper', () => canvasTex(256, 512, (c, cw, ch) => {
    c.fillStyle = '#fffdf7'; c.fillRect(0, 0, cw, ch); const r = rng(31);
    for (let i = 0; i < 900; i++) { const y = r() * ch; c.strokeStyle = r() > 0.5 ? `rgba(190,165,125,${0.03 + r() * 0.07})` : `rgba(255,255,252,${0.2 + r() * 0.3})`; c.lineWidth = 0.4 + r() * 1.3; c.beginPath(); c.moveTo(0, y); c.lineTo(cw, y + (r() - 0.5) * 3); c.stroke(); }
  }, [2, 1]));
  const shade = memo('lampshade', () => { const m = glow(0xfff0da, 0.45).clone(); m.map = tex; m.emissiveMap = tex; m.side = THREE.DoubleSide; return m; });
  const silver = memo('lampsilver', () => new THREE.MeshStandardMaterial({ color: 0xc4c7cb, roughness: 0.35, metalness: 0.55 })), baseH = Math.min(0.03, h * 0.03);
  g.add(cyl(Rc + 0.003, Rc + 0.003, baseH, silver, 0, baseH / 2, zc, 40));
  g.add(mk(new THREE.CylinderGeometry(Rc, Rc, top - baseH, 48, 1, true), shade, 0, baseH + (top - baseH) / 2, zc));
  for (const fy of [0.31, 0.64]) g.add(mk(new THREE.CylinderGeometry(Rc + 0.003, Rc + 0.003, 0.014, 40, 1, true), silver, 0, baseH + (top - baseH) * fy, zc));
  const capTop = mk(new THREE.CircleGeometry(Rc, 40), shade, 0, top - 0.001, zc); capTop.rotation.x = -Math.PI / 2; g.add(capTop);
  lampLight(g, 0, h * 0.55, zc, { power: 1.6 });
  if (santa) {                                                   // Santa hat laid over the top: cap, drooping side with fur trim, pompom, tiny tree
    const dbl = (key, m) => memo(key, () => { const c = m.clone(); c.side = THREE.DoubleSide; return c; });
    const red = fabric(0xc21d1d, { weave: 'velvet', scale: 3 }), redD = dbl('santaR', red), fur = fabric(0xf8f6f0, { weave: 'boucle', scale: 3 });
    g.add(mk(new THREE.LatheGeometry([[0, 0.024], [R * 0.45, 0.022], [R * 0.8, 0.014], [R - 0.008, 0.003], [R - 0.004, -0.008], [R, -0.03]].map(q => new THREE.Vector2(q[0], q[1])), 32), redD, 0, top, zc));
    const a0 = -2.0, a1 = 0.45, len = (t) => 0.03 + 0.085 * Math.sin(Math.PI * t) ** 0.8, n = 18, pos = [], uv = [], idx = [], trim = [];
    for (let i = 0; i <= n; i++) {                               // the hat's side hangs down at the front left; angle from +z towards +x
      const t = i / n, a = a0 + (a1 - a0) * t, sx = Math.sin(a), cz = Math.cos(a), r = R - 0.004;
      pos.push(sx * r, top - 0.02, zc + cz * r, sx * r, top - len(t), zc + cz * r); uv.push(t * 2, 1, t * 2, 0); if (i < n) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
      trim.push([sx * (R - 0.009), top - len(t) - 0.005, zc + cz * (R - 0.009)]);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(idx); fg.computeVertexNormals(); g.add(mk(fg, redD));
    g.add(tube(trim, 0.009, fur, 28, 7));                                                                                            // fur trim along the lower edge
    g.add(sphere(0.014, fur, R * 0.5, top + 0.026, zc + R * 0.3, 8));                                                                // pompom
    const green = plastic(0x2f6a3a, { rough: 0.9 });
    g.add(cyl(0.003, 0.003, 0.012, plastic(0x5a4028), -0.012, top + 0.026, zc - 0.018, 6));
    for (let i = 0; i < 3; i++) g.add(mk(new THREE.ConeGeometry(0.021 - i * 0.005, 0.022, 9), green, -0.012, top + 0.035 + i * 0.01, zc - 0.018));
  }
  if (d - 2 * R > 0.03) {                                        // foot switch on the cable, in front of the lamp
    const whiteP = plastic(0xf4f2ee), sr = Math.min(0.02, (d - 2 * R) / 2 - 0.003), sz = d / 2 - sr - 0.001;
    g.add(cyl(sr, sr, 0.012, whiteP, 0, 0.006, sz, 18)); g.add(cyl(sr * 0.45, sr * 0.45, 0.003, plastic(0xdddad2), 0, 0.0135, sz, 12));
    g.add(tube([[-0.02, 0.004, zc + Rc * 0.9], [-0.03, 0.003, zc + R + 0.004], [-0.012, 0.003, sz - sr * 0.4], [-sr + 0.003, 0.005, sz]], 0.0022, whiteP, 12, 5));
    g.add(tube([[sr - 0.003, 0.005, sz], [R * 0.5, 0.003, sz - sr * 0.6], [R * 0.72, 0.003, zc + R * 0.95], [R * 0.8, 0.003, zc + R * 0.45]], 0.0022, whiteP, 12, 5));
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// black-brown 2-drawer chest without handles (grip gap above each front), recessed plinth
function black_drawer(ctx) {
  const [w, d, h] = ctx.size, g = group('black_drawer');
  const body = wood(ctx.opts.color ?? '#342f2b', { rough: 0.55 }), slit = plastic(0x050505, { rough: 0.9 });
  const n = ctx.opts.drawers ?? 2, pl = Math.min(0.035, h * 0.08), tt = 0.016, st = 0.016, ft = 0.018, gap = 0.004, grip = 0.012;
  g.add(boxB(w - 0.03, pl, d - 0.05, slit, 0, 0, -0.005));                                 // recessed plinth
  g.add(rbox(w, tt, d, 0.002, body, 0, h - tt, 0, 0.001, 1));                              // top
  const ch = h - tt - pl;
  for (const s of [-1, 1]) g.add(boxB(st, ch, d - 0.001, body, s * (w / 2 - st / 2), pl, -0.0005));
  g.add(boxB(w - 2 * st, ch, 0.008, body, 0, pl, -d / 2 + 0.006));                         // back
  g.add(boxB(w - 2 * st, 0.016, d - ft - 0.012, body, 0, pl, -ft / 2 + 0.004));            // bottom
  g.add(boxB(w - 2 * st - 0.002, ch - 0.02, 0.002, slit, 0, pl + 0.016, d / 2 - ft - 0.004));   // dark cavity behind the gaps
  const fh = (ch - grip - (n - 1) * (gap + grip * 0.5) - gap) / n;
  for (let i = 0; i < n; i++) {
    const y0 = pl + gap + i * (fh + gap + grip * 0.5);
    g.add(rbox(w - 2 * st - 0.004, fh, ft, 0.0015, body, 0, y0, d / 2 - ft / 2 - 0.001, 0.001, 1));
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// Philips Senseo: round base with a ridged chrome drip tray, column at the back, rounded head overhanging the cup
function senseo(ctx) {
  const g = group('senseo');
  const black = plastic(ctx.opts.color ?? 0x17181c, { rough: 0.2 }), grey = plastic(0x3a3d43, { rough: 0.35 }), chrome = metal('chrome');
  const tray = memo('senseotray', () => new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.9, map: canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#b9bdc2'; c.fillRect(0, 0, w, h);
    for (let r = 10; r < 128; r += 10) { c.strokeStyle = '#2d2f33'; c.lineWidth = 3.5; c.beginPath(); c.arc(128, 128, r, 0, 7); c.stroke(); c.strokeStyle = '#eef0f2'; c.lineWidth = 2; c.beginPath(); c.arc(128, 128, r + 4, 0, 7); c.stroke(); }
  }) }));
  // base: low dome
  g.add(cyl(0.118, 0.12, 0.022, black, 0, 0.011, 0, 40));
  g.add(cyl(0.1, 0.118, 0.016, black, 0, 0.03, 0, 40));
  g.add(cyl(0.083, 0.086, 0.006, chrome, 0, 0.0405, 0.012, 36));
  const t = mk(new THREE.CircleGeometry(0.078, 36), tray, 0, 0.0442, 0.012); t.rotation.x = -Math.PI / 2; g.add(t);
  for (const bx of [-0.032, 0, 0.032]) { const b = cyl(bx ? 0.007 : 0.009, bx ? 0.007 : 0.009, 0.005, chrome, bx, 0.03, 0.109 - Math.abs(bx) * 0.12, 12); b.rotation.x = 0.9; g.add(b); }
  // column + head as one lofted body
  g.add(loft([[0.03, -0.07, 0.05, 0.04, 3], [0.06, -0.073, 0.048, 0.038, 3], [0.13, -0.075, 0.047, 0.036, 3], [0.185, -0.068, 0.05, 0.042, 2.6], [0.212, -0.045, 0.057, 0.065, 2.4],
    [0.235, -0.024, 0.064, 0.09, 2.3], [0.265, -0.014, 0.068, 0.102, 2.2], [0.295, -0.016, 0.067, 0.1, 2.2], [0.32, -0.022, 0.06, 0.09, 2.2], [0.338, -0.03, 0.046, 0.07, 2.1], [0.347, -0.036, 0.026, 0.042, 2]], black, 24));
  // spout block under the head, lid seam and lever
  g.add(cyl(0.026, 0.022, 0.03, grey, 0, 0.212, 0.03, 18));
  for (const sx of [-1, 1]) g.add(cyl(0.004, 0.004, 0.012, chrome, sx * 0.009, 0.192, 0.034, 8));
  g.add(loft([[0.262, -0.014, 0.0688, 0.1028, 2.2], [0.267, -0.014, 0.0688, 0.1028, 2.2]], grey, 24));
  const lev = rbox(0.05, 0.012, 0.05, 0.012, grey, 0, 0.3, 0.075, 0.003, 3); lev.rotation.x = 0.5; g.add(lev);
  g.add(box(0.03, 0.007, 0.001, chrome, 0, 0.245, 0.0772));
  return fit(g, ctx.size);
}

// ---------------------------------------------------------------------------------------------------------------------
// soundbar: black bar wrapped in speaker cloth, plastic end caps and a small control strip
function soundbar(ctx) {
  const [w, d, h] = ctx.size, g = group('soundbar');
  const cloth = fabric(ctx.opts.color ?? 0x1c1c1f, { weave: 'plain', scale: 40 }), cap = plastic(0x101012, { rough: 0.45 });
  const fh = Math.min(0.004, h * 0.08), r = Math.min(h, d) * 0.28, ec = Math.min(0.012, w * 0.03);
  g.add(rbar(w - 2 * ec, h - fh, d, r, cloth, 0, fh, 0, 0.002, 4));
  for (const s of [-1, 1]) {
    g.add(rbar(ec, h - fh, d, r, cap, s * (w / 2 - ec / 2), fh, 0, 0.002, 4));
    g.add(boxB(Math.min(0.06, w * 0.1), fh, d * 0.6, plastic(0x2a2a2c, { rough: 0.9 }), s * w * 0.36, 0, 0));
  }
  g.add(box(Math.min(0.12, w * 0.2), 0.001, d * 0.3, cap, 0, h - 0.0002, 0));            // control strip on the top
  for (let i = -1; i <= 1; i++) g.add(cyl(0.004, 0.004, 0.001, plastic(0x55575c), i * 0.025, h + 0.0004, 0, 10));
  g.add(box(0.003, 0.003, 0.001, glow(0xffffff, 0.5), w * 0.3, h * 0.5, d / 2 - 0.0002));     // status LED
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// subwoofer: black cabinet, cloth side, front baffle with a flared bass-reflex port
function subwoofer(ctx) {
  const [w, d, h] = ctx.size, g = group('subwoofer');
  const vinyl = plastic(ctx.opts.color ?? 0x1f1f21, { rough: 0.6 }), gloss = plastic(0x121214, { rough: 0.25 }), cloth = fabric(0x2a2a2e, { weave: 'plain', scale: 30 }), lip = plastic(0x3d3d41, { rough: 0.35 });
  const fh = Math.min(0.012, h * 0.04), bz = 0.006;
  g.add(rbox(w, h - fh, d - bz, Math.min(0.012, w * 0.08), vinyl, 0, fh, -bz / 2, 0.002, 3));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.012, 0.012, fh, plastic(0x2a2a2c, { rough: 0.9 }), sx * (w / 2 - 0.025), fh / 2, sz * (d / 2 - 0.03), 10));
  g.add(boxB(w - 0.012, h - fh - 0.012, bz, gloss, 0, fh + 0.006, d / 2 - bz / 2));                        // front baffle
  const pr = Math.min(w * 0.27, h * 0.14), py = fh + (h - fh) * 0.3;
  const ring = mk(new THREE.TorusGeometry(pr, pr * 0.22, 8, 28), lip, 0, py, d / 2 - pr * 0.22); g.add(ring);  // port lip
  const hole = mk(new THREE.CircleGeometry(pr * 0.95, 24), memo('porthole', () => new THREE.MeshStandardMaterial({ roughness: 1, map: canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, '#000'); gr.addColorStop(0.75, '#050505'); gr.addColorStop(1, '#222'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); }) })), 0, py, d / 2 + 0.0006); g.add(hole);
  g.add(boxB(w - 0.04, (h - fh) * 0.34, 0.001, cloth, 0, fh + (h - fh) * 0.58, d / 2 + 0.0002));          // cloth panel above the port
  g.add(box(w * 0.18, 0.006, 0.0008, metal('alu'), 0, h - 0.03, d / 2 + 0.0004));                         // badge
  g.add(box(w * 0.5, h * 0.2, 0.002, plastic(0x222224, { rough: 0.7 }), 0, fh + h * 0.2, -d / 2 + 0.0012));   // rear plate
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// toaster: white 2-slice toaster with rounded body, two slots, lever and browning dial
function toaster(ctx) {
  const [w, d, h] = ctx.size, g = group('toaster');
  const white = plastic(ctx.opts.color ?? 0xfbfaf7, { rough: 0.32 }), dark = plastic(0x1a1a1c, { rough: 0.7 }), chrome = metal('chrome'), greyP = plastic(0xd6d4ce);
  const kn = Math.min(0.014, w * 0.05), rx = w / 2 - kn / 2, rz = d / 2, x0 = -kn / 2, fh = Math.min(0.01, h * 0.05), H = h - 0.001;
  const body = loft([[fh, 0, rx - 0.012, rz - 0.012, 5], [fh + 0.006, 0, rx - 0.004, rz - 0.004, 5], [h * 0.3, 0, rx, rz, 5], [h * 0.7, 0, rx - 0.003, rz - 0.004, 5], [H - 0.022, 0, rx - 0.008, rz - 0.01, 5],
    [H - 0.008, 0, rx - 0.016, rz - 0.018, 5], [H - 0.002, 0, rx - 0.024, rz - 0.025, 5], [H, 0, rx - 0.03, rz - 0.03, 5]], white, 32);
  body.position.x = x0; g.add(body);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.01, 0.01, fh, dark, x0 + sx * (rx - 0.04), fh / 2, sz * (rz - 0.03), 10));
  const sl = (rx - 0.03) * 2 * 0.78, sw = Math.min(0.028, d * 0.17), so = Math.min(0.034, (rz - 0.03) * 0.52);
  for (const s of [-1, 1]) {
    g.add(box(sl + 0.008, 0.001, sw + 0.008, chrome, x0, H + 0.0002, s * so));
    g.add(box(sl, 0.001, sw, dark, x0, H + 0.0006, s * so));
  }
  // lever in a vertical slot on the right end, browning dial below
  const ex = x0 + rx;
  g.add(box(0.001, h * 0.42, 0.009, dark, ex + 0.0003, h * 0.56, 0));
  g.add(rbox(kn, 0.014, 0.04, 0.004, greyP, ex + kn / 2 - 0.0005, h * 0.66, 0, 0.002, 2));
  const dial = cyl(0.014, 0.014, kn * 0.6, greyP, ex + kn * 0.3 - 0.001, h * 0.22, 0, 16); dial.rotation.z = Math.PI / 2; g.add(dial);
  g.add(box(0.001, 0.012, 0.003, dark, ex + kn * 0.6 - 0.0006, h * 0.22 + 0.006, 0));
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// door mat with WELCOME lettering
function welcome_mat(ctx) {
  const [w, d, h] = ctx.size, g = group('welcome_mat');
  const col = ctx.opts.color ?? '#b9b2a2', text = ctx.opts.text ?? 'WELCOME';
  const top = memo(`mat:${col}:${text}:${(w / d).toFixed(2)}`, () => new THREE.MeshStandardMaterial({ roughness: 1, map: canvasTex(512, Math.max(64, Math.round(512 * d / w)), (c, cw, ch) => {
    c.fillStyle = col; c.fillRect(0, 0, cw, ch); const r = rng(5);
    for (let i = 0; i < 9000; i++) { c.fillStyle = r() > 0.5 ? `rgba(255,250,235,${r() * 0.22})` : `rgba(70,60,45,${r() * 0.2})`; c.fillRect(r() * cw, r() * ch, 1 + r() * 2, 1 + r() * 3); }
    const ink = '#4f4a42', m = ch * 0.1;
    c.strokeStyle = ink; c.lineWidth = ch * 0.022; c.strokeRect(m, m, cw - 2 * m, ch - 2 * m); c.lineWidth = ch * 0.008; c.strokeRect(m * 1.45, m * 1.45, cw - 2.9 * m, ch - 2.9 * m);
    let px = ch * 0.34; c.font = `${px}px Georgia, "Times New Roman", serif`; const tw = c.measureText(text).width, maxW = cw - 4.6 * m;
    if (tw > maxW) { px *= maxW / tw; c.font = `${px}px Georgia, "Times New Roman", serif`; }
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cw / 2, ch * 0.5);
    for (const sx of [-1, 1]) { c.beginPath(); c.arc(cw / 2 + sx * cw * 0.18, ch * 0.78, ch * 0.018, 0, 7); c.fill(); } c.beginPath(); c.arc(cw / 2, ch * 0.78, ch * 0.026, 0, 7); c.fill();
  }) }));
  const side = plastic(0x55504a, { rough: 0.95 }), rub = plastic(0x2a2928, { rough: 0.9 });
  g.add(mk(new THREE.BoxGeometry(w, h * 0.35, d), rub, 0, h * 0.175, 0));                                  // rubber backing with a small rim
  g.add(mk(new THREE.BoxGeometry(w - 0.012, h * 0.65, d - 0.012), [side, side, top, side, side, side], 0, h * 0.35 + h * 0.325, 0));
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// acoustic slat panel on the wall: vertical wood slats on black felt
function slat_panel(ctx) {
  const [w, d, h] = ctx.size, g = group('slat_panel');
  const kind = ctx.opts.wood ?? 'oak', felt = fabric(0x161617, { weave: 'velvet', scale: 8 }), mat = wood(kind, { vertical: true, rough: 0.6 });
  const ft = Math.min(0.009, d * 0.35), n = Math.max(1, Math.round(w / 0.04)), pitch = w / n, sw = pitch * 0.675, r = rng(17);
  g.add(box(w, h, ft, felt, 0, h / 2, -d / 2 + ft / 2));
  for (let i = 0; i < n; i++) {
    const s = rbox(sw, h, d - ft, 0.0025, mat, -w / 2 + pitch * (i + 0.5), 0, -d / 2 + ft + (d - ft) / 2, 0.001, 2);
    const uv = s.geometry.attributes.uv, off = r() * 3;                       // every slat shows another strip of the grain
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 4 + off, uv.getY(k) * 0.5 + off);
    s.castShadow = false; g.add(s);
  }
  return g;
}

export const builders = {
  table, chair, tv, lamp, black_drawer, senseo, soundbar, subwoofer, toaster, welcome_mat, slat_panel,
  step_upper(ctx) { return stepTier(ctx, 'step_upper'); },
  step_lower(ctx) { return stepTier(ctx, 'step_lower'); },
};

export const catalog = [
  { key: 'table', label: 'Dining table, white', category: 'table', size: [0.75, 1.25, 0.74], price: 60, ref: 'IKEA MELLTORP 125x75-like, white steel frame' },
  { key: 'chair', label: 'Shell chair, white', category: 'seating', size: [0.47, 0.5, 0.82], opts: { pad: '#f1e8d0' }, choices: { pad: ['#f1e8d0', '#d9d4c7', '#8c8f93', '#2b2b2d'] }, price: 60, ref: 'Scandinavian tulip shell chair with beech legs' },
  { key: 'tv', label: 'TV 55 inch on feet', category: 'appliance', size: [1.23, 0.24, 0.76], price: 550, ref: 'Philips 55 inch 4K LED TV' },
  { key: 'lamp', label: 'Paper column floor lamp', category: 'lamp', size: [0.2, 0.2, 1.38], opts: { santa: false }, choices: { santa: [false, true] }, price: 40, ref: 'IKEA VIDJA / HOLMO-like rice paper floor lamp' },
  { key: 'black_drawer', label: 'Chest of 2 drawers, black-brown', category: 'storage', size: [0.4, 0.48, 0.55], opts: { drawers: 2 }, choices: { drawers: [2, 3], color: ['#2c2825', '#f1efe9', '#c9a06a'] }, price: 50, ref: 'IKEA MALM 2-drawer chest-like' },
  { key: 'senseo', label: 'Coffee pad machine', category: 'appliance', size: [0.21, 0.31, 0.33], small: true, price: 80, ref: 'Philips Senseo Original' },
  { key: 'soundbar', label: 'Soundbar', category: 'appliance', size: [0.9, 0.1, 0.06], small: true, price: 200, ref: 'Philips 2.1 soundbar' },
  { key: 'subwoofer', label: 'Subwoofer', category: 'appliance', size: [0.2, 0.38, 0.4], price: 150, ref: 'wireless subwoofer of a 2.1 soundbar set' },
  { key: 'toaster', label: 'Toaster, white', category: 'appliance', size: [0.28, 0.18, 0.19], small: true, price: 25, ref: '2-slice toaster' },
  { key: 'welcome_mat', label: 'Door mat WELCOME', category: 'rug', size: [0.6, 0.4, 0.012], opts: { text: 'WELCOME' }, choices: { color: ['#b9b2a2', '#8f8a80', '#c8a877'] }, price: 15, ref: 'coir / polypropylene door mat 40x60' },
  { key: 'slat_panel', label: 'Acoustic slat panel', category: 'wall', mount: 'wall', size: [0.6, 0.022, 2.4], opts: { wood: 'oak' }, choices: { wood: ['oak', 'walnut', 'white'] }, price: 60, ref: 'acoustic wood slat panel 60x240 on felt', note: 'tile several side by side for a slat wall' },
];
