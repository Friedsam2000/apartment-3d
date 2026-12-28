// Apartment 3D playground: textured room shell, every piece of furniture as its own object; move, turn, add, remove, compare layouts.
// Model axes: x east, y north, z up (metres). three.js axes: X = x, Y = z (up), Z = -y.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as common from './common.js';

const MODEL = window.MODEL, LAYOUTS = window.LAYOUTS || {};
const ROOMS = MODEL.rooms.map(r => ({ ...r, poly: r.polygon }));
const POLY = ROOMS[0].poly, CEIL = ROOMS[0].ceiling_height;
const hash = new URLSearchParams(location.hash.slice(1));
const to3 = (x, y, z = 0) => new THREE.Vector3(x, z, -y);
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const norm360 = a => ((a % 360) + 360) % 360;
const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = { get(k) { try { return localStorage.getItem('apt3d.' + k); } catch (e) { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem('apt3d.' + k) : localStorage.setItem('apt3d.' + k, v); } catch (e) { } } };
// phone mode (iPhone, also inside the Documents by Readdle browser): touch UI, lighter rendering. Force with #mobile=1 / #mobile=0.
const SIMPLE_REQ = !hash.has('full');
// web page: 3D view, draft picker, icon buttons, on the phone too
const CLEAN = !!window.APT_WEB && SIMPLE_REQ;
const MOBILE = hash.has('mobile') ? hash.get('mobile') === '1' : (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600);
let quality = hash.get('q') || store.get('q') || (MOBILE ? 'low' : 'high');           // low | normal | high

// ====================================================================================================== renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
renderer.localClippingEnabled = true;
document.body.appendChild(renderer.domElement);
const cvs = renderer.domElement; cvs.style.cssText = 'position:fixed;inset:0;touch-action:none;outline:none';
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
const controls = new OrbitControls(camera, cvs);
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = Math.PI * 0.499; controls.minDistance = 0.05; controls.maxDistance = 40; controls.zoomToCursor = true;
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };   // the left button is only for furniture; W A S D move the view

// sky dome (gradient) so that windows and the open dollhouse view have a calm backdrop
const skyTex = (top, mid, bot) => common.canvasTex(8, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(0.5, mid); gr.addColorStop(0.52, bot); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const SKY = { day: skyTex('#9db9d8', '#e9eef2', '#cfd3d6'), evening: skyTex('#0f1524', '#2b2f45', '#1a1c22') };
const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), new THREE.MeshBasicMaterial({ map: SKY.day, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }));
sky.userData.noAO = true; sky.renderOrder = -10; scene.add(sky);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.5;

const hemi = new THREE.HemisphereLight(0xfffaf2, 0x8c8780, 0.85); scene.add(hemi);
const amb = new THREE.AmbientLight(0xffffff, 0.25); scene.add(amb);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
sun.castShadow = true; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 0.5, far: 34 });
sun.position.copy(to3(1.2, -5.5, 10)); sun.target.position.copy(to3(3.1, 3.6, 0)); scene.add(sun, sun.target);
const spotGroup = new THREE.Group(); scene.add(spotGroup); const spots = [];

// ====================================================================================================== room shell
let shell = null;
try {
  const arch = window.__ARCH_MOD__; if (!arch) throw new Error('no arch module');
  shell = arch.buildShell(MODEL, { THREE, ...common, C: common.C });
  scene.add(shell.group); shell.group.traverse(o => { if (o.isMesh) o.castShadow = false; });
} catch (e) { console.warn('no shell', e); addFallbackShell(); }
function addFallbackShell() {
  const g = new THREE.Group();
  for (const r of ROOMS) { const s = new THREE.Shape(r.poly.map(p => new THREE.Vector2(p[0], p[1]))); const fl = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshStandardMaterial({ color: 0xa8957f })); fl.rotation.x = -Math.PI / 2; fl.position.y = r.floor_z || 0; fl.receiveShadow = true; g.add(fl); }
  scene.add(g); shell = { group: g };
}
// ceiling downlights: every disc glows, but only a few real lights are used (merged by neighbourhood) to keep the laptop GPU cool
(function makeSpots() {
  const L = (shell.lights || []).map(l => ({ p: l.position.clone(), k: l.intensity ?? 1 })); const groups = [];
  for (const l of L) { let g = groups.find(g => g.p.distanceTo(l.p) < 1.7 && g.n < 3); if (!g) { g = { p: l.p.clone(), n: 0, k: 0, sum: new THREE.Vector3() }; groups.push(g); } g.sum.add(l.p); g.n++; g.k += l.k; g.p.copy(g.sum).divideScalar(g.n); }
  for (const g of groups) { const p = new THREE.PointLight(0xffdfb5, 0, 8, 1.5); p.position.copy(g.p); p.position.y -= 0.12; p.userData.base = 1.5 * g.k; spotGroup.add(p); spots.push(p); }
})();

// ====================================================================================================== geometry helpers
const WALLSEGS = [];           // every room edge with its inward normal
for (const r of ROOMS) {
  const P = r.poly; let area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const ccw = area > 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const n = ccw ? [-u[1], u[0]] : [u[1], -u[0]]; WALLSEGS.push({ a, b, u, n, L, room: r.id, outdoor: !!r.outdoor }); }
}
function inPoly(pt, poly = POLY) {
  let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  } return c;
}
const roomAt = pt => ROOMS.find(r => inPoly(pt, r.poly)) || null;
const floorZ = (x, y) => { const r = roomAt([x, y]); return r ? (r.floor_z || 0) : 0; };
function segDist(p, a, b) { const abx = b[0] - a[0], aby = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / (abx * abx + aby * aby))); return Math.hypot(p[0] - a[0] - t * abx, p[1] - a[1] - t * aby); }
function distToPoly(pt, poly = POLY) { let best = 1e9; for (let i = 0; i < poly.length; i++) best = Math.min(best, segDist(pt, poly[i], poly[(i + 1) % poly.length])); return best; }
const nearAnyRoom = (pt, tol) => ROOMS.some(r => inPoly(pt, r.poly) || distToPoly(pt, r.poly) < tol);
function rayToWall(o, d) {
  let best = null;
  for (const s of WALLSEGS) {
    const a = s.a, b = s.b, ex = b[0] - a[0], ey = b[1] - a[1], den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - o[0]) * ey - (a[1] - o[1]) * ex) / den, q = ((a[0] - o[0]) * d[1] - (a[1] - o[1]) * d[0]) / den;
    if (t > 1e-6 && q >= -1e-6 && q <= 1 + 1e-6 && (best === null || t < best)) best = t;
  } return best;
}
function rectCorners(p, margin = 0) {
  const [w, d] = p.size, a = rad(p.yaw), u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)];
  const hw = w / 2 + margin, hd = d / 2 + margin;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [p.x + u[0] * hw * sx + v[0] * hd * sy, p.y + u[1] * hw * sx + v[1] * hd * sy]);
}
function convexOverlap(A, B, minDepth = 0.03) {     // true when two convex polygons interpenetrate by more than minDepth (m)
  let depth = 1e9;
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], nx = b[1] - a[1], ny = a[0] - b[0], L = Math.hypot(nx, ny); if (L < 1e-9) continue;
    let mnA = 1e9, mxA = -1e9, mnB = 1e9, mxB = -1e9;
    for (const q of A) { const t = q[0] * nx + q[1] * ny; mnA = Math.min(mnA, t); mxA = Math.max(mxA, t); }
    for (const q of B) { const t = q[0] * nx + q[1] * ny; mnB = Math.min(mnB, t); mxB = Math.max(mxB, t); }
    depth = Math.min(depth, (Math.min(mxA, mxB) - Math.max(mnA, mnB)) / L);
    if (depth < minDepth) return false;
  }
  return depth >= minDepth;
}
function pointInConvex(c, R) { let s = 0; for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length], cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(cr) < 1e-12) continue; if (s === 0) s = Math.sign(cr); else if (Math.sign(cr) !== s) return false; } return true; }
const frontVec = p => { const a = rad(p.yaw); return [Math.sin(a), -Math.cos(a)]; };
const topZ = p => p.z0 + p.size[2];

// ====================================================================================================== pieces
const BUILDERS = {}, CATALOG = {};
for (const m of window.__PART_MODS__ || []) { Object.assign(BUILDERS, m.builders || {}); for (const c of m.catalog || []) if (c && c.key) CATALOG[c.key] = c; }
const pieces = {};        // id -> piece
const piecesGroup = new THREE.Group(); scene.add(piecesGroup);
const missing = new Set();
const cat = p => p.item.category || 'other';
const isRug = p => cat(p) === 'rug';
const isFlat = p => cat(p) === 'textile' || cat(p) === 'paint';     // curtains, cushions, a painted wall area: never in the way of anything
const isWallMount = p => p.item.mount === 'wall';
const isCeilMount = p => p.item.mount === 'ceiling';
const isSmall = p => !!p.item.small;
const isPlatform = p => !!p.item.walkable && !isRug(p);
const label = p => p.item.label || p.item.id;

function buildGroup(it, size) {
  const key = it.builder || it.id.replace(/\d+$/, ''); let g = null;
  if (BUILDERS[key]) { try { g = BUILDERS[key]({ size, item: it, opts: it.opts || {}, THREE, ...common, C: common.C }); } catch (e) { console.error('builder ' + key, e); } }
  if (!g) { missing.add(key); g = common.group(); g.add(common.boxB(size[0], size[2], size[1], common.mat(0xd9a0a0, { opacity: 0.85 }))); }
  const rug = it.category === 'rug';
  if (hash.get('merge') !== '0') compact(g);
  g.traverse(o => {
    if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; const soft = ms.some(m => m && (m.transparent || (m.userData && m.userData.noShadow) || (m.emissiveIntensity > 0.5 && m.emissive && m.emissive.getHex() !== 0))); o.castShadow = !soft && !rug; o.receiveShadow = true; if (ms.some(m => m && m.transparent)) o.userData.noAO = true; }
    if (o.isPointLight) { o.userData.lamp = o.userData.lamp ?? o.intensity; o.visible = lightMode !== 'day'; o.intensity = o.userData.lamp * (lightMode === 'cosy' ? 1.5 : 1.1); o.castShadow = false; }
    else if (o.isMesh && o.material && o.material.userData && o.material.userData.glow) o.material.emissiveIntensity = o.material.userData.glow * (lightMode === 'day' ? 0.12 : 1);
  });
  return g;
}
// One piece is built from dozens of small meshes. Merging those that share a material cuts the draw calls to a fraction (smooth on a laptop GPU).
function compact(g) {
  try {
    g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), buckets = new Map(), drop = [], m4 = new THREE.Matrix4();
    g.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !o.material || o.material.vertexColors || o.children.length || o.userData.keep) return;
      const src = o.geometry; if (!src || !src.attributes.position || src.attributes.position.isInterleavedBufferAttribute || Object.keys(src.morphAttributes || {}).length) return;
      for (let q = o; q; q = q.parent) { if (!q.visible) return; if (q === g) break; }
      const geo = src.index ? src.toNonIndexed() : src.clone();
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      for (const k of ['position', 'normal', 'uv']) { const at = geo.attributes[k]; if (at.isInterleavedBufferAttribute || !(at.array instanceof Float32Array) || at.normalized) geo.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: at.count * at.itemSize }, (_, i) => at.getComponent(Math.floor(i / at.itemSize), i % at.itemSize)), at.itemSize)); }
      m4.multiplyMatrices(inv, o.matrixWorld); geo.applyMatrix4(m4);
      if (m4.determinant() < 0) for (const k of ['position', 'normal', 'uv']) { const at = geo.attributes[k], n = at.itemSize, A = at.array; for (let i = 0; i + 3 * n <= A.length; i += 3 * n) for (let j = 0; j < n; j++) { const t = A[i + n + j]; A[i + n + j] = A[i + 2 * n + j]; A[i + 2 * n + j] = t; } }
      geo.clearGroups(); geo.morphAttributes = {};
      const key = o.material.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + (o.userData.noAO ? 1 : 0) + (o.userData.noShadow ? 1 : 0) + '|' + o.renderOrder;
      let b = buckets.get(key); if (!b) buckets.set(key, b = { geos: [], o }); b.geos.push(geo); drop.push(o);
    });
    if (drop.length < 3) return;
    const made = [];
    for (const b of buckets.values()) { const geo = b.geos.length > 1 ? mergeGeometries(b.geos, false) : b.geos[0]; if (!geo) throw new Error('merge failed'); const m = new THREE.Mesh(geo, b.o.material); m.castShadow = b.o.castShadow; m.receiveShadow = b.o.receiveShadow; m.renderOrder = b.o.renderOrder; Object.assign(m.userData, b.o.userData); made.push(m); }
    for (const o of drop) o.parent.remove(o);
    for (const m of made) g.add(m);
  } catch (e) { console.warn('compact', e); }
}
function makePiece(it, added) {
  const root = new THREE.Group(); root.name = it.id; root.userData.id = it.id;
  const size = it.size.slice();
  const g = buildGroup(it, size); root.add(g); piecesGroup.add(root);
  const p = { item: it, id: it.id, root, g, x: it.position[0], y: it.position[1], z0: it.position[2] || 0, yaw: it.yaw_deg || 0, size, added: !!added, removed: false, on: it.on || null, flag: null };
  pieces[it.id] = p; place(p); return p;
}
function rebuild(p) { p.root.remove(p.g); p.size = p.item.size.slice(); p.g = buildGroup(p.item, p.size); p.root.add(p.g); place(p); }
function place(p) { p.root.position.set(p.x, p.z0 + (p.lift || 0), -p.y); p.root.rotation.y = rad(p.yaw); p.root.visible = !p.removed && !p.hideW; }
function dropPiece(p) { piecesGroup.remove(p.root); delete pieces[p.id]; }
let lightMode = 'day';
for (const it of [...MODEL.fixtures.map(f => ({ ...f, fixture: true })), ...MODEL.furniture.map(f => ({ ...f }))]) makePiece(it, false);
const BASE = Object.fromEntries(Object.values(pieces).map(p => [p.id, { x: p.x, y: p.y, z0: p.z0, yaw: p.yaw, on: p.on, opts: clone(p.item.opts) || null, size: p.size.slice() }]));
const active = () => Object.values(pieces).filter(p => !p.removed);
const childrenOf = p => active().filter(c => c.on === p.id);
const movable = p => p.item.movable !== false || unlockFixed;
let unlockFixed = false;

// where a piece rests: small things sit on the furniture under them, everything else on the floor of its room or on a step tier
function supportUnder(p) {
  if (isWallMount(p) || isCeilMount(p)) return null;
  let best = null;
  for (const q of active()) {
    if (q === p || q.on === p.id || isRug(q) || isWallMount(q) || isCeilMount(q)) continue;
    if (isSmall(p) ? (isSmall(q) && !isPlatform(q)) : !isPlatform(q)) continue;
    const t = topZ(q); if (t > 2.0) continue;
    if (!pointInConvex([p.x, p.y], rectCorners(q, 0.01))) continue;
    if (q.item.clearance_under && p.size[2] <= q.item.clearance_under && !isSmall(p)) continue;
    if (!best || t > topZ(best)) best = q;
  }
  return best;
}
// Small things on seats and beds rest on the real surface under them (the seat cushion, the duvet), not on the top of the
// piece's outer box, which for a sofa is the backrest: a few rays straight down onto its mesh around the small thing's middle.
const SOFT_TOP = new Set(['seating', 'bed', 'sofa', 'armchair', 'chair', 'bench', 'stool', 'outdoor']);
const downRay = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
function restZ(s, p) {
  if (!SOFT_TOP.has(cat(s))) return topZ(s);
  place(s); s.root.updateMatrixWorld(true);
  const top = topZ(s) + 0.3; let best = null;
  for (const [dx, dy] of [[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]]) {
    downRay.set(to3(p.x + dx, p.y + dy, top), DOWN); downRay.far = top - s.z0;
    const h = downRay.intersectObject(s.root, true).find(h => h.object.isMesh);
    if (h && (best === null || h.point.y > best)) best = h.point.y;
  }
  return best === null ? topZ(s) : Math.min(topZ(s), Math.max(s.z0, best));
}
function settle(p) {
  if (isCeilMount(p)) { p.z0 = CEIL - p.size[2]; p.on = null; return; }
  if (isWallMount(p)) { p.on = null; return; }
  if (p.zManual) return;
  const s = supportUnder(p);
  if (s) { p.z0 = isSmall(p) ? restZ(s, p) : topZ(s); p.on = s.id; } else { p.z0 = floorZ(p.x, p.y); p.on = null; }
}
function moveChildren(p, dx, dy, dyaw, dz = 0) {
  for (const c of childrenOf(p)) {
    if (dyaw) { const a = rad(dyaw), rx = c.x - p.x, ry = c.y - p.y; c.x = p.x + rx * Math.cos(a) - ry * Math.sin(a); c.y = p.y + rx * Math.sin(a) + ry * Math.cos(a); c.yaw = norm360(c.yaw + dyaw); }
    else { c.x += dx; c.y += dy; }
    c.z0 += dz; place(c); moveChildren(c, dx, dy, dyaw, dz);
  }
}
function movePiece(p, nx, ny) {
  const dx = nx - p.x, dy = ny - p.y, z = p.z0; p.x = nx; p.y = ny; settle(p); place(p); moveChildren(p, dx, dy, 0, p.z0 - z);
}

// ====================================================================================================== checks
const issues = []; let walkInfo = { ok: true }; let stats = {};
const DOORS = MODEL.openings.filter(o => o.type === 'door').map(o => {
  const w = MODEL.walls.find(w => w.id === o.wall), s = w.start, e = w.end, L = Math.hypot(e[0] - s[0], e[1] - s[1]), u = [(e[0] - s[0]) / L, (e[1] - s[1]) / L];
  const n = [-u[1], u[0]], c = [s[0] + u[0] * o.offset, s[1] + u[1] * o.offset], W = o.width;
  let sign = (o.swing || {}).normal_sign; if (sign === undefined || sign === null) sign = inPoly([c[0] + n[0] * 0.3, c[1] + n[1] * 0.3]) ? 1 : -1;
  const j0 = [c[0] - u[0] * W / 2, c[1] - u[1] * W / 2], j1 = [c[0] + u[0] * W / 2, c[1] + u[1] * W / 2];
  let zone;
  if (o.swing && o.swing.hinge) {     // quarter disc swept by the leaf
    const H = o.swing.hinge === 'start' ? j0 : j1, dirC = o.swing.hinge === 'start' ? u : [-u[0], -u[1]], dirO = [n[0] * sign, n[1] * sign];
    zone = [H]; for (let i = 0; i <= 8; i++) { const t = i / 8 * rad(o.swing.max_deg || 90); zone.push([H[0] + (dirC[0] * Math.cos(t) + dirO[0] * Math.sin(t)) * W, H[1] + (dirC[1] * Math.cos(t) + dirO[1] * Math.sin(t)) * W]); }
  } else zone = [j0, j1, [j1[0] + n[0] * sign * W, j1[1] + n[1] * sign * W], [j0[0] + n[0] * sign * W, j0[1] + n[1] * sign * W]];
  return { o, c, u, n, sign, w: W, zone, z0: o.sill || 0, z1: (o.sill || 0) + o.height, assumed: !o.swing || !!o.swing.assumed, name: o.id.replace('door_', '') };
});
// clear space a piece needs in front of it (door swing of a wardrobe, standing room at the kitchen): depth in metres
const CLEAR = { wardrobe_unit: 0.5, wardrobe: 0.5, kitchen_base: 0.6 };
// which sides of a piece a person must be able to reach (one of them is enough)
function accessSides(p) {
  const b = p.item.builder || p.id, c = cat(p);
  if (isSmall(p) || isWallMount(p) || isCeilMount(p) || isRug(p) || p.item.light || isPlatform(p) || p.on) return [];
  if (p.item.fixture && !CLEAR[b]) return [];
  if (active().some(q => q !== p && q.item.clearance_under && topZ(p) <= q.z0 + q.item.clearance_under + 0.005 && pointInConvex([p.x, p.y], rectCorners(q)))) return [];      // stored under the bed or a table
  if (p.item.room && p.item.room !== 'main') return [];
  if (c === 'bed') return ['left', 'right', 'front'];
  if (c === 'table') return ['left', 'right', 'front', 'back'];
  if (['storage', 'kitchen_counter', 'seating', 'chair', 'instrument'].includes(c) || CLEAR[b]) return ['front'];
  return [];
}
function accessPoint(p, side, off = 0.4) {
  const a = rad(p.yaw), u = [Math.cos(a), Math.sin(a)], f = frontVec(p), [w, d] = p.size;
  if (side === 'front') return [p.x + f[0] * (d / 2 + off), p.y + f[1] * (d / 2 + off)];
  if (side === 'back') return [p.x - f[0] * (d / 2 + off), p.y - f[1] * (d / 2 + off)];
  if (side === 'left') return [p.x - u[0] * (w / 2 + off), p.y - u[1] * (w / 2 + off)];
  return [p.x + u[0] * (w / 2 + off), p.y + u[1] * (w / 2 + off)];
}
function clearZone(p) {
  const depth = CLEAR[p.item.builder || p.id]; if (!depth) return null;
  const a = rad(p.yaw), u = [Math.cos(a), Math.sin(a)], f = frontVec(p), [w, d] = p.size, hw = w / 2 - 0.02;
  const c0 = [p.x + f[0] * d / 2, p.y + f[1] * d / 2];
  return [[c0[0] - u[0] * hw, c0[1] - u[1] * hw], [c0[0] + u[0] * hw, c0[1] + u[1] * hw], [c0[0] + u[0] * hw + f[0] * depth, c0[1] + u[1] * hw + f[1] * depth], [c0[0] - u[0] * hw + f[0] * depth, c0[1] - u[1] * hw + f[1] * depth]];
}
const walkBlocker = p => !isRug(p) && !isPlatform(p) && !p.item.light && !isCeilMount(p) && p.z0 < 0.9 && topZ(p) > 0.25 && p.size[2] > 0.12;
const replacementOf = p => Object.values(pieces).find(q => q.added && !q.removed && q.item.replaces === p.id) || null;
// Pieces whose real shape is thinner than their box, as boxes in the piece's own frame:
// [middle across the width, middle across the depth, width, depth, bottom, top], all in metres, z from the piece's floor.
// The digital piano on its X stand is the case this was written for: below the keyboard there is only the stand, so the
// ends of the keyboard overhang whatever stands beside it without touching it.
const SOLID_PARTS = {
  piano_p225_x: ([w, d, h]) => { const s = w / 1.326, hb = Math.min(0.129 * s, h * 0.5), top = h - hb;
    return [[0, 0, Math.min(0.74 * s, w * 0.7) + 0.05, d, 0, top], [0, 0, w, Math.min(0.272 * s, d), top, h]]; },
};
function solids(p) {
  const f = SOLID_PARTS[p.item.builder || p.id];
  if (!f) return [{ c: rectCorners(p), z0: p.z0, z1: topZ(p) }];
  const a = rad(p.yaw), u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)];
  return f(p.size).map(([cu, cv, w, d, z0, z1]) => {
    const cx = p.x + u[0] * cu + v[0] * cv, cy = p.y + u[1] * cu + v[1] * cv;
    return { c: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [cx + u[0] * w / 2 * sx + v[0] * d / 2 * sy, cy + u[1] * w / 2 * sx + v[1] * d / 2 * sy]), z0: p.z0 + z0, z1: p.z0 + z1 };
  });
}
const solidsOverlap = (a, b) => solids(a).some(A => solids(b).some(B => Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0) > 0.02 && convexOverlap(A.c, B.c)));
// Rugs that overlap lie ON each other, not in each other: the smaller one goes on top, a few millimetres up,
// so the two never flicker where they cross. Only the picture moves; the rug still lies on the floor.
function stackRugs() {
  const rugs = active().filter(isRug).sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]), done = [];
  for (const p of rugs) {
    const c = rectCorners(p); let lift = 0;
    for (const q of done) if (convexOverlap(c, q.c, 0.004)) lift = Math.max(lift, (q.p.lift || 0) + 0.004);
    if (lift !== (p.lift || 0)) { p.lift = lift; place(p); }
    done.push({ p, c });
  }
}
function runChecks() {
  issues.length = 0;
  const list = active();
  stackRugs();
  for (const p of list) p.flag = null;
  const add = (level, kind, ids, text) => { issues.push({ level, kind, ids, text }); for (const id of ids) { const p = pieces[id]; if (p && level !== 'note' && p.flag !== 'bad') p.flag = level; } };
  // 0) must-have pieces (item.required in the model) may only leave when an added piece replaces them (add entry with replaces: id)
  for (const p of Object.values(pieces)) if (!p.added && p.removed && p.item.required && !replacementOf(p)) add('bad', 'required', [], label(p) + ' is a must-have and is missing in this layout.');
  // 1) inside the flat
  for (const p of list) {
    const cs = rectCorners(p), r = roomAt([p.x, p.y]) || ROOMS.find(r => distToPoly([p.x, p.y], r.poly) < 0.1);
    if (!r || !cs.every(c => inPoly(c, r.poly) || distToPoly(c, r.poly) < 0.04)) { add('bad', 'outside', [p.id], `${label(p)} reaches through a wall or outside the flat`); continue; }
    const inner = rectCorners(p, -0.04); if (r.poly.some(v => pointInConvex(v, inner))) add('bad', 'outside', [p.id], `${label(p)} cuts through a wall corner`);
  }
  // 2) collisions
  const rects = new Map(list.map(p => [p, rectCorners(p)]));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (isRug(a) || isRug(b) || isFlat(a) || isFlat(b)) continue;
    if (a.on === b.id || b.on === a.id || (a.on && a.on === b.on && isSmall(a) && isSmall(b) && false)) continue;
    if (Math.min(topZ(a), topZ(b)) - Math.max(a.z0, b.z0) <= 0.02) continue;
    if ((a.item.light && ['table', 'instrument'].includes(cat(b))) || (b.item.light && ['table', 'instrument'].includes(cat(a)))) continue;
    if ((a.item.clearance_under && topZ(b) <= a.z0 + a.item.clearance_under + 0.005) || (b.item.clearance_under && topZ(a) <= b.z0 + b.item.clearance_under + 0.005)) continue;
    if (a.item.fixture && b.item.fixture) continue;
    if (solidsOverlap(a, b)) add('bad', 'collision', [a.id, b.id], `${label(a)} overlaps ${label(b)}`);
  }
  // 3) door swings and clear zones
  for (const D of DOORS) for (const p of list) {
    if (isRug(p) || isFlat(p) || isWallMount(p) && p.size[1] < 0.06) continue;
    if (Math.min(topZ(p), D.z1) - Math.max(p.z0, D.z0) <= 0.02) continue;
    if (convexOverlap(D.zone, rects.get(p), 0.02)) add(D.assumed ? 'note' : 'warn', 'door', [p.id], `${label(p)} is in the swing of the ${D.name} door` + (D.assumed ? ' (door side assumed)' : ''));
  }
  const zones = [];
  for (const p of list) { const z = clearZone(p); if (!z) continue; let blocked = false;
    for (const q of list) { if (q === p || !walkBlocker(q) || CLEAR[q.item.builder || q.id] && q.item.fixture && p.item.fixture) continue; if (convexOverlap(z, rects.get(q), 0.2)) { blocked = true; add('warn', 'clear', [q.id, p.id], `${label(q)} blocks the space in front of ${label(p)}`); } }
    zones.push({ z, blocked }); }
  // 4) walking: grid flood fill in the main room, 60 cm lane = 30 cm clearance from every obstacle
  const xs = POLY.map(q => q[0]), ys = POLY.map(q => q[1]);
  const R = 0.05, x0 = Math.min(...xs), y0 = Math.min(...ys), nx = Math.ceil((Math.max(...xs) - x0) / R), ny = Math.ceil((Math.max(...ys) - y0) / R);
  const free = new Uint8Array(nx * ny), open = new Uint8Array(nx * ny);
  const blk = list.filter(walkBlocker), wide = blk.map(p => rectCorners(p, 0.3)), tight = blk.map(p => rects.get(p));
  let nOpen = 0, nAll = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = [x0 + (i + 0.5) * R, y0 + (j + 0.5) * R]; if (!inPoly(c)) continue; nAll++;
    let o = 1; for (const B of tight) if (pointInConvex(c, B)) { o = 0; break; } open[j * nx + i] = o; nOpen += o;
    if (!o || distToPoly(c) < 0.28) continue;
    let ok = 1; for (const B of wide) if (pointInConvex(c, B)) { ok = 0; break; } free[j * nx + i] = ok;
  }
  const entr = DOORS.find(d => d.o.entrance) || DOORS[0];
  const start = [entr.c[0] + entr.n[0] * entr.sign * 0.5, entr.c[1] + entr.n[1] * entr.sign * 0.5];
  const seen = new Uint8Array(nx * ny); const q = []; const idx = (x, y) => [Math.floor((x - x0) / R), Math.floor((y - y0) / R)];
  const near = (x, y, rr) => { const [i, j] = idx(x, y); for (let r = 0; r <= rr; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny && free[b * nx + a]) return [a, b]; } return null; };
  const s0 = near(start[0], start[1], 8); if (s0) { q.push(s0); seen[s0[1] * nx + s0[0]] = 1; }
  let nSeen = 0;
  while (q.length) { const [i, j] = q.pop(); nSeen++; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny && free[b * nx + a] && !seen[b * nx + a]) { seen[b * nx + a] = 1; q.push([a, b]); } } }
  const reach = pt => { if (!inPoly(pt)) return false; const [ci, cj] = idx(pt[0], pt[1]); for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) { const a = ci + di, b = cj + dj; if (a >= 0 && b >= 0 && a < nx && b < ny && seen[b * nx + a]) return true; } return false; };
  for (const p of list) { const sides = accessSides(p); if (!sides.length || !inPoly([p.x, p.y])) continue;
    if (!sides.some(s => reach(accessPoint(p, s)))) add('warn', 'walk', [p.id], `${label(p)} cannot be reached on a 60 cm wide path from the entrance`); }
  for (const D of DOORS) if (!D.o.entrance) { const pt = [D.c[0] + D.n[0] * D.sign * 0.45, D.c[1] + D.n[1] * D.sign * 0.45], inside = inPoly(pt) ? pt : [D.c[0] - D.n[0] * D.sign * 0.45, D.c[1] - D.n[1] * D.sign * 0.45];
    if (inPoly(inside) && !reach(inside)) add('warn', 'walk', [], `the ${D.name} door cannot be reached on a 60 cm wide path`); }
  walkInfo = { nx, ny, R, x0, y0, free, seen, zones };
  const cost = Object.values(pieces).filter(p => p.added && !p.removed).reduce((s, p) => s + (+p.item.price || 0), 0) + (current.shopping_extra || []).reduce((s, e) => s + (+e.price || 0), 0);
  stats = { floor_m2: +(nAll * R * R).toFixed(1), free_m2: +(nOpen * R * R).toFixed(1), walk_m2: +(nSeen * R * R).toFixed(1), pieces: list.length, added: list.filter(p => p.added).length, removed: Object.values(pieces).filter(p => p.removed).length, cost: Math.round(cost) };
  refreshOverlays(); renderIssues(); invalidate();
}

// ====================================================================================================== overlays
const overlay = new THREE.Group(); scene.add(overlay);
const outlineMats = { bad: new THREE.LineBasicMaterial({ color: 0xff4444 }), warn: new THREE.LineBasicMaterial({ color: 0xffb020 }), sel: new THREE.LineBasicMaterial({ color: 0xffe14d }) };
let showZones = true, showWalk = false, showDims = true, selected = null;
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffe14d); selBox.visible = false; selBox.material.depthTest = false; selBox.material.transparent = true; selBox.material.opacity = 0.9; selBox.renderOrder = 20; scene.add(selBox);
function flatPoly(pts, color, opacity, z = 0.015) {
  const sh = new THREE.Shape(pts.map(c => new THREE.Vector2(c[0], c[1])));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.y = z; m.userData.noAO = true; return m;       // ShapeGeometry lies in x/y; after the rotation y -> -Z = model y
}
function refreshOverlays() {
  for (const o of overlay.children) { o.geometry && o.geometry.dispose(); } overlay.clear();
  for (const p of active()) {
    const key = p === selected ? 'sel' : CLEAN ? null : p.flag; if (!key) continue;
    const cs = rectCorners(p); const z = (isWallMount(p) || p.z0 > 0.02 ? p.z0 : floorZ(p.x, p.y)) + 0.014;
    overlay.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([...cs, cs[0]].map(c => to3(c[0], c[1], z))), outlineMats[key]));
  }
  if (showZones) {
    for (const D of DOORS) { const blocked = issues.some(i => i.kind === 'door' && i.text.includes(`the ${D.name} door`) && i.level !== 'note'); overlay.add(flatPoly(D.zone, blocked ? 0xff3030 : 0x40c080, D.assumed ? 0.1 : 0.2, Math.max(D.z0, floorZ(D.zone[1][0], D.zone[1][1])) + 0.018 + (D.z0 > 0 ? 0.01 : 0))); }
    for (const Z of walkInfo.zones || []) overlay.add(flatPoly(Z.z, Z.blocked ? 0xff3030 : 0x4aa3ff, 0.13, 0.016));
  }
  if (showWalk && walkInfo.free) {
    const { nx, ny, R, x0, y0, free, seen } = walkInfo;
    const mi = new THREE.InstancedMesh(new THREE.PlaneGeometry(R, R), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }), nx * ny); mi.userData.noAO = true;
    let k = 0; const m4 = new THREE.Matrix4(), col = new THREE.Color(), qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), one = new THREE.Vector3(1, 1, 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = [x0 + (i + 0.5) * R, y0 + (j + 0.5) * R]; if (!inPoly(c)) continue;
      m4.compose(to3(c[0], c[1], 0.02), qt, one); mi.setMatrixAt(k, m4); mi.setColorAt(k, col.set(free[j * nx + i] ? (seen[j * nx + i] ? 0x30d060 : 0xffa030) : 0xd03030)); k++; }
    mi.count = k; overlay.add(mi);
  }
  if (selected && !selected.removed) { selBox.box.setFromObject(selected.root); selBox.visible = true; } else selBox.visible = false;
  renderer.shadowMap.needsUpdate = true; updateDims(); invalidate();
}

// ====================================================================================================== UI skeleton
const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v); } if (html) e.innerHTML = html; return e; };
const css = document.createElement('style'); css.textContent = `
body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font:13px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
input,textarea{-webkit-user-select:text;user-select:text}
button,select,label{touch-action:manipulation;font:inherit}
.b{background:#333a47;color:#e9ecf1;border:0;border-radius:6px;padding:6px 10px;cursor:pointer;white-space:nowrap}
.b:hover{background:#414a5b}.b.on{background:#2f6fb5}.b:disabled{opacity:.4;cursor:default}
.b.pri{background:#2f6fb5}.b.pri:hover{background:#3a80cc}.b.warn{background:#6b3530}
.sel{background:#262b34;color:#e9ecf1;border:1px solid #3d4452;border-radius:6px;padding:5px 6px;max-width:100%}
#aptbar{position:fixed;left:0;right:0;top:0;height:46px;z-index:12;display:flex;align-items:center;gap:6px;padding:0 10px;background:#161920f2;border-bottom:1px solid #2b303a;color:#e9ecf1}
#aptbar .t{font-weight:650;font-size:15px;margin-right:6px}
#aptbar .sep{width:1px;height:24px;background:#353b47;margin:0 4px}
#aptbar .grow{flex:1}
#aptui{position:fixed;left:0;top:46px;bottom:0;width:324px;z-index:11;background:#171a21ee;backdrop-filter:blur(6px);color:#e4e7ec;display:flex;flex-direction:column;border-right:1px solid #2b303a}
#apttabs{display:flex;gap:2px;padding:8px 8px 0}
#apttabs button{flex:1;background:transparent;color:#aab2c0;border:0;border-bottom:2px solid transparent;padding:7px 2px;cursor:pointer;font-weight:600}
#apttabs button.on{color:#fff;border-bottom-color:#4a9df0}
.pane{display:none;overflow:auto;padding:10px;flex:1}.pane.on{display:block}
.pane h3{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#8f99a8;margin:14px 0 6px}
.pane h3:first-child{margin-top:2px}
.pane p{margin:6px 0;line-height:1.42;color:#d5d9e0}
.row{padding:5px 7px;border-radius:5px;cursor:pointer;display:flex;justify-content:space-between;gap:8px;align-items:center}
.row:hover{background:#262b35}.row.sel2{background:#31466a}.row.bad{background:#552a2a}.row.warn{background:#51441f}
.row small,.muted{color:#8f99a8}
.tag{font-size:10.5px;border-radius:9px;padding:1px 7px;background:#2b3240;color:#aeb7c5;white-space:nowrap}
.tag.new{background:#1f4a35;color:#9fe3bd}.tag.gone{background:#4d2a2a;color:#f0b0a8}
.card{background:#222731;border-radius:8px;padding:8px;cursor:pointer;border:1px solid transparent}.card:hover{border-color:#4a9df0}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}.chips button{font-size:12px;padding:4px 9px;border-radius:12px}
.iss{margin:3px 0;padding:5px 7px;border-radius:5px;cursor:pointer;line-height:1.35}.iss.bad{background:#4d2626;color:#ffc2bb}.iss.warn{background:#4a3d1c;color:#ffe0a0}.iss.note{background:#252b36;color:#aeb7c5}
#aptinsp{position:fixed;right:12px;bottom:12px;width:300px;z-index:11;background:#171a21f2;border:1px solid #2b303a;border-radius:10px;padding:10px 12px;color:#e4e7ec;box-shadow:0 6px 24px #0008;display:none;max-height:70vh;overflow:auto}
#aptinsp .g4{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:6px}
#aptinsp .g3{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:6px}
#aptinsp label.f{display:flex;align-items:center;gap:4px;color:#8f99a8;font-size:12px}
#aptinsp input[type=number],#aptinsp input[type=text]{width:100%;box-sizing:border-box;background:#0f1116;color:#e9ecf1;border:1px solid #3d4452;border-radius:5px;padding:4px 5px;font:12px system-ui}
#aptstat{position:fixed;left:336px;bottom:12px;z-index:10;display:flex;gap:8px;align-items:center;color:#dfe3ea;pointer-events:none}
#aptstat span{background:#161920d9;border-radius:14px;padding:5px 11px;pointer-events:auto}
#apthelp{position:fixed;inset:0;z-index:60;background:#000a;display:none;align-items:center;justify-content:center}
#apthelp>div{background:#1b1f27;color:#e4e7ec;border-radius:12px;padding:20px 26px;max-width:640px;max-height:84vh;overflow:auto;line-height:1.5}
#apthelp kbd{background:#333a47;border-radius:4px;padding:1px 6px;font:12px ui-monospace,monospace}
#apttop,#aptscrim{display:none}
body.m #aptbar,body.m #aptstat{display:none}
body.m #aptui{left:0;top:0;bottom:0;width:min(88vw,370px);font-size:15px;transform:translateX(-105%);transition:transform .22s ease;z-index:30;background:#15171bf5;
  padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom) env(safe-area-inset-left);-webkit-overflow-scrolling:touch}
body.m #aptui.open{transform:none}
body.m .b{font-size:15px;padding:10px 10px;min-height:42px}body.m .sel{font-size:16px;padding:8px}
body.m .row{padding:10px 8px}body.m #apttabs button{padding:11px 2px;font-size:15px}
body.m input[type=checkbox]{width:20px;height:20px;vertical-align:-4px;margin-right:6px}
body.m #apttop{display:flex;position:fixed;left:0;right:0;top:0;z-index:20;align-items:center;gap:8px;
  padding:calc(env(safe-area-inset-top) + 6px) calc(env(safe-area-inset-right) + 8px) 6px calc(env(safe-area-inset-left) + 8px);background:linear-gradient(#15171bee,#15171b00);font:15px system-ui;color:#eee}
#apttop button{background:#3a4150ee;color:#eee;border:0;border-radius:10px;font:600 16px system-ui;min-width:44px;height:40px;padding:0 12px}
#apttop .t{flex:1;font-weight:600;text-shadow:0 1px 3px #000}
body.m #aptinsp{left:8px;right:8px;width:auto;bottom:calc(env(safe-area-inset-bottom) + 8px);border-radius:14px;z-index:20;max-height:46vh;font-size:14px}
body.m #aptinsp .b{font-size:16px;min-height:46px;border-radius:10px}
body.m #aptscrim.open{display:block;position:fixed;inset:0;background:#0007;z-index:25}
body.noui #aptbar,body.noui #aptui,body.noui #aptinsp,body.noui #aptstat,body.noui #apttop{display:none!important}
body.simple #aptbar,body.simple #aptui,body.simple #aptinsp,body.simple #aptstat,body.simple #apttop{display:none!important}
#aptmini{position:fixed;left:14px;top:14px;z-index:12;display:none;gap:8px;align-items:center}
body.simple #aptmini{display:flex} body.noui #aptmini,body.noui #apthint,body.noui #aptselchip{display:none!important}
#aptmini select,#aptmini button,#aptselchip button{font:14px system-ui,sans-serif;color:#22252a;background:#fffffff0;border:1px solid #d6d3cc;border-radius:20px;padding:7px 14px;box-shadow:0 1px 4px #0002;cursor:pointer}
#aptmini select{padding-right:10px;max-width:420px}
body.clean #aptmini{left:calc(env(safe-area-inset-left) + 12px);right:calc(env(safe-area-inset-right) + 12px);top:calc(env(safe-area-inset-top) + 12px);pointer-events:none}
body.clean #aptmini>*,body.clean #aptselchip>*{pointer-events:auto}
body.clean #aptmini select{flex:0 1 auto;min-width:0;height:42px;max-width:420px!important;font-size:16px;text-overflow:ellipsis;box-sizing:border-box;border-radius:21px}
body.clean #aptmini button,body.clean #aptselchip button{flex:none;width:42px;height:42px;min-height:0;padding:0;border-radius:50%;font-size:19px;line-height:1}
body.clean #aptselchip{bottom:calc(env(safe-area-inset-bottom) + 18px);padding:5px;border-radius:26px;gap:4px}body.clean #aptselchip button{border-color:transparent;background:transparent}
body.clean #aptmini button,body.clean #aptselchip button{display:flex;align-items:center;justify-content:center}
.askbox{position:fixed;inset:0;z-index:80;background:#0005;display:flex;align-items:flex-start;justify-content:center;padding-top:22vh}.askbox>div{background:#fff;color:#22252a;border-radius:20px;padding:20px;width:min(320px,calc(100vw - 72px));font:16px system-ui,sans-serif;box-shadow:0 8px 40px #0004}
.askbox input{display:block;width:100%;box-sizing:border-box;margin-top:14px;padding:10px 14px;font:16px system-ui,sans-serif;color:#22252a;background:#f4f3f0;border:1px solid #d6d3cc;border-radius:12px}.askrow{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.askrow .b{font:16px system-ui,sans-serif;min-height:42px;padding:0 18px;border-radius:21px;background:#eceae5;color:#22252a;border:0}.askrow .b.pri{background:#22252a;color:#fff}.askrow .b:disabled{opacity:.5}
#aptmini button:disabled{opacity:.45;cursor:default} #aptmini button.dirty{background:#2f6f4e;color:#fff;border-color:#2f6f4e}
#aptselchip{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:12;display:none;gap:8px;align-items:center;background:#fffffff0;border-radius:24px;padding:6px 8px 6px 16px;box-shadow:0 1px 6px #0003;font:14px system-ui,sans-serif;color:#22252a}
#aptselchip button{box-shadow:none;padding:5px 12px}
#apthint{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:11;background:#22252ad9;color:#fff;border-radius:20px;padding:8px 16px;font:13.5px system-ui,sans-serif;transition:opacity .8s;pointer-events:none;white-space:nowrap}
`; document.head.appendChild(css);
if (MOBILE) document.body.classList.add('m');
const bar = el('div', { id: 'aptbar' }); document.body.appendChild(bar);
const ui = el('div', { id: 'aptui' }, `<div id="apttabs"></div><div class="pane" id="pane_design"></div><div class="pane" id="pane_pieces"></div><div class="pane" id="pane_add"></div><div class="pane" id="pane_check"></div>`); document.body.appendChild(ui);
const insp = el('div', { id: 'aptinsp' }); document.body.appendChild(insp);
const statBar = el('div', { id: 'aptstat' }); document.body.appendChild(statBar);
const topbar = el('div', { id: 'apttop' }, '<button id="m_menu">☰</button><span class="t">Wohnung 3D</span><button id="m_status">✔</button><button id="m_top">Top</button><button id="m_iso">3D</button>'); document.body.appendChild(topbar);
const scrim = el('div', { id: 'aptscrim' }); document.body.appendChild(scrim);
const dimLayer = el('div', { style: 'position:fixed;inset:0;pointer-events:none;z-index:4' }); document.body.appendChild(dimLayer);
const helpBox = el('div', { id: 'apthelp' }); document.body.appendChild(helpBox);
function openMenu(v) { ui.classList.toggle('open', v); scrim.classList.toggle('open', v); }
const btn = (txt, fn, parent, cls = '', title = '') => { const b = el('button', { class: 'b ' + cls, title }); b.textContent = txt; b.onclick = fn; parent && parent.appendChild(b); return b; };
function note(text, bad, always) {
  if (CLEAN && !always) return;
  const n = $('apt_note') || document.body.appendChild(el('div', { id: 'apt_note' }));
  n.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top) + 58px);z-index:70;max-width:90vw;background:${bad ? '#5a2320' : '#1f3a2a'};color:#eee;padding:8px 14px;border-radius:8px;font:14px system-ui;box-shadow:0 2px 10px #0008`;
  n.textContent = text; clearTimeout(note.t); note.t = setTimeout(() => n.remove(), 3800);
}
// tabs
const TABS = [['design', 'Design'], ['pieces', 'Pieces'], ['add', 'Add'], ['check', 'Check']];
function showTab(k) { for (const [id] of TABS) { $('pane_' + id).classList.toggle('on', id === k); $('tab_' + id).classList.toggle('on', id === k); } }
for (const [id, name] of TABS) { const b = el('button', { id: 'tab_' + id }); b.textContent = name; b.onclick = () => showTab(id); $('apttabs').appendChild(b); }

// ====================================================================================================== layouts (state, export, import, undo)
// A layout (apartment-layout-v2) = { title, description, concept, notes[], items{id:{x,y,yaw,z,opts}}, remove{id:note}, add[...], style{}, light, shopping_extra[], budget }
let current = { key: '', title: 'Today', description: 'The flat as it was scanned on 18 Dec 2026.', concept: '', notes: [], style: { walls: {} }, shopping_extra: [], budget: null, remove_notes: {} };
let seq = 1;
function uniqueId(base) { let id; do { id = `${base}_${seq++}`; } while (pieces[id]); return id; }
function exportLayout() {
  const items = {}, remove = {}, add = [];
  for (const p of Object.values(pieces)) {
    if (p.added) { if (p.removed) continue; add.push({ id: p.id, builder: p.item.builder, label: p.item.label, category: p.item.category, size: p.item.size.map(v => +v.toFixed(3)), x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z0.toFixed(3), yaw: +p.yaw.toFixed(1), ...(p.item.mount ? { mount: p.item.mount } : {}), ...(p.item.small ? { small: true } : {}), ...(p.item.light ? { light: true } : {}), ...(p.item.walkable ? { walkable: true } : {}), ...(p.zManual ? { zManual: true } : {}), ...(p.item.opts && Object.keys(p.item.opts).length ? { opts: p.item.opts } : {}), ...(p.item.price ? { price: p.item.price } : {}), ...(p.item.ref ? { ref: p.item.ref } : {}), ...(p.item.owner ? { owner: p.item.owner } : {}), ...(p.item.note ? { note: p.item.note } : {}), ...(p.item.replaces ? { replaces: p.item.replaces } : {}) }); continue; }
    const b = BASE[p.id];
    if (p.removed) { remove[p.id] = current.remove_notes[p.id] || ''; continue; }
    const moved = Math.abs(p.x - b.x) > 1e-4 || Math.abs(p.y - b.y) > 1e-4 || Math.abs(norm360(p.yaw) - norm360(b.yaw)) > 1e-3 || Math.abs(p.z0 - b.z0) > 1e-3;
    const optsCh = JSON.stringify(p.item.opts || null) !== JSON.stringify(b.opts);
    if (moved || optsCh) items[p.id] = { x: +p.x.toFixed(3), y: +p.y.toFixed(3), yaw: +p.yaw.toFixed(1), z: +p.z0.toFixed(3), ...(optsCh ? { opts: p.item.opts } : {}) };
  }
  return { schema: 'apartment-layout-v2', title: current.title, description: current.description, concept: current.concept || '', notes: current.notes || [], items, remove, add, style: current.style || {}, light: current.light || 'day', shopping_extra: current.shopping_extra || [], ...(current.budget != null ? { budget: current.budget } : {}) };
}
const LIGHT = new Set(['chair', 'dining_chair_wood', 'stool', 'bar_stool', 'piano_stool', 'folding_chair', 'desk_chair', 'pouf', 'floor_cushion', 'bin', 'basket', 'storage_box', 'underbed_box']);
function itemFromSpec(a) {
  const c = CATALOG[a.builder] || {}; const sz = a.size || c.size || [0.5, 0.5, 0.5], ct = a.category || c.category || 'other';
  return { id: a.id || uniqueId(a.builder), clearance_under: a.clearance_under ?? c.clearance_under ?? (ct === 'table' && sz[2] >= 0.6 ? +(sz[2] - 0.12).toFixed(2) : undefined), builder: a.builder, label: a.label || c.label || a.builder, category: a.category || c.category || 'other', size: (a.size || c.size || [0.5, 0.5, 0.5]).slice(),
    position: [a.x ?? 3, a.y ?? 3.5, a.z ?? 0], yaw_deg: a.yaw ?? 0, mount: a.mount || c.mount || undefined, small: a.small ?? c.small ?? false, light: a.light ?? c.light ?? LIGHT.has(a.builder), walkable: a.walkable ?? false,
    opts: { ...(c.opts || {}), ...(a.opts || {}) }, price: a.price ?? c.price ?? 0, ref: a.ref || c.ref || '', owner: a.owner || 'new', note: a.note || '', replaces: a.replaces || undefined, movable: true };
}
function applyLayout(L, o = {}) {
  const selId = selected && selected.id;
  for (const p of Object.values(pieces)) { if (p.added) { dropPiece(p); continue; } const b = BASE[p.id]; p.x = b.x; p.y = b.y; p.z0 = b.z0; p.yaw = b.yaw; p.on = b.on; p.removed = false; p.zManual = false;
    if (JSON.stringify(p.item.opts || null) !== JSON.stringify(b.opts)) { p.item.opts = clone(b.opts) || undefined; rebuild(p); } }
  L = L || {};
  if (!o.keepMeta) current = { key: o.key ?? '', title: L.title || (o.key ? o.key : 'Today'), description: L.description ?? (o.key || L.title ? '' : 'The flat as it was scanned on 18 Dec 2026.'), concept: L.concept || '', notes: L.notes || [], style: { walls: {}, ...(clone(L.style) || {}) }, light: L.light || 'day', shopping_extra: clone(L.shopping_extra) || [], budget: L.budget ?? null, remove_notes: {} };
  const rem = Array.isArray(L.remove) ? Object.fromEntries(L.remove.map(id => [id, ''])) : (L.remove || {});
  for (const [id, why] of Object.entries(rem)) { const p = pieces[id]; if (p) { p.removed = true; current.remove_notes[id] = why || ''; } }
  const given = L.items || {};
  for (const [id, v] of Object.entries(given)) { const p = pieces[id]; if (!p) continue; p.x = v.x ?? p.x; p.y = v.y ?? p.y; p.yaw = norm360(v.yaw ?? p.yaw); if (v.z !== undefined) p.z0 = v.z; if (v.opts) { p.item.opts = clone(v.opts); rebuild(p); } }
  // base pieces that stand ON another carry along unless given explicitly
  for (let pass = 0; pass < 3; pass++) for (const p of Object.values(pieces)) { const par = p.on && pieces[p.on]; if (!par || p.added || given[p.id]) continue; const b = BASE[p.id], bp = BASE[par.id]; if (!bp) continue;
    const dyaw = par.yaw - bp.yaw, a = rad(dyaw), rx = b.x - bp.x, ry = b.y - bp.y; p.x = par.x + rx * Math.cos(a) - ry * Math.sin(a); p.y = par.y + rx * Math.sin(a) + ry * Math.cos(a); p.yaw = norm360(b.yaw + dyaw); p.z0 = b.z0 + (par.z0 - bp.z0); }
  for (const a of L.add || []) { if (pieces[a.id]) continue; const p = makePiece(itemFromSpec(a), true); p.zManual = !!a.zManual; if (isWallMount(p) && !a.free) { const q = snapWallMount(p, p.x, p.y, 0.35); p.x = q[0]; p.y = q[1]; } }
  // rest heights: explicit z wins for wall pieces; everything else settles (parents first)
  const order = active().sort((a, b) => (isSmall(a) ? 1 : 0) - (isSmall(b) ? 1 : 0));
  for (const p of order) { if (p.added || given[p.id]) { const z = p.z0; settle(p); if (isWallMount(p)) p.z0 = z; } else if (p.on && pieces[p.on] && pieces[p.on].removed) settle(p); }
  for (const p of Object.values(pieces)) place(p);
  if (shell && shell.setStyle) { try { shell.setStyle(current.style || {}); } catch (e) { console.warn('style', e); } }
  if (!o.keepLight) setLight(current.light || 'day', true);
  selected = selId && pieces[selId] && !pieces[selId].removed ? pieces[selId] : null;
  runChecks(); renderAll();
}
// undo / redo: snapshots of the exported layout
const hist = []; let hi = -1, histLock = false;
// clean state: the snapshot of the draft as it was picked or last saved; "dirty" = the view differs from it (Save / Reset draft light up)
let cleanSnap = null; const dirtyHooks = [];
const isDirty = () => cleanSnap !== null && hi >= 0 && hist[hi] !== cleanSnap;
function markClean() { cleanSnap = hi >= 0 ? hist[hi] : null; updateUndoButtons(); keep(); }
function keep() { if (hi >= 0) store.set('autosave', JSON.stringify({ key: current.key, layout: JSON.parse(hist[hi]), dirty: isDirty() })); }
function commit() { if (histLock) return; const s = JSON.stringify(exportLayout()); if (hist[hi] === s) return; hist.length = hi + 1; hist.push(s); if (hist.length > 120) hist.shift(); hi = hist.length - 1; updateUndoButtons(); keep(); }
function undo(d) { const n = hi + d; if (n < 0 || n >= hist.length) return; hi = n; histLock = true; applyLayout(JSON.parse(hist[hi]), { key: current.key, keepLight: true }); histLock = false; updateUndoButtons(); keep(); }
function changed() { runChecks(); renderInspector(true); }
const layoutOf = key => key === '' ? null : key.startsWith('user:') ? userLayouts()[key.slice(5)] : key.startsWith('shared:') ? (shared[key.slice(7)] || {}).layout : LAYOUTS[key];
// web page only: "Save" puts the draft on the server for everybody (API: /apart/api/drafts). Everybody opens them; saving and deleting (/apart/api/edit/...) need the login by e-mail code.
const shared = {};           // id -> { name, layout once it was opened }
let savingOpen = false;      // said by the server; without it "Save" keeps the draft in this browser
async function draftsApi(method = 'GET', path = 'drafts', body) {
  const r = await fetch('/apart/api/' + path, { method, cache: 'no-store', redirect: 'manual', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (r.type === 'opaqueredirect' || r.status === 401) throw Object.assign(new Error('login'), { login: true });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status); if (path === 'drafts' && method === 'GET') savingOpen = r.headers.get('X-Saving') === 'open'; return d;
}
function login(then) { store.set('afterlogin', JSON.stringify(then)); location.href = '/apart/api/edit/login'; }      // the moves are kept by the autosave; afterLogin() goes on where it stopped
async function listShared() {
  const l = await draftsApi(); for (const id of Object.keys(shared)) if (!l.some(d => d.id === id)) delete shared[id];
  for (const d of l) shared[d.id] = { ...shared[d.id], name: d.name }; fillLayouts();
}
async function openShared(id) { const d = await draftsApi('GET', 'drafts/' + id); shared[id] = { ...shared[id], name: d.name, layout: { ...d.layout, title: d.name } }; }
async function pickLayout(key) {
  if (key.startsWith('shared:')) { try { await openShared(key.slice(7)); } catch (e) { note('This draft could not be opened.', true, true); laySel.value = current.key || ''; return; } }
  loadLayout(key);
}
function loadLayout(key) {
  const L = layoutOf(key);
  applyLayout(L, { key }); hist.length = 0; hi = -1; commit(); markClean(); if (L && L.camera && VIEWS[L.camera]) VIEWS[L.camera]();
}
// back to the picked draft (or saved layout) as it was; stays in the undo history, so Ctrl+Z brings the changes back
function resetDraft() {
  const key = current.key || '', L = layoutOf(key);
  if (key && !L) { note('This layout is no longer in the list.', true); return; }
  applyLayout(L ? clone(L) : null, { key, keepLight: true }); commit();
  note('Back to "' + (current.title || 'Today') + '" as it was. Ctrl+Z brings your changes back.');
}
const userLayouts = () => { try { return JSON.parse(store.get('layouts') || '{}'); } catch (e) { return {}; } };

// ====================================================================================================== top bar
bar.appendChild(el('span', { class: 't' }, 'Wohnung 3D'));
const laySel = el('select', { class: 'sel', style: 'max-width:270px', title: 'Layout' }); bar.appendChild(laySel);
function fillLayouts() {
  laySel.innerHTML = ''; const add = (v, t, par) => { const o = el('option', { value: v }); o.textContent = t; (par || laySel).appendChild(o); };
  add('', 'Today (as scanned)');
  const g1 = el('optgroup', { label: 'Drafts' }); for (const k of Object.keys(LAYOUTS)) add(k, LAYOUTS[k].title || k, g1); if (g1.children.length) laySel.appendChild(g1);
  const sh = Object.entries(shared), g3 = el('optgroup', { label: 'From everybody' }); for (const [id, d] of sh) add('shared:' + id, d.name, g3); if (sh.length) laySel.appendChild(g3);
  const u = userLayouts(), g2 = el('optgroup', { label: 'My layouts (saved in this browser)' }); for (const k of Object.keys(u)) add('user:' + k, k, g2); if (g2.children.length) laySel.appendChild(g2);
  laySel.value = current.key || '';
}
laySel.onchange = () => pickLayout(laySel.value);
btn('Save as…', () => saveAs(), bar, '', 'Save the current state under a name (kept in this browser)');
const undoB = btn('↶', () => undo(-1), bar, '', 'Undo (Ctrl+Z)'), redoB = btn('↷', () => undo(1), bar, '', 'Redo (Ctrl+Y)');
function updateUndoButtons() { undoB.disabled = hi <= 0; redoB.disabled = hi >= hist.length - 1; const d = isDirty(); for (const f of dirtyHooks) f(d); }
const cmpB = btn('Compare with the scan', () => toggleCompare(), bar, '', 'Show the flat as the scan of 18 December has it, press again to come back (C)');
bar.appendChild(el('span', { class: 'sep' }));
function askBox(title, ok, fill) {          // small dialog of the web page: one line, Cancel and one button; stays open when the server says no
  const box = el('div', { class: 'askbox' }), d = el('div'), b = el('div', { class: 'askrow' }); d.appendChild(el('b', {}, esc(title))); const inp = fill === undefined ? null : el('input', { type: 'text', maxLength: 40, id: 'sv_name' });
  if (inp) { inp.setAttribute('placeholder', 'Name'); inp.setAttribute('maxlength', '40'); inp.value = fill; d.appendChild(inp); } d.appendChild(b); box.appendChild(d); document.body.appendChild(box);
  btn('Cancel', () => box.remove(), b);
  const go = btn(inp ? 'Save' : 'Delete', async () => { if (inp && !inp.value.trim()) { inp.focus(); return; } go.disabled = true; try { await ok(inp && inp.value.trim()); box.remove(); } catch (e) { go.disabled = false; note(inp ? 'Saving did not work. Please try again.' : 'Deleting did not work. Please try again.', true, true); } }, b, 'pri');
  box.onclick = e => { if (e.target === box) box.remove(); }; box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') box.remove(); if (e.key === 'Enter' && inp && e.target === inp) go.click(); }; if (inp) { inp.focus(); inp.select(); }
}
const openId = () => { const k = current.key || ''; return k.startsWith('shared:') && shared[k.slice(7)] ? k.slice(7) : ''; };          // the shared draft that is open
const editor = () => store.get('editor') === '1';                                                                     // was logged in on this device: shows the delete button
function saveForAll(name, back) {          // back = just returned from the login: save at once; if the login was broken off, only a new tap on Save goes there again
  const own = openId(); askBox('Save for everybody', async name => {
    let d; try { d = await draftsApi('POST', 'edit/drafts', { name, layout: exportLayout(), ...(own ? { id: own } : {}) }); } catch (e) { const auto = back; back = false; if (e.login && !auto) { commit(); login({ save: name }); await new Promise(() => { }); } throw e; }
    store.set('editor', '1'); await listShared(); await openShared(d.id); current.key = 'shared:' + d.id; current.title = d.name; fillLayouts(); commit(); markClean(); renderDesign();
  }, name || (own ? shared[own].name : ''));
  if (back) document.querySelector('.askbox .pri').click();
}
function deleteShared() { const own = openId(); if (own) askBox(`Delete “${shared[own].name}”?`, async () => {
  try { await draftsApi('DELETE', 'edit/drafts/' + own); } catch (e) { if (e.login) { login({ open: own }); await new Promise(() => { }); } throw e; }
  delete shared[own]; loadLayout(LAYOUTS[DEFAULT_LAYOUT] ? DEFAULT_LAYOUT : ''); listShared().catch(() => { }); }); }
function saveAs() {
  if (CLEAN && savingOpen && !hash.get('test')) return saveForAll();
  const box = el('div', { style: 'position:fixed;inset:0;z-index:80;background:#0009;display:flex;align-items:center;justify-content:center' });
  const d = el('div', { style: 'background:#1b1f27;padding:18px;border-radius:10px;color:#e4e7ec;width:340px' }, '<div style="font-weight:600;margin-bottom:4px">Save layout as</div><div style="font-size:12px;color:#a9b0bd;margin-bottom:8px">Kept in this browser, under \u201cMy layouts\u201d in the list. The same name replaces the earlier save.</div><input id="sv_name" type="text" style="width:100%;box-sizing:border-box;padding:7px;border-radius:6px;border:1px solid #3d4452;background:#0f1116;color:#eee;font:14px system-ui"><div style="margin-top:10px;display:flex;gap:6px;justify-content:flex-end" id="sv_b"></div>');
  box.appendChild(d); document.body.appendChild(box); const inp = d.querySelector('#sv_name'); inp.value = current.key.startsWith('user:') ? current.key.slice(5) : (current.title && current.key ? current.title + ' (mine)' : 'My layout'); inp.focus(); inp.select();
  const ok = () => { const n = inp.value.trim(); if (!n) return; const u = userLayouts(); current.title = n; u[n] = exportLayout(); store.set('layouts', JSON.stringify(u)); current.key = 'user:' + n; fillLayouts(); box.remove();
    commit(); markClean();
    // a copy as a file in Downloads, so it can be handed to an AI (not on phones, not in the self-test)
    const file = !MOBILE && !hash.get('test') ? 'Wohnung3D_' + n.replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) + '.json' : '';
    if (file) download(file, JSON.stringify(u[n], null, 1));
    note('Saved as "' + n + '": in this browser under "My layouts" in the list' + (file ? ', and a copy in Downloads.' : '.')); renderDesign(); };
  btn('Cancel', () => box.remove(), d.querySelector('#sv_b')); btn('Save', ok, d.querySelector('#sv_b'), 'pri'); inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') ok(); if (e.key === 'Escape') box.remove(); };
}
let cmpHold = null;
function toggleCompare() {
  if (cmpHold) { histLock = true; applyLayout(cmpHold.layout, { key: cmpHold.key, keepLight: true }); histLock = false; cmpHold = null; cmpB.classList.remove('on'); cmpB.textContent = 'Compare with the scan'; }
  else { cmpHold = { layout: exportLayout(), key: current.key }; histLock = true; applyLayout(null, { key: '', keepLight: true }); histLock = false; cmpB.classList.add('on'); cmpB.textContent = 'Back to the draft'; }
}

// views
const ALLX = ROOMS.flatMap(r => r.poly.map(p => p[0])), ALLY = ROOMS.flatMap(r => r.poly.map(p => p[1]));
const CX = (Math.min(...ALLX) + Math.max(...ALLX)) / 2, CY = (Math.min(...ALLY) + Math.max(...ALLY)) / 2;
let corner = 0; const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const VIEWS = {
  'Top': () => camTo([CX, CY, 12], [CX, CY, 0], true),
  'Iso': () => { const c = CORNERS[corner % 4]; camTo([CX + c[0] * 5.2, CY + c[1] * 5.6, 6.4], [CX, CY + 0.2, 0.5]); },
  'From the entrance': () => camTo([3.1, 6.9, 1.6], [3.1, 2.5, 1.1]), 'From the bed': () => camTo([5.55, 4.6, 1.5], [1.2, 2.6, 1.0]),
  'From the balcony door': () => camTo([5.3, 1.85, 1.6], [1.5, 4.3, 1.0]), 'From the kitchen': () => camTo([0.75, 4.25, 1.6], [5.4, 2.3, 0.9]),
  'From the wardrobe': () => camTo([1.15, 2.0, 1.6], [4.9, 4.2, 0.9]), 'From the table': () => camTo([2.9, 3.4, 1.4], [4.4, 1.6, 1.0]),
  'From the balcony': () => camTo([4.2, 0.55, 1.6], [3.4, 4.5, 1.0]), 'Bathroom': () => camTo([2.15, 5.45, 1.6], [0.8, 6.8, 0.9]),
};
btn('Top', () => VIEWS['Top'](), bar, '', 'Plan view (1)');
btn('3D', () => { if (lastView === 'Iso') corner++; VIEWS['Iso'](); }, bar, '', 'Overview; press again to look from the next corner (2)');
const eyeSel = el('select', { class: 'sel', title: 'Stand in the room' }); eyeSel.innerHTML = '<option value="">Stand in the room…</option>' + Object.keys(VIEWS).filter(k => k !== 'Top' && k !== 'Iso').map(k => `<option>${k}</option>`).join(''); bar.appendChild(eyeSel);
eyeSel.onchange = () => { if (eyeSel.value) VIEWS[eyeSel.value](); eyeSel.value = ''; };
bar.appendChild(el('span', { class: 'sep' }));
let lastView = 'Iso';
let fitted = null;
function camTo(pos, tgt, top) {
  lastView = top ? 'Top' : (pos[2] >= 2.5 ? 'Iso' : 'Eye'); fitted = lastView === 'Eye' ? null : [pos, tgt, top];
  camera.up.set(0, 1, 0); camera.clearViewOffset();
  camera.position.copy(to3(pos[0], pos[1] - (top ? 0.002 * pos[2] : 0), pos[2])); controls.target.copy(to3(...tgt));       // plan view: north is up
  camera.fov = top ? 36 : (pos[2] >= 2.5 ? 42 : (innerWidth / innerHeight < 1 ? 80 : 62));
  if (lastView === 'Eye') { const d = controls.target.clone().sub(camera.position).normalize(); controls.target.copy(camera.position).addScaledVector(d, 0.6); }    // stand and look around
  if (lastView === 'Iso') camera.position.sub(controls.target).multiplyScalar(0.45).add(controls.target);      // start close, fitFlat steps back
  if (lastView === 'Top') camera.position.y = 5;
  camera.updateProjectionMatrix(); controls.update();
  if (lastView !== 'Eye') fitFlat();
  invalidate();
}
function fitFlat() {               // overview cameras: centre the whole flat in the free part of the screen (right of the panel, below the bar) and fill it
  const pts = []; for (const r of ROOMS) for (const v of r.poly) for (const z of [r.floor_z || 0, r.outdoor ? (r.floor_z || 0) + 1.15 : CEIL]) pts.push(to3(v[0], v[1], z));
  const bare = MOBILE || document.body.classList.contains('noui') || document.body.classList.contains('simple');
  const left = bare ? -0.93 : -1 + 324 / innerWidth * 2 + 0.03, right = bare ? 0.93 : 0.95, top = CLEAN && MOBILE ? 0.84 : MOBILE ? 0.78 : bare ? 0.9 : 1 - 46 / innerHeight * 2 - 0.04, bottom = CLEAN && MOBILE ? -0.84 : MOBILE ? -0.72 : bare ? -0.9 : -0.88;
  const r3 = new THREE.Vector3(), u3 = new THREE.Vector3(), f3 = new THREE.Vector3(), th = Math.tan(rad(camera.fov / 2));
  for (let it = 0; it < 8; it++) {
    camera.lookAt(controls.target); camera.updateMatrixWorld(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { const q = p.clone().project(camera); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const dist = camera.position.distanceTo(controls.target); camera.matrixWorld.extractBasis(r3, u3, f3);
    const shift = r3.multiplyScalar(((x0 + x1) / 2 - (left + right) / 2) * th * camera.aspect * dist).add(u3.multiplyScalar(((y0 + y1) / 2 - (bottom + top) / 2) * th * dist));
    camera.position.add(shift); controls.target.add(shift);
    const k = Math.max((x1 - x0) / (right - left), (y1 - y0) / (top - bottom)); camera.position.sub(controls.target).multiplyScalar(Math.min(3, Math.max(0.33, k))).add(controls.target);
  }
  controls.update();
}
// walls / light / quality
let wallMode = hash.get('walls') || 'auto';
const wallSel = el('select', { class: 'sel', title: 'Walls' }); wallSel.innerHTML = '<option value="auto">Walls: see-through (auto)</option><option value="full">Walls: full</option><option value="1.2">Walls: cut at 1.2 m</option><option value="0.3">Walls: cut at 0.3 m</option>'; bar.appendChild(wallSel);
const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99);
wallSel.onchange = () => { wallMode = wallSel.value; applyClip(); updateWalls(); };
function applyClip() { if (!shell) return; const cut = +wallMode > 0; clipPlane.constant = cut ? +wallMode : 99; shell.group.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (!m) continue; const has = !!(m.clippingPlanes && m.clippingPlanes.length); if (has !== cut) { m.clippingPlanes = cut ? [clipPlane] : null; m.needsUpdate = true; } } } }); invalidate(); }
let ceilingMode = 'auto';
function updateWalls() {
  if (!shell) return;
  const cx = camera.position.x, cy = -camera.position.z, cz = camera.position.y;
  const inside = cz < CEIL - 0.02 && ROOMS.some(r => !r.outdoor && inPoly([cx, cy], r.poly));
  if (shell.ceiling) shell.ceiling.visible = ceilingMode === 'on' || (ceilingMode === 'auto' && inside && !(+wallMode > 0));
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir); const steep = -dir.y > 0.93;
  const W = shell.walls || [];
  for (const w of W) { let vis = true; if (wallMode === 'auto' && !inside && !steep) vis = (cx - w.a[0]) * w.inward[0] + (cy - w.a[1]) * w.inward[1] > 0.05; if (w.group.visible !== vis) w.group.visible = vis; }
  // pictures, shelves and mirrors disappear together with the wall they hang on
  for (const p of Object.values(pieces)) { if (!isWallMount(p)) continue; let hide = false;
    for (const w of W) { if (w.group.visible) continue; const ex = w.b[0] - w.a[0], ey = w.b[1] - w.a[1], L = Math.hypot(ex, ey), t = ((p.x - w.a[0]) * ex + (p.y - w.a[1]) * ey) / (L * L); if (t < -0.02 || t > 1.02) continue;
      const d = (p.x - w.a[0]) * w.inward[0] + (p.y - w.a[1]) * w.inward[1]; if (d > -0.05 && d < p.size[1] / 2 + 0.08) { hide = true; break; } }
    if (p.hideW !== hide) { p.hideW = hide; p.root.visible = !p.removed && !hide; } }
}
const lightSel = el('select', { class: 'sel', title: 'Light' }); lightSel.innerHTML = '<option value="day">☀ Day</option><option value="evening">🌙 Evening: all lights</option><option value="cosy">🕯 Evening: lamps only</option>'; bar.appendChild(lightSel);
lightSel.onchange = () => { current.light = lightSel.value; setLight(lightSel.value); };
function setLight(mode, quiet) {
  lightMode = mode; lightSel.value = mode; const ev = mode !== 'day';
  sun.intensity = ev ? 0 : 2.4; hemi.intensity = ev ? 0.10 : 0.75; amb.intensity = ev ? 0.05 : 0.2; scene.environmentIntensity = ev ? 0.07 : 0.5; sky.material.map = ev ? SKY.evening : SKY.day;
  renderer.toneMappingExposure = ev ? 1.2 : 0.95; renderer.shadowMap.needsUpdate = true;
  spots.forEach(p => { p.intensity = mode === 'evening' ? p.userData.base : 0; });
  if (shell && shell.ceiling) shell.ceiling.traverse(o => { if (o.isMesh && o.material && o.material.emissive && o.name && o.name.includes('downlight')) o.material.emissiveIntensity = mode === 'cosy' ? 0.02 : 1; });
  for (const p of Object.values(pieces)) p.g.traverse(o => { if (o.isPointLight) { o.visible = ev; o.intensity = (o.userData.lamp ?? 1) * (mode === 'cosy' ? 1.5 : 1.1); }
    else if (o.isMesh && o.material && o.material.userData && o.material.userData.glow) o.material.emissiveIntensity = o.material.userData.glow * (ev ? 1 : 0.12); });      // lamp shades are switched off by day
  invalidate();
}
const qSel = el('select', { class: 'sel', title: 'Picture quality (lower = quieter fan)' }); qSel.innerHTML = '<option value="high">Quality: high</option><option value="normal">Quality: normal</option><option value="low">Quality: fast</option>'; bar.appendChild(qSel);
qSel.onchange = () => { quality = qSel.value; store.set('q', quality); applyQuality(); };
bar.appendChild(el('span', { class: 'grow' }));
btn('PNG', () => savePng(), bar, '', 'Save the current view as a picture');
btn('?', () => showHelp(true), bar, '', 'Help and keyboard shortcuts (H)');
let composer = null, gtao = null;
function applyQuality() {
  qSel.value = quality;
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : quality === 'normal' ? 1.5 : 1));
  const sm = quality === 'low' ? 1024 : 2048; if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (quality === 'high' && !composer) {
    try {
      const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
      composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera));
      gtao = new GTAOPass(scene, camera, 4, 4); gtao.blendIntensity = 0.85;
      gtao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.3, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }); gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      gtao._overrideVisibility = function () { const cache = this._visibilityCache; this.scene.traverse(o => { if (!o.visible) return; let hide = o.isPoints || o.isLine || o.isLine2 || o.userData.noAO; if (!hide && o.isMesh) { const m = Array.isArray(o.material) ? o.material[0] : o.material; hide = !!(m && m.transparent); } if (hide) { o.visible = false; cache.push(o); } }); };
      composer.addPass(gtao); composer.addPass(new OutputPass());
    } catch (e) { console.warn('no post-processing', e); composer = null; quality = 'normal'; qSel.value = 'normal'; }
  }
  resize();
}

// ====================================================================================================== panes
function renderAll() { fillLayouts(); renderDesign(); renderPieces(); renderIssues(); renderInspector(); updateUndoButtons(); }
function diffSummary() {
  const moved = [], removed = [], added = [];
  for (const p of Object.values(pieces)) { if (p.added) { if (!p.removed) added.push(p); continue; } const b = BASE[p.id]; if (p.removed) removed.push(p); else if (!(p.on && pieces[p.on] && BASE[p.on] && (Math.abs(pieces[p.on].x - BASE[p.on].x) > 0.01 || Math.abs(pieces[p.on].y - BASE[p.on].y) > 0.01)) && (Math.hypot(p.x - b.x, p.y - b.y) > 0.03 || Math.abs(norm360(p.yaw) - norm360(b.yaw)) > 1)) moved.push(p); }
  return { moved, removed, added };
}
const money = v => v ? v.toLocaleString('en-US') + ' €' : '';
function renderDesign() {
  const P = $('pane_design'); const d = diffSummary();
  const shop = {}; for (const p of d.added) { if (!(p.item.price > 0)) continue; const k = p.item.label + '|' + (p.item.ref || '') + '|' + p.item.price; (shop[k] = shop[k] || { label: p.item.label, ref: p.item.ref, price: p.item.price, n: 0, ids: [] }).n++; shop[k].ids.push(p.id); }
  const extra = current.shopping_extra || []; const total = Object.values(shop).reduce((s, e) => s + e.price * e.n, 0) + extra.reduce((s, e) => s + (+e.price || 0), 0);
  let h = `<div style="font-size:16px;font-weight:650;line-height:1.25">${esc(current.title)}</div>`;
  if (current.description) h += `<p class="muted">${esc(current.description)}</p>`;
  if (current.concept) h += '<h3>Concept</h3>' + String(current.concept).split(/\n\n+/).map(t => `<p>${esc(t)}</p>`).join('');
  if ((current.notes || []).length) h += '<h3>Notes</h3><ul style="margin:4px 0;padding-left:18px;line-height:1.42">' + current.notes.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>';
  h += `<h3>Changes against today</h3>`;
  if (!d.moved.length && !d.removed.length && !d.added.length) h += '<p class="muted">None yet. Drag furniture in the 3D view, or pick a draft at the top.</p>';
  const rowsOf = (list, tag, cls) => list.map(p => `<div class="row" data-id="${p.id}"><span>${esc(label(p))}</span><span class="tag ${cls}">${tag}</span></div>`).join('');
  h += rowsOf(d.moved, 'moved', '') + rowsOf(d.added, 'new', 'new');
  h += d.removed.map(p => `<div class="row" data-id="${p.id}" data-rm="1"><span>${esc(label(p))}${current.remove_notes[p.id] ? `<br><small>${esc(current.remove_notes[p.id])}</small>` : ''}</span><span class="tag gone">out</span></div>`).join('');
  if (total > 0 || extra.length) {
    h += '<h3>Shopping list</h3>' + Object.values(shop).map(e => `<div class="row" data-id="${e.ids[0]}"><span>${e.n > 1 ? e.n + ' × ' : ''}${esc(e.label)}${e.ref ? `<br><small>${esc(e.ref)}</small>` : ''}</span><span>${money(e.price * e.n)}</span></div>`).join('');
    h += extra.map(e => `<div class="row"><span>${esc(e.label)}${e.ref || e.shop ? `<br><small>${esc(e.ref || e.shop)}</small>` : ''}</span><span>${money(+e.price || 0)}</span></div>`).join('');
    h += `<div class="row" style="border-top:1px solid #353b47;font-weight:650;border-radius:0;margin-top:4px"><span>Total (estimate)</span><span>${money(total)}</span></div>`;
    if (current.budget != null) h += `<p class="muted">Budget for this draft: ${money(current.budget)}. ${total <= current.budget ? 'Within budget.' : 'Over budget by ' + money(total - current.budget) + '.'}</p>`;
    h += '<p class="muted" style="font-size:11.5px">Prices are typical shop prices, not offers. Nothing is ordered from here.</p>';
  }
  h += `<h3>Room finishes</h3><div id="finish"></div><h3>File</h3><div class="grid" id="io"></div>
  <textarea id="io_text" style="width:100%;box-sizing:border-box;height:70px;margin-top:6px;background:#0d0e10;color:#cde;border:1px solid #333;border-radius:6px;font:11px ui-monospace,monospace" placeholder="Layout as text: Export fills this box. Paste a layout here and press Import."></textarea>`;
  P.innerHTML = h;
  P.querySelectorAll('.row[data-id]').forEach(r => r.onclick = () => { const p = pieces[r.dataset.id]; if (!p) return; if (r.dataset.rm) { p.removed = false; settle(p); place(p); changed(); commit(); renderAll(); note(label(p) + ' is back in the room.'); } else { select(p); focusOn(p); } });
  // finishes
  const F = P.querySelector('#finish'); const st = current.style = current.style || {}; st.walls = st.walls || {};
  const sw = (cur, colors, fn) => { const d = el('div', { style: 'display:flex;gap:4px;flex-wrap:wrap;margin:3px 0 7px' }); for (const [c, name] of colors) { const b = el('button', { title: name, style: `width:24px;height:24px;border-radius:50%;border:2px solid ${cur === c ? '#4a9df0' : '#0000'};outline:1px solid #555;background:${c === 'none' ? 'repeating-linear-gradient(45deg,#666 0 3px,#333 3px 6px)' : c};cursor:pointer` }); b.onclick = () => fn(c); d.appendChild(b); } return d; };
  const PAINT = [['#f5f3ee', 'white (as it is)'], ['#ece5d8', 'warm cream'], ['#d9cfc0', 'greige'], ['#c9b9a6', 'sand'], ['#b9c2b0', 'sage'], ['#8d9c8a', 'eucalyptus'], ['#a7b6c2', 'dusty blue'], ['#5d6f7c', 'slate blue'], ['#c98f75', 'terracotta'], ['#d8b7a6', 'blush'], ['#3f4a44', 'deep green'], ['#2f3338', 'charcoal']];
  const restyle = () => { try { shell.setStyle && shell.setStyle(st); } catch (e) { } invalidate(); commit(); renderDesign(); };
  if (shell && shell.setStyle) {
    F.appendChild(el('div', { class: 'muted' }, 'All walls')); F.appendChild(sw(st.walls.all || '#f5f3ee', PAINT, c => { if (c === '#f5f3ee') delete st.walls.all; else st.walls.all = c; restyle(); }));
    const acc = el('select', { class: 'sel', style: 'width:100%' }); acc.innerHTML = '<option value="">Accent wall: choose a wall…</option>' + (shell.walls || []).filter(w => w.room === 'main').map(w => `<option value="${w.id}">${w.id.replace('wall_', '').replace(/_/g, ' ')} wall${st.walls[w.id] ? ' ●' : ''}</option>`).join(''); F.appendChild(acc);
    acc.value = renderDesign.acc || ''; acc.onchange = () => { renderDesign.acc = acc.value; renderDesign(); };
    if (renderDesign.acc) F.appendChild(sw(st.walls[renderDesign.acc] || '', [['none', 'same as the other walls'], ...PAINT.slice(1)], c => { if (c === 'none') delete st.walls[renderDesign.acc]; else st.walls[renderDesign.acc] = c; restyle(); }));
    const fl = el('select', { class: 'sel', style: 'width:100%;margin-top:6px' }); fl.innerHTML = [['', 'Floor: greige oak (as it is)'], ['oak', 'Floor: warm oak'], ['light', 'Floor: pale ash'], ['dark', 'Floor: smoked oak'], ['herringbone', 'Floor: herringbone']].map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); fl.value = st.floor || ''; fl.onchange = () => { if (fl.value) st.floor = fl.value; else delete st.floor; restyle(); }; F.appendChild(fl);
    F.appendChild(el('div', { class: 'muted', style: 'margin-top:7px' }, 'Curtains')); F.appendChild(sw(st.curtains || '', [['none', 'no curtains'], ['#9a9da3', 'grey (as it is)'], ['#f1ede4', 'off-white linen'], ['#d8c9b2', 'sand'], ['#8d9c8a', 'sage'], ['#5d6f7c', 'slate'], ['#c98f75', 'terracotta'], ['#2f3338', 'charcoal']], c => { st.curtains = c; restyle(); }));
  } else F.innerHTML = '<p class="muted">Not available.</p>';
  const io = P.querySelector('#io');
  btn('Export', () => { const ta = $('io_text'); ta.value = JSON.stringify(exportLayout(), null, 1); copyText(ta); if (!MOBILE) download((current.title || 'layout').replace(/[^\w\-]+/g, '_') + '.json', ta.value); note(MOBILE ? 'Layout copied (it is also in the box below). Paste it into a message.' : 'Layout copied and saved as a file.'); }, io);
  btn('Import', () => { const t = $('io_text').value.trim(); if (!t) { fileInput.click(); return; } try { applyLayout(JSON.parse(t), { key: '' }); commit(); note('Layout loaded.'); } catch (e) { note('Not a valid layout: ' + e.message, true); } }, io, '', 'Paste a layout into the box first, or press with an empty box to pick a file');
  btn('Reset to today', () => { laySel.value = ''; loadLayout(''); }, io);
  btn(MOBILE ? 'Picture' : 'Save picture', () => savePng(), io);
}
const fileInput = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' }); document.body.appendChild(fileInput);
fileInput.onchange = () => { const f = fileInput.files[0]; if (!f) return; f.text().then(t => { try { applyLayout(JSON.parse(t), { key: '' }); commit(); note('Layout loaded from ' + f.name + '.'); } catch (e) { note('Not a valid layout file: ' + e.message, true); } }); fileInput.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) f.text().then(t => { try { applyLayout(JSON.parse(t), { key: '' }); commit(); note('Layout loaded from ' + f.name + '.'); } catch (err) { note('Not a valid layout file.', true); } }); });
function copyText(ta) { try { navigator.clipboard.writeText(ta.value).catch(() => legacyCopy(ta)); } catch (e) { legacyCopy(ta); } }
function legacyCopy(ta) { try { ta.focus(); ta.setSelectionRange(0, ta.value.length); document.execCommand('copy'); ta.blur(); } catch (e) { } }
function download(name, text) { const a = el('a'); a.download = name; a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.click(); }
function savePng() {
  const s = selected; if (s) { selBox.visible = false; overlay.visible = false; } render(true); const url = cvs.toDataURL('image/png'); overlay.visible = true; if (s) refreshOverlays();
  if (!MOBILE) { const a = el('a'); a.download = (current.title || 'apartment').replace(/[^\w\-]+/g, '_') + '.png'; a.href = url; a.click(); return; }
  const ov = el('div', { style: 'position:fixed;inset:0;z-index:50;background:#000e;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px' }, '<img style="max-width:100%;max-height:75%;border-radius:6px;-webkit-touch-callout:default;-webkit-user-select:auto" src="' + url + '"><div style="color:#ddd;font:14px system-ui;text-align:center">Press and hold the picture to save or share it.</div>');
  btn('Close', () => ov.remove(), ov); document.body.appendChild(ov); openMenu(false);
}
let pieceFilter = '';
function renderPieces() {
  const P = $('pane_pieces'); const groups = [['New in this layout', p => p.added && !p.removed], ['Furniture', p => !p.added && !p.removed && !p.item.fixture && !isSmall(p) && !['decor', 'wall', 'rug', 'plant', 'textile', 'lamp', 'appliance'].includes(cat(p))], ['Lamps, decoration, small things', p => !p.added && !p.removed && !p.item.fixture && (isSmall(p) || ['decor', 'wall', 'rug', 'plant', 'textile', 'lamp', 'appliance'].includes(cat(p)))], ['Built in', p => !p.added && !p.removed && p.item.fixture], ['Taken out', p => p.removed && !p.added]];
  let h = `<input id="pf" type="text" placeholder="Search…" value="${esc(pieceFilter)}" style="width:100%;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid #3d4452;background:#0f1116;color:#eee;margin-bottom:4px">`;
  for (const [name, f] of groups) { const list = Object.values(pieces).filter(f).filter(p => !pieceFilter || label(p).toLowerCase().includes(pieceFilter.toLowerCase())); if (!list.length) continue;
    h += `<h3>${name} (${list.length})</h3>` + list.map(p => `<div class="row${p === selected ? ' sel2' : p.flag === 'bad' ? ' bad' : p.flag === 'warn' ? ' warn' : ''}" data-id="${p.id}"><span>${esc(label(p))}</span><span>${p.removed ? '<span class="tag gone">put back</span>' : p.added && p.item.price ? `<small>${money(p.item.price)}</small>` : p.item.owner === 'landlord' ? '<small>landlord</small>' : ''}</span></div>`).join(''); }
  h += `<h3>Options</h3><label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="opt_fixed" ${unlockFixed ? 'checked' : ''}> Built-ins (kitchen, radiator, bathroom) can be moved</label><label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="opt_snap" ${snap ? 'checked' : ''}> Snap to walls, furniture edges and a 5 cm grid</label>`;
  P.innerHTML = h;
  const pf = P.querySelector('#pf'); pf.oninput = () => { pieceFilter = pf.value; const pos = pf.selectionStart; renderPieces(); const n = $('pf'); n.focus(); n.setSelectionRange(pos, pos); }; pf.onkeydown = e => e.stopPropagation();
  P.querySelectorAll('.row[data-id]').forEach(r => r.onclick = () => { const p = pieces[r.dataset.id]; if (p.removed) { p.removed = false; settle(p); place(p); changed(); commit(); renderAll(); return; } select(p); focusOn(p); if (MOBILE) openMenu(false); });
  P.querySelector('#opt_fixed').onchange = e => { unlockFixed = e.target.checked; renderInspector(); };
  P.querySelector('#opt_snap').onchange = e => { snap = e.target.checked; };
}
let addCat = 'all', addFilter = '';
const CATNAMES = { seating: 'Seating', table: 'Tables', storage: 'Storage', bed: 'Beds', lamp: 'Lamps', plant: 'Plants', decor: 'Decoration', wall: 'On the wall', rug: 'Rugs', textile: 'Textiles', appliance: 'Devices', instrument: 'Music', outdoor: 'Balcony', bath: 'Bath' };
const CATORDER = ['seating', 'table', 'storage', 'bed', 'lamp', 'plant', 'decor', 'wall', 'rug', 'textile', 'instrument', 'appliance', 'outdoor', 'bath'];
function renderAdd() {
  const P = $('pane_add'); const cats = ['all', ...Object.keys(CATNAMES).filter(c => Object.values(CATALOG).some(e => e.category === c))];
  let h = `<input id="af" type="text" placeholder="Search the catalog…" value="${esc(addFilter)}" style="width:100%;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid #3d4452;background:#0f1116;color:#eee;margin-bottom:8px"><div class="chips">` + cats.map(c => `<button class="b ${c === addCat ? 'on' : ''}" data-c="${c}">${c === 'all' ? 'All' : CATNAMES[c]}</button>`).join('') + '</div><div class="grid">';
  const list = Object.values(CATALOG).filter(e => (addCat === 'all' || e.category === addCat) && (!addFilter || (e.label + ' ' + (e.ref || '') + ' ' + e.key).toLowerCase().includes(addFilter.toLowerCase()))).sort((a, b) => (CATORDER.indexOf(a.category) - CATORDER.indexOf(b.category)) || a.label.localeCompare(b.label));
  h += list.map(e => `<div class="card" data-k="${e.key}" title="${esc((e.ref || '') + (e.note ? ' · ' + e.note : ''))}"><div style="font-weight:600;line-height:1.25">${esc(e.label)}</div><div style="display:flex;justify-content:space-between;gap:6px;margin-top:2px"><small class="muted">${e.size.map(v => Math.round(v * 100)).join(' × ')} cm${e.mount === 'wall' ? ' · wall' : e.mount === 'ceiling' ? ' · ceiling' : ''}</small><small style="white-space:nowrap">${e.price ? money(e.price) : ''}</small></div><small class="muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.ref || '')}</small></div>`).join('');
  h += '</div>' + (list.length ? '' : '<p class="muted">Nothing found.</p>') + '<p class="muted" style="margin-top:10px">Click a card: the piece appears in the middle of the view. Then drag it into place. Sizes and options can be changed in the box at the bottom right.</p>';
  P.innerHTML = h;
  const af = P.querySelector('#af'); af.oninput = () => { addFilter = af.value; const pos = af.selectionStart; renderAdd(); const n = $('af'); n.focus(); n.setSelectionRange(pos, pos); }; af.onkeydown = e => e.stopPropagation();
  P.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { addCat = b.dataset.c; renderAdd(); });
  P.querySelectorAll('.card').forEach(c => c.onclick = () => { addFromCatalog(CATALOG[c.dataset.k]); if (MOBILE) openMenu(false); });
}
function viewFloorPoint() {
  const t = controls.target; let x = t.x, y = -t.z;
  if (lastView === 'Eye') { const d = new THREE.Vector3(); camera.getWorldDirection(d); x = camera.position.x + d.x * 1.6; y = -(camera.position.z + d.z * 1.6); }
  if (!inPoly([x, y])) { x = 3.6; y = 3.6; } return [Math.round(x * 20) / 20, Math.round(y * 20) / 20];
}
function addFromCatalog(e, at) {
  const [x, y] = at || viewFloorPoint(); const h = e.size[2];
  const it = itemFromSpec({ builder: e.key, x, y, z: e.mount === 'wall' ? (e.z ?? Math.max(0.05, 1.5 - h / 2)) : 0, yaw: 0 });
  const p = makePiece(it, true);
  if (isWallMount(p)) { const s = snapWallMount(p, x, y, 99); p.x = s[0]; p.y = s[1]; }
  settle(p); place(p); select(p); changed(); commit(); renderAll(); note(label(p) + ' added. Drag it into place.'); return p;
}
function duplicate(p) {
  const spec = { builder: p.item.builder || p.id.replace(/\d+$/, ''), label: p.item.label, category: p.item.category, size: p.item.size.slice(), x: p.x + 0.3, y: p.y - 0.3, z: p.z0, yaw: p.yaw, mount: p.item.mount, small: p.item.small, light: p.item.light, opts: clone(p.item.opts), price: p.item.price, ref: p.item.ref, owner: 'new' };
  const q = makePiece(itemFromSpec(spec), true); if (isWallMount(q)) { q.x = p.x; q.y = p.y; const u = [Math.cos(rad(p.yaw)), Math.sin(rad(p.yaw))]; q.x += u[0] * (p.size[0] + 0.1); q.y += u[1] * (p.size[0] + 0.1); } settle(q); place(q); select(q); changed(); commit(); renderAll();
}
function removePiece(p) { if (!movable(p)) { note('This is built in. Tick "Built-ins can be moved" on the Pieces tab first.', true); return; } const kids = childrenOf(p); p.removed = true; place(p); for (const k of kids) { settle(k); place(k); } if (selected === p) selected = null; changed(); commit(); renderAll(); note(label(p) + ' taken out. You find it under Pieces, "Taken out".'); }
function renderIssues() {
  const real = issues.filter(i => i.level !== 'note');
  const chip = $('m_status'); if (chip) { chip.textContent = real.length ? '⚠ ' + real.length : '✔'; chip.style.background = real.length ? '#7a3b22ee' : '#24563aee'; }
  statBar.innerHTML = `<span style="background:${real.length ? '#6b3a1fe6' : '#1f4a35e6'};cursor:pointer" id="st_iss">${real.length ? '⚠ ' + real.length + ' to check' : '✔ Layout works'}</span><span title="Floor of the main room that no furniture stands on">free floor ${stats.free_m2 ?? '–'} of ${stats.floor_m2 ?? '–'} m²</span>${stats.cost ? `<span>new things about ${money(stats.cost)}</span>` : ''}`;
  $('st_iss').onclick = () => showTab('check');
  const P = $('pane_check');
  let h = real.length ? `<div style="color:#ffb38a;font-weight:650;margin-bottom:6px">${real.length} thing${real.length > 1 ? 's' : ''} to check</div>` : '<div style="color:#7fe3a0;font-weight:650;margin-bottom:6px">✔ Nothing overlaps, doors swing free, everything can be reached.</div>';
  h += issues.map((i, k) => `<div class="iss ${i.level}" data-k="${k}">${i.level === 'bad' ? '●' : i.level === 'warn' ? '▲' : '○'} ${esc(i.text)}</div>`).join('');
  h += `<h3>Numbers</h3><div class="row"><span>Free floor (main room)</span><span>${stats.free_m2} of ${stats.floor_m2} m²</span></div><div class="row"><span>Walkable on 60 cm paths</span><span>${stats.walk_m2} m²</span></div><div class="row"><span>Pieces in the flat</span><span>${stats.pieces}</span></div>
  <h3>Show</h3><label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="ck_z" ${showZones ? 'checked' : ''}> Door swings (green) and space needed in front of wardrobe and kitchen (blue)</label>
  <label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="ck_w" ${showWalk ? 'checked' : ''}> Walking map: green = a 60 cm wide path reaches this spot from the entrance, orange = cut off, red = closer than 30 cm to furniture or a wall</label>
  <label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="ck_d" ${showDims ? 'checked' : ''}> Distances from the selected piece to the walls</label>
  <label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="ck_o" ${doorsOpen ? 'checked' : ''}> Doors open</label>
  <label style="display:block;margin:3px 0;cursor:pointer"><input type="checkbox" id="ck_c" ${ceilingMode === 'on' ? 'checked' : ''}> Always show the ceiling</label>
  <p class="muted" style="margin-top:10px">Rules: 60 cm is the least width for a path, 80 cm is comfortable. The checks use the model, which is good to about 3 cm; measure before you rely on a tight fit. Balcony and bathroom sizes are guesses.</p>`;
  P.innerHTML = h;
  P.querySelectorAll('.iss').forEach(d => d.onclick = () => { const i = issues[+d.dataset.k]; const p = pieces[i.ids[0]]; if (p) { select(p); focusOn(p); } });
  P.querySelector('#ck_z').onchange = e => { showZones = e.target.checked; refreshOverlays(); };
  P.querySelector('#ck_w').onchange = e => { showWalk = e.target.checked; refreshOverlays(); };
  P.querySelector('#ck_d').onchange = e => { showDims = e.target.checked; updateDims(); };
  P.querySelector('#ck_o').onchange = e => { doorsOpen = e.target.checked; if (shell && shell.setDoorsOpen) shell.setDoorsOpen(doorsOpen ? 1 : 0); invalidate(); };
  P.querySelector('#ck_c').onchange = e => { ceilingMode = e.target.checked ? 'on' : 'auto'; updateWalls(); invalidate(); };
  for (const row of document.querySelectorAll('#pane_pieces .row[data-id]')) { const p = pieces[row.dataset.id]; if (!p) continue; row.className = 'row' + (p === selected ? ' sel2' : p.flag === 'bad' ? ' bad' : p.flag === 'warn' ? ' warn' : ''); }
}
let doorsOpen = false, snap = true;

// ====================================================================================================== selection + inspector
function select(p) { selected = p && !p.removed ? p : null; refreshOverlays(); renderInspector(); for (const row of document.querySelectorAll('#pane_pieces .row[data-id]')) { const q = pieces[row.dataset.id]; if (q) row.classList.toggle('sel2', q === selected); } }
function focusOn(p) { if (lastView === 'Eye') return; const t = to3(p.x, p.y, p.z0 + p.size[2] / 2), d = t.clone().sub(controls.target); controls.target.add(d); camera.position.add(d); controls.update(); invalidate(); }
const HINT = MOBILE ? 'Tap a piece, then drag it. One finger on the floor turns the view, two fingers zoom.' : 'Drag a piece to move it. W A S D move the view, the right mouse button turns it, the wheel zooms. Press ? for all shortcuts.';
function renderInspector(light) {
  if (window.__selChip) { window.__selChip(); return; }
  const p = selected;
  if (!p) { insp.style.display = MOBILE ? 'block' : 'none'; if (MOBILE) insp.innerHTML = `<i>${HINT}</i>`; return; }
  if (light && $('in_x') && insp.dataset.id === p.id) { if (document.activeElement !== $('in_x')) $('in_x').value = (p.x * 100).toFixed(0); if (document.activeElement !== $('in_y')) $('in_y').value = (p.y * 100).toFixed(0); if ($('in_z') && document.activeElement !== $('in_z')) $('in_z').value = (p.z0 * 100).toFixed(0); if (document.activeElement !== $('in_r')) $('in_r').value = norm360(p.yaw).toFixed(0); return; }
  insp.dataset.id = p.id; insp.style.display = 'block';
  const c = CATALOG[p.item.builder] || {}, fixed = p.item.movable === false;
  let h = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><b style="font-size:14px">${esc(label(p))}</b>${fixed ? ' <span class="tag gone">built in</span>' : ''}${p.added ? ' <span class="tag new">new</span>' : ''}${p.item.owner === 'landlord' ? ' <span class="tag">landlord</span>' : ''}<br>
    <span class="muted">${p.size.map(v => (v * 100).toFixed(0)).join(' × ')} cm (w × d × h)${p.item.price ? ' · about ' + money(p.item.price) : ''}${p.item.ref ? '<br>' + esc(p.item.ref) : ''}</span></div><button class="b" id="in_close" title="Deselect (Esc)">✕</button></div>`;
  if (MOBILE) {
    h += `<div class="g4"><button class="b" id="r1">⟲ 15°</button><button class="b" id="r2">⟳ 15°</button><button class="b" id="r3">⟲ 90°</button><button class="b" id="r_undo">↶</button></div><div class="g3"><button class="b" id="in_dup">Copy</button><button class="b warn" id="in_rm">Take out</button><button class="b" id="in_snap">Snap ${snap ? 'on' : 'off'}</button></div>`;
  } else {
    h += `<div class="g4"><label class="f">x<input type="number" id="in_x" step="1"></label><label class="f">y<input type="number" id="in_y" step="1"></label>${isWallMount(p) || p.zManual ? '<label class="f">up<input type="number" id="in_z" step="1"></label>' : '<span></span>'}<label class="f">↻<input type="number" id="in_r" step="15"></label></div>
    <div class="g4"><button class="b" id="r1" title="Q">⟲ 15°</button><button class="b" id="r2" title="E">⟳ 15°</button><button class="b" id="r3" title="R">⟲ 90°</button><button class="b" id="in_reset" title="Back to where it stands today">${p.added ? 'Floor' : 'Reset'}</button></div>`;
    if (p.added) h += `<div class="g3"><label class="f">w<input type="number" id="sz0" step="1" value="${(p.size[0] * 100).toFixed(0)}"></label><label class="f">d<input type="number" id="sz1" step="1" value="${(p.size[1] * 100).toFixed(0)}"></label><label class="f">h<input type="number" id="sz2" step="1" value="${(p.size[2] * 100).toFixed(0)}"></label></div>`;
    for (const [k, vals] of Object.entries(c.choices || {})) { const cur = (p.item.opts || {})[k] ?? (c.opts || {})[k]; const isCol = vals.every(v => typeof v === 'string' && /^#/.test(v));
      h += `<div style="margin-top:6px"><span class="muted" style="font-size:12px">${esc(k)}</span> ` + (isCol ? vals.map(v => `<button data-ok="${esc(k)}" data-ov="${esc(v)}" style="width:22px;height:22px;border-radius:50%;margin:0 2px;vertical-align:middle;cursor:pointer;border:2px solid ${cur === v ? '#4a9df0' : '#0000'};outline:1px solid #555;background:${v}"></button>`).join('') : `<select class="sel" data-ok="${esc(k)}">${vals.map(v => `<option value="${esc(JSON.stringify(v))}" ${JSON.stringify(v) === JSON.stringify(cur) ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`) + '</div>'; }
    h += `<div class="g3"><button class="b" id="in_dup" title="Ctrl+D">Duplicate</button><button class="b warn" id="in_rm" title="Del">Take out</button><button class="b" id="in_focus" title="F">Look at</button></div>`;
    if (p.item.notes || p.item.note) h += `<details style="margin-top:6px"><summary class="muted" style="cursor:pointer">Notes</summary><div class="muted" style="font-size:12px;line-height:1.4;margin-top:4px">${esc(p.item.note || p.item.notes)}</div></details>`;
  }
  insp.innerHTML = h;
  $('in_close').onclick = () => select(null); $('r1').onclick = () => rotate(15); $('r2').onclick = () => rotate(-15); $('r3').onclick = () => rotate(90);
  $('in_dup').onclick = () => duplicate(p); $('in_rm').onclick = () => removePiece(p);
  if (MOBILE) { $('r_undo').onclick = () => undo(-1); $('in_snap').onclick = e => { snap = !snap; e.target.textContent = 'Snap ' + (snap ? 'on' : 'off'); }; return; }
  $('in_focus').onclick = () => focusOn(p); $('in_reset').onclick = () => resetPiece(p);
  const num = (id, fn) => { const e = $(id); if (!e) return; e.onkeydown = ev => ev.stopPropagation(); e.onchange = () => { const v = parseFloat(e.value); if (isFinite(v)) { fn(v); changed(); commit(); } }; };
  num('in_x', v => { if (movable(p)) movePiece(p, v / 100, p.y); }); num('in_y', v => { if (movable(p)) movePiece(p, p.x, v / 100); });
  num('in_z', v => { p.z0 = Math.max(0, v / 100); p.zManual = !isWallMount(p); place(p); }); num('in_r', v => { if (movable(p)) { const d = norm360(v) - p.yaw; p.yaw = norm360(v); moveChildren(p, 0, 0, d); place(p); } });
  for (const i of [0, 1, 2]) num('sz' + i, v => { p.item.size[i] = Math.max(0.02, v / 100); rebuild(p); settle(p); place(p); renderInspector(); });
  insp.querySelectorAll('[data-ok]').forEach(e => { const set = v => { p.item.opts = { ...(p.item.opts || {}), [e.dataset.ok]: v }; rebuild(p); changed(); commit(); renderInspector(); }; if (e.tagName === 'SELECT') e.onchange = () => set(JSON.parse(e.value)); else e.onclick = () => set(e.dataset.ov); });
  renderInspector(true);
}
function rotate(d) { const p = selected; if (!p || !movable(p)) return; if (isWallMount(p)) return; p.yaw = norm360(p.yaw + d); moveChildren(p, 0, 0, d); place(p); changed(); commit(); }
function resetPiece(p) { if (!movable(p)) return; if (p.added) { p.zManual = false; settle(p); place(p); changed(); commit(); return; } const b = BASE[p.id]; const dx = b.x - p.x, dy = b.y - p.y, dyaw = b.yaw - p.yaw, dz = b.z0 - p.z0; p.x = b.x; p.y = b.y; p.yaw = b.yaw; p.z0 = b.z0; p.on = b.on; if (dyaw) moveChildren(p, 0, 0, dyaw); moveChildren(p, dx, dy, 0, dz); place(p); changed(); commit(); }

// ====================================================================================================== picking and dragging
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let drag = null, tap = null;
function setNdc(e) { const r = cvs.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
function pick(e) {
  setNdc(e); ray.setFromCamera(ndc, camera); const hits = ray.intersectObjects(piecesGroup.children, true);
  for (const h of hits) { let o = h.object, vis = true; for (let q = o; q; q = q.parent) if (!q.visible) { vis = false; break; } if (!vis || h.object.isPointLight) continue; while (o && !o.userData.id) o = o.parent; if (o && pieces[o.userData.id] && !pieces[o.userData.id].removed) return { p: pieces[o.userData.id], pt: h.point }; }
  return null;
}
// Input. Listeners sit on window in the capture phase, so they run before OrbitControls and can keep a piece drag away from it.
//  mouse: press on a piece = select + drag; click on the empty floor = deselect; the left button never moves the view (W A S D move it,
//         the right button turns it, the wheel zooms). Rugs must be selected first.
//  touch: tap a piece = select; one finger on the SELECTED piece = drag it; one finger elsewhere = orbit; two fingers = zoom/pan.
function startDrag(p, e, pt) {
  dragPlane.constant = -(pt ? pt.y : p.z0); setNdc(e); ray.setFromCamera(ndc, camera); const q = new THREE.Vector3(); if (!ray.ray.intersectPlane(dragPlane, q)) return false;
  drag = { p, id: e.pointerId, off: [p.x - q.x, p.y + q.z], moved: false }; controls.enabled = false;
  try { cvs.setPointerCapture(e.pointerId); } catch (err) { }
  return true;
}
function endDrag() { if (drag) { const m = drag.moved; drag = null; controls.enabled = true; if (m) { commit(); renderDesign(); } } }
addEventListener('pointerdown', e => {
  if (e.target !== cvs) return;
  if (drag) { e.stopPropagation(); e.preventDefault(); return; }
  if (e.button !== 0) return;
  tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
  const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
  const h = pick(e); if (!h) return;
  if ((touch || isRug(h.p)) && h.p !== selected) return;          // the first tap only selects (on release), so a stray finger never moves furniture
  if (!touch && h.p !== selected) select(h.p);
  if (!movable(h.p)) return;
  if (startDrag(h.p, e, h.pt)) { e.stopPropagation(); e.preventDefault(); }
}, true);
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return; e.stopPropagation(); e.preventDefault();
  setNdc(e); ray.setFromCamera(ndc, camera); const pt = new THREE.Vector3(); if (!ray.ray.intersectPlane(dragPlane, pt)) return;
  const p = drag.p; let nx = pt.x + drag.off[0], ny = -pt.z + drag.off[1];
  if (isWallMount(p)) [nx, ny] = snapWallMount(p, nx, ny, 0.7);
  else if (snap && !e.altKey) { nx = Math.round(nx / 0.05) * 0.05; ny = Math.round(ny / 0.05) * 0.05; [nx, ny] = snapToEdges(p, nx, ny); [nx, ny] = snapToWalls(p, nx, ny); }
  if (nx === p.x && ny === p.y) return; drag.moved = true;
  movePiece(p, nx, ny); changed();
}, true);
function pointerEnd(e) {
  if (drag && e.pointerId === drag.id) { endDrag(); e.stopPropagation(); tap = null; return; }
  if (tap && e.pointerId === tap.id && e.type === 'pointerup') {
    const still = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10 && performance.now() - tap.t < 600; tap = null;
    if (still && e.target === cvs) { const h = pick(e); if (!h) select(null); else if (h.p !== selected) select(h.p); }
  }
}
addEventListener('pointerup', pointerEnd, true);
addEventListener('pointercancel', pointerEnd, true);
cvs.addEventListener('wheel', e => { if (drag) { e.preventDefault(); e.stopImmediatePropagation(); selected = drag.p; rotate(e.deltaY > 0 ? -15 : 15); } }, { capture: true, passive: false });
cvs.addEventListener('dblclick', e => {            // double click: look at a piece, or stand on that spot of the floor
  if (document.body.classList.contains('simple')) return;
  const h = pick(e); if (h && !isRug(h.p)) { focusOn(h.p); return; }
  setNdc(e); ray.setFromCamera(ndc, camera); const q = new THREE.Vector3(); dragPlane.constant = 0; if (!ray.ray.intersectPlane(dragPlane, q)) return;
  const x = q.x, y = -q.z; if (!ROOMS.some(r => inPoly([x, y], r.poly))) return;
  const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; if (d.lengthSq() < 1e-6) d.set(0, 0, -1); d.normalize();
  camTo([x - d.x * 0.01, y + d.z * 0.01, floorZ(x, y) + 1.6], [x + d.x * 2, y - d.z * 2, floorZ(x, y) + 1.2]);
});
function snapToWalls(p, x, y) {          // flush against a wall when within 6 cm (checks the four sides of the rotated footprint)
  const cs = rectCorners({ ...p, x, y }); let bx = x, by = y;
  for (const dir of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let far = -1e9, o = null; for (const c of cs) { const t = c[0] * dir[0] + c[1] * dir[1]; if (t > far) { far = t; o = c; } }
    const hit = rayToWall([o[0] - dir[0] * 0.01, o[1] - dir[1] * 0.01], dir); if (hit !== null && hit < 0.07) { bx += dir[0] * (hit - 0.01); by += dir[1] * (hit - 0.01); }
  } return [bx, by];
}
function aabb(p, x = p.x, y = p.y) { const cs = rectCorners({ ...p, x, y }); const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
function snapToEdges(p, x, y) {          // align with the edges of neighbouring furniture when within 4 cm
  if (isSmall(p) || isRug(p)) return [x, y];
  const A = aabb(p, x, y); let dx = 0, dy = 0, bx = 0.04, by = 0.04;
  for (const q of active()) { if (q === p || q.on === p.id || isRug(q) || isSmall(q) || isWallMount(q) || isCeilMount(q) || Math.min(topZ(p), topZ(q)) - Math.max(p.z0, q.z0) <= 0.02) continue; const B = aabb(q);
    if (A[1] < B[3] + 0.3 && A[3] > B[1] - 0.3) for (const [a, b] of [[A[0], B[2]], [A[2], B[0]], [A[0], B[0]], [A[2], B[2]]]) if (Math.abs(b - a) < bx) { bx = Math.abs(b - a); dx = b - a; }
    if (A[0] < B[2] + 0.3 && A[2] > B[0] - 0.3) for (const [a, b] of [[A[1], B[3]], [A[3], B[1]], [A[1], B[1]], [A[3], B[3]]]) if (Math.abs(b - a) < by) { by = Math.abs(b - a); dy = b - a; } }
  return [x + dx, y + dy];
}
function snapWallMount(p, x, y, maxDist) {   // a wall piece sticks to the nearest wall: back against it, facing the room
  let best = null;
  for (const s of WALLSEGS) { if (s.outdoor) continue; const t = (x - s.a[0]) * s.u[0] + (y - s.a[1]) * s.u[1], hw = p.size[0] / 2; if (s.L < p.size[0]) continue; const tc = Math.max(hw, Math.min(s.L - hw, t));
    const fx = s.a[0] + s.u[0] * tc, fy = s.a[1] + s.u[1] * tc, d = Math.hypot(x - fx, y - fy); if (d < maxDist && (!best || d < best.d)) best = { d, fx, fy, s }; }
  if (!best) return [x, y];
  const n = best.s.n; p.yaw = norm360(Math.round(deg(Math.atan2(n[0], -n[1]))));
  return [best.fx + n[0] * (p.size[1] / 2 + 0.003), best.fy + n[1] * (p.size[1] / 2 + 0.003)];
}
addEventListener('keydown', e => {
  if (['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z') { undo(e.shiftKey ? 1 : -1); e.preventDefault(); return; }
  if (mod && k === 'y') { undo(1); e.preventDefault(); return; }
  if (mod && k === 'd' && selected) { duplicate(selected); e.preventDefault(); return; }
  if (mod && k === 's') { saveAs(); e.preventDefault(); return; }
  if (mod) return;
  if (k === '1') return VIEWS['Top'](); if (k === '2') { if (lastView === 'Iso') corner++; return VIEWS['Iso'](); }
  if (k === 'c') return toggleCompare(); if (k === 'h' || k === '?') return showHelp(helpBox.style.display !== 'flex');
  if (k === 'l') { const m = ['day', 'evening', 'cosy']; current.light = m[(m.indexOf(lightMode) + 1) % 3]; return setLight(current.light); }
  if (k === 'escape') { showHelp(false); return select(null); }
  const p = selected; walkFast = e.shiftKey;
  if ('wasd'.includes(k) && k.length === 1 || !p && (k === 'q' || k === 'e')) { held.add(k); e.preventDefault(); return; }    // move / turn the view while held (walkTick)
  if (!p) return;
  const step = e.shiftKey ? 0.1 : 0.01;
  if (k === 'q') rotate(15); else if (k === 'e') rotate(-15); else if (k === 'r') rotate(90); else if (k === 'f') focusOn(p);
  else if (k === 'delete' || k === 'backspace') { removePiece(p); e.preventDefault(); }
  else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k) && movable(p)) {
    const d = k === 'arrowleft' ? [-step, 0] : k === 'arrowright' ? [step, 0] : k === 'arrowup' ? [0, step] : [0, -step];
    if (isWallMount(p)) { const u = [Math.cos(rad(p.yaw)), Math.sin(rad(p.yaw))]; if (k === 'arrowup' || k === 'arrowdown') p.z0 = Math.max(0, p.z0 + d[1]); else { const sgn = k === 'arrowright' ? 1 : -1; p.x += u[0] * step * sgn; p.y += u[1] * step * sgn; } place(p); }
    else movePiece(p, p.x + d[0], p.y + d[1]);
    changed(); clearTimeout(commit.t); commit.t = setTimeout(commit, 400); e.preventDefault();
  } else if ((k === 'pageup' || k === 'pagedown') && movable(p)) { p.z0 = Math.max(0, p.z0 + (k === 'pageup' ? step : -step)); if (!isWallMount(p)) p.zManual = true; place(p); changed(); clearTimeout(commit.t); commit.t = setTimeout(commit, 400); renderInspector(); e.preventDefault(); }
});
// W A S D move the view while held, in every view (forward = where the camera looks, on the floor plane; in the plan: up on the screen).
// With nothing selected Q / E turn it: standing in the room the head turns, from outside the flat turns around the target.
const held = new Set(); let walkFast = false;
addEventListener('keyup', e => { held.delete(e.key.toLowerCase()); walkFast = e.shiftKey; });
addEventListener('blur', () => held.clear());
function walkTick(dt) {
  const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0;
  if (f.lengthSq() < 1e-4) { f.set(0, 1, 0).applyQuaternion(camera.quaternion); f.y = 0; }     // looking straight down: up on the screen
  if (f.lengthSq() < 1e-8) return; f.normalize();
  const r = new THREE.Vector3(-f.z, 0, f.x), m = new THREE.Vector3(), dist = camera.position.distanceTo(controls.target);
  if (held.has('w')) m.add(f); if (held.has('s')) m.sub(f); if (held.has('d')) m.add(r); if (held.has('a')) m.sub(r);
  const fast = walkFast ? 2.5 : 1;
  if (m.lengthSq()) { m.normalize().multiplyScalar(Math.min(4, Math.max(1.2, dist * 0.35)) * fast * dt); camera.position.add(m); controls.target.add(m); }
  const turn = (held.has('q') ? 1 : 0) - (held.has('e') ? 1 : 0);
  if (turn && !selected) {
    const a = turn * 1.2 * fast * dt, Y = new THREE.Vector3(0, 1, 0);
    if (dist < 1.5) { const v = controls.target.clone().sub(camera.position).applyAxisAngle(Y, a); controls.target.copy(camera.position).add(v); }
    else { const v = camera.position.clone().sub(controls.target).applyAxisAngle(Y, a); camera.position.copy(controls.target).add(v); }
  }
  fitted = null; if (lastView === 'Top' || lastView === 'Iso') lastView = 'Free'; invalidate();
}
function showHelp(v) {
  helpBox.style.display = v ? 'flex' : 'none'; if (!v) return;
  helpBox.innerHTML = `<div><div style="font-size:17px;font-weight:650;margin-bottom:8px">How to use it</div>
  <p><b>View.</b> <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move (hold <kbd>Shift</kbd>: faster). The right mouse button turns the view; with nothing selected <kbd>Q</kbd> / <kbd>E</kbd> turn it too. Wheel to zoom. The left mouse button only moves furniture. <kbd>1</kbd> plan, <kbd>2</kbd> 3D (again: next corner). Double-click the floor to stand there and look around; "Stand in the room…" has fixed spots. Walls between you and the room hide themselves.</p>
  <p><b>Move.</b> Drag a piece. It snaps to walls, to the edges of other furniture and to a 5 cm grid (hold <kbd>Alt</kbd> to move freely). <kbd>Q</kbd> / <kbd>E</kbd> turn by 15°, <kbd>R</kbd> by 90°, or turn the wheel while dragging. Arrow keys nudge by 1 cm (<kbd>Shift</kbd>: 10 cm). Things standing on a piece move with it. Lamps, plants and small things sit on whatever you drop them on. Pictures, shelves and mirrors stick to the nearest wall; arrow up / down or <kbd>PgUp</kbd> / <kbd>PgDn</kbd> changes their height.</p>
  <p><b>Add and take out.</b> Tab "Add" has the catalog (furniture, lamps, plants, pictures, the piano). <kbd>Del</kbd> takes the selected piece out (it stays listed under Pieces, "Taken out"), <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicates it. New pieces can be resized and recoloured in the box at the bottom right.</p>
  <p><b>Layouts.</b> Pick a draft at the top. <kbd>C</kbd> compares with the scan of 18 December (draft 1 is the flat as it stands now). <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> undo and redo. "Save as…" keeps your version in this browser; "Export" on the Design tab writes a file you can send. Drop such a file onto the window to load it.</p>
  <p><b>Light.</b> <kbd>L</kbd> switches day, evening and lamps only. "Quality: fast" keeps the laptop fan quiet.</p>
  <p><b>Check.</b> Red outline: pieces overlap or stick out of the flat. Orange: a door swing or a path is blocked. The Check tab lists everything.</p>
  <div style="text-align:right;margin-top:10px"><button class="b pri" id="help_ok">Close</button></div></div>`;
  $('help_ok').onclick = () => showHelp(false);
}
helpBox.onclick = e => { if (e.target === helpBox) showHelp(false); };

// distances to the walls for the selected piece (handy to check with a tape)
function updateDims() {
  dimLayer.innerHTML = ''; const p = selected; if (!p || !showDims || p.removed || isCeilMount(p)) return;
  const a = rad(p.yaw), u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)], [w, d] = p.size, z = p.z0 + 0.02;
  const dirs = isWallMount(p) ? [[u, w / 2], [[-u[0], -u[1]], w / 2]] : [[u, w / 2], [[-u[0], -u[1]], w / 2], [v, d / 2], [[-v[0], -v[1]], d / 2]];
  const W = innerWidth, H = innerHeight;
  const proj = pt => { const q = to3(pt[0], pt[1], z).project(camera); return [(q.x * 0.5 + 0.5) * W, (-q.y * 0.5 + 0.5) * H, q.z]; };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('style', 'position:fixed;left:0;top:0;width:100%;height:100%'); let lines = '';
  for (const [dir, half] of dirs) { const o = [p.x + dir[0] * half, p.y + dir[1] * half]; const t = rayToWall([o[0] - dir[0] * 0.02, o[1] - dir[1] * 0.02], dir); if (t === null || t > 7) continue; const tt = Math.max(0, t - 0.02);
    const a1 = proj(o), b1 = proj([o[0] + dir[0] * tt, o[1] + dir[1] * tt]), m = proj([o[0] + dir[0] * tt / 2, o[1] + dir[1] * tt / 2]); if (m[2] > 1 || a1[2] > 1 || b1[2] > 1) continue;
    lines += `<line x1="${a1[0]}" y1="${a1[1]}" x2="${b1[0]}" y2="${b1[1]}" stroke="#ffe066" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    const tEl = el('div', { style: `position:fixed;left:${m[0]}px;top:${m[1]}px;transform:translate(-50%,-50%);background:#000b;color:#ffe066;padding:1px 5px;border-radius:4px;font:12px ui-monospace,monospace` }); tEl.textContent = (tt * 100).toFixed(0) + ' cm'; dimLayer.appendChild(tEl); }
  if (isWallMount(p)) { const m = proj([p.x, p.y]); const tEl = el('div', { style: `position:fixed;left:${m[0]}px;top:${m[1] + 16}px;transform:translate(-50%,0);background:#000b;color:#ffe066;padding:1px 5px;border-radius:4px;font:12px ui-monospace,monospace` }); tEl.textContent = '↑ ' + (p.z0 * 100).toFixed(0) + ' cm'; dimLayer.appendChild(tEl); }
  svg.innerHTML = lines; dimLayer.appendChild(svg);
}

// ====================================================================================================== main loop (renders only when something changed: quiet fan)
let dirty = true, frames = 0, slow = 0;
function invalidate() { dirty = true; }
function resize() {
  const W = innerWidth, H = innerHeight; renderer.setSize(W, H); camera.aspect = W / H; if (camera.view && camera.view.enabled) camera.setViewOffset(W, H, camera.view.offsetX, camera.view.offsetY, W, H); camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H); }
  renderer.shadowMap.needsUpdate = true;
  if (fitted) { const f = fitted; camTo(f[0], f[1], f[2]); }
  invalidate();
}
addEventListener('resize', resize);
cvs.addEventListener('webglcontextlost', e => { e.preventDefault(); note('The 3D view was paused by the system. Reload the page to continue (your last state is kept).', true, true); });
function render(force) {
  updateWalls();
  if (hash.get('dbg')) { const d = $('apt_dbg') || document.body.appendChild(el('div', { id: 'apt_dbg', style: 'position:fixed;left:8px;bottom:8px;z-index:99;background:#000c;color:#0f0;font:14px monospace;padding:4px' })); d.textContent = `${innerWidth}x${innerHeight} cam ${camera.position.toArray().map(v => v.toFixed(2))} fov ${camera.fov} asp ${camera.aspect.toFixed(3)} fitted ${!!fitted} n ${render.n = (render.n || 0) + 1}`; }
  if (composer && quality === 'high' && !(+wallMode > 0)) composer.render(); else renderer.render(scene, camera);
}
let lastCam = '';
function loop(t) {
  if (held.size) walkTick(Math.min(0.05, (t - (loop.t || t)) / 1000)); loop.t = t;
  const moved = controls.update();
  if (dirty || moved) {
    const t0 = performance.now(); dirty = false; render();
    const k = camera.position.toArray().join() + controls.target.toArray().join(); if (k !== lastCam) { lastCam = k; updateDims(); }
    // step the quality down by itself when the laptop cannot keep up
    const dt = performance.now() - t0; frames++; if (frames > 20 && dt > 45) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 25 && quality !== 'low' && !hash.get('q')) { quality = quality === 'high' ? 'normal' : 'low'; slow = 0; applyQuality(); note('Picture quality lowered to keep the view smooth (change it at the top).'); }
  }
  requestAnimationFrame(loop);
}
controls.addEventListener('change', invalidate); controls.addEventListener('start', () => { fitted = null; });

// ====================================================================================================== start
if (MOBILE) {
  topbar.querySelector('#m_menu').onclick = () => openMenu(!ui.classList.contains('open'));
  topbar.querySelector('#m_status').onclick = () => { openMenu(true); showTab('check'); };
  topbar.querySelector('#m_top').onclick = () => VIEWS['Top']();
  topbar.querySelector('#m_iso').onclick = () => { if (lastView === 'Iso') corner++; VIEWS['Iso'](); };
  scrim.onclick = () => openMenu(false);
}
if (hash.get('ui') === '0') document.body.classList.add('noui');
const SIMPLE = SIMPLE_REQ && (!MOBILE || CLEAN);
if (SIMPLE) {
  document.body.classList.add('simple'); showZones = false; showDims = false; refreshOverlays();
  const mini = el('div', { id: 'aptmini' }); document.body.appendChild(mini); mini.appendChild(laySel); laySel.title = 'Pick a draft'; laySel.style.maxWidth = 'none';
  // round buttons of the web page: drawn icons, the name of the button for screen readers and as a tooltip
  const ICON = { home: 'M4 11 12 4l8 7M6.5 9.5V19h11V9.5', reset: 'M18 6 10 12l8 6zM6 6v12', undo: 'M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3', save: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v4h14v-4', left: 'M4 4v5h5M4.6 9A8 8 0 1 1 4 12.5', right: 'M20 4v5h-5M19.4 9A8 8 0 1 0 20 12.5', trash: 'M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5', close: 'M6 6l12 12M18 6 6 18' };
  const cbtn = (icon, text, fn, parent, title) => { const b = btn(CLEAN ? '' : text, fn, parent, '', title); if (CLEAN) { b.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[icon]}"/></svg>`; b.setAttribute('aria-label', title); b.dataset.icon = icon; } return b; };
  cbtn('home', 'Reset view', () => { corner = 0; VIEWS['Iso'](); }, mini, 'Back to the overview');
  const undoS = CLEAN ? cbtn('undo', '', () => undo(-1), mini, 'Undo the last step') : null;
  const resetB = cbtn('reset', '↺ Reset draft', () => resetDraft(), mini, CLEAN ? 'Undo everything' : 'Put every piece back where this draft has it (Ctrl+Z brings your changes back)');
  const saveB = cbtn('save', 'Save', () => saveAs(), mini, CLEAN ? 'Save for everybody' : 'Save your changed version; it appears in the list under "My layouts"');
  if (CLEAN) { document.body.classList.add('clean'); const delS = cbtn('trash', '', () => deleteShared(), mini, 'Delete this draft for everybody'); dirtyHooks.push(d => { undoS.style.display = resetB.style.display = saveB.style.display = d ? '' : 'none'; delS.style.display = !d && openId() && editor() ? '' : 'none'; }); }
  else dirtyHooks.push(d => { resetB.disabled = !d; saveB.classList.toggle('dirty', d); saveB.textContent = d ? 'Save changes' : 'Save'; });
  const chip = el('div', { id: 'aptselchip' }); document.body.appendChild(chip);
  window.__selChip = () => {
    const p = selected; if (!p || p.removed || CLEAN && !movable(p)) { chip.style.display = 'none'; return; }
    chip.style.display = 'flex'; chip.innerHTML = CLEAN ? '' : `<span>${esc(label(p))}</span>`;
    if (movable(p) && !isWallMount(p)) { cbtn('left', '⟲ Turn', () => rotate(90), chip, 'Turn 90° (Q / E: 15°)'); cbtn('right', '⟳ Turn', () => rotate(-90), chip, 'Turn 90° the other way'); }
    if (movable(p)) cbtn('trash', 'Take out', () => removePiece(p), chip, 'Take this piece out (Del)');
    cbtn('close', '✕', () => select(null), chip, 'Deselect (Esc)');
  };
  if (!CLEAN) {
  const hint = el('div', { id: 'apthint' }, 'Drag a piece to move it · Q / E turn it · W A S D move the view · right mouse button turns it · wheel to zoom · Ctrl+Z undo · Save keeps your version');
  document.body.appendChild(hint); const fade = () => { hint.style.opacity = '0'; setTimeout(() => hint.remove(), 900); };
  setTimeout(fade, 12000); cvs.addEventListener('pointerdown', () => setTimeout(fade, 4000), { once: true });
  }
}
applyQuality(); wallSel.value = wallMode; applyClip();
// start state from the URL (used for screenshots and tests): #layout=name&cam=Top&ui=0&sel=bed&light=evening&walls=1.2&ceiling=1&walk=1&open=1&tab=add&q=high
const DEFAULT_LAYOUT = '1_our_setup_today';     // what the file opens with when no layout is named: the flat as it stands
const startKey = hash.has('layout') ? (LAYOUTS[hash.get('layout')] ? hash.get('layout') : '') : (hash.has('test') || !LAYOUTS[DEFAULT_LAYOUT] ? '' : DEFAULT_LAYOUT);   // the self test keeps the scan as its baseline
const lastTime = store.get('autosave');     // read before the first commit() below writes the start state over it
histLock = true; applyLayout(startKey ? LAYOUTS[startKey] : null, { key: startKey || '' }); histLock = false; commit(); markClean();
renderAdd(); showTab(hash.get('tab') || 'design');
const camName = hash.get('cam') ? decodeURIComponent(hash.get('cam')) : (startKey && LAYOUTS[startKey].camera) || 'Iso';
if (hash.get('corner')) corner = +hash.get('corner');
(VIEWS[camName] || VIEWS['Iso'])();
if (hash.get('light') || hash.get('evening')) setLight(hash.get('light') || 'evening');
if (hash.get('ceiling')) { ceilingMode = 'on'; }
if (hash.get('open')) { doorsOpen = true; shell && shell.setDoorsOpen && shell.setDoorsOpen(1); }
if (hash.get('walk')) { showWalk = true; refreshOverlays(); renderIssues(); }
if (hash.get('zones') === '0') { showZones = false; refreshOverlays(); }
if (hash.get('sel') && pieces[hash.get('sel')]) select(pieces[hash.get('sel')]);
if (hash.get('look')) { const [id, dist = 2, az = 200, elv = 30] = hash.get('look').split(','), p = pieces[id];      // close-up of one piece: look=id,distance,azimuth,elevation
  if (p) { fitted = null; lastView = 'Free'; const t = to3(p.x, p.y, p.z0 + p.size[2] / 2), a = rad(+az), e = rad(+elv); controls.target.copy(t); camera.position.set(t.x + dist * Math.cos(e) * Math.sin(a), t.y + dist * Math.sin(e), t.z + dist * Math.cos(e) * Math.cos(a)); controls.update(); invalidate(); } }
if (hash.get('eye') && hash.get('at')) {   /* free camera for checks: eye=x,y,z&at=x,y,z in model metres */
  const e = hash.get('eye').split(',').map(Number), t = hash.get('at').split(',').map(Number);
  if (e.length === 3 && t.length === 3 && [...e, ...t].every(Number.isFinite)) { camTo(e, t); controls.update(); invalidate(); }
}
if (hash.get('menu') === '1') openMenu(true);
let restoring = Promise.resolve();
// chairs and stools that stood wrong in the drafts until 28 Dec 2026: [piece, x, y, yaw as they were, x, y, yaw as they are now]; put right in what this browser kept from before
const FIXED = [['chair1', 4.25, 2.98, 180, 4.25, 2.98, 0], ['chair1', 2.35, 3.05, 0, 2.413, 3.075, 0], ['chair2', 2.85, 3.1, 0, 2.913, 3.075, 0], ['chair3', 3.3, 2.6, 270, 3.3, 2.65, 270], ['piano_stool', 5.15, 2.9, 90, 5.15, 2.693, 90], ['pstool', 4.15, 2.47, 0, 4.265, 2.47, 0], ['chair1', 2.25, 2.6, 0, 2.11, 2.47, 0], ['chair2', 2.935, 2.6, 0, 2.81, 2.47, 0]];
function straighten(L) { for (const [id, x, y, w, x1, y1, w1] of FIXED) for (const p of [(L.items || {})[id], ...(L.add || []).filter(a => a.id === id)]) if (p && p.x === x && p.y === y && p.yaw === w) { p.x = x1; p.y = y1; p.yaw = w1; } return L; }
if (!hash.toString()) { try { const a = JSON.parse(lastTime || 'null'); if (a && a.layout) straighten(a.layout); if (a && a.layout && ((a.key || '') !== (startKey || '') || JSON.stringify(a.layout) !== JSON.stringify(exportLayout())) && (Object.keys(a.layout.items || {}).length || (a.layout.add || []).length || Object.keys(a.layout.remove || {}).length)) { const back = async () => { if ((a.key || '').startsWith('shared:')) { try { await openShared(a.key.slice(7)); } catch (e) { a.key = startKey; } } loadLayout(a.key || ''); if (a.dirty !== false) { applyLayout(a.layout, { key: a.key || '' }); commit(); } laySel.value = current.key || ''; }; if (CLEAN) restoring = back(); else { const n = el('div', { style: 'position:fixed;left:50%;transform:translateX(-50%);top:58px;z-index:40;background:#22324a;color:#eee;padding:8px 12px;border-radius:8px;display:flex;gap:10px;align-items:center;box-shadow:0 2px 10px #0008' }, '<span>Continue where you stopped last time?</span>'); btn('Yes', () => { loadLayout(a.key || ''); applyLayout(a.layout, { key: a.key || '' }); commit(); laySel.value = current.key || ''; n.remove(); }, n, 'pri');   /* the draft first (Reset draft goes back to it), then the unsaved moves on top */ btn('No', () => n.remove(), n); document.body.appendChild(n); setTimeout(() => n.remove(), 15000); } } } catch (e) { } }
if (!MOBILE && !SIMPLE && !hash.toString() && !store.get('hint')) { setTimeout(() => note('Drag furniture to move it. W A S D move the view, the right mouse button turns it. Press ? for all shortcuts.'), 1200); store.set('hint', '1'); }
if (CLEAN) (async () => {
  try { await listShared(); } catch (e) { console.warn('shared drafts', e.message); }
  await restoring; let then = null; try { then = JSON.parse(store.get('afterlogin') || 'null'); } catch (e) { } if (!then) return; store.set('afterlogin', null);      // back from the login page
  if (then.open && shared[then.open]) await pickLayout('shared:' + then.open); if (then.save) saveForAll(then.save, true);
})();
if (missing.size) console.warn('missing builders', [...missing]);
if ((window.__BROKEN__ || []).length) note('Some furniture files did not load: ' + window.__BROKEN__.join('; '), true);

window.__api = { pieces, CATALOG, BUILDERS, applyLayout, exportLayout, runChecks, issues: () => issues, stats: () => stats, camTo, select, scene, camera, controls, render, renderer, shell, addFromCatalog, VIEWS };
if (hash.get('test') === '1') {   // headless self test of the real pointer handlers: select the bed, drag it 0.5 m west, rotate it, add and remove a piece, undo
  setTimeout(() => {
    const out = {}; const b = pieces['bed'];
    try {
      camTo([3.1, 4.1, 9], [3.1, 4.1, 0], true); camera.clearViewOffset(); camera.updateProjectionMatrix(); render();
      const proj = (x, y, z = 0.5) => { const q = to3(x, y, z).project(camera); return [(q.x * 0.5 + 0.5) * innerWidth, (-q.y * 0.5 + 0.5) * innerHeight]; };
      const [sx, sy] = proj(b.x, b.y), [tx, ty] = proj(b.x - 0.5, b.y);
      const ev = (type, x, y) => cvs.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true }));
      cvs.setPointerCapture = () => { };
      { const c0 = camera.position.clone(), L0 = JSON.stringify(exportLayout()), [fx, fy] = proj(3.9, 3.4); const h = pick({ clientX: fx, clientY: fy }); out.floor_spot = h ? h.p.id : 'floor';
        ev('pointerdown', fx, fy); ev('pointermove', fx + 120, fy + 40); ev('pointerup', fx + 120, fy + 40); controls.update(); out.left_drag_floor_keeps_view = camera.position.distanceTo(c0) < 1e-6 && JSON.stringify(exportLayout()) === L0; }
      { const t0 = controls.target.clone(); held.add('w'); walkTick(0.5); held.delete('w'); out.w_moves_view = +controls.target.distanceTo(t0).toFixed(2); camTo([3.1, 4.1, 9], [3.1, 4.1, 0], true); camera.clearViewOffset(); camera.updateProjectionMatrix(); render(); select(null); }
      const x0 = b.x; ev('pointerdown', sx, sy); out.selected = selected && selected.id; ev('pointermove', tx, ty); ev('pointerup', tx, ty);
      out.bed_dx = +(b.x - x0).toFixed(3); rotate(90); out.bed_yaw = b.yaw;
      out.nightstand_unchanged = pieces['nightstand'].x === BASE['nightstand'].x; out.globe_follows_nightstand = pieces['globe_lamp'] ? pieces['globe_lamp'].on : 'n/a';
      const first = Object.values(CATALOG)[0]; if (first) { const p = addFromCatalog(first); out.added = p.id; out.count_after_add = exportLayout().add.length; removePiece(p); out.count_after_remove = exportLayout().add.length; }
      undo(-1); out.after_undo_add = exportLayout().add.length; undo(-1); undo(-1); out.bed_yaw_after_undo = pieces['bed'].yaw; undo(-1); out.bed_dx_after_undo = +(pieces['bed'].x - x0).toFixed(3);
      removePiece(pieces['armchair']); out.removed = Object.keys(exportLayout().remove); out.issues = issues.filter(i => i.level !== 'note').map(i => i.text); out.catalog = Object.keys(CATALOG).length; out.builders = Object.keys(BUILDERS).length; out.missing = [...missing]; out.broken = window.__BROKEN__;
      // Reset draft and Save: the removed armchair makes the view dirty; Reset puts it back, Ctrl+Z removes it again; Save lists the version and makes the view clean
      out.dirty_before_reset = isDirty(); resetDraft(); out.reset_back = !pieces['armchair'].removed && !isDirty(); undo(-1); out.undo_after_reset = pieces['armchair'].removed && isDirty();
      out.mini_when_dirty = SIMPLE ? [...document.querySelectorAll('#aptmini button')].map(b => (b.dataset.icon || b.textContent) + (b.disabled ? ' (off)' : '')) : 'n/a';
      saveAs(); const sv = $('sv_name'); sv.value = 'selftest save'; sv.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      out.saved_listed = !!userLayouts()['selftest save'] && [...laySel.options].some(o => o.value === 'user:selftest save'); out.clean_after_save = !isDirty();
      out.mini_when_clean = SIMPLE ? [...document.querySelectorAll('#aptmini button')].map(b => (b.dataset.icon || b.textContent) + (b.disabled ? ' (off)' : '')) : 'n/a';
      const u = userLayouts(); delete u['selftest save']; store.set('layouts', JSON.stringify(u)); loadLayout(''); fillLayouts();
    } catch (e) { out.error = String(e && e.stack || e); }
    document.body.appendChild(Object.assign(el('pre', { id: 'test_result' }), { textContent: JSON.stringify(out) }));
  }, 1500);
}
if (hash.get('test') === 'touch') {   // headless check of the phone gestures with synthetic touch pointers
  setTimeout(() => {
    const out = {}; const b = pieces['bed'];
    try {
      VIEWS['Top'](); render();
      const proj = (x, y) => { const q = to3(x, y, 0.5).project(camera); return [(q.x * 0.5 + 0.5) * innerWidth, (-q.y * 0.5 + 0.5) * innerHeight]; };
      const ev = (type, x, y, id = 7) => cvs.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: id, pointerType: 'touch', isPrimary: id === 7, bubbles: true }));
      cvs.setPointerCapture = () => { }; cvs.releasePointerCapture = () => { };
      const [sx, sy] = proj(b.x, b.y), [tx, ty] = proj(b.x - 0.5, b.y), x0 = b.x;
      ev('pointerdown', sx, sy); ev('pointermove', tx, ty); ev('pointerup', tx, ty);
      out.unselected_finger_moves_bed = +(b.x - x0).toFixed(3);          // expect 0: first touch must not drag
      ev('pointerdown', sx, sy); ev('pointerup', sx, sy); out.tap_selects = selected && selected.id;
      ev('pointerdown', sx, sy); ev('pointermove', (sx + tx) / 2, sy); ev('pointerdown', 10, 10, 8); ev('pointermove', tx, ty); ev('pointerup', tx, ty); ev('pointerup', 10, 10, 8);
      out.drag_selected_dx = +(b.x - x0).toFixed(3);                     // expect about -0.5
      const [fx, fy] = proj(3.0, 3.9); ev('pointerdown', fx, fy); ev('pointermove', fx + 80, fy); ev('pointerup', fx + 80, fy);
      out.orbit_keeps_selection = selected && selected.id; out.controls_enabled = controls.enabled;
      VIEWS['Top'](); render(); const [gx, gy] = proj(3.0, 3.9); ev('pointerdown', gx, gy); ev('pointerup', gx, gy); out.tap_floor_deselects = selected === null;
      out.mobile = MOBILE; out.chip = ($('m_status') || {}).textContent;
    } catch (e) { out.error = String(e && e.stack || e); }
    document.body.appendChild(Object.assign(el('pre', { id: 'test_result' }), { textContent: JSON.stringify(out) }));
  }, 1500);
}
if (hash.get('report')) setTimeout(() => {      // machine-readable summary of the loaded layout (used by tools/try_layout.sh)
  const out = { view: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, cam: camera.position.toArray().map(v => +v.toFixed(2)), tgt: controls.target.toArray().map(v => +v.toFixed(2)), fov: camera.fov, aspect: +camera.aspect.toFixed(3) }, layout: current.title, issues: issues.map(i => ({ level: i.level, kind: i.kind, text: i.text, ids: i.ids })), stats, missing_builders: [...missing], broken_modules: window.__BROKEN__ || [],
    catalog: hash.get('report') === 'catalog' ? Object.values(CATALOG) : undefined,
    design: (() => { const d = diffSummary(); return { title: current.title, description: current.description, concept: current.concept, notes: current.notes, budget: current.budget, style: current.style,
      moved: d.moved.map(p => label(p)), removed: d.removed.map(p => ({ id: p.id, label: label(p), why: current.remove_notes[p.id] || '', replaced_by: replacementOf(p) ? label(replacementOf(p)) : undefined })),
      added: d.added.map(p => ({ label: label(p), price: +p.item.price || 0, ref: p.item.ref || '', note: p.item.note || '' })), extra: current.shopping_extra || [] }; })(),
    pieces: active().map(p => ({ id: p.id, label: label(p), x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z0.toFixed(2), yaw: p.yaw, size: p.size, on: p.on || undefined, added: p.added || undefined })) };
  document.body.appendChild(Object.assign(el('pre', { id: 'report', style: 'display:none' }), { textContent: JSON.stringify(out) }));
}, 300);
if (hash.get('bench')) setTimeout(() => {      // speed test: milliseconds per frame for each quality level, with the name of the graphics chip
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), out = { gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?', size: [innerWidth, innerHeight], dpr: devicePixelRatio, ms: {} };
  const px = new Uint8Array(4);
  for (const mode of ['day', 'evening']) { setLight(mode); for (const q of ['high', 'normal', 'low']) { quality = q; applyQuality(); VIEWS['Iso'](); render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now(); const N = 12; for (let i = 0; i < N; i++) { camera.position.x += 0.01; camera.updateMatrixWorld(); render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    out.ms[mode + '/' + q] = +((performance.now() - t0) / N).toFixed(1); } }
  out.tris = renderer.info.render.triangles; out.calls = renderer.info.render.calls;
  document.body.appendChild(Object.assign(el('pre', { id: 'bench', style: 'display:none' }), { textContent: JSON.stringify(out) }));
}, 800);
document.body.dataset.ready = '1'; window.__ready = true;
requestAnimationFrame(loop);
