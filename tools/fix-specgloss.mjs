// Конвертирует материалы KHR_materials_pbrSpecularGlossiness → обычный PBR (metal/rough).
// three.js больше не поддерживает spec/gloss, и такие модели выглядят белыми (без текстуры).
//
// Реализовано напрямую через разбор GLB (бинарный контейнер с JSON-чанком), чтобы не
// зависеть от поведения API gltf-transform при удалении расширения — он иногда падает
// на сложных моделях и оставляет spec/gloss в файле.
//
// Для каждого материала с spec/gloss:
//   - diffuseTexture → baseColorTexture (с тем же texCoord/wrap/filter)
//   - diffuseFactor  → baseColorFactor
//   - glossiness     → roughnessFactor (roughness = clamp(1 - gloss*0.6, 0.35, 1))
//   - metallicFactor = 0
//   - удаляем расширение и его из extensionsUsed
//
// Использование: node tools/fix-specgloss.mjs [файлы.glb...]   (без аргументов — все models/*.glb)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2).length ? process.argv.slice(2)
  : fs.readdirSync(path.join(ROOT, 'models')).filter((f) => f.endsWith('.glb')).map((f) => path.join(ROOT, 'models', f));

const SPEC_GLOSS = 'KHR_materials_pbrSpecularGlossiness';

function readGlbJson(buf) {
  // GLB: 12-byte header, затем чанки (length:uint32, type:uint32, data)
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error('не GLB');
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error('GLB version ' + version);
  let offset = 12;
  let json = null, bin = null;
  while (offset + 8 <= buf.length) {
    const len = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(data)); // JSON
    else if (type === 0x004e4942) bin = data; // BIN
    offset += 8 + len;
    // выравнивание по 4 байта
    offset = (offset + 3) & ~3;
  }
  return { json, bin, total: buf.length };
}

function writeGlb(json, bin) {
  const jsonStr = JSON.stringify(json);
  const jsonBytes = new TextEncoder().encode(jsonStr);
  // выравнивание JSON-чанка по 4 байта
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const binBytes = bin || new Uint8Array(0);
  const binPad = (4 - (binBytes.length % 4)) % 4;
  const total = 12 + 8 + jsonBytes.length + jsonPad + 8 + binBytes.length + binPad;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  const enc = new TextEncoder();
  dv.setUint32(0, 0x46546c67, true); // magic
  dv.setUint32(4, 2, true);           // version
  dv.setUint32(8, total, true);       // length
  let p = 12;
  dv.setUint32(p, jsonBytes.length, true); dv.setUint32(p + 4, 0x4e4f534a, true); p += 8;
  out.set(jsonBytes, p); p += jsonBytes.length;
  for (let i = 0; i < jsonPad; i++) out[p++] = 0x20; // пробелы для выравнивания
  dv.setUint32(p, binBytes.length, true); dv.setUint32(p + 4, 0x004e4942, true); p += 8;
  out.set(binBytes, p); p += binBytes.length;
  for (let i = 0; i < binPad; i++) out[p++] = 0x00;
  return Buffer.from(out.buffer);
}

function convertMaterial(mat) {
  const sg = mat.extensions && mat.extensions[SPEC_GLOSS];
  if (!sg) return false;
  // переносим diffuse → baseColor
  if (sg.diffuseTexture) {
    mat.baseColorTexture = { ...sg.diffuseTexture };
    // texCoord может быть задан как число или объект
    const tc = sg.diffuseTexture.texCoord ?? 0;
    mat.baseColorTexture.texCoord = tc;
  }
  if (sg.diffuseFactor) mat.baseColorFactor = sg.diffuseFactor;
  mat.metallicFactor = 0;
  const gloss = (sg.glossinessFactor ?? 1);
  mat.roughnessFactor = Math.min(1, Math.max(0.35, 1 - gloss * 0.6));
  if (!mat.pbrMetallicRoughness) mat.pbrMetallicRoughness = {};
  if (mat.pbrMetallicRoughness.metallicFactor === undefined) mat.pbrMetallicRoughness.metallicFactor = 0;
  if (mat.pbrMetallicRoughness.roughnessFactor === undefined) mat.pbrMetallicRoughness.roughnessFactor = mat.roughnessFactor;
  delete mat.extensions[SPEC_GLOSS];
  if (mat.extensions && Object.keys(mat.extensions).length === 0) delete mat.extensions;
  return true;
}

for (const file of files) {
  const buf = fs.readFileSync(file);
  const { json, bin } = readGlbJson(buf);
  if (!json) { console.log(`— ${path.basename(file)}: нет JSON-чанка, пропускаем`); continue; }
  let usedExt = (json.extensionsUsed || []).includes(SPEC_GLOSS);
  let n = 0;
  if (json.materials) {
    for (const mat of json.materials) {
      if (convertMaterial(mat)) n++;
    }
  }
  // чистим extensionsUsed
  if (usedExt) {
    json.extensionsUsed = (json.extensionsUsed || []).filter((e) => e !== SPEC_GLOSS);
    if (json.extensionsUsed.length === 0) delete json.extensionsUsed;
  }
  if (n) {
    const out = writeGlb(json, bin);
    fs.writeFileSync(file, out);
    console.log(`spec/gloss → PBR: ${path.basename(file)} (материалов: ${n})`);
  } else {
    console.log(`— ${path.basename(file)}: spec/gloss не найден`);
  }
}
