// Digital piano corner: Yamaha P-225B (88 keys, 1326 x 272 x 129 mm) on a furniture stand or an X stand, bare (flat or
// standing on its end), a round piano stool, a folded X stand and headphones on a little stand.
// Contract: origin = bottom centre of the footprint, +x width, +z FRONT (the player's side), +y up, bbox = ctx.size.
import * as THREE from 'three';
import { box, boxB, cyl, sphere, group, canvasTex, wood, fabric, metal, plastic, tube } from '../common.js';

// ---------------------------------------------------------------------------------------------------------------------
// local helpers
const sh = m => { m.castShadow = true; m.receiveShadow = true; return m; };

// polygon with rounded corners: pts = [[x, y, r], ...] -> THREE.Shape
function rpoly(pts) {
  const n = pts.length, s = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = p[2] || 0;
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ra = Math.min(r, da / 2), rb = Math.min(r, db / 2);
    const p1 = [p[0] + (a[0] - p[0]) / da * ra, p[1] + (a[1] - p[1]) / da * ra], p2 = [p[0] + (b[0] - p[0]) / db * rb, p[1] + (b[1] - p[1]) / db * rb];
    if (i === 0) s.moveTo(p1[0], p1[1]); else s.lineTo(p1[0], p1[1]);
    if (r > 0) s.quadraticCurveTo(p[0], p[1], p2[0], p2[1]);
  }
  s.closePath(); return s;
}
// extrude a (z, y) outline across x from x0 to x1 (bevel keeps the outline size: it only rounds the two end rims)
function prismX(shape, x0, x1, m, bevel = 0, curve = 4) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: curve });
  g.translate(0, 0, bevel); g.rotateY(-Math.PI / 2); g.translate(x1, 0, 0);
  return sh(new THREE.Mesh(g, m));
}
// extrude an (x, y) outline along z from z0 to z1
function prismZ(shape, z0, z1, m, bevel = 0, curve = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: curve });
  g.translate(0, 0, z0 + bevel);
  return sh(new THREE.Mesh(g, m));
}
// many hexahedra in one mesh. c = 8 corners: bottom (x0z0, x1z0, x1z1, x0z1) then top in the same order
function hexa(arr, c) {
  const q = (a, b, d, e) => { for (const i of [a, b, d, a, d, e]) arr.push(c[i][0], c[i][1], c[i][2]); };
  q(4, 7, 6, 5); q(0, 1, 2, 3); q(3, 2, 6, 7); q(1, 0, 4, 5); q(2, 1, 5, 6); q(0, 3, 7, 4);
}
function boxInto(arr, x0, x1, y0, y1, z0, z1) {
  hexa(arr, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
}
function meshOf(arr, m) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals();
  return sh(new THREE.Mesh(g, m));
}
// straight round bar between two points
function bar(a, b, r, m, seg = 12) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const mesh = sh(new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, seg), m));
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}
// flat printed decal lying on a horizontal surface (text reads from the front, +z)
function decal(w, d, tex, x, y, z) {
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.receiveShadow = true; return mesh;
}
// move a finished group so that its bounding box sits on the origin (bottom centre); no scaling
function seat(g) {
  g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g), c = bb.getCenter(new THREE.Vector3());
  const wrap = new THREE.Group(); wrap.name = g.name; g.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z)); wrap.add(g); return wrap;
}

const texCache = new Map();
const ctex = (key, make) => { if (!texCache.has(key)) texCache.set(key, make()); return texCache.get(key); };
const noRepeat = t => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };

// ---------------------------------------------------------------------------------------------------------------------
// The instrument.  wb = length (x), db = depth (z, keys at +z), hb = height (y).  Origin bottom centre.
function p225(wb, db, hb, o = {}) {
  const g = group('p225');
  const s = wb / 1.326, sy = hb / 0.129, sz = db / 0.272;
  const body = plastic(0x222225, { rough: 0.6 }), ctrl = plastic(0x2b2b2f, { rough: 0.45 }), dark = plastic(0x0b0b0c, { rough: 0.8 });
  const white = plastic(0xfbf9f2, { rough: 0.3 }), black = plastic(0x131314, { rough: 0.42 }), felt = plastic(0x8a1826, { rough: 0.95 });
  const zf = db / 2, zb = -db / 2, foot = 0.003 * sy;
  const ht = hb - 0.009 * sy;                               // top panel (the volume knob reaches hb)
  const keyTop = ht - 0.022 * sy, slipTop = keyTop - 0.019 * sy;
  const keyFront = zf - 0.003 * sz, keyLen = 0.143 * sz, keyBack = keyFront - keyLen;
  const nW = 52, pitch = wb * 0.924 / nW, bedW = nW * pitch, xk = -bedW / 2, wall = keyBack - 0.0012;

  // body: two end blocks (cheeks) + the middle with the key well
  const rB = 0.010 * Math.min(sy, sz), rF = 0.024 * Math.min(sy, sz);
  const endShape = rpoly([[zb, foot, rB], [zf, foot, rF], [zf, ht, 0.016 * Math.min(sy, sz)], [zb, ht, 0.008 * Math.min(sy, sz)]]);
  const midShape = rpoly([[zb, foot, rB], [zf, foot, rF], [zf, slipTop, 0.004 * sy], [wall, slipTop, 0], [wall, ht, 0.0025 * sy], [zb, ht, 0.008 * Math.min(sy, sz)]]);
  g.add(prismX(endShape, -wb / 2, xk - 0.001, body, 0.003 * s));
  g.add(prismX(endShape, -xk + 0.001, wb / 2, body, 0.003 * s));
  g.add(prismX(midShape, xk - 0.001, -xk + 0.001, body, 0));
  for (const sx of [-1, 1]) for (const zz of [zb + 0.035 * sz, zf - 0.045 * sz]) g.add(cyl(0.011 * s, 0.012 * s, foot + 0.002, dark, sx * (wb / 2 - 0.09 * s), (foot + 0.002) / 2, zz, 16));

  // keys: 52 white, 36 black (A0 .. C8)
  const wk = [], bk = [], gap = 0.0011 * s;
  const bH = 0.0115 * sy, bL = keyLen * 0.655, bw0 = pitch * 0.47, bw1 = pitch * 0.38, slope = 0.007 * sz;
  const shift = { A: 0.13, C: -0.10, D: 0.10, F: -0.13, G: 0 };
  for (let i = 0; i < nW; i++) {
    const x0 = xk + i * pitch + gap / 2;
    boxInto(wk, x0, x0 + pitch - gap, slipTop + 0.0015 * sy, keyTop, keyBack, keyFront);
    const note = 'ABCDEFG'[i % 7];
    if (i < nW - 1 && note in shift) {
      const cx = xk + (i + 1) * pitch + shift[note] * pitch, y0 = keyTop - 0.004 * sy, y1 = keyTop + bH, z1 = keyBack + bL;
      hexa(bk, [[cx - bw0 / 2, y0, keyBack], [cx + bw0 / 2, y0, keyBack], [cx + bw0 / 2, y0, z1], [cx - bw0 / 2, y0, z1],
        [cx - bw1 / 2, y1, keyBack], [cx + bw1 / 2, y1, keyBack], [cx + bw1 / 2, y1, z1 - slope], [cx - bw1 / 2, y1, z1 - slope]]);
    }
  }
  g.add(meshOf(wk, white)); g.add(meshOf(bk, black));
  // dark key bed under the gaps, red felt strip where the keys meet the panel
  g.add(box(bedW, 0.001, keyLen, dark, 0, slipTop + 0.0006, (keyBack + keyFront) / 2));
  g.add(box(bedW, 0.0035 * sy, 0.004 * sz, felt, 0, keyTop + 0.0012 * sy, keyBack + 0.0008 * sz));

  // control strip: power, volume knob, two groups of buttons
  const pd = wall - zb, zc = wall - pd * 0.40;
  g.add(cyl(0.0062 * s, 0.0062 * s, 0.0026 * sy, ctrl, -0.607 * s, ht + 0.0013 * sy, zc, 20));
  g.add(cyl(0.0118 * s, 0.013 * s, hb - ht, ctrl, -0.563 * s, ht + (hb - ht) / 2, zc, 28));
  g.add(box(0.0016 * s, 0.0006, 0.009 * s, plastic(0xd8d8d8), -0.563 * s, hb + 0.0001, zc - 0.005 * s));
  const btnX = [-0.505, -0.477, -0.449, -0.421, -0.365, -0.337, -0.309, -0.281, -0.253, -0.225];
  const btn = [];
  for (const bx of btnX) boxInto(btn, (bx - 0.0085) * s, (bx + 0.0085) * s, ht - 0.001, ht + 0.0024 * sy, zc - 0.0042 * sz, zc + 0.0042 * sz);
  g.add(meshOf(btn, ctrl));
  // printed panel: logo, model name, button captions
  const print = ctex('p225print', () => noRepeat(canvasTex(2048, 96, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.fillStyle = '#d9d9d6'; c.textBaseline = 'middle'; c.textAlign = 'center';
    const mm = w / 1300;                                    // px per mm, canvas covers 1300 x 61 mm
    c.font = `bold ${Math.round(15 * mm)}px Arial, Helvetica, sans-serif`;
    const logo = 'YAMAHA'; let lx = w / 2 - 2.5 * 19 * mm; for (const ch of logo) { c.fillText(ch, lx, h * 0.62); lx += 19 * mm; }
    c.font = `${Math.round(8 * mm)}px Arial, Helvetica, sans-serif`; c.fillStyle = '#b9b9b6';
    c.fillText('P-225', w / 2 + 520 * mm, h * 0.62);
    c.font = `${Math.round(4.6 * mm)}px Arial, Helvetica, sans-serif`;
    const cap = ['METRO', 'RHYTHM', 'REC', 'PLAY', 'PIANO', 'E.PIANO', 'ORGAN', 'STRINGS', 'BASS', 'OTHERS'];
    btnX.forEach((bx, i) => c.fillText(cap[i], w / 2 + bx * 1000 * mm, h * 0.2));
    c.fillText('VOLUME', w / 2 - 563 * mm, h * 0.1); c.fillText('P', w / 2 - 607 * mm, h * 0.2);
  })));
  g.add(decal(1.300 * s, 0.061 * sz, print, 0, ht + 0.0005, zc - 0.006 * sz));
  // speaker grilles (perforated fields at both ends of the panel, behind the controls)
  const grille = ctex('p225grille', () => noRepeat(canvasTex(512, 96, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 46; i++) {
      const x = 12 + i * 10.7 + (j % 2) * 5.3, y = 10 + j * 12.6;
      c.fillStyle = '#050506'; c.beginPath(); c.arc(x, y, 3.3, 0, 7); c.fill();
      c.strokeStyle = 'rgba(120,120,125,0.55)'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 3.8, 0.4, 2.6); c.stroke();
    }
  })));
  for (const sx of [-1, 1]) g.add(decal(0.300 * s, pd * 0.30, grille, sx * 0.455 * s, ht + 0.0005, zb + pd * 0.24));
  // slots of the music rest, rear connector field
  for (const sx of [-1, 1]) g.add(box(0.034 * s, 0.0008, 0.0045 * sz, dark, sx * 0.20 * s, ht + 0.0002, zb + 0.040 * sz));
  const jacks = ctex('p225jacks', () => noRepeat(canvasTex(512, 64, (c, w, h) => {
    c.fillStyle = '#141416'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a3a3e'; c.lineWidth = 2; c.strokeRect(2, 2, w - 4, h - 4);
    [60, 120, 200, 280, 360].forEach((x, i) => { c.fillStyle = i < 2 ? '#8d8d90' : '#2d2d31'; c.beginPath(); c.arc(x, 34, i === 2 ? 15 : 11, 0, 7); c.fill(); c.fillStyle = '#050505'; c.beginPath(); c.arc(x, 34, 6, 0, 7); c.fill(); });
    c.fillStyle = '#2d2d31'; c.fillRect(420, 22, 56, 24); c.fillStyle = '#050505'; c.fillRect(428, 28, 40, 12);
  })));
  const jm = new THREE.Mesh(new THREE.PlaneGeometry(0.26 * s, 0.032 * sy), new THREE.MeshStandardMaterial({ map: jacks, roughness: 0.6 }));
  jm.rotation.y = Math.PI; jm.position.set(-0.30 * s, foot + (ht - foot) * 0.48, zb - 0.0005); g.add(jm);
  // headphone sockets under the left cheek
  for (const dx of [0, 0.022]) g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(0.0045 * s, 0.0045 * s, 0.002, 12).rotateX(Math.PI / 2), metal('steel'))).translateX((-0.62 + dx) * s).translateY(foot + 0.034 * sy).translateZ(zf - 0.0007));

  if (o.rest) {                                             // detachable music rest with a score on it
    const r = group('rest'), Hr = 0.225 * s, Wr = 0.60 * s, lean = Math.min(0.24, Math.asin(Math.min(0.9, (0.036 * sz) / Hr)));
    const gloss = plastic(0x161618, { rough: 0.35 });
    r.add(prismZ(rpoly([[-Wr / 2, 0, 0.004], [Wr / 2, 0, 0.004], [Wr / 2, Hr, 0.035 * s], [-Wr / 2, Hr, 0.035 * s]]), -0.004, 0, gloss, 0.001));
    r.add(box(Wr * 0.86, 0.004, 0.024, gloss, 0, 0.013, 0.012));
    r.add(box(Wr * 0.86, 0.007, 0.003, gloss, 0, 0.0185, 0.0225));
    for (const sx of [-1, 1]) r.add(box(0.03 * s, 0.014, 0.004, gloss, sx * 0.20 * s, -0.004, -0.002));
    const score = ctex('score', () => noRepeat(canvasTex(512, 720, (c, w, h) => {
      c.fillStyle = '#fbf8ee'; c.fillRect(0, 0, w, h); const R = (n => () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296))(5);
      c.fillStyle = '#222'; c.font = 'bold 26px Georgia, serif'; c.textAlign = 'center'; c.fillText('Nocturne', w / 2, 46);
      for (let k = 0; k < 9; k++) {
        const y0 = 86 + k * 68; c.strokeStyle = '#333'; c.lineWidth = 1;
        for (let l = 0; l < 5; l++) { c.beginPath(); c.moveTo(36, y0 + l * 7); c.lineTo(w - 36, y0 + l * 7); c.stroke(); }
        for (let b = 0; b <= 4; b++) { const x = 36 + b * (w - 72) / 4; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + 28); c.stroke(); }
        for (let n = 0; n < 22; n++) { const x = 52 + n * 19 + R() * 5, y = y0 + (R() * 9 | 0) * 3.5; c.fillStyle = '#1a1a1a'; c.beginPath(); c.ellipse(x, y, 4, 3, -0.4, 0, 7); c.fill(); c.beginPath(); c.moveTo(x + 3.5, y); c.lineTo(x + 3.5, y - 20); c.stroke(); }
      }
    })));
    const pm = new THREE.MeshStandardMaterial({ map: score, roughness: 0.92, side: THREE.DoubleSide });
    const pw = 0.215 * s, ph = 0.297 * s;
    for (const sx of [-1, 1]) {
      const p = sh(new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).translate(sx * pw / 2, ph / 2, 0), pm));
      p.rotation.y = -sx * 0.07; p.position.set(0, 0.0155, 0.0045); r.add(p);
    }
    r.rotation.x = -lean; r.position.set(0, ht + 0.004, zb + 0.040 * sz); g.add(r);
  }
  return g;
}

// single-braced X keyboard stand: feet and support arms run front to back (z), the X lies in the x/y plane
function xStand(spanX, top, len, armLen) {
  const g = group('x_stand'), steel = metal('black'), rub = plastic(0x0d0d0e, { rough: 0.9 }), chrome = metal('steel');
  const fr = 0.0125, cap = 0.0165, yF = cap, yA = top - 0.0135, lw = 0.030, lt = 0.016;
  const horiz = (x, y, L, sleeve) => {
    const t = sh(new THREE.Mesh(new THREE.CylinderGeometry(fr, fr, L - 0.01, 10).rotateX(Math.PI / 2), steel)); t.position.set(x, y, 0); g.add(t);
    for (const sz of [-1, 1]) {
      const e = sh(new THREE.Mesh(new THREE.CylinderGeometry(sleeve ? 0.0135 : cap, sleeve ? 0.0135 : cap, sleeve ? L * 0.3 : 0.035, 10).rotateX(Math.PI / 2), rub));
      e.position.set(x, y, sz * (L / 2 - (sleeve ? L * 0.15 : 0.0175))); g.add(e);
    }
  };
  horiz(-spanX / 2, yF, len, false); horiz(spanX / 2, yF, len, false);
  horiz(-spanX / 2, yA, armLen, true); horiz(spanX / 2, yA, armLen, true);
  const L = Math.hypot(spanX, yA - yF), ang = Math.atan2(yA - yF, spanX);
  for (const sx of [-1, 1]) {
    const leg = sh(new THREE.Mesh(new THREE.BoxGeometry(L, lw, lt), steel));
    leg.rotation.z = sx * ang; leg.position.set(0, (yA + yF) / 2, sx * (lt / 2 + 0.0015)); g.add(leg);
  }
  // pivot: toothed locking disc, bolt and pull knob
  const ym = (yA + yF) / 2, disc = Math.min(0.045, Math.max(0.03, spanX * 0.6));
  const zc = (r, l, m, z) => { const c = sh(new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 24).rotateX(Math.PI / 2), m)); c.position.set(0, ym, z); return c; };
  g.add(zc(disc, 0.006, steel, lt + 0.0048)); g.add(zc(disc, 0.006, steel, -lt - 0.0048));
  g.add(zc(0.009, 2 * lt + 0.03, chrome, 0)); g.add(zc(0.014, 0.022, rub, lt + 0.027));
  return g;
}

// sustain foot switch (comes with the piano)
function footSwitch(s) {
  const g = group('pedal'), bl = plastic(0x18181a, { rough: 0.5 });
  g.add(prismX(rpoly([[-0.045, 0, 0.003], [0.02, 0, 0.003], [0.02, 0.024, 0.006], [-0.045, 0.030, 0.006]]), -0.034, 0.034, bl, 0.002));
  const pl = sh(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.006, 0.085), plastic(0x242427, { rough: 0.35 }))); pl.position.set(0, 0.03, 0.012); pl.rotation.x = 0.2; g.add(pl);
  g.scale.setScalar(s); return g;
}

function pianoOnStand(ctx, forced) {
  const [w, d, h] = ctx.size, o = { stand: 'furniture', rest: false, pedal: true, ...ctx.opts, ...forced };
  const g = group('piano_p225'), s = w / 1.326, hb = Math.min(0.129 * s, h * 0.5), db = Math.min(0.272 * s, d), top = h - hb;
  if (o.stand === 'x') {
    const st = xStand(Math.min(0.74 * s, w * 0.7), top, d, Math.min(d, Math.max(db * 1.1, 0.30 * s))); g.add(st);
  } else {
    const wd = wood('black', { rough: 0.5 }), t = 0.024 * s, glide = plastic(0x0d0d0e, { rough: 0.9 });
    const side = rpoly([[-d / 2, 0.004, 0.006], [d / 2, 0.004, 0.006], [d / 2, top, 0.03], [-d / 2, top, 0.012]]);
    for (const sx of [-1, 1]) {
      const x0 = sx > 0 ? w / 2 - t - 0.001 : -w / 2 + 0.001;
      g.add(prismX(side, x0, x0 + t, wd, 0.002));
      for (const zz of [-1, 1]) g.add(box(t * 0.8, 0.005, 0.03, glide, x0 + t / 2, 0.0025, zz * (d / 2 - 0.035)));
      // steel bracket that carries the instrument
      g.add(box(0.03, 0.003, Math.min(db, d) * 0.7, metal('black'), x0 + t / 2 - sx * (t / 2 + 0.015), top - 0.0016, 0));
    }
    // back board (modesty panel) and a slim top rail between the sides
    const bw = w - 2 * t - 0.002, bh = Math.min(0.28, top * 0.45);
    g.add(box(bw, bh, 0.018, wd, 0, top - 0.055 - bh / 2, -d / 2 + 0.045));
    for (const sx of [-1, 1]) for (const yy of [0.25, 0.75]) g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.0012, 12).rotateZ(Math.PI / 2), metal('black'))).translateX(sx * (w / 2 - 0.0004)).translateY(top - 0.055 - bh * yy).translateZ(-d / 2 + 0.045));
  }
  const p = p225(w, db, hb, { rest: o.rest }); p.position.y = top; g.add(p);
  if (o.pedal) { const f = footSwitch(Math.min(1, s)); f.position.set(0.10 * s, 0, o.stand === 'x' ? 0.02 : d / 2 - 0.075); g.add(f); }
  return g;
}

function pianoBare(ctx) {
  const [w, d, h] = ctx.size, o = ctx.opts || {};
  if (h > w) {                                              // standing on its end: length up, keys towards +z
    const p = p225(h, w, d, {}); p.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY');
    const g = group('piano_p225_upright'); g.add(p); return seat(g);
  }
  const g = p225(w, d, h, { rest: !!o.rest }); g.name = 'piano_p225_bare'; return g;
}

export const builders = {
  piano_p225: ctx => pianoOnStand(ctx),
  piano_p225_x: ctx => pianoOnStand(ctx, { stand: 'x' }),
  piano_p225_bare: pianoBare,
  piano_p225_upright: pianoBare,

  // round height-adjustable piano stool
  piano_stool(ctx) {
    const [w, d, h] = ctx.size, o = ctx.opts || {}, g = group('piano_stool');
    const R = Math.min(w, d) / 2, st = Math.min(0.075, h * 0.18), y0 = h - st;
    const leather = fabric(o.color ?? 0x1a1a1c, { weave: 'plain', rough: 0.55, scale: 14 }), frame = metal(o.finish === 'black' ? 'black' : 'chrome'), rub = plastic(0x0d0d0e, { rough: 0.9 });
    // padded seat: flat base, rounded rim, gently domed top; piping seam near the top
    const prof = [[0, 0], [R * 0.93, 0], [R * 0.985, st * 0.12], [R, st * 0.38], [R * 0.985, st * 0.66], [R * 0.94, st * 0.85], [R * 0.84, st * 0.955], [R * 0.6, st * 0.99], [0, st]];
    const seatM = sh(new THREE.Mesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 32), leather)); seatM.position.y = y0; g.add(seatM);
    const pipe = sh(new THREE.Mesh(new THREE.TorusGeometry(R * 0.972, 0.0035, 5, 36).rotateX(Math.PI / 2), plastic(0x111112, { rough: 0.4 }))); pipe.position.y = y0 + st * 0.72; g.add(pipe);
    g.add(cyl(R * 0.62, R * 0.62, 0.008, metal('black'), 0, y0 - 0.004, 0, 32));
    // hub, threaded spindle, four splayed legs with rubber feet
    const hubY = h * 0.50, hubH = h * 0.15;
    g.add(cyl(0.030, 0.034, hubH, frame, 0, hubY, 0, 24));
    g.add(cyl(0.012, 0.012, y0 - 0.008 - hubY - hubH / 2 + 0.002, metal('steel'), 0, (y0 - 0.008 + hubY + hubH / 2) / 2, 0, 16));
    for (let k = 0; k < 6; k++) g.add(sh(new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0014, 4, 12).rotateX(Math.PI / 2), metal('steel'))).translateY(hubY + hubH / 2 + 0.012 + k * (y0 - 0.03 - hubY - hubH / 2) / 6));
    g.add(cyl(0.022, 0.022, 0.012, frame, 0, y0 - 0.014, 0, 20));
    const fr = 0.014;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const fx = sx * (w / 2 - fr), fz = sz * (d / 2 - fr);
      g.add(tube([[sx * 0.016, hubY + hubH * 0.2, sz * 0.016], [fx * 0.42, hubY - hubH * 0.25, fz * 0.42], [fx * 0.86, h * 0.14, fz * 0.86], [fx, 0.012, fz]], 0.012, frame, 12, 6));
      g.add(cyl(fr, fr, 0.016, rub, fx, 0.008, fz, 14));
    }
    return g;
  },

  // folded X stand standing upright (stored next to a wardrobe or behind a door)
  piano_x_stand_folded(ctx) {
    const [w, d, h] = ctx.size;
    return xStand(Math.max(0.01, w - 0.033), h, d, d * 0.72);
  },

  // closed-back headphones hanging on a small stand
  headphones(ctx) {
    const [w, d, h] = ctx.size, g = group('headphones');
    const bl = plastic(0x18181a, { rough: 0.45 }), pad = fabric(0x242426, { weave: 'plain', rough: 0.8, scale: 20 }), steel = metal('steel');
    const cr = d / 2, ct = Math.min(0.036, w * 0.2), cy = Math.max(cr + 0.012, h * 0.36), cx = w / 2 - ct / 2;
    // stand: round base, post, curved hanger
    g.add(cyl(d * 0.42, d * 0.45, 0.008, metal('black'), 0, 0.004, 0, 32));
    g.add(cyl(0.005, 0.005, h - 0.03, steel, 0, (h - 0.03) / 2 + 0.006, -d * 0.18, 12));
    g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, d * 0.5, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), metal('black'))).translateY(h - 0.024));
    // ear cups (axis along x) with cushions
    for (const sx of [-1, 1]) {
      const cup = sh(new THREE.Mesh(new THREE.CylinderGeometry(cr * 0.9, cr, ct * 0.55, 20).rotateZ(-sx * Math.PI / 2), bl)); cup.position.set(sx * (cx + ct * 0.225), cy, 0); g.add(cup);
      const cu = sh(new THREE.Mesh(new THREE.TorusGeometry(cr * 0.72, cr * 0.27, 8, 20).rotateY(Math.PI / 2), pad)); cu.scale.x = (ct * 0.45) / (cr * 0.54); cu.position.set(sx * (cx - ct * 0.225), cy, 0); g.add(cu);
      g.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(cr * 0.5, cr * 0.5, 0.002, 20).rotateZ(Math.PI / 2), steel)).translateX(sx * (w / 2 - 0.0008)).translateY(cy));
    }
    // headband: arc from cup to cup over the hanger, padded on top
    const bandR = 0.006, topY = h - bandR, pts = [];
    for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14, x = Math.cos(a) * (cx - 0.002), y = cy + Math.pow(Math.sin(a), 0.75) * (topY - cy); pts.push([x, y, 0]); }
    const band = tube(pts, bandR, bl, 20, 6); band.scale.z = 2.2; g.add(band);
    const padPts = pts.slice(4, 11).map(p => [p[0], p[1] - 0.004, 0]); const bp = tube(padPts, 0.0055, pad, 10, 6); bp.scale.z = 2.6; g.add(bp);
    return g;
  },
};

export const catalog = [
  { key: 'piano_p225', label: 'Yamaha P-225B on furniture stand', category: 'instrument', size: [1.326, 0.30, 0.76], opts: { stand: 'furniture', rest: false }, choices: { stand: ['furniture', 'x'], rest: [false, true] }, price: 729, ref: 'Yamaha P-225B (1326 x 272 x 129 mm, 11.5 kg) on Yamaha L-200B stand', note: 'Key top at about 0.73 m; player needs about 0.9 m of free depth in front. With stand x use depth 0.42.' },
  { key: 'piano_p225_x', label: 'Yamaha P-225B on X stand', category: 'instrument', size: [1.326, 0.42, 0.76], opts: { stand: 'x', rest: false }, choices: { rest: [false, true] }, price: 649, ref: 'Yamaha P-225B on a single-braced X keyboard stand (K&M 18990-like)', note: 'Stand folds flat; the instrument can be stored under the bed or on end.' },
  { key: 'piano_p225_bare', label: 'Yamaha P-225B (instrument only, flat)', category: 'instrument', size: [1.326, 0.272, 0.129], opts: { rest: false }, choices: { rest: [false, true] }, price: 619, ref: 'Yamaha P-225B digital piano', note: 'Lying flat: on a table or sideboard, on a shelf, under a bed (needs 14 cm clearance).' },
  { key: 'piano_p225_upright', label: 'Yamaha P-225B stored on its end', category: 'instrument', size: [0.272, 0.129, 1.326], price: 619, ref: 'Yamaha P-225B digital piano, upright storage', note: 'Standing on its end against a wall or in a wardrobe; secure it against tipping.' },
  { key: 'piano_stool', label: 'Round piano stool', category: 'seating', size: [0.34, 0.34, 0.48], opts: { finish: 'chrome' }, choices: { finish: ['chrome', 'black'] }, price: 45, ref: 'Round height-adjustable piano stool (45-58 cm), black leatherette' },
  { key: 'piano_x_stand_folded', label: 'X stand, folded', category: 'instrument', size: [0.10, 0.50, 1.00], price: 30, ref: 'Single-braced X keyboard stand, folded for storage' },
  { key: 'headphones', label: 'Headphones on stand', category: 'instrument', size: [0.18, 0.09, 0.20], small: true, price: 99, ref: 'Closed-back studio headphones (Audio-Technica ATH-M40x-like) on a small stand' },
];
