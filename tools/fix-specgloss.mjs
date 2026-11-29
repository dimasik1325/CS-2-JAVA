// Конвертирует материалы KHR_materials_pbrSpecularGlossiness → обычный PBR (metal/rough).
// three.js больше не поддерживает spec/gloss, и такие модели выглядят белыми (без текстуры).
// Использование: node tools/fix-specgloss.mjs [файлы.glb...]   (без аргументов — все models/*.glb)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2).length ? process.argv.slice(2)
  : fs.readdirSync(path.join(ROOT, 'models')).filter((f) => f.endsWith('.glb')).map((f) => path.join(ROOT, 'models', f));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

for (const file of files) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const ext = root.listExtensionsUsed().find((e) => e.extensionName === 'KHR_materials_pbrSpecularGlossiness');
  if (!ext) continue;
  let n = 0;
  for (const mat of root.listMaterials()) {
    const sg = mat.getExtension('KHR_materials_pbrSpecularGlossiness');
    if (!sg) continue;
    const tex = sg.getDiffuseTexture();
    if (tex) {
      mat.setBaseColorTexture(tex);
      const src = sg.getDiffuseTextureInfo(), dst = mat.getBaseColorTextureInfo();
      if (src && dst) { dst.setTexCoord(src.getTexCoord()); dst.setWrapS(src.getWrapS()); dst.setWrapT(src.getWrapT()); dst.setMagFilter(src.getMagFilter()); dst.setMinFilter(src.getMinFilter()); }
    }
    mat.setBaseColorFactor(sg.getDiffuseFactor());
    mat.setMetallicFactor(0);
    mat.setRoughnessFactor(Math.min(1, Math.max(0.35, 1 - sg.getGlossinessFactor() * 0.6)));
    mat.setMetallicRoughnessTexture(null);
    mat.setExtension('KHR_materials_pbrSpecularGlossiness', null);
    n++;
  }
  ext.dispose();
  // неиспользуемые теперь текстуры spec/gloss удалить
  for (const t of root.listTextures()) if (!t.listParents().some((p) => p !== root)) t.dispose();
  await io.write(file, doc);
  console.log(`spec/gloss → PBR: ${path.basename(file)} (материалов: ${n})`);
}
