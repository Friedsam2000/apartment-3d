// Collects all builders from src/parts/*.js. The bundler maps './parts/<name>.js' to the embedded modules.
export function stripDigits(id) { return id.replace(/\d+$/, ''); }
export async function getBuilders() {
  const out = {};
  for (const m of window.__PART_MODS__ || []) Object.assign(out, m.builders || {});
  return out;
}
