// Studio preview of ONE furniture builder: 4 views + a size report. URL hash: #id=<model item id>  (or #key=<builder>&size=w,d,h)
import * as THREE from 'three';
import * as common from './common.js';
import { stripDigits } from './registry.js';
import { getBuilders } from './registry.js';

const hash = new URLSearchParams(location.hash.slice(1));
const model = window.MODEL;
const all = [...model.fixtures, ...model.furniture];
let item = all.find(f => f.id === hash.get('id'));
let key = hash.get('key') || (item && (item.builder || stripDigits(item.id)));
let size = hash.get('size') ? hash.get('size').split(',').map(Number) : (item ? [item.size[0], item.size[1], item.size[2]] : [1, 1, 1]);


const W = 1600, H = 1100;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
renderer.domElement.style.display = 'block';

const scene = new THREE.Scene(); scene.background = new THREE.Color(0xd9dce0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9fa9, 2.2)); renderer.toneMapping = THREE.NeutralToneMapping;
const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(3, 5, 4); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.1, far: 20 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: 0xb9a07e, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
scene.add(new THREE.GridHelper(8, 80, 0x888888, 0xcccccc));

const report = document.createElement('div');
report.style.cssText = 'position:absolute;left:8px;top:8px;background:#000a;color:#fff;padding:6px 10px;font:13px monospace;white-space:pre';
document.body.appendChild(report);

let lines = []; let finished = false;
if (hash.has('shell')) {
  // room shell preview: arch.js must export buildShell(model, ctx) -> { group, ceiling, doors:[{id,pivot,...}], lights:[...] }
  const arch = window.__ARCH_MOD__; if (!arch) throw new Error("no arch module");
  const sh = arch.buildShell(model, { THREE, ...common, C: common.C });
  scene.remove(floor); scene.children.filter(o => o.isGridHelper).forEach(o => scene.remove(o));
  scene.add(sh.group);
  const sx = hash.get('shell') === 'open';
  if (sh.ceiling && hash.get('shell') !== 'ceiling') sh.ceiling.visible = false;
  if (sh.setDoorsOpen) sh.setDoorsOpen(sx ? 1 : 0);
  const to3 = (x, y, z) => new THREE.Vector3(x, z, -y);
  const views = [
    { x: 0, y: 0, w: W / 2, h: H / 2, pos: to3(3.1, 3.6, 12.5), tgt: to3(3.1, 4.0, 0), up: [0, 0, -1], label: 'top, ceiling hidden', fov: 40 },
    { x: W / 2, y: 0, w: W / 2, h: H / 2, pos: to3(5.6, 1.7, 2.0), tgt: to3(1.8, 4.0, 1.0), label: 'from the south-east corner (balcony door/window side) towards the kitchen', fov: 70 },
    { x: 0, y: H / 2, w: W / 2, h: H / 2, pos: to3(3.1, 6.9, 1.6), tgt: to3(3.1, 2.5, 1.2), label: 'from the entrance down the hall into the room', fov: 70 },
    { x: W / 2, y: H / 2, w: W / 2, h: H / 2, pos: to3(0.5, 4.8, 1.6), tgt: to3(5.5, 2.2, 1.0), label: 'from the kitchen corner towards the bed and the south wall', fov: 70 },
  ];
  renderer.setScissorTest(true);
  for (const v of views) {
    const cam = new THREE.PerspectiveCamera(v.fov, v.w / v.h, 0.05, 80); cam.position.copy(v.pos); if (v.up) cam.up.set(...v.up); cam.lookAt(v.tgt);
    renderer.setViewport(v.x, H - v.y - v.h, v.w, v.h); renderer.setScissor(v.x, H - v.y - v.h, v.w, v.h); renderer.render(scene, cam);
  }
  report.textContent = 'shell preview: ' + views.map(v => v.label).join(' | ');
  document.title = 'preview-done'; finished = true;
}

if (!finished && hash.has('sheet')) {
  // many builders side by side: #sheet=all or #sheet=key1,key2 ; sizes and opts from the catalog entries (or model items)
  const B = await getBuilders(); const cat = {};
  for (const m of window.__PART_MODS__ || []) for (const c of m.catalog || []) cat[c.key] = c;
  let keys = hash.get('sheet') === 'all' ? Object.keys(B) : hash.get('sheet').split(',');
  const rows = []; let x = 0, rowD = 0, z = 0; const perRow = +(hash.get('cols') || 6); let n = 0;
  scene.children.filter(o => o.isGridHelper).forEach(o => scene.remove(o)); floor.scale.set(6, 6, 1);
  const out = [];
  for (const k of keys) {
    const c = cat[k], it = all.find(f => (f.builder || stripDigits(f.id)) === k);
    const sz = c ? c.size : (it ? it.size : [0.5, 0.5, 0.5]); const o = (c && c.opts) || (it && it.opts) || {};
    let g, err = '';
    try { if (!B[k]) throw new Error('no builder'); g = B[k]({ size: sz, item: it || { opts: o }, opts: o, THREE, ...common, C: common.C }); } catch (e) { err = 'ERROR ' + e.message; g = new THREE.Group(); }
    if (n && n % perRow === 0) { x = 0; z += rowD + 0.9; rowD = 0; }
    g.position.set(x + sz[0] / 2, 0, z + sz[1] / 2); scene.add(g); g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g), s = bb.getSize(new THREE.Vector3());
    const d = err || [s.x - sz[0], s.z - sz[1], s.y - sz[2]].map(v => (v * 100).toFixed(1)).join(',');
    let tris = 0; g.traverse(q => { if (q.isMesh) tris += (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3; });
    out.push(`${String(n + 1).padStart(2)} ${k.padEnd(22)} ${sz.join('x').padEnd(16)} diff cm ${d}  tris ${Math.round(tris)}`);
    x += sz[0] + 0.7; rowD = Math.max(rowD, sz[1]); n++;
  }
  const bbAll = new THREE.Box3(); scene.traverse(o => { if (o.isMesh && o !== floor) bbAll.expandByObject(o); });
  const c = bbAll.getCenter(new THREE.Vector3()), s = bbAll.getSize(new THREE.Vector3()), r = Math.max(s.x, s.z * 1.6, 2);
  sun.position.set(c.x + 3, 6, c.z + 5); sun.target.position.copy(c); scene.add(sun.target); Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: 40 }); sun.shadow.camera.updateProjectionMatrix();
  floor.position.set(c.x, 0, c.z);
  const WW = innerWidth, HH = innerHeight; renderer.setSize(WW, HH);
  const dist = Math.max(0.56 * s.x, 1.3 * s.z + 2.2) + 0.6;
  const views = [{ y: 0, pos: [c.x + dist * 0.12, dist * 0.42 + s.y * 0.3, c.z + s.z / 2 + dist * 0.8] }, { y: HH / 2, pos: [c.x - dist * 0.12, dist * 0.42 + s.y * 0.3, c.z - s.z / 2 - dist * 0.8] }];
  renderer.setScissorTest(true);
  for (const v of views) { const cam = new THREE.PerspectiveCamera(36, WW / (HH / 2), 0.05, 80); cam.position.set(...v.pos); cam.lookAt(c.x, s.y * 0.35, c.z);
    renderer.setViewport(0, HH - v.y - HH / 2, WW, HH / 2); renderer.setScissor(0, HH - v.y - HH / 2, WW, HH / 2); renderer.render(scene, cam); }
  report.textContent = 'sheet (top: from the front, bottom: from behind; pieces in rows, left to right, first row nearest the front camera)\n' + out.join('\n');
  report.style.cssText += ';font-size:11px;left:auto;right:6px;top:6px;background:#000c';
  document.title = 'preview-done'; finished = true;
}
if (!finished) { try {
  const B = await getBuilders();
  if (!B[key]) throw new Error('no builder for key "' + key + '". Available: ' + Object.keys(B).join(', '));
  const opts = hash.get('opts') ? JSON.parse(decodeURIComponent(hash.get('opts'))) : ((item && item.opts) || {});
  const ctx = { size, item: item || { opts }, opts, THREE, ...common, C: common.C };
  const g = B[key](ctx);
  scene.add(g);
  const bb = new THREE.Box3().setFromObject(g);
  const sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const off = [c.x, bb.min.y, c.z].map(v => v.toFixed(3));
  const err = [sz.x - size[0], sz.z - size[1], sz.y - size[2]];
  lines.push(`builder ${key}  target w,d,h = ${size.map(v => v.toFixed(3)).join(' x ')} m`);
  lines.push(`bbox   w,d,h = ${[sz.x, sz.z, sz.y].map(v => v.toFixed(3)).join(' x ')}  (diff ${err.map(v => (v * 100).toFixed(1)).join(', ')} cm)`);
  lines.push(`centre x,z = ${off[0]}, ${off[2]}  bottom y = ${off[1]}   (should be 0, 0, 0)`);
  let meshes = 0, tris = 0; g.traverse(o => { if (o.isMesh) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
  lines.push(`meshes ${meshes}, triangles ${Math.round(tris)}`);
  const r = Math.max(size[0], size[1], size[2]);
  const tgt = new THREE.Vector3(0, size[2] / 2, 0);
  const views = [
    { x: 0, y: 0, w: W / 2, h: H / 2, pos: [r * 1.7, r * 1.2, r * 1.9], label: 'front-right (front is +z)' },
    { x: W / 2, y: 0, w: W / 2, h: H / 2, pos: [-r * 1.7, r * 1.2, -r * 1.9], label: 'back-left' },
    { x: 0, y: H / 2, w: W / 2, h: H / 2, pos: [0, size[2] * 0.6, r * 3.2], label: 'front elevation' },
    { x: W / 2, y: H / 2, w: W / 2, h: H / 2, pos: [0.001, r * 3.6, 0.001], label: 'top (front is down)' },
  ];
  renderer.setScissorTest(true);
  for (const v of views) {
    const cam = new THREE.PerspectiveCamera(32, v.w / v.h, 0.05, 50);
    cam.position.set(...v.pos); if (v.label.startsWith('top')) cam.up.set(0, 0, -1); cam.lookAt(tgt);
    renderer.setViewport(v.x, H - v.y - v.h, v.w, v.h); renderer.setScissor(v.x, H - v.y - v.h, v.w, v.h);
    renderer.render(scene, cam);
  }
  lines.push('views: front-right | back-left / front elevation | top');
} catch (e) { lines.push('ERROR ' + e.message + '\n' + (e.stack || '')); console.error(e); }
report.textContent = lines.join('\n');
document.title = 'preview-done'; }
