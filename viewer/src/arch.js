// Room shell of the apartment: floors, walls (openings, skirting, frames, doors, window), bathroom, balcony with railing,
// ceiling with downlights, curtains and a few wall details.  Units metres.  Model axes: x east, y north, z up.
// three.js is y-up with Z = -y, so model (x, y, z) -> three (x, z, -y).
//
// buildShell(model, ctx) -> {
//   group,                         THREE.Group with everything
//   walls: [{ id, room, a:[x,y], b:[x,y], inward:[nx,ny], group }],
//                                  one entry per wall side of every room; 'group' holds EVERYTHING of that wall (slabs, skirting,
//                                  frames, leaves, glass, sills, curtains, sockets, railing), so the app can hide a wall that the
//                                  camera sees from behind.  inward = unit normal (model x, y) into the room the wall bounds.
//                                  ids: the model's wall ids (room 'main'); bath_north, bath_west (room 'bath': the sides
//                                  where no main-room wall stands; a side that is the back of a main-room wall, here the
//                                  south = wall_kitchen_north and the east = wall_hall_west, has no entry of its own: its
//                                  paint and tiles sit in that main wall's group); balcony_south / balcony_east /
//                                  balcony_west (room 'balcony', the railing; the south one owns both corner posts).
//   ceiling,                       THREE.Group: ceiling planes of main room + bath and the downlight discs
//   lights: [{ position: Vector3 (three.js coords), intensity, color }],
//   doors: [{ id, pivot, swingDir }], setDoorsOpen(t)      pivot.rotation.y = swingDir * PI/2 * t  (t = 0 closed .. 1 open)
//   floors: { main, bath, balcony }                        the floor meshes (top faces)
//   setStyle(style)                style = { walls: { all: '#hex', <wall id>: '#hex' }, ceiling: '#hex',
//                                  floor: 'greige' | 'oak' | 'light' | 'dark' | 'herringbone', curtains: '#hex' | 'none',
//                                  sheers: true | false }; missing keys = the real flat; callable any number of times.
//                                  A wall colour paints only the room-side face of that wall (one material per wall); the
//                                  bathroom paint above the tiles also answers to bath_south / bath_east.  'curtains'
//                                  recolours both curtains (the slim one in a lighter tint) or hides them; 'sheers' adds a
//                                  full-width translucent sheer in front of the glazing.
// }
// Not in any wall group: the floors, the concrete plinth under the walls and the balcony slab (meshes 'base:*'), the ceiling.
// Guesses (not scanned): bathroom size, balcony slab / railing / privacy hedge, landing, socket and switch positions. The bathroom
// finishes (dark stone floor, white wall tiles, painted south wall) follow photos.
//
// Wall construction: every wall side is built in a local frame (x along start->end, y up, z OUTWARD), inner face at z = 0,
// the room on the -z side.  Polygons are counter-clockwise, so the right-hand normal of an edge points outward.
// All static geometry of one group is merged into one mesh per material (Batch), so the shell stays at a few draw calls per wall.

export function buildShell(model, ctx) {
  const { THREE } = ctx;
  const mat = ctx.mat, group = ctx.group;
  const rooms = model.rooms || [];
  const main = rooms.find(r => r.id === 'main') || rooms[0];
  const bathRoom = rooms.find(r => r.id === 'bath');
  const balRoom = rooms.find(r => r.id === 'balcony');
  const H = main.ceiling_height ?? 2.42;
  const shell = group('shell');
  const to3 = (x, y, z) => new THREE.Vector3(x, z, -y);
  const DEF = { wall: '#f5f3ee', ceiling: '#f8f7f3', curtain: '#8d8f96', pale: '#e9e5db', floor: 'greige' };

  // ---- materials (all owned by the shell: the app and setStyle may change them) --------------------------------------------
  const named = (m, name) => { m.name = name; return m; };
  const M = {
    raw: named(mat(0xe9e6de, { rough: 0.95 }), 'wall-raw'),                    // wall tops, cut faces, outside faces, reveals
    white: named(mat(0xf6f5f1, { rough: 0.5 }), 'white-lacquer'),               // frames, sills, skirting
    metal: named(mat(0xcdd0d3, { rough: 0.32, metal: 0.55 }), 'steel'),
    brass: named(mat(0xc4aa70, { rough: 0.36, metal: 0.55 }), 'brass'),
    darkMetal: named(mat(0x4a4e54, { rough: 0.45, metal: 0.35 }), 'railing-metal'),
    plastShade: named(mat(0xdedcd5, { rough: 0.5 }), 'switch-shade'),
    cream: named(mat(0xe8e2cf, { rough: 0.5 }), 'intercom-cream'),
    concrete: named(mat(0x9d9c98, { rough: 0.92 }), 'concrete'),
    landing: named(mat(0x47484b, { rough: 0.9 }), 'landing-floor'),
    ceiling: named(mat(DEF.ceiling, { rough: 0.95 }), 'ceiling'),
    glass: named(ctx.glass(0xcfe3ee, 0.16).clone(), 'window-glass'),
    railGlass: named(ctx.glass(0xd3e6ea, 0.2).clone(), 'railing-glass'),
  };
  const wallMats = {};                               // wall id -> material of its room-side paint
  const wallMat = id => wallMats[id] || (wallMats[id] = named(mat(DEF.wall, { rough: 0.95 }), 'paint:' + id));

  // ---- geometry batch: boxes / quads / small geometries of one group, merged per material ------------------------------------
  function Batch(parent) {
    const bins = new Map(), v = new THREE.Vector3();
    const bin = m => { let b = bins.get(m); if (!b) bins.set(m, b = { pos: [], nor: [], uv: [], idx: [] }); return b; };
    const self = {
      parent,
      // quad a, b, c, d counter-clockwise seen from its front; uvs = [[u, v] x 4] (metres)
      quad(m, a, b, c, d, uvs, M4) {
        if (!m) return;
        const P = [a, b, c, d].map(p => { v.set(p[0], p[1], p[2]); if (M4) v.applyMatrix4(M4); return [v.x, v.y, v.z]; });
        const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2];
        const wx = P[3][0] - P[0][0], wy = P[3][1] - P[0][1], wz = P[3][2] - P[0][2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const B = bin(m), i = B.pos.length / 3, U = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
        for (let k = 0; k < 4; k++) { B.pos.push(P[k][0], P[k][1], P[k][2]); B.nor.push(nx, ny, nz); B.uv.push(U[k][0], U[k][1]); }
        B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      },
      // box by extents; m = one material or [+x, -x, +y, -y, +z, -z] (null = face left out)
      box(m, x0, x1, y0, y1, z0, z1, M4) {
        if (x1 - x0 < 1e-5 || y1 - y0 < 1e-5 || z1 - z0 < 1e-5) return;
        const f = Array.isArray(m) ? m : [m, m, m, m, m, m];
        self.quad(f[0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]], M4);
        self.quad(f[1], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], M4);
        self.quad(f[2], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]], M4);
        self.quad(f[3], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], M4);
        self.quad(f[4], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], M4);
        self.quad(f[5], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]], M4);
      },
      // any BufferGeometry, optionally transformed
      geo(m, g, M4) {
        const gg = M4 ? g.clone().applyMatrix4(M4) : g, B = bin(m), base = B.pos.length / 3;
        const p = gg.attributes.position, nn = gg.attributes.normal, uu = gg.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          B.pos.push(p.getX(i), p.getY(i), p.getZ(i));
          B.nor.push(nn ? nn.getX(i) : 0, nn ? nn.getY(i) : 1, nn ? nn.getZ(i) : 0);
          B.uv.push(uu ? uu.getX(i) : 0, uu ? uu.getY(i) : 0);
        }
        if (gg.index) for (let i = 0; i < gg.index.count; i++) B.idx.push(base + gg.index.getX(i));
        else for (let i = 0; i < p.count; i++) B.idx.push(base + i);
      },
      flush() {
        const out = [];
        for (const [m, b] of bins) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
          g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
          g.setIndex(b.idx);
          const o = new THREE.Mesh(g, m);
          o.castShadow = !m.transparent && !m.userData.noCast; o.receiveShadow = !m.transparent;
          if (m.transparent) o.renderOrder = 2;
          o.name = m.name || ''; parent.add(o); out.push(o);
        }
        bins.clear();
        return out;
      },
    };
    return self;
  }
  const mT = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  // cylinder with its axis along local z (handle roses, peephole)
  const cylZ = (B, m, r, len, x, y, zc, seg = 16) =>
    B.geo(m, new THREE.CylinderGeometry(r, r, len, seg), mT(x, y, zc).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
  // disc on a wall's inner face, looking into the room (-z)
  const discIn = (B, m, r, x, y, z, seg = 18) =>
    B.geo(m, new THREE.CircleGeometry(r, seg), mT(x, y, z).multiply(new THREE.Matrix4().makeRotationY(Math.PI)));

  // ---- polygon helpers --------------------------------------------------------------------------------------------------
  const signedArea = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const ccw = P => (signedArea(P) < 0 ? P.slice().reverse() : P);
  const bbox = P => ({ x0: Math.min(...P.map(p => p[0])), x1: Math.max(...P.map(p => p[0])), y0: Math.min(...P.map(p => p[1])), y1: Math.max(...P.map(p => p[1])) });
  // flat polygon mesh at height z (model); uv = model (x, y) in metres relative to 'origin'
  function polyMesh(points, z, facingUp, m, origin = [0, 0], opt = {}) {
    const contour = points.map(p => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const pos = [], uv = [], idx = [];
    points.forEach(p => { pos.push(p[0], z, -p[1]); uv.push(p[0] - origin[0], p[1] - origin[1]); });
    for (const [a, b, c] of tris) {
      const ax = points[b][0] - points[a][0], ay = points[b][1] - points[a][1];
      const bx = points[c][0] - points[a][0], by = points[c][1] - points[a][1];
      if ((ax * by - ay * bx > 0) === facingUp) idx.push(a, b, c); else idx.push(a, c, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const o = new THREE.Mesh(g, m); o.castShadow = opt.cast ?? false; o.receiveShadow = opt.receive ?? true;
    return o;
  }

  // ---- procedural textures -------------------------------------------------------------------------------------------------
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const css = (c, k = 1, a = 1) => `rgba(${c.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')},${a})`;
  // base = average colour of the boards (chosen darker than the photo colour: the app lights the floor harder than the walls),
  // tone = brightness spread between boards
  const FLOORS = {
    greige: { base: '#806e5a', tone: 0.075, joint: 'rgba(58,47,36,0.62)' },   // the real floor: grey-brown oak
    oak: { base: '#a38257', tone: 0.07, joint: 'rgba(70,46,20,0.6)' },        // warm honey oak
    light: { base: '#c4b8a2', tone: 0.05, joint: 'rgba(108,92,68,0.5)' },     // pale ash
    dark: { base: '#4d3e33', tone: 0.09, joint: 'rgba(16,11,8,0.7)' },        // smoked oak
    herringbone: { base: '#806e5a', tone: 0.085, joint: 'rgba(58,47,36,0.62)', herringbone: true },
  };
  // one board in its local frame: x across (0..bw), y along the grain (0..bl), pixels
  function paintBoard(g, R, pal, bw, bl, bump) {
    if (bump) { const v = 150 + Math.round((R() - 0.5) * 16); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, bw, bl); return; }
    const base = rgbOf(pal.base), k = 1 + (R() - 0.5) * 2 * pal.tone, s = (R() - 0.5) * 2;
    const c = [base[0] * k * (1 + 0.022 * s), base[1] * k, base[2] * k * (1 - 0.035 * s)];
    g.fillStyle = css(c); g.fillRect(0, 0, bw, bl);
    // soft lengthwise bands
    for (let i = 0; i < 3; i++) { const x = R() * bw, w = bw * (0.15 + R() * 0.3); g.fillStyle = css(c, R() < 0.5 ? 0.93 : 1.06, 0.35); g.fillRect(x, 0, w, bl); }
    // straight grain: long thin streaks
    const n = Math.round(14 + bl / 22);
    for (let i = 0; i < n; i++) {
      const x = R() * bw, len = bl * (0.25 + R() * 0.75), y = R() * bl - len * 0.2, wob = (R() - 0.5) * bw * 0.12;
      g.strokeStyle = css(c, R() < 0.68 ? 0.74 + R() * 0.14 : 1.1 + R() * 0.08, 0.1 + R() * 0.2); g.lineWidth = 0.5 + R() * 1.3;
      g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + wob, y + len * 0.33, x - wob, y + len * 0.66, x + wob * 0.5, y + len); g.stroke();
    }
    // flat-sawn "cathedral" arches on some boards
    if (R() < 0.42) {
      const xc = bw * (0.3 + R() * 0.4), ya = bl * (0.1 + R() * 0.5), dir = R() < 0.5 ? 1 : -1, m = 4 + Math.floor(R() * 4), gap = bw * (0.5 + R() * 0.5);
      for (let q = 1; q <= m; q++) {
        const apex = ya + dir * q * gap, leg = apex + dir * bl * (0.25 + 0.06 * q), dx = bw * 0.07 * q;
        g.strokeStyle = css(c, 0.74, 0.2 + R() * 0.12); g.lineWidth = 0.8 + R() * 0.9;
        g.beginPath(); g.moveTo(xc - dx, leg); g.quadraticCurveTo(xc, 2 * apex - leg, xc + dx, leg); g.stroke();
      }
    }
    if (R() < 0.07) { g.fillStyle = css(c, 0.55, 0.5); g.beginPath(); g.ellipse(bw * (0.25 + R() * 0.5), bl * (0.2 + R() * 0.6), bw * 0.05, bw * 0.08, 0, 0, 7); g.fill(); }
  }
  // seamless board layouts.  Each board: [x, y, across, along, horizontal, seed] in metres on a square tile of side S
  function plankLayout() {
    const S = 5.76, bwM = 0.18, cols = Math.round(S / bwM), R = ctx.rng(4711), boards = [];
    let prev = -9;
    for (let c = 0; c < cols; c++) {
      const cnt = R() < 0.55 ? 3 : 4, ls = [];
      for (let i = 0; i < cnt; i++) ls.push(1.2 + R() * 1.0);
      const sum = ls.reduce((a, b) => a + b, 0);
      let y = R() * S;
      for (let tries = 0; tries < 8 && Math.abs(((y - prev) % S + S) % S - S / 2) > S / 2 - 0.3; tries++) y = R() * S;   // stagger against the neighbour column
      prev = y;
      for (let i = 0; i < cnt; i++) { const len = ls[i] * S / sum; boards.push([c * bwM, y % S, bwM, len, false, 1000 + c * 16 + i]); y += len; }
    }
    return { S, boards };
  }
  function herringboneLayout() {
    const cell = 0.12, k = 5, N = 20, S = N * cell, boards = [], mod = (a, b) => ((a % b) + b) % b;
    for (let j = -k; j < N; j++) for (let i = -k; i < N; i++) {
      const m = mod(i - j, 2 * k), seed = 5000 + mod(i, N) * 64 + mod(j, N);
      if (m === 0) boards.push([i * cell, j * cell, cell, k * cell, true, seed]);
      else if (m === 2 * k - 1) boards.push([i * cell, j * cell, cell, k * cell, false, seed + 7919]);
    }
    return { S, boards };
  }
  function drawBoards(g, px, lay, pal, bump) {
    const s = px / lay.S;
    g.fillStyle = bump ? '#909090' : pal.base; g.fillRect(0, 0, px, px);
    for (const [x, y, across, along, horiz, seed] of lay.boards) {
      const w = (horiz ? along : across) * s, h = (horiz ? across : along) * s;
      for (const ox of [0, -px, px]) for (const oy of [0, -px, px]) {
        const X = x * s + ox, Y = y * s + oy;
        if (X >= px || Y >= px || X + w <= 0 || Y + h <= 0) continue;
        g.save();
        g.beginPath(); g.rect(X, Y, w, h); g.clip();
        if (horiz) g.transform(0, 1, 1, 0, X, Y); else g.translate(X, Y);
        paintBoard(g, ctx.rng(seed), pal, across * s, along * s, bump);
        g.restore();
        // joints: a dark hairline around every board (two neighbours together give the visible joint)
        g.strokeStyle = bump ? 'rgba(20,20,20,0.9)' : pal.joint; g.lineWidth = bump ? 1.1 : 1;
        g.strokeRect(X, Y, w, h);
      }
    }
  }
  let floorKind = null, floorTexNow = null;
  function floorTextures(kind) {
    const pal = FLOORS[kind] || FLOORS.greige, lay = pal.herringbone ? herringboneLayout() : plankLayout();
    const map = ctx.canvasTex(2048, 2048, g => drawBoards(g, 2048, lay, pal, false), [1 / lay.S, 1 / lay.S]);
    const bump = ctx.canvasTex(1024, 1024, g => drawBoards(g, 1024, lay, pal, true), [1 / lay.S, 1 / lay.S]);
    bump.colorSpace = THREE.NoColorSpace;
    if (pal.herringbone) map.rotation = bump.rotation = Math.PI / 4;
    return { map, bump };
  }
  // tiles: nx x ny tiles of tw x th metres on one canvas (uv in metres)
  function tileTex(px, nx, ny, tw, th, base, joint, o = {}) {
    const R = ctx.rng(o.seed ?? 99), c0 = rgbOf(base);
    return ctx.canvasTex(px, px, (g, W, Hh) => {
      const cw = W / nx, ch = Hh / ny, jw = o.jointPx ?? 2;
      g.fillStyle = joint; g.fillRect(0, 0, W, Hh);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = 1 + (R() - 0.5) * 2 * (o.tone ?? 0.02), x = i * cw + jw / 2, y = j * ch + jw / 2, w = cw - jw, h = ch - jw;
        g.fillStyle = css(c0, k); g.fillRect(x, y, w, h);
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        for (let q = 0; q < (o.clouds ?? 10); q++) {                    // soft clouds
          g.fillStyle = css(c0, k * (R() < 0.5 ? 0.96 : 1.035), 0.18);
          g.beginPath(); g.ellipse(x + R() * w, y + R() * h, w * (0.1 + R() * 0.3), h * (0.05 + R() * 0.15), R() * 3, 0, 7); g.fill();
        }
        for (let q = 0; q < (o.speckle ?? 0); q++) { g.fillStyle = css(c0, R() < 0.5 ? 0.78 : 1.14, 0.35); g.fillRect(x + R() * w, y + R() * h, 1 + R() * 1.6, 1 + R() * 1.6); }
        g.restore();
      }
    }, [1 / (nx * tw), 1 / (ny * th)]);
  }

  // ---- main floor -------------------------------------------------------------------------------------------------------
  const poly = ccw(main.polygon), mainBox = bbox(poly);
  const floorMat = named(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, bumpScale: 1.2 }), 'floor-planks');
  floorMat.polygonOffset = true; floorMat.polygonOffsetFactor = 1; floorMat.polygonOffsetUnits = 1;   // loses any z-fight with coplanar rugs, grids and feet
  function setFloor(kind) {
    if (!FLOORS[kind]) kind = DEF.floor;
    if (kind === floorKind) return;
    const t = floorTextures(kind);
    if (floorTexNow) { floorTexNow.map.dispose(); floorTexNow.bump.dispose(); }
    floorTexNow = t; floorKind = kind;
    floorMat.map = t.map; floorMat.bumpMap = t.bump; floorMat.needsUpdate = true;
  }
  setFloor(DEF.floor);
  const floors = {};
  // planks run north-south
  floors.main = polyMesh(poly, main.floor_z ?? 0, true, floorMat, [mainBox.x0, mainBox.y0]);
  floors.main.name = 'floor';
  shell.add(floors.main);

  // ---- main-room walls: geometry of the loop ------------------------------------------------------------------------------------
  const FW = 0.035;                                  // frame member width of the interior doors
  // 'outside' = the stated width/height is the clear opening and the frame ring is added around it (bath and entrance:
  // the measured 79 cm is the frame); 'inside' = the stated size is the hole in the wall and the frame sits inside it.
  const OPEN = {
    door_entrance: { fit: 'outside', casing: 0.05, brass: true },
    door_bath: { fit: 'outside', casing: 0.05 },
    door_balcony: { fit: 'inside', glazed: true },
    window_south: { fit: 'inside' },
  };
  const mainWalls = model.walls.filter(w => !w.room || w.room === main.id);
  const n = mainWalls.length;
  const wallVec = w => { const dx = w.end[0] - w.start[0], dy = w.end[1] - w.start[1], L = Math.hypot(dx, dy); return { L, dir: [dx / L, dy / L], out: [dy / L, -dx / L] }; };
  // turn at the END of wall i: +1 left (convex corner of the room), -1 right (reflex corner), 0 straight
  const turnAtEnd = i => { const a = wallVec(mainWalls[i]).dir, b = wallVec(mainWalls[(i + 1) % n]).dir, cr = a[0] * b[1] - a[1] * b[0]; return Math.abs(cr) < 1e-6 ? 0 : (cr > 0 ? 1 : -1); };
  function opSpec(o, t) {
    const st = OPEN[o.id] || (o.type === 'window' ? { fit: 'inside' } : { fit: 'outside', casing: 0.05 });
    const outside = st.fit === 'outside', isWin = o.type === 'window', fw = outside ? FW : (isWin ? 0.045 : 0.05);
    const hw = o.width / 2, y0 = o.sill || 0;
    const s = { o, st, outside, isWin, fw, t, u0: o.offset - hw - (outside ? fw : 0), u1: o.offset + hw + (outside ? fw : 0), y0, y1: y0 + o.height + (outside ? fw : 0) };
    s.cu0 = s.u0 + fw; s.cu1 = s.u1 - fw; s.cy1 = s.y1 - fw;
    return s;
  }
  const info = mainWalls.map((w, i) => {
    const v = wallVec(w), t = w.thickness ?? 0.12, turnEnd = turnAtEnd(i), turnStart = turnAtEnd((i + n - 1) % n);
    // slab extent along the wall: convex corner -> the incoming wall runs on by t; reflex corner -> the outgoing wall starts t late
    return {
      w, ...v, t, wh: w.height ?? H, turnEnd, turnStart, uStart: turnStart < 0 ? t : 0, uEnd: v.L + (turnEnd > 0 ? t : 0), lined: [],
      ops: (model.openings || []).filter(o => o.wall === w.id).map(o => opSpec(o, t)).sort((a, b) => a.u0 - b.u0),
    };
  });
  info.forEach(I => wallMat(I.w.id));

  const walls = [];                                  // returned list
  const doors = [];
  const base = Batch(shell);                         // plinth under the walls, balcony slab: belongs to no wall
  const PLINTH = 0.14;
  function wallGroup(id, start, dir) {
    const g = group('wall:' + id);
    g.position.copy(to3(start[0], start[1], 0)); g.rotation.y = Math.atan2(dir[1], dir[0]); g.updateMatrix();
    shell.add(g); return g;
  }

  // ---- bathroom sides: which parts are the back of a main-room wall (finish only) and which need their own slab -------------
  const sideName = out => (Math.abs(out[0]) > Math.abs(out[1]) ? (out[0] > 0 ? 'east' : 'west') : (out[1] > 0 ? 'north' : 'south'));
  const bathSides = [];
  if (bathRoom) {
    const P = ccw(bathRoom.polygon);
    P.forEach((p, k) => {
      const q = P[(k + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), dir = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], out = [dir[1], -dir[0]];
      const side = { id: 'bath_' + sideName(out), p, q, L, dir, out, covered: [], holes: [] };
      for (const I of info) {
        if (dir[0] * I.dir[0] + dir[1] * I.dir[1] > -0.999) continue;                       // must run the opposite way
        const bx = I.w.start[0] + I.out[0] * I.t, by = I.w.start[1] + I.out[1] * I.t;       // a point of the wall's back face
        if (Math.abs((p[0] - bx) * I.out[0] + (p[1] - by) * I.out[1]) > 0.03) continue;
        const up = (p[0] - I.w.start[0]) * I.dir[0] + (p[1] - I.w.start[1]) * I.dir[1], uq = up - L;
        const a = Math.max(uq, I.uStart), b = Math.min(up, I.uEnd);
        if (b - a < 0.01) continue;
        I.lined.push([a, b]); side.covered.push([up - b, up - a, I]);
        for (const op of I.ops) if (up - op.u0 > 0 && up - op.u1 < L) side.holes.push({ s0: up - op.u1, s1: up - op.u0, y0: op.y0, y1: op.y1, casing: op.st.casing ?? 0 });
      }
      side.covered.sort((a, b) => a[0] - b[0]); side.holes.sort((a, b) => a.s0 - b.s0);
      bathSides.push(side);
    });
  }

  // ---- small wall details (room side of a wall is -z) ----------------------------------------------------------------------------
  function socket(B, u, y) {
    B.box(M.white, u - 0.0405, u + 0.0405, y - 0.0405, y + 0.0405, -0.008, 0);
    discIn(B, M.plastShade, 0.02, u, y, -0.0084);
  }
  function lightSwitch(B, u, y, count = 1) {              // rockers stacked vertically
    const pitch = 0.071, h = 0.081 + (count - 1) * pitch;
    B.box(M.white, u - 0.0405, u + 0.0405, y - h / 2, y + h / 2, -0.008, 0);
    for (let k = 0; k < count; k++) { const yc = y + ((count - 1) / 2 - k) * pitch; B.box(M.plastShade, u - 0.0285, u + 0.0285, yc - 0.0285, yc + 0.0285, -0.0125, -0.008); }
  }
  function intercom(B, u, y) {                            // cream handset unit; the handset hangs on the side of lower u
    B.box(M.cream, u - 0.045, u + 0.045, y - 0.105, y + 0.105, -0.026, 0);
    B.box(M.cream, u - 0.042, u + 0.004, y - 0.1, y + 0.1, -0.046, -0.026);
    B.box(M.cream, u - 0.042, u + 0.004, y + 0.055, y + 0.1, -0.058, -0.046);
    B.box(M.cream, u - 0.042, u + 0.004, y - 0.1, y - 0.055, -0.058, -0.046);
    B.box(M.plastShade, u + 0.012, u + 0.036, y + 0.03, y + 0.054, -0.029, -0.026);
    for (let k = 0; k < 6; k++) B.box(M.plastShade, u + 0.01, u + 0.038, y - 0.05 + k * 0.012, y - 0.045 + k * 0.012, -0.0275, -0.026);
    const cord = ctx.tube([[u - 0.02, y - 0.1, -0.04], [u - 0.026, y - 0.2, -0.034], [u - 0.004, y - 0.262, -0.03], [u + 0.02, y - 0.2, -0.024], [u + 0.018, y - 0.104, -0.014]], 0.0038, M.cream, 18, 5);
    B.geo(M.cream, cord.geometry);
  }
  const DETAILS = {       // guesses from the photos, wall-local: u = distance from the wall start, y = height of the centre
    wall_hall_west: B => { intercom(B, 0.815, 1.44); lightSwitch(B, 0.945, 1.07, 2); },  // hall side, just north of the bathroom door
    wall_north_east: B => { socket(B, 1.99, 0.3); lightSwitch(B, 2.165, 1.07, 1); },     // by the nightstand, switch at the hall corner
    wall_south: B => { socket(B, 2.975, 0.3); socket(B, 3.056, 0.3); },                  // double socket by the floor lamp
  };

  // ---- one opening: frame, casing, leaf / glazing ----------------------------------------------------------------------------
  function leverHandle(PB, pb, eSign, ns, a, y, T, hm, plate) {
    for (const face of [0, 1]) {
      const d = face === 0 ? 0 : T, away = face === 0 ? -1 : 1;                 // away from the leaf
      if (plate) pb(hm, a - 0.02, a + 0.02, y - plate + 0.045, y + 0.045, face === 0 ? -0.005 : T, face === 0 ? 0 : T + 0.005);
      else cylZ(PB, hm, 0.026, 0.01, eSign * a, y, ns * (d + away * 0.005));
      pb(hm, a - 0.01, a + 0.01, y - 0.009, y + 0.009, face === 0 ? -0.045 : T + 0.005, face === 0 ? -0.005 : T + 0.045);          // stem
      pb(hm, a - 0.115, a + 0.01, y - 0.009, y + 0.009, face === 0 ? -0.045 : T + 0.027, face === 0 ? -0.027 : T + 0.045);         // lever towards the hinge
    }
  }
  function doorPivot(wg, op, zAxis) {
    const sw = op.o.swing || { hinge: 'end', normal_sign: 1 };   // from the model; the entrance's hinge side is a guess
    const ns = sw.normal_sign >= 0 ? 1 : -1;                     // +1: into the room (-z of the wall frame)
    const eSign = sw.hinge === 'start' ? 1 : -1;                 // direction from the hinge across the leaf (wall-local x)
    const gap = 0.003, L = op.cu1 - op.cu0 - 2 * gap;
    const pivot = group('door:' + op.o.id);
    pivot.position.set(eSign > 0 ? op.cu0 + gap : op.cu1 - gap, 0, zAxis(ns));
    wg.add(pivot);
    const PB = Batch(pivot);
    // pb: box in the leaf frame: a along the leaf from the hinge (0..L), y up, d = depth from the swing-side face
    const pb = (m, a0, a1, y0, y1, d0, d1) => { const xa = eSign * a0, xb = eSign * a1, za = ns * d0, zb = ns * d1; PB.box(m, Math.min(xa, xb), Math.max(xa, xb), y0, y1, Math.min(za, zb), Math.max(za, zb)); };
    doors.push({ id: op.o.id, pivot, swingDir: eSign * ns });
    return { pivot, PB, pb, ns, eSign, L };
  }
  function buildOpening(wg, B, op) {
    const { o, st, t } = op, fm = M.white;
    if (op.outside) {
      // ---- interior door: jambs + head through the wall, casing on both faces, flat leaf in the middle of the wall
      const lip = 0.014, cw = st.casing ?? 0.05;
      B.box(fm, op.u0, op.cu0, 0, op.y1, -lip, t + lip);
      B.box(fm, op.cu1, op.u1, 0, op.y1, -lip, t + lip);
      B.box(fm, op.cu0, op.cu1, op.cy1, op.y1, -lip, t + lip);
      for (const [z0, z1] of [[-lip, 0], [t, t + lip]]) {
        B.box(fm, op.u0 - cw, op.u0, 0, op.y1 + cw, z0, z1);
        B.box(fm, op.u1, op.u1 + cw, 0, op.y1 + cw, z0, z1);
        B.box(fm, op.u0, op.u1, op.y1, op.y1 + cw, z0, z1);
      }
      B.box(M.metal, op.cu0, op.cu1, 0, 0.006, 0, t);                               // threshold over the whole wall depth
      const T = 0.04, D = doorPivot(wg, op, ns => t / 2 - ns * T / 2), { PB, pb, L, ns, eSign } = D;
      const yb = 0.009, yt = op.cy1 - 0.004;
      pb(M.white, 0, L, yb, yt, 0, T);
      pb(M.white, 0.09, L - 0.09, yb + 0.12, yt - 0.12, -0.003, 0);                 // very shallow panels so the flat leaf is readable
      pb(M.white, 0.09, L - 0.09, yb + 0.12, yt - 0.12, T, T + 0.003);
      if (o.entrance) cylZ(PB, M.metal, 0.008, 0.012, eSign * L / 2, 1.5, ns * (T + 0.004));   // peephole (outer side)
      leverHandle(PB, pb, eSign, ns, L - 0.055, 1.03, T, st.brass ? M.brass : M.metal, st.brass ? 0.23 : 0);
      PB.flush();
      return;
    }
    // ---- window / glazed door in the outer part of the wall (a plastered reveal stays on the room side)
    const z1 = t - 0.005, z0 = Math.max(0.02, z1 - 0.065), fw = op.fw;
    if (op.isWin) {
      // inner sill board, a little proud of the wall on both faces
      B.box(fm, op.u0 - 0.015, op.u1 + 0.015, op.y0, op.y0 + 0.025, -0.03, t + 0.03);
      const fy0 = op.y0 + 0.025;
      B.box(fm, op.u0, op.cu0, fy0, op.y1, z0, z1);
      B.box(fm, op.cu1, op.u1, fy0, op.y1, z0, z1);
      B.box(fm, op.cu0, op.cu1, fy0, fy0 + fw, z0, z1);
      B.box(fm, op.cu0, op.cu1, op.cy1, op.y1, z0, z1);
      // fixed sash and one tall pane
      const sw = 0.032, s0 = z0 + 0.012, s1 = z1 - 0.012, a = op.cu0, b = op.cu1, c = fy0 + fw, d = op.cy1;
      B.box(fm, a, a + sw, c, d, s0, s1); B.box(fm, b - sw, b, c, d, s0, s1);
      B.box(fm, a + sw, b - sw, c, c + sw, s0, s1); B.box(fm, a + sw, b - sw, d - sw, d, s0, s1);
      const zg = (s0 + s1) / 2;
      B.quad(M.glass, [a + sw, c + sw, zg], [b - sw, c + sw, zg], [b - sw, d - sw, zg], [a + sw, d - sw, zg]);
      return;
    }
    // glazed balcony door: threshold board, frame, leaf on a pivot
    const th = 0.02;
    B.box(fm, op.u0, op.u1, op.y0, op.y0 + th, 0, t + 0.03);
    B.box(fm, op.u0, op.cu0, op.y0 + th, op.y1, z0, z1);
    B.box(fm, op.cu1, op.u1, op.y0 + th, op.y1, z0, z1);
    B.box(fm, op.cu0, op.cu1, op.cy1, op.y1, z0, z1);
    B.box(M.metal, op.cu0, op.cu1, op.y0 + th, op.y0 + th + 0.012, z0 + 0.015, z1);   // weather bar
    const T = z1 - z0 - 0.014, D = doorPivot(wg, op, ns => (ns > 0 ? z0 + 0.007 : z1 - 0.007)), { PB, pb, L } = D;
    const yb = op.y0 + th + 0.016, yt = op.cy1 - 0.004, stile = 0.075, top = 0.075, bot = 0.11;
    pb(M.white, 0, stile, yb, yt, 0, T); pb(M.white, L - stile, L, yb, yt, 0, T);
    pb(M.white, stile, L - stile, yt - top, yt, 0, T); pb(M.white, stile, L - stile, yb, yb + bot, 0, T);
    // glazing beads and the pane
    const g0 = yb + bot, g1 = yt - top, bd = 0.014;
    pb(M.white, stile, L - stile, g0, g0 + bd, 0.006, T - 0.006); pb(M.white, stile, L - stile, g1 - bd, g1, 0.006, T - 0.006);
    pb(M.white, stile, stile + bd, g0 + bd, g1 - bd, 0.006, T - 0.006); pb(M.white, L - stile - bd, L - stile, g0 + bd, g1 - bd, 0.006, T - 0.006);
    const xa = D.eSign * (stile + bd), xb = D.eSign * (L - stile - bd), zg = D.ns * T / 2;
    PB.quad(M.glass, [Math.min(xa, xb), g0 + bd, zg], [Math.max(xa, xb), g0 + bd, zg], [Math.max(xa, xb), g1 - bd, zg], [Math.min(xa, xb), g1 - bd, zg]);
    leverHandle(PB, pb, D.eSign, D.ns, L - 0.04, op.y0 + 1.05, T, M.metal, 0.15);
    PB.flush();
  }

  // ---- main-room walls -------------------------------------------------------------------------------------------------------
  const SK = 0.012, SKH = 0.08;                      // skirting board
  info.forEach((I, i) => {
    const { w, L, t, wh, uStart, uEnd, turnStart, turnEnd, ops } = I;
    const wg = wallGroup(w.id, w.start, I.dir), B = Batch(wg);
    const inner = wallMats[w.id];
    // the end face at a reflex corner lies in the plane of the next wall, the start face never shows in the room
    const endFace = turnEnd < 0 ? wallMats[mainWalls[(i + 1) % n].id] : M.raw;
    // slab piece [a, b] x [y0, y1]; px / nx = materials of its +x / -x faces; split where the back carries a bathroom finish
    const slab = (a, b, y0, y1, px, nx) => {
      if (b - a < 1e-5 || y1 - y0 < 1e-5) return;
      const cuts = [a, b];
      for (const r of I.lined) for (const c of r) if (c > a + 1e-4 && c < b - 1e-4) cuts.push(c);
      cuts.sort((p, q) => p - q);
      for (let k = 0; k < cuts.length - 1; k++) {
        const mid = (cuts[k] + cuts[k + 1]) / 2, lined = I.lined.some(r => mid > r[0] && mid < r[1]);
        B.box([k === cuts.length - 2 ? px : null, k === 0 ? nx : null, M.raw, y0 > 0 ? M.raw : null, lined ? null : M.raw, inner], cuts[k], cuts[k + 1], y0, y1, 0, t);
      }
    };
    let cur = uStart;
    for (const op of ops) {
      slab(cur, op.u0, 0, wh, M.raw, M.raw);
      slab(op.u0, op.u1, op.y1, wh, null, null);                    // header
      if (op.y0 > 0) slab(op.u0, op.u1, 0, op.y0, null, null);      // below the sill / threshold
      cur = op.u1;
    }
    slab(cur, uEnd, 0, wh, endFace, M.raw);
    base.box(M.concrete, uStart, uEnd, -PLINTH, 0, 0, t, wg.matrix);
    for (const op of ops) buildOpening(wg, B, op);

    // skirting board on the inner face, not across doors
    const gaps = ops.filter(op => op.y0 < SKH).map(op => [op.u0 - (op.st.casing ?? 0), op.u1 + (op.st.casing ?? 0)]);
    const sEnd = L + (turnEnd < 0 ? SK : 0);
    let s = turnStart > 0 ? SK : 0;
    for (const g of gaps) { if (g[0] > s) B.box(M.white, s, Math.min(g[0], sEnd), 0, SKH, -SK, 0); s = Math.max(s, g[1]); }
    if (s < sEnd) B.box(M.white, s, sEnd, 0, SKH, -SK, 0);

    if (DETAILS[w.id]) DETAILS[w.id](B);
    I.group = wg; I.batch = B;
    walls.push({ id: w.id, room: main.id, a: w.start.slice(), b: w.end.slice(), inward: [-I.out[0], -I.out[1]], group: wg });
  });

  // ---- wall stubs (model.wall_stubs): short pieces of wall standing out at a wall's end, e.g. the frame at the hall opening
  //. Drawn in the group of the wall named in 'wall', with its paint and skirting, flush with it;
  //      'faces' names the visible sides by compass (south, north, east, west); the sides against other walls are left out.
  //      The room polygon carries the matching notch, so the checks treat the stub as wall.
  for (const S of model.wall_stubs || []) {
    const I = info.find(J => J.w.id === S.wall); if (!I) continue;
    const s0 = I.w.start, loc = p => [(p[0] - s0[0]) * I.dir[0] + (p[1] - s0[1]) * I.dir[1], (p[0] - s0[0]) * I.out[0] + (p[1] - s0[1]) * I.out[1]];
    const [x0, y0, x1, y1] = S.rect, cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(loc);
    const u0 = Math.min(...cs.map(c => c[0])), u1 = Math.max(...cs.map(c => c[0])), z0 = Math.min(...cs.map(c => c[1])), z1 = Math.max(...cs.map(c => c[1]));
    const compass = v => sideName(v), F = new Set(S.faces || ['south', 'north', 'east', 'west']);
    const nrm = { px: I.dir, nx: [-I.dir[0], -I.dir[1]], pz: I.out, nz: [-I.out[0], -I.out[1]] }, vis = k => F.has(compass(nrm[k]));
    const paint = wallMats[I.w.id], h = S.height ?? I.wh, B = I.batch;
    B.box([vis('px') ? paint : null, vis('nx') ? paint : null, null, null, vis('pz') ? paint : null, vis('nz') ? paint : null], u0, u1, 0, h, z0, z1);
    if (vis('px')) B.box(M.white, u1, u1 + SK, 0, SKH, z0 - SK, z1 + SK);
    if (vis('nx')) B.box(M.white, u0 - SK, u0, 0, SKH, z0 - SK, z1 + SK);
    if (vis('pz')) B.box(M.white, u0 - SK, u1 + SK, 0, SKH, z1, z1 + SK);
    if (vis('nz')) B.box(M.white, u0 - SK, u1 + SK, 0, SKH, z0 - SK, z0);
  }

  // ---- landing behind the entrance door: a small dark floor, so the open door does not show a void -------------------------------
  for (const I of info) for (const op of I.ops) {
    if (!op.o.entrance) continue;
    I.batch.box([M.concrete, M.concrete, M.landing, null, M.concrete, null], op.u0 - 0.3, op.u1 + 0.3, -PLINTH, 0, I.t, I.t + 1.15);
  }

  // ---- curtains on the south wall: grey blackout curtain bunched west of the window, a slim pale one at the
  //      east end, an optional full-width sheer, and the rail at the ceiling ----------------------------------------------------
  let curtainGroup = null, sheerMesh = null;
  const fabBump = ctx.fabric(0x8d8f96, { weave: 'linen' }).bumpMap;
  const clothMat = (color, name) => named(new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, bumpMap: fabBump, bumpScale: 0.5 }), name);
  M.curtain = clothMat(DEF.curtain, 'curtain');
  M.curtainPale = clothMat(DEF.pale, 'curtain-pale');
  M.sheer = named(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false }), 'sheer');
  // pleated cloth along local x from a to b, hanging from yTop to yBot, d0..d1 = distance of the folds from the wall face
  function drape(a, b, d0, d1, folds, yBot, yTop, seed, m, name, lim) {
    const nx = Math.max(8, Math.round(folds * 10)), ny = 5, pos = [], uv = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const f = i / nx, v = j / ny;
      const ph = 2 * Math.PI * folds * f + 0.7 * Math.sin(5.3 * f + seed) + 0.25 * Math.sin(9 * v + seed + 3 * f);
      const x = a + (b - a) * f, far = lim ? Math.min(d1, lim(x)) : d1;
      const depth = d0 + (far - d0) * 0.5 * (1 - Math.cos(ph)) * (0.72 + 0.28 * (1 - v));     // gathered tighter at the top
      pos.push(x, yBot + (yTop - yBot) * v, -depth);
      uv.push(f * (b - a) * 3, v * (yTop - yBot));
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = j * (nx + 1) + i, q = p + 1, r = p + nx + 1; idx.push(p, q, r, q, r + 1, r); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = !m.transparent; o.receiveShadow = !m.transparent;
    if (m.transparent) o.renderOrder = 3;
    return o;
  }
  {
    const I = info.find(q => q.w.id === 'wall_south');
    if (I) {
      const x0 = I.w.start[0], u = x => x - x0, top = H - 0.03;
      curtainGroup = group('curtains');
      // it hangs BEHIND the TV on the step, so the folds stay within 7 cm of the wall from x = 3.54 on
      const slim = x => 0.07 + 0.06 * Math.max(0, Math.min(1, (u(3.54) - x) / 0.06));
      curtainGroup.add(drape(u(3.45), u(3.85), 0.022, 0.13, 6.5, 0.012, top, 1, M.curtain, 'curtain-grey', slim));
      curtainGroup.add(drape(u(5.815), Math.min(I.L - 0.005, u(5.935)), 0.035, 0.12, 2.5, 0.012, top, 4, M.curtainPale, 'curtain-pale'));
      sheerMesh = drape(u(3.86), u(5.81), 0.03, 0.062, 17, 0.02, top, 9, M.sheer, 'sheer');
      sheerMesh.visible = false;
      I.group.add(curtainGroup, sheerMesh);
      I.batch.box(M.white, u(3.4), I.L, H - 0.03, H, -0.125, -0.07);                 // ceiling rail
    }
  }
  info.forEach(I => I.batch.flush());

  // ---- bathroom (not scanned): tiled floor, walls with a tile dado, own slabs where no main-room wall stands ------------------------
  const TH = 1.2, TW = 0.008;                         // tile dado height and thickness
  if (bathRoom) {
    const P = ccw(bathRoom.polygon), bb = bbox(P), bz = bathRoom.floor_z ?? 0;
    // dark stone tiles 60 x 60, the same in the shower; drafts never change them
    const floorTile = named(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0,
      map: tileTex(512, 2, 2, 0.6, 0.6, '#4a4b4e', '#2c2d2f', { seed: 21, tone: 0.035, clouds: 8, speckle: 400 }) }), 'bath-floor-tiles');
    const skirtM = named(new THREE.MeshStandardMaterial({ color: 0x3c3d40, roughness: 0.5, metalness: 0 }), 'bath-skirting');
    // wall tiles by side, from the model room's 'wall_tiles': 'full' (to the ceiling), a height, 'skirting' (painted wall with a
    // dark stone skirting) or a list of [from, to, one of those] in model coordinates along the side; default: tiles to TH
    const tileSpec = bathRoom.wall_tiles || {};
    const tileRuns = S => {
      const v = tileSpec[S.id.slice(5)] ?? TH, ax = Math.abs(S.dir[0]) > 0.5 ? 0 : 1, toU = c => (c - S.p[ax]) * S.dir[ax];
      if (!Array.isArray(v)) return [[0, S.L, v]];
      return v.map(([c0, c1, hv]) => [Math.min(toU(c0), toU(c1)), Math.max(toU(c0), toU(c1)), hv]);
    };
    const wallTile = named(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0,
      map: tileTex(512, 2, 4, 0.6, 0.3, '#eceeec', '#c3c6c4', { seed: 22, tone: 0.008, clouds: 0 }) }), 'bath-wall-tiles');
    floors.bath = polyMesh(P, bz, true, floorTile, [bb.x0, bb.y0]); floors.bath.name = 'floor-bath';
    shell.add(floors.bath);
    bathSides.forEach((S, k) => {
      const next = bathSides[(k + 1) % bathSides.length], t = 0.12, L = S.L, inner = wallMat(S.id);
      const sideM = new THREE.Matrix4().makeRotationY(Math.atan2(S.dir[1], S.dir[0])).setPosition(to3(S.p[0], S.p[1], 0));
      // segments along the side: the back of a main-room wall (finish only, it lives in THAT wall's group) or an own slab
      const segs = []; let c = 0;
      for (const r of S.covered) { if (r[0] > c + 0.005) segs.push([c, r[0], null]); segs.push(r); c = Math.max(c, r[1]); }
      if (c < L - 0.005) segs.push([c, L, null]);
      const nextOwn = !(next.covered.length && next.covered[0][0] < 0.01);
      let own = null, ownB = null;
      for (const [a, b, I] of segs) {
        let B;
        if (I) {
          const g = group('bath-finish:' + S.id);
          new THREE.Matrix4().copy(I.group.matrix).invert().multiply(sideM).decompose(g.position, g.quaternion, g.scale);
          I.group.add(g); B = Batch(g);
          // paint on the back of the main-room wall, around the door holes
          const inQuad = (u0, u1, y0, y1) => { if (u1 - u0 > 1e-5 && y1 - y0 > 1e-5) B.quad(inner, [u1, y0, 0], [u0, y0, 0], [u0, y1, 0], [u1, y1, 0]); };
          let cu = a;
          for (const h of S.holes) {
            if (h.s1 <= a || h.s0 >= b) continue;
            inQuad(cu, h.s0, 0, H); inQuad(h.s0, h.s1, h.y1, H); if (h.y0 > 0) inQuad(h.s0, h.s1, 0, h.y0);
            cu = h.s1;
          }
          inQuad(cu, b, 0, H);
        } else {
          if (!own) { own = wallGroup(S.id, S.p, S.dir); ownB = Batch(own); }
          B = ownB;
          const e = b > L - 1e-6 && nextOwn ? L + t : b;                 // run on over the corner when the next side has its own slab too
          B.box([M.raw, M.raw, M.raw, null, M.raw, inner], a, e, 0, H, 0, t);
          base.box(M.concrete, a, e, -PLINTH, 0, 0, t, sideM);
        }
        // wall tiles or a skirting, cut at the doors
        for (const [r0, r1, hv] of tileRuns(S)) {
          const lo = Math.max(a, r0, TW), hi = Math.min(b, r1); if (hi - lo < 0.01) continue;
          const sk = hv === 'skirting', th = sk ? 0.06 : (hv === 'full' ? H : +hv), tw = sk ? 0.01 : TW;
          const run = (u0, u1) => { if (u1 - u0 > 0.01) B.box(sk ? skirtM : [M.white, M.white, M.white, null, null, wallTile], u0, u1, 0, th, -tw, 0); };
          let cu = lo;
          for (const h of S.holes) { if (h.s1 <= lo || h.s0 >= hi) continue; run(cu, h.s0 - h.casing); cu = Math.max(cu, h.s1 + h.casing); }
          run(cu, hi);
        }
        if (I) B.flush();
      }
      if (own) { ownB.flush(); walls.push({ id: S.id, room: bathRoom.id, a: S.p.slice(), b: S.q.slice(), inward: [-S.out[0], -S.out[1]], group: own }); }
    });
  }

  // ---- balcony (not scanned): stone-tile slab, railing with metal posts, handrail and glass --------------------------------
  if (balRoom) {
    const P = ccw(balRoom.polygon), bb = bbox(P), fz = balRoom.floor_z ?? 0.15, rail = balRoom.railing || {};
    const rh = rail.height ?? 1.05, sides = rail.sides || ['south', 'east', 'west'], E = 0.06, RO = 0.03;   // slab margin, railing line outside the polygon
    const stoneTile = named(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0,
      map: tileTex(512, 2, 2, 0.4, 0.4, '#8f908c', '#55565a', { seed: 31, tone: 0.045, clouds: 8, speckle: 900, jointPx: 3 }) }), 'balcony-stone-tiles');
    floors.balcony = polyMesh(P, fz, true, stoneTile, [bb.x0, bb.y0], { cast: true }); floors.balcony.name = 'floor-balcony';
    shell.add(floors.balcony);
    // slab 12 cm, in three.js world coordinates: x = model x, z = -model y
    const has = s => sides.includes(s);
    const sx0 = bb.x0 - (has('west') ? E : 0), sx1 = bb.x1 + (has('east') ? E : 0), sy0 = bb.y0 - (has('south') ? E : 0), sy1 = bb.y1 + (has('north') ? E : 0);
    base.box(M.concrete, sx0, sx1, fz - 0.12, fz - 0.004, -sy1, -sy0);
    const hedge = named(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, map: ctx.canvasTex(256, 256, (g, W, Hh) => {
      const R = ctx.rng(77); g.fillStyle = '#36452f'; g.fillRect(0, 0, W, Hh);
      for (let i = 0; i < 2600; i++) { const v = R(); g.fillStyle = `rgba(${44 + v * 50 | 0},${62 + v * 56 | 0},${40 + v * 36 | 0},0.8)`; g.beginPath(); g.ellipse(R() * W, R() * Hh, 2 + R() * 3, 1 + R() * 2, R() * 3.2, 0, 7); g.fill(); }
    }, [2.2, 2.2]) }), 'privacy-hedge');
    const rm = M.darkMetal, y0 = fz, yTop = fz + rh;
    P.forEach((p, k) => {
      const q = P[(k + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), dir = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], out = [dir[1], -dir[0]], name = sideName(out);
      if (!has(name)) return;
      const prevName = sideName([-dir[0], -dir[1]]), nextName = sideName(dir);                 // the sides before / after this one
      const prevOn = has(prevName), nextOn = has(nextName), prio = s => (s === 'south' || s === 'north' ? 1 : 0);
      const sg = wallGroup('balcony_' + name, p, dir), B = Batch(sg);
      // a corner post (and the handrail over it) belongs to exactly one of the two sides: the south / north one
      const ownsStart = prevOn && prio(name) > prio(prevName), ownsEnd = nextOn && prio(name) >= prio(nextName);
      const a = prevOn ? -RO : 0.03, b = nextOn ? L + RO : L - 0.03;                             // first and last post centres
      const bays = Math.max(1, Math.ceil((b - a) / 1.42 - 1e-6)), step = (b - a) / bays, posts = [];
      for (let i = 0; i <= bays; i++) {
        const u = a + i * step; posts.push(u);
        if ((i === 0 && prevOn && !ownsStart) || (i === bays && nextOn && !ownsEnd)) continue;  // the neighbour's corner post
        B.box(rm, u - 0.02, u + 0.02, y0 - 0.1, yTop - 0.03, RO - 0.02, RO + 0.02);
      }
      const h0 = prevOn ? (ownsStart ? -RO - 0.025 : -RO + 0.025) : 0, h1 = nextOn ? (ownsEnd ? L + RO + 0.025 : L + RO - 0.025) : L;
      B.box(rm, h0, h1, yTop - 0.03, yTop, RO - 0.025, RO + 0.025);                             // handrail
      // the bay in front of the window carries the hedge-like privacy screen of (south side only)
      let hedgeBay = -1;
      if (name === 'south' && rail.privacy_screen) {     // drawn only when the model asks for it
        const win = (model.openings || []).find(o => o.type === 'window'), wI = win && info.find(q => q.w.id === win.wall);
        if (wI) { const wx = wI.w.start[0] + wI.dir[0] * win.offset, wy = wI.w.start[1] + wI.dir[1] * win.offset, uw = (wx - p[0]) * dir[0] + (wy - p[1]) * dir[1]; hedgeBay = posts.findIndex((u, i) => i < bays && uw >= u && uw < posts[i + 1]); }
      }
      for (let i = 0; i < bays; i++) {
        const u0 = posts[i] + 0.02, u1 = posts[i + 1] - 0.02;
        B.box(rm, u0, u1, y0 + 0.07, y0 + 0.09, RO - 0.012, RO + 0.012);                      // bottom rail
        const g0 = u0 + 0.02, g1 = u1 - 0.02, gy0 = y0 + 0.09, gy1 = yTop - 0.07;
        B.quad(M.railGlass, [g0, gy0, RO], [g1, gy0, RO], [g1, gy1, RO], [g0, gy1, RO]);
        for (const yc of [gy0 + 0.14, gy1 - 0.14]) { B.box(rm, u0, u0 + 0.045, yc - 0.02, yc + 0.02, RO - 0.012, RO + 0.012); B.box(rm, u1 - 0.045, u1, yc - 0.02, yc + 0.02, RO - 0.012, RO + 0.012); }   // glass clamps
        if (i === hedgeBay) B.box(hedge, u0 + 0.005, u1 - 0.005, y0 + 0.02, yTop + 0.1, RO - 0.07, RO - 0.022);
      }
      B.flush();
      walls.push({ id: 'balcony_' + name, room: balRoom.id, a: p.slice(), b: q.slice(), inward: [-out[0], -out[1]], group: sg });
    });
  }
  base.flush().forEach(o => { o.name = 'base:' + o.name; });

  // ---- ceilings with downlights ------------------------------------------------------------------------------------------------
  const ceiling = group('ceiling');
  const ceilMain = polyMesh(poly, H, false, M.ceiling, [0, 0], { cast: true, receive: true }); ceilMain.name = 'ceiling-plane';
  ceiling.add(ceilMain);
  if (bathRoom) { const cb = polyMesh(ccw(bathRoom.polygon), bathRoom.ceiling_height ?? H, false, M.ceiling, [0, 0], { cast: true, receive: true }); cb.name = 'ceiling-plane-bath'; ceiling.add(cb); }
  const lights = [];
  {
    // the real pattern: rows about 0.45 m off the walls, none in the middle of the room
    const X0 = mainBox.x0, X1 = mainBox.x1, Y0 = mainBox.y0, W = X1 - X0;
    const yN = Math.min(...poly.filter(p => p[1] > Y0 + 0.01).map(p => p[1]));              // north wall of the main room (5.04)
    const hall = poly.filter(p => p[1] > yN + 0.01), hx = hall.length ? (Math.min(...hall.map(p => p[0])) + Math.max(...hall.map(p => p[0]))) / 2 : (X0 + X1) / 2;
    const hy1 = hall.length ? Math.max(...hall.map(p => p[1])) : yN;
    const spots = [
      [X0 + 0.98, Y0 + 0.6, 1], [X0 + 0.98, Y0 + 1.85, 1],                                 // west row, in front of the wardrobe
      [X0 + 0.26 * W, yN - 0.62, 0.8], [X0 + 0.118 * W, yN - 0.62, 0.8],                     // over the kitchen worktop
      [X0 + 0.35 * W, Y0 + 0.45, 1], [X0 + 0.6 * W, Y0 + 0.45, 1], [X0 + 0.86 * W, Y0 + 0.45, 1],   // south row
      [X0 + 0.7 * W, yN - 0.45, 1], [X0 + 0.915 * W, yN - 0.45, 1],                         // north-east wall, over the bed head
      [hx, yN + (hy1 - yN) * 0.27, 0.8], [hx, yN + (hy1 - yN) * 0.75, 0.8],               // hall
    ];
    if (bathRoom) { const b = bbox(bathRoom.polygon); spots.push([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0.8]); }
    const discM = named(mat(0xffffff, { rough: 0.4, emissive: 0xffe9c4, emissiveIntensity: 2.2 }), 'downlight-disc');
    const ringM = named(mat(0xdadcde, { rough: 0.35, metal: 0.5 }), 'downlight-ring');
    const CB = Batch(ceiling), down = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    for (const [x, y, k] of spots) {
      const p = to3(x, y, H);
      CB.geo(discM, new THREE.CircleGeometry(0.038, 24), mT(p.x, H - 0.004, p.z).multiply(down));
      CB.geo(ringM, new THREE.RingGeometry(0.039, 0.055, 24), mT(p.x, H - 0.003, p.z).multiply(down));
      lights.push({ position: to3(x, y, H - 0.03), intensity: k, color: 0xffe9c4 });
    }
    CB.flush().forEach(o => { o.castShadow = false; });
  }
  shell.add(ceiling);

  // ---- style -------------------------------------------------------------------------------------------------------------------
  function setStyle(style) {
    const s = style || {}, ws = s.walls || {};
    for (const id in wallMats) wallMats[id].color.set(ws[id] ?? ws.all ?? DEF.wall);
    M.ceiling.color.set(s.ceiling ?? DEF.ceiling);
    setFloor(s.floor ?? DEF.floor);
    if (curtainGroup) {
      curtainGroup.visible = s.curtains !== 'none';
      const c = s.curtains && s.curtains !== 'none' ? s.curtains : null;
      M.curtain.color.set(c ?? DEF.curtain);
      if (c) M.curtainPale.color.set(c).lerp(new THREE.Color(0xffffff), 0.45); else M.curtainPale.color.set(DEF.pale);
    }
    if (sheerMesh) sheerMesh.visible = !!s.sheers;
  }

  // ---- doors animation ---------------------------------------------------------------------------------------------------------
  function setDoorsOpen(t) {
    const k = Math.max(0, Math.min(1, t));
    for (const d of doors) d.pivot.rotation.y = d.swingDir * (Math.PI / 2) * k;
  }
  setDoorsOpen(0);

  return { group: shell, ceiling, doors, lights, setDoorsOpen, walls, setStyle, floors };
}
