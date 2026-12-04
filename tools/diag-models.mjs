// Диагностика: для каждой .glb модели в models/ разбирает GLB напрямую (без
// gltf-transform) и записывает в models/_diag.json полную структуру материалов:
// названия, расширения, ктекторы. Позволяет понять, почему fix-specgloss/check-models
// не справляются с конкретной моделью (например, новые ak47/deagle).
// Использование: node tools/diag-models.mjs
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIR = path.join(ROOT, 'models');
const SPEC = 'KHR_materials_pbrSpecularGlossiness';

function parseGlbJson(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) return null;
  let json = null;
  let off = 12;
  while (off + 8 <= buf.length) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(data));
    off += 8 + len;
    off = (off + 3) & ~3;
  }
  return json;
}

const result = {};
for (const f of fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.glb'))
  .sort()) {
  const file = path.join(DIR, f);
  const buf = fs.readFileSync(file);
  let entry;
  try {
    const json = parseGlbJson(buf);
    if (!json) {
      entry = { error: 'нет JSON-чанка' };
    } else {
      const mats = (json.materials || []).map((m) => {
        const exts = Object.keys(m.extensions || {});
        return {
          name: m.name || null,
          hasSpecGloss: !!(m.extensions && m.extensions[SPEC]),
          extensions: exts,
          specGloss:
            m.extensions && m.extensions[SPEC]
              ? {
                  diffuseFactor: m.extensions[SPEC].diffuseFactor,
                  glossinessFactor: m.extensions[SPEC].glossinessFactor,
                  hasDiffuseTexture: !!m.extensions[SPEC].diffuseTexture,
                  hasSpecularTexture: !!m.extensions[SPEC].specularTexture,
                }
              : null,
          pbr: m.pbrMetallicRoughness
            ? {
                baseColorTexture: !!m.pbrMetallicRoughness.baseColorTexture,
                metallicFactor: m.pbrMetallicRoughness.metallicFactor,
                roughnessFactor: m.pbrMetallicRoughness.roughnessFactor,
              }
            : null,
        };
      });
      entry = {
        sizeKB: Math.round(buf.length / 1024),
        extensionsUsed: json.extensionsUsed || [],
        hasSpecGlossInUsed: (json.extensionsUsed || []).includes(SPEC),
        materialCount: mats.length,
        materials: mats,
      };
    }
  } catch (e) {
    entry = { error: e.message };
  }
  result[f] = entry;
}

fs.writeFileSync(path.join(DIR, '_diag.json'), JSON.stringify(result, null, 2));

// Краткая сводка в stdout
let bad = 0;
for (const [f, e] of Object.entries(result)) {
  if (e.error) {
    console.log(`✗ ${f}: ${e.error}`);
    bad++;
    continue;
  }
  const sg = e.materials.filter((m) => m.hasSpecGloss).length;
  const flag = sg || e.hasSpecGlossInUsed ? '⚠ spec/gloss' : '✓';
  if (sg || e.hasSpecGlossInUsed) bad++;
  console.log(`${flag} ${f} — материалов ${e.materialCount}, spec/gloss ${sg}, sizeKB ${e.sizeKB}`);
}
console.log(`\nИтого моделей: ${Object.keys(result).length}, с spec/gloss: ${bad}`);
console.log(`Детально: models/_diag.json`);
