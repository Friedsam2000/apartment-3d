#!/usr/bin/env python3
"""Bundle the viewer into ONE self-contained HTML file (three.js, code, textures, model embedded; works from file://, offline).

  build_viewer.py app     -o OUT.html [--model ../model/apartment.json] [--layouts DIR] [--only stems] [--title T]
  build_viewer.py preview -o OUT.html [--only stems]     (studio used to check furniture builders and the shell)
Local only: nothing is fetched or uploaded.

Every ES module becomes a plain function in its own <script> tag (no import/export, no blob URLs, no eval), so the page
runs under a strict CSP and in sandboxed previews, and a syntax error in one furniture file only drops that file.
three.js addons are pulled in on demand from the vendored package by following the imports.
"""
import argparse, base64, json, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
THREE = (HERE / "vendor/node_modules/three").resolve()
ROOT = HERE.parent
FIXED = {"three": THREE / "build/three.module.js", "./three.core.js": THREE / "build/three.core.js"}


class Bundle:
    def __init__(self):
        self.mods = {}      # key -> source path, in load order
        self.code = {}      # key -> converted code

    def key_for(self, path):
        path = path.resolve()
        for k, p in self.mods.items():
            if p == path:
                return k
        try:
            rel = path.relative_to(THREE / "examples/jsm")
            k = "addons/" + str(rel)[:-3]
        except ValueError:
            try:
                rel = path.relative_to(HERE / "src")
                k = str(rel)[:-3]
            except ValueError:
                k = {"three.module.js": "three", "three.core.js": "three.core"}[path.name]
        return k

    def add(self, path, key=None):
        path = Path(path).resolve()
        key = key or self.key_for(path)
        if key in self.mods:
            return key
        self.mods[key] = path
        self.code[key] = self.convert(key, path.read_text(), path)
        return key

    def resolve(self, spec, path):
        if spec == "three":
            return self.add(FIXED["three"], "three")
        if spec == "./three.core.js":
            return self.add(FIXED[spec], "three.core")
        if spec.startswith("three/addons/"):
            return self.add(THREE / "examples/jsm" / spec[len("three/addons/"):])
        if spec.startswith("."):
            return self.add((path.parent / spec))
        raise SystemExit(f"unresolved import {spec} in {path}")

    def convert(self, key, code, path):
        """ES module -> plain function body."""
        exports = []

        def named(spec):
            out = []
            for part in spec.split(","):
                part = part.strip()
                if not part:
                    continue
                m = re.match(r"^(\w+)\s+as\s+(\w+)$", part)
                out.append(f"{m.group(1)}: {m.group(2)}" if m else part)
            return ", ".join(out)

        def imp(m):
            k = self.resolve(m.group("spec"), path)
            if m.group("ns"):
                return f"const {m.group('ns')} = __req({json.dumps(k)});"
            return f"const {{ {named(m.group('names'))} }} = __req({json.dumps(k)});"

        code = re.sub(r"^import\s+(?:\*\s+as\s+(?P<ns>\w+)|\{(?P<names>[^}]*)\})\s+from\s*['\"](?P<spec>[^'\"]+)['\"];?", imp, code, flags=re.M)

        def exp_from(m):
            k = self.resolve(m.group("spec"), path)
            lines = []
            for part in m.group("names").split(","):
                part = part.strip()
                if part:
                    mm = re.match(r"^(\w+)\s+as\s+(\w+)$", part)
                    src_n, dst = (mm.group(1), mm.group(2)) if mm else (part, part)
                    lines.append(f"__exp.{dst} = __rx.{src_n};")
            return "{ const __rx = __req(" + json.dumps(k) + "); " + " ".join(lines) + " }"

        code = re.sub(r"^export\s*\{(?P<names>[^}]*)\}\s*from\s*['\"](?P<spec>[^'\"]+)['\"];?", exp_from, code, flags=re.M)

        def exp_list(m):
            for part in m.group(1).split(","):
                part = part.strip()
                if part:
                    mm = re.match(r"^(\w+)\s+as\s+(\w+)$", part)
                    exports.append((mm.group(2), mm.group(1)) if mm else (part, part))
            return ""

        code = re.sub(r"^export\s*\{([^}]*)\};?", exp_list, code, flags=re.M)

        def exp_decl(m):
            name = m.group("name") or m.group("name2") or m.group("name3")
            exports.append((name, name))
            return m.group("kw")

        code = re.sub(r"^export\s+(?P<kw>(?:async\s+)?function\s*\*?\s*(?P<name>\w+)|class\s+(?P<name2>\w+)|(?:const|let|var)\s+(?P<name3>\w+))", exp_decl, code, flags=re.M)
        if re.search(r"^(import|export)\b", code, flags=re.M):
            bad = re.search(r"^(import|export)\b.*", code, flags=re.M).group(0)
            raise SystemExit(f"unconverted import/export left in {key}: {bad[:120]}")
        tail = "\n".join(f"__exp.{a} = {b};" for a, b in exports)
        head = "async function" if key == "main" else "function"
        code = code.replace("</script", "<\\/script")
        return f'__defs[{json.dumps(key)}] = {head}(__exp, __req) {{\n"use strict";\n{code}\n{tail}\n}};\n'


GUARD = r"""
const __defs = {}, __cache = {}, __broken = [];
function __req(k) {
  if (__cache[k]) return __cache[k];
  const e = __cache[k] = {};
  if (!__defs[k]) throw new Error('module missing: ' + k);
  __defs[k](e, __req);
  return e;
}
function showError(e) {
  const m = (e && (e.stack || e.message)) || String(e);
  const d = document.getElementById('apt_err') || document.body.appendChild(Object.assign(document.createElement('pre'), {id: 'apt_err'}));
  d.style.cssText = 'position:fixed;left:8px;top:8px;right:8px;z-index:99;color:#ffb4a8;background:#2a1512;padding:10px;white-space:pre-wrap;font:12px monospace;max-height:50%;overflow:auto';
  d.textContent = 'Apartment 3D could not start:\n' + m + '\n\nOpen this file directly in Chrome or Edge on a computer, or on an iPhone in the free app Documents by Readdle (the Drive preview cannot run it).';
}
window.addEventListener('error', ev => { if (window.__booted) { window.__lastError = ev.message; console.error(ev.error || ev.message); } else __broken.push(ev.message + ' (line ' + ev.lineno + ')'); });
window.addEventListener('unhandledrejection', ev => { if (window.__booted) { window.__lastError = String(ev.reason); console.error(ev.reason); } else showError(ev.reason); });
"""
BOOT = r"""
window.__ARCH_MOD__ = null;
try { if (__defs['arch']) window.__ARCH_MOD__ = __req('arch'); } catch (e) { console.error('arch', e); __broken.push('arch: ' + e.message); }
window.__PART_MODS__ = [];
for (const k of __PART_KEYS__) { try { if (!__defs[k]) throw new Error('did not load (syntax error?)'); window.__PART_MODS__.push(__req(k)); } catch (e) { console.error(k, e); __broken.push(k + ': ' + e.message); } }
window.__BROKEN__ = __broken;
if (!__defs['main']) showError(new Error('main module did not load: ' + __broken.join('; ')));
else __defs['main'](__cache['main'] = {}, __req).then(() => { window.__booted = true; }).catch(e => showError(e));
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["app", "preview"])
    ap.add_argument("-o", required=True)
    ap.add_argument("--model", default=str(ROOT / "model/apartment.json"))
    ap.add_argument("--layouts", default=str(ROOT / "model/layouts"))
    ap.add_argument("--only", help="comma list of src/parts file stems (and 'arch') to include; default all")
    ap.add_argument("--title", default="Apartment 3D")
    a = ap.parse_args()
    only = set(a.only.split(",")) if a.only else None
    b = Bundle()
    b.add(FIXED["./three.core.js"], "three.core")
    b.add(FIXED["three"], "three")
    b.add(HERE / "src/common.js", "common")
    b.add(HERE / "src/registry.js", "registry")
    if (HERE / "src/arch.js").exists() and (only is None or "arch" in only):
        b.add(HERE / "src/arch.js", "arch")
    part_keys = []
    for p in sorted((HERE / "src/parts").glob("*.js")):
        if only is None or p.stem in only:
            part_keys.append(b.add(p, f"parts/{p.stem}"))
    b.add(HERE / ("src/preview.js" if a.mode == "preview" else "src/app.js"), "main")
    assets = {}
    for f in sorted((HERE / "assets").glob("*")):
        mime = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}.get(f.suffix.lower())
        if mime:
            assets[f.name] = f"data:{mime};base64," + base64.b64encode(f.read_bytes()).decode()
    model = json.loads(Path(a.model).read_text())
    layouts = {}
    ld = Path(a.layouts)
    if ld.is_dir():
        for f in sorted(ld.glob("*.json")):
            layouts[f.stem] = json.loads(f.read_text())
    data = f"window.MODEL={json.dumps(model)};window.LAYOUTS={json.dumps(layouts)};window.ASSETS={json.dumps(assets)};".replace("</", "<\\/")
    scripts = "\n".join(f"<script>{b.code[k]}</script>" for k in b.mods)
    boot = BOOT.replace("__PART_KEYS__", json.dumps(part_keys))
    html = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>{a.title}</title><style>html,body{{margin:0;height:100%;background:#202226;color:#ddd;font:14px system-ui,sans-serif;overflow:hidden}}</style></head>
<body><script>{data}</script>
<script>{GUARD}</script>
{scripts}
<script>{boot}</script></body></html>"""
    Path(a.o).write_text(html)
    print(f"wrote {a.o}  {len(html)/1e6:.2f} MB; modules: {', '.join(b.mods)}; assets: {', '.join(assets) or '-'}")


main()
