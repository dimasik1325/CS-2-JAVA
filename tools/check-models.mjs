// Проверка: в модели не должно остаться материалов KHR_materials_pbrSpecularGlossiness
// (three.js их не поддерживает → модель рендерится белой). Запускается в CI после
// пост-обработки; если хотя бы одна модель осталась «белой» — сборка падает.
// Использование: node tools/check-models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dir = path.join(ROOT, 'models');
const bad = [];
let n = 0;
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).sort()) {
  const file = path.join(dir, f);
  const doc = await io.read(file);
  const root = doc.getRoot();
  let cnt = 0;
  for (const mat of root.listMaterials()) {
    if (mat.getExtension('KHR_materials_pbrSpecularGlossiness')) cnt++;
  }
  n++;
  if (cnt) bad.push(`${f}: spec/gloss материалов ${cnt}`);
}
if (bad.length) {
  console.error('✗ Модели со spec/gloss (будут белыми):');
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log(`✓ Проверено моделей: ${n} — spec/gloss не осталось`);
