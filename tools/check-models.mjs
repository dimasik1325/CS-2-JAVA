// Проверка: в модели не должно остаться материалов KHR_materials_pbrSpecularGlossiness
// (three.js их не поддерживает → модель рендерится белой). Запускается в CI после
// пост-обработки; если хотя бы одна модель осталась «белой» — сборка падает.
//
// Разбирает GLB напрямую (без gltf-transform) — детерминированно, не падает на
// специфичных моделях, не зависит от quirks NodeIO.read. Использование: node tools/check-models.mjs
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIR = path.join(ROOT, 'models');
const SPEC = 'KHR_materials_pbrSpecularGlossiness';

function parseGlbJson(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.byteLength < 12) return null;
  if (dv.getUint32(0, true) !== 0x46546c67) return null; // 'glTF'
  let json = null;
  let off = 12;
  while (off + 8 <= buf.length) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) {
      // JSON chunk
      json = JSON.parse(new TextDecoder().decode(data));
    }
    off += 8 + len;
    off = (off + 3) & ~3;
  }
  return json;
}

const bad = [];
let n = 0;
for (const f of fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.glb'))
  .sort()) {
  const file = path.join(DIR, f);
  const buf = fs.readFileSync(file);
  let cnt = 0;
  let err = null;
  try {
    const json = parseGlbJson(buf);
    if (!json) {
      err = 'нет JSON-чанка / не GLB';
    } else if (json.materials) {
      for (const mat of json.materials) {
        if (mat.extensions && mat.extensions[SPEC]) cnt++;
      }
    }
  } catch (e) {
    err = e.message;
  }
  n++;
  if (err) bad.push(`${f}: ошибка разбора (${err})`);
  else if (cnt) bad.push(`${f}: spec/gloss материалов ${cnt}`);
}
if (bad.length) {
  console.error('✗ Модели со spec/gloss или ошибки разбора (будут белыми):');
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log(`✓ Проверено моделей: ${n} — spec/gloss не осталось`);
