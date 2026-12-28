// Shared helpers for all furniture builders and the room shell. Units: metres. three.js is y-up.
// Builder contract (see README in this folder): every builder returns a THREE.Group whose origin is the
// centre of the footprint at floor level (y = 0 is the bottom of the piece), +x = width, +z = FRONT (the side you
// use it from), +y = up, and whose bounding box matches size [w, d, h] = [x extent, z extent, y extent].
import * as THREE from 'three';

export const C = {
  white: 0xf2f1ec, offwhite: 0xe9e6dd, wallwhite: 0xf4f2ec, black: 0x1b1b1d, darkgrey: 0x4a4d52, grey: 0x9a9da1, lightgrey: 0xd2d3d3,
  teal: 0x2f9d94, oak: 0xc89a5e, lightwood: 0xd8b988, birch: 0xe2cfa6, steel: 0xb9bdc2, glass: 0xbfd8e6,
};

export function mat(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, map: o.map || null,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
    transparent: o.opacity !== undefined && o.opacity < 1, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide,
  });
  return m;
}

function shadowed(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }

// box centred at (x, y, z)
export function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m));
  mesh.position.set(x, y, z);
  return mesh;
}
// box with its BOTTOM centre at (x, y, z): handy to stack things
export function boxB(w, h, d, m, x = 0, y = 0, z = 0) { return box(w, h, d, m, x, y + h / 2, z); }

// vertical cylinder centred at (x, y, z)
export function cyl(rTop, rBot, h, m, x = 0, y = 0, z = 0, seg = 40) {
  const mesh = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), m));
  mesh.position.set(x, y, z);
  return mesh;
}
export function sphere(r, m, x = 0, y = 0, z = 0, seg = 32) {
  const mesh = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), m));
  mesh.position.set(x, y, z);
  return mesh;
}
// rounded box (extruded rounded rectangle in the x/z plane, height h along y), bottom at y0, centred at (x, z)
export function roundBox(w, h, d, r, m, x = 0, y0 = 0, z = 0, bevel = 0.004) {
  const s = new THREE.Shape();
  const hw = w / 2 - bevel, hd = d / 2 - bevel; r = Math.min(r, hw, hd);
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(h - 2 * bevel, 0.001), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);          // extrude along +y
  g.translate(0, bevel, 0);
  const mesh = shadowed(new THREE.Mesh(g, m));
  mesh.position.set(x, y0, z);
  return mesh;
}
export function group(name) { const g = new THREE.Group(); if (name) g.name = name; return g; }

// canvas textures ---------------------------------------------------------------------------------------------------
export function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}
// image assets embedded by the bundler as data URIs: assetTex('floor.jpg')
export function assetTex(name, repeat = [1, 1]) {
  const uri = (window.ASSETS || {})[name];
  const t = new THREE.Texture();
  if (uri) { const img = new Image(); img.onload = () => { t.image = img; t.needsUpdate = true; }; img.src = uri; }
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8;
  return t;
}
// deterministic pseudo random for textures
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// =====================================================================================================================
// Material library (shared look for every part).  All maps are procedural canvases, cached by key, so a material asked
// for twice is the same object.  Every helper returns a THREE.MeshStandardMaterial (glass: MeshPhysicalMaterial).
//   wood('oak' | 'greige' | 'walnut' | 'birch' | 'beech' | 'pine' | 'black' | 'white' | '#hex', { rough, scale, vertical })
//   fabric('#hex' | 0xhex, { weave: 'plain' | 'boucle' | 'knit' | 'velvet' | 'linen', rough, scale })
//   metal('steel' | 'chrome' | 'black' | 'brass' | 'white' | 'alu'),  lacquer(color, {rough}),  plastic(color),
//   ceramic(color),  glass(tint, opacity),  glow(color, strength),  stone('grey' | 'light' | 'dark' | 'terrazzo'),
//   leaf(color)  (matt two-sided plant green),  paper(color)
// Lamps: lampLight(parent, x, y, z, { color, power, distance }) adds a warm PointLight that the app switches on in
// "evening" mode (it is invisible by day); pair it with a glow() material on the shade.
// =====================================================================================================================
const _matCache = new Map();
const cached = (key, make) => { if (!_matCache.has(key)) _matCache.set(key, make()); return _matCache.get(key); };
const hex = c => '#' + new THREE.Color(c).getHexString();
const WOODS = { oak: 0xc9a06a, greige: 0xb3a089, walnut: 0x6b4a32, birch: 0xe3cfa5, beech: 0xd9b382, pine: 0xe4c48c, black: 0x232323, white: 0xf1efe9, teak: 0xa9744a, ash: 0xdccfb4 };
function shade(c, f) { const k = new THREE.Color(c); k.multiplyScalar(f); return '#' + k.getHexString(); }

// grey height canvas -> bump map (shared helper)
function bumpTex(key, w, h, draw, repeat) { return cached('bump:' + key, () => { const t = canvasTex(w, h, draw, repeat); t.colorSpace = THREE.NoColorSpace; return t; }); }

export function wood(kind = 'oak', o = {}) {
  const base = WOODS[kind] ?? kind, sc = o.scale ?? 1, key = `wood:${hex(base)}:${o.rough ?? ''}:${sc}:${o.vertical ? 1 : 0}`;
  return cached(key, () => {
    const R = rng(new THREE.Color(base).getHex() + 7);
    const draw = (g, w, h, grey) => {
      g.fillStyle = grey ? '#808080' : hex(base); g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {                      // long grain streaks
        const y = R() * h, len = w * (0.3 + R() * 0.9), x = R() * w - len * 0.3, a = 0.05 + R() * 0.10;
        g.strokeStyle = grey ? `rgba(${R() < 0.5 ? 40 : 200},${R() < 0.5 ? 40 : 200},${R() < 0.5 ? 40 : 200},${a})` : (R() < 0.6 ? shade(base, 0.72 + R() * 0.2) : shade(base, 1.08 + R() * 0.1));
        g.globalAlpha = grey ? 1 : a * 2.2; g.lineWidth = 0.6 + R() * 1.8; g.beginPath(); g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + (R() - 0.5) * 6, x + len * 0.7, y + (R() - 0.5) * 6, x + len, y + (R() - 0.5) * 4); g.stroke();
      }
      g.globalAlpha = 1;
    };
    const rep = o.vertical ? [sc, sc] : [sc, sc];
    const map = canvasTex(512, 512, (g, w, h) => draw(g, w, h, false), rep);
    const bump = canvasTex(256, 256, (g, w, h) => draw(g, w, h, true), rep); bump.colorSpace = THREE.NoColorSpace;
    if (o.vertical) { map.rotation = bump.rotation = Math.PI / 2; }
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, bumpMap: bump, bumpScale: 0.6, roughness: o.rough ?? (kind === 'white' || kind === 'black' ? 0.45 : 0.62), metalness: 0 });
  });
}

export function fabric(color = 0x8a8f96, o = {}) {
  const weave = o.weave || 'plain', sc = o.scale ?? 6, key = `fab:${hex(color)}:${weave}:${sc}:${o.rough ?? ''}`;
  return cached(key, () => {
    const R = rng(new THREE.Color(color).getHex() + 3);
    const bump = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
      if (weave === 'boucle' || weave === 'knit') { for (let i = 0; i < 900; i++) { const v = 90 + R() * 120 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(R() * w, R() * h, 1.5 + R() * (weave === 'boucle' ? 4 : 2), 0, 7); g.fill(); } }
      else if (weave === 'velvet') { for (let i = 0; i < 2500; i++) { const v = 110 + R() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(R() * w, R() * h, 1, 2); } }
      else { const s = weave === 'linen' ? 4 : 8; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { const v = ((x / s + y / s) % 2 ? 150 : 100) + (R() - 0.5) * (weave === 'linen' ? 70 : 30) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, s, s); } }
    }, [sc, sc]); bump.colorSpace = THREE.NoColorSpace;
    const map = canvasTex(128, 128, (g, w, h) => { g.fillStyle = hex(color); g.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { g.fillStyle = R() < 0.5 ? shade(color, 0.86 + R() * 0.1) : shade(color, 1.04 + R() * 0.1); g.globalAlpha = 0.35; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } g.globalAlpha = 1; }, [sc, sc]);
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, bumpMap: bump, bumpScale: weave === 'boucle' ? 1.6 : 0.9, roughness: o.rough ?? (weave === 'velvet' ? 0.75 : 0.95), metalness: 0 });
  });
}

const METALS = { steel: [0xb9bdc2, 0.32, 1], chrome: [0xe8eaec, 0.08, 1], black: [0x1d1e20, 0.42, 0.85], brass: [0xc9a252, 0.28, 1], white: [0xf0f0ee, 0.4, 0.35], alu: [0xc8cbce, 0.45, 0.9], copper: [0xb87449, 0.3, 1], gold: [0xd4af61, 0.25, 1] };
export function metal(kind = 'steel') { const [c, r, m] = METALS[kind] || METALS.steel; return cached('metal:' + kind, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })); }
export function lacquer(color = 0xf2f1ec, o = {}) { return cached(`lac:${hex(color)}:${o.rough ?? 0.35}`, () => new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.35, metalness: 0 })); }
export function plastic(color = 0xf2f1ec, o = {}) { return cached(`pla:${hex(color)}:${o.rough ?? 0.5}`, () => new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.5, metalness: 0 })); }
export function ceramic(color = 0xf7f6f2) { return cached('cer:' + hex(color), () => new THREE.MeshStandardMaterial({ color, roughness: 0.18, metalness: 0 })); }
export function paper(color = 0xf6f1e4) { return cached('pap:' + hex(color), () => new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, side: THREE.DoubleSide })); }
export function leaf(color = 0x3d7a3a) { return cached('leaf:' + hex(color), () => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, side: THREE.DoubleSide })); }
export function glass(tint = 0xcfe3ee, opacity = 0.22) {
  return cached(`glass:${hex(tint)}:${opacity}`, () => { const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.05, metalness: 0, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 }); m.userData.noShadow = true; return m; });
}
export function glow(color = 0xffe2b0, strength = 1.2) { return cached(`glow:${hex(color)}:${strength}`, () => Object.assign(new THREE.MeshStandardMaterial({ color: 0xfff6e6, emissive: color, emissiveIntensity: strength, roughness: 0.9 }), { userData: { glow: strength } })); }
export function stone(kind = 'grey', o = {}) {
  const base = { grey: 0x9c9c98, light: 0xd8d5cd, dark: 0x4f5052, terrazzo: 0xd9d4c8, sand: 0xcbbfa8 }[kind] ?? kind;
  return cached(`stone:${hex(base)}:${kind}:${o.scale ?? 2}`, () => {
    const R = rng(new THREE.Color(base).getHex() + 11);
    const map = canvasTex(256, 256, (g, w, h) => { g.fillStyle = hex(base); g.fillRect(0, 0, w, h);
      for (let i = 0; i < (kind === 'terrazzo' ? 500 : 1800); i++) { g.globalAlpha = kind === 'terrazzo' ? 0.8 : 0.25; g.fillStyle = kind === 'terrazzo' ? ['#8a8f96', '#c9a37c', '#5d6166', '#f3efe6'][i % 4] : (R() < 0.5 ? shade(base, 0.8) : shade(base, 1.15)); const s = kind === 'terrazzo' ? 2 + R() * 6 : 1 + R() * 2; g.beginPath(); g.ellipse(R() * w, R() * h, s, s * (0.5 + R() * 0.6), R() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; }, [o.scale ?? 2, o.scale ?? 2]);
    return new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: o.rough ?? 0.75, metalness: 0 });
  });
}
// A lamp's real light source.  Off (invisible) by day; the app shows every light with userData.lamp in evening mode.
export function lampLight(parent, x, y, z, o = {}) {
  const l = new THREE.PointLight(o.color ?? 0xffd9a0, o.power ?? 1.2, o.distance ?? 4.5, 1.6);
  l.position.set(x, y, z); l.userData.lamp = o.power ?? 1.2; l.visible = false; l.castShadow = false; parent.add(l); return l;
}
// thin tube along a list of [x, y, z] points (cables, plant stems, chair frames)
export function tube(points, r, m, seg = 24, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, radial, false), m); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
// Scale/shift a finished group so that its bounding box is exactly size [w, d, h] with the origin at the bottom centre.
// Use it as the last line of a builder when the shape is organic (plants, cushions): return fit(g, ctx.size).
export function fit(g, size, o = {}) {
  g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g), s = bb.getSize(new THREE.Vector3());
  const k = o.uniform ? Math.min(size[0] / s.x, size[1] / s.z, size[2] / s.y) : null;
  const sx = k ?? size[0] / (s.x || 1), sy = k ?? size[2] / (s.y || 1), sz = k ?? size[1] / (s.z || 1);
  const wrap = new THREE.Group(); const c = bb.getCenter(new THREE.Vector3());
  g.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z)); const inner = new THREE.Group(); inner.add(g); inner.scale.set(sx, sy, sz); wrap.add(inner); return wrap;
}
