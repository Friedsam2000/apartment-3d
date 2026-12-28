# Apartment viewer (three.js 0.187, offline, single HTML)

Sources: `src/app.js` (the app), `src/arch.js` (room shell), `src/common.js` (helpers + material library), `src/parts/*.js` (one
builder per piece of furniture / decoration), `src/preview.js` (studio to check builders). `build_viewer.py` bundles everything into
one HTML file (no network). Imports allowed in parts: `import * as THREE from 'three';` and `import { ... } from '../common.js';` only.

## Builder contract (src/parts/*.js)

```js
export const builders = { key(ctx) { ...; return group; }, ... };
export const catalog  = [ { key, label, category, size: [w, d, h], mount, small, opts, choices, price, ref, note }, ... ];   // optional
```
`ctx = { size: [w, d, h], item, opts, THREE, ...everything exported by common.js }`. `opts = item.opts || {}` (variant options).
Units metres, three.js is y-up. The returned group has its origin at the CENTRE of the footprint at the BOTTOM of the piece
(y = 0 is its lowest point); +x = width, +z = FRONT (the side a person uses / looks at), +y = up. Its bounding box must equal
`size` = [x extent, z extent, y extent] within 1 cm: build from `ctx.size`, never from hard-coded overall dimensions, so that the
same builder works for other sizes (for organic shapes finish with `return fit(g, ctx.size)`).
- Floor pieces stand on the floor. `mount: 'wall'` pieces (pictures, shelves, mirrors) have their BACK at -z (the wall side) and the
  origin at their bottom centre; the app sets the height. `mount: 'ceiling'` pieces (pendant lamps) hang: the TOP of the box is the
  ceiling, the app places it. `small: true` pieces (lamps, plants in pots, decoration up to about 60 cm) rest on whatever is under them.
- Lamps: use `glow()` for the shade and `lampLight(g, x, y, z, {power})` for the light source (the app turns it on in evening mode).
  At most one lampLight per piece.
- Materials: use the library in common.js (`wood, fabric, metal, lacquer, plastic, ceramic, glass, glow, stone, leaf, paper`), or
  `canvasTex` for special patterns. Materials are shared/cached: do not mutate a material returned by the library (clone it first).
- Options: read `ctx.opts` with defaults (e.g. `const color = ctx.opts.color ?? '#7a8c7e'`). List the selectable values in the
  catalog entry: `choices: { color: ['#7a8c7e', '#c9b79c'], wood: ['oak', 'walnut'] }`.
- Budget: about 300 to 4000 triangles per piece, at most 12 materials. It must look right from every side.

Catalog entry: `key` = builder key, `label` (English, short), `category` (seating | table | storage | bed | lamp | plant | decor | wall |
rug | textile | appliance | instrument | outdoor | bath), `size` default [w, d, h] in metres (real product sizes), `mount`
('floor' default | 'wall' | 'ceiling'), `small` (true/false), `opts` (defaults), `choices`, `price` (typical new price in EUR, integer,
an honest estimate), `ref` (the kind of real product it stands for, e.g. "IKEA KALLAX 77x147-like"), `note` (optional).

## Checking a builder

```
python3 build_viewer.py preview -o OUT/prev.html --only <file stems, comma separated>
./shot.sh OUT/prev.html "#key=<builder>&size=w,d,h&opts=<url-encoded JSON>" OUT/x.png      # one piece: 4 views + bbox report
./shot.sh OUT/prev.html "#id=<model item id>" OUT/x.png                                     # a piece of the flat by id
./shot.sh OUT/prev.html "#sheet=key1,key2,...   (or #sheet=all)" OUT/sheet.png 2400 1500   # many pieces side by side + bbox table
./shot.sh OUT/prev.html "#shell=closed" OUT/shell.png                                       # the room shell (needs --only arch)
```
The page title becomes `preview-done`; errors are printed in the picture.
