// Конвертирует материалы KHR_materials_pbrSpecularGlossiness → PBR MetallicRoughness.
//
// Почему: модели со spec/gloss рендерятся БЕЛЫМИ (three.js не поддерживает это
// расширение). Перевод в PBR MetallicRoughness восстанавливает раскрашиваемую геометрию.
//
// Стратегия — двойная, для максимальной надёжности:
//   1. Приоритет: gltf-transform (производит корректный, читаемый GLB).
//   2. Фолбэк: прямой разбор GLB (детерминированный, без зависимостей от
//      quirks gltf-transform) — используется, если gltf-transform выбросил ошибку.
// После обработки модель перечитается: если spec/gloss остался — выбрасываем ошибку,
// чтобы CI (check-models) явно увидел проблему, а не прошёл «наlinter» мимо.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPEC_GLOSS = 'KHR_materials_pbrSpecularGlossiness';

// ---------- подход 1: gltf-transform ----------
async function convertViaTransform(file) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(file);
  const root = doc.getRoot();
  let n = 0;
  for (const mat of root.listMaterials()) {
    const sg = mat.getExtension(SPEC_GLOSS);
    if (!sg) continue;
    try {
      const tex = sg.getDiffuseTexture();
      if (tex) {
        mat.setBaseColorTexture(tex);
        const src = sg.getDiffuseTextureInfo();
        const dst = mat.getBaseColorTextureInfo();
        if (src && dst) {
          dst.setTexCoord(src.getTexCoord());
          dst.setWrapS(src.getWrapS());
          dst.setWrapT(src.getWrapT());
          dst.setMagFilter(src.getMagFilter());
          dst.setMinFilter(src.getMinFilter());
        }
      }
      try { mat.setBaseColorFactor(sg.getDiffuseFactor()); } catch (_) {}
      mat.setMetallicFactor(0);
      mat.setRoughnessFactor(Math.min(1, Math.max(0.35, 1 - (sg.getGlossinessFactor() ?? 1) * 0.6)));
      try { mat.setMetallicRoughnessTexture(null); } catch (_) {}
    } catch (_) {
      mat.setMetallicFactor(0);
      mat.setRoughnessFactor(0.6);
    }
    mat.setExtension(SPEC_GLOSS, null);
    n++;
  }
  const extUsed = root.listExtensionsUsed().find((e) => e.extensionName === SPEC_GLOSS);
  if (extUsed) { try { extUsed.dispose(); } catch (_) {} }
  for (const t of root.listTextures()) if (t.listParents().length === 0) t.dispose();
  try { await io.write(file, doc); }
  catch (_) { await io.write(file, doc, { compress: false }); }
  return n;
}

// ---------- подход 2: прямой разбор GLB (фолбэк) ----------
function glbParse(buf) {
  if (buf.length < 12) throw new Error('GLB короче header');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('не GLB (плохой magic)');
  let json = null; let bin = null;
  let off = 12;
  while (off + 8 <= buf.length) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) {
      json = JSON.parse(new TextDecoder().decode(data));
    } else if (type === 0x004e4942) {
      bin = data.slice();
    }
    off += 8 + len;
    off = (off + 3) & ~3;
  }
  return { json, bin };
}

function convertViaRaw(file) {
  const buf = fs.readFileSync(file);
  const { json, bin } = glbParse(buf);
  if (!json) throw new Error('нет JSON-чанка');
  let n = 0;
  if (json.materials) {
    for (const mat of json.materials) {
      const sg = mat.extensions && mat.extensions[SPEC_GLOSS];
      if (!sg) continue;
      const pbr = mat.pbrMetallicRoughness || (mat.pbrMetallicRoughness = {});
      const d = sg.diffuseFactor || [1, 1, 1, 1];
      pbr.baseColorFactor = d;
      pbr.metallicFactor = 0;
      pbr.roughnessFactor = Math.min(1, Math.max(0.35, 1 - (sg.glossinessFactor ?? 1) * 0.6));
      if (sg.diffuseTexture) {
        pbr.baseColorTexture = { texCoord: sg.diffuseTexture.texCoord ?? 0 };
      }
      delete mat.extensions[SPEC_GLOSS];
      if (mat.extensions && Object.keys(mat.extensions).length === 0) delete mat.extensions;
      n++;
    }
  }
  if (json.extensionsUsed) {
    json.extensionsUsed = json.extensionsUsed.filter((e) => e !== SPEC_GLOSS);
    if (json.extensionsUsed.length === 0) delete json.extensionsUsed;
  }
  if (n) {
    const out = serializeGlb(json, bin || new Uint8Array(0));
    fs.writeFileSync(file, out);
  }
  return n;
}

function serializeGlb(json, bin) {
  const jb = new TextEncoder().encode(JSON.stringify(json));
  const jp = (4 - (jb.length % 4)) % 4;
  const total = 12 + 8 + jb.length + jp + 8 + (bin.length ? bin.length : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);          // version
  dv.setUint32(8, total, true);      // length
  let p = 12;
  dv.setUint32(p, jb.length, true); dv.setUint32(p + 4, 0x4e4f534a, true); p += 8;
  out.set(jb, p); p += jb.length;
  for (let i = 0; i < jp; i++) out[p++] = 0x20;
  if (bin.length) {
    p = (p + 3) & ~3; // BIN-чанк на 4-байтной границе
    dv.setUint32(p, bin.length, true); dv.setUint32(p + 4, 0x004e4942, true); p += 8;
    out.set(bin, p);
  }
  return out;
}

// ---------- проверка результата (прямой разбор GLB, без gltf-transform) ----------
function verifyClean(file) {
  const buf = fs.readFileSync(file);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) return true; // не GLB — пускаем
  let json = null;
  let off = 12;
  while (off + 8 <= buf.length) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (type === 0x4e4f534a) {
      json = JSON.parse(new TextDecoder().decode(buf.subarray(off + 8, off + 8 + len)));
    }
    off += 8 + len;
    off = (off + 3) & ~3;
  }
  if (!json) return true;
  if (json.materials) {
    for (const mat of json.materials) {
      if (mat.extensions && mat.extensions[SPEC_GLOSS]) return false;
    }
  }
  return true;
}

async function convertFile(file) {
  let n = 0;
  // Подход 1: gltf-transform
  let transformErr = null;
  try {
    n = await convertViaTransform(file);
  } catch (e) {
    transformErr = e;
    console.warn(`  ! gltf-transform упал для ${path.basename(file)}: ${e.message}; фолбэк прямого разбора`);
  }
  // Проверка: если после transform spec/gloss остался (или transform упал),
  // пробуем подход 2 (прямой разбор GLB), а затем проверяем снова.
  let clean = false;
  if (n && transformErr === null) {
    try { clean = verifyClean(file); } catch (e) {
      console.warn(`  ! verify упал для ${path.basename(file)}: ${e.message}; фолбэк прямого разбора`);
    }
  }
  if (!clean) {
    // Фолббек: прямой разбор GLB (детерминированный)
    try {
      const n2 = convertViaRaw(file);
      if (n2) n = n2;
      clean = verifyClean(file);
    } catch (e2) {
      console.warn(`  ! прямой разбор упал для ${path.basename(file)}: ${e2.message}`);
    }
  }
  if (!clean) {
    const cause = transformErr ? transformErr.message : 'spec/gloss остался после обработки';
    throw new Error(`после обработки в ${path.basename(file)} остался spec/gloss (${cause})`);
  }
  return n;
}

async function main() {
  const argv = process.argv.slice(2);
  const files = argv.length
    ? argv
    : fs.readdirSync(path.join(ROOT, 'models')).filter((f) => f.endsWith('.glb'))
        .map((f) => path.join(ROOT, 'models', f));
  let fail = 0;
  for (const file of files) {
    try {
      const n = await convertFile(file);
      if (n) console.log(`spec/gloss → PBR: ${path.basename(file)} (материалов: ${n})`);
      else console.log(`— ${path.basename(file)}: spec/gloss не найден`);
    } catch (e) {
      console.error(`✗ ${path.basename(file)}: ${e.message}`);
      fail++;
    }
  }
  if (fail) process.exit(1);
}

main();
