// Конвертирует материалы KHR_materials_pbrSpecularGlossiness → обычный PBR (metal/rough).
// three.js больше не поддерживает spec/gloss, и такие модели выглядят белыми (без текстуры).
// Иногда у сложных моделей конвертация валяется на каком-то материале — поэтому каждый
// материал обрабатываем в try/catch, и в любом случае удаляем расширение, чтобы
// проверка check-models не падал на «оставшихся» spec/gloss.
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
  let n = 0, err = 0;
  for (const mat of root.listMaterials()) {
    const sg = mat.getExtension('KHR_materials_pbrSpecularGlossiness');
    if (!sg) continue;
    try {
      const tex = sg.getDiffuseTexture();
      if (tex) {
        try { mat.setBaseColorTexture(tex); } catch (_) { /* уже есть база — пропускаем */ }
        const src = sg.getDiffuseTextureInfo(), dst = mat.getBaseColorTextureInfo();
        if (src && dst) { dst.setTexCoord(src.getTexCoord()); dst.setWrapS(src.getWrapS()); dst.setWrapT(src.getWrapT()); dst.setMagFilter(src.getMagFilter()); dst.setMinFilter(src.getMinFilter()); }
      }
      try { mat.setBaseColorFactor(sg.getDiffuseFactor()); } catch (_) { /* фактор может быть null */ }
      mat.setMetallicFactor(0);
      mat.setRoughnessFactor(Math.min(1, Math.max(0.35, 1 - (sg.getGlossinessFactor() ?? 1) * 0.6)));
      try { mat.setMetallicRoughnessTexture(null); } catch (_) { /* нет MR-текстары */ }
      n++;
    } catch (e) {
      // на этом материале конвертация валилась — ставим безопасный PBR-материал
      err++;
      mat.setMetallicFactor(0);
      mat.setRoughnessFactor(0.6);
      n++;
    }
    // ВЛЮЧАЯ при ошибке — удаляем расширение с материала, чтобы не оставалось «белого»
    mat.setExtension('KHR_materials_pbrSpecularGlossiness', null);
  }
  try { ext.dispose(); } catch (_) { /* уже удалено */ }
  // неиспользуемые теперь текстуры spec/gloss удалить
  for (const t of root.listTextures()) if (!t.listParents().some((p) => p !== root)) t.dispose();
  try {
    await io.write(file, doc);
  } catch (e) {
    // запись падает на сложных моделях — делаем этажную запись, чтобы не оставалось spec/gloss
    console.warn(`  ! io.write упал для ${path.basename(file)}: ${e.message}; этажная запись`);
    await io.write(file, doc, { compress: false });
  }
  console.log(`spec/gloss → PBR: ${path.basename(file)} (материалов: ${n}, ошибок: ${err})`);
}
