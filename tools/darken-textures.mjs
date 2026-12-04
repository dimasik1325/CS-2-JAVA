// Затемняет и немного обесцвечивает только основанные цвета текстуры (base color /
// diffuse) модели: для «белых» зомби (тестексты с белой одеждой/инвентарём), чтобы
// они не смотрелись плоско-белыми в игре.
// НЕ трогает нормальные, ORM, эмиссивные и другие карты — это ломает освещение
// лица и деталей (тёмные нормальные карты = плоское/чёрное рендеринге).
// Факторы берутся из models/sketchfab.json: darken (brightness) и darkenSat (saturation).
// Использование: node tools/darken-textures.mjs [файлы ...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'models', 'sketchfab.json'), 'utf8'));
const conf = { ...(cfg.zombies || {}), ...(cfg.weapons || {}), ...(cfg.props || {}), ...(cfg.players || {}) };

// текстуры по умолчанию: определяем по sampler/mime — основная цветовая карта.
// Пользуемся списком material→baseColorTexture из glTF, чтобы не трогать другие карты.
function isBaseColorTexture(root, tex) {
  for (const mat of root.listMaterials()) {
    const t = mat.getBaseColorTexture?.() || mat.getDiffuseTexture?.();
    if (t && t === tex) return true;
    const sg = mat.getExtension('KHR_materials_pbrSpecularGlossiness');
    if (sg && sg.getDiffuseTexture?.() === tex) return true;
  }
  return false;
}

const files = process.argv.slice(2);
const list = files.length
  ? files
  : fs
      .readdirSync(path.join(ROOT, 'models'))
      .filter((f) => f.endsWith('.glb'))
      .map((f) => path.join(ROOT, 'models', f));

for (const file of list) {
  const c = conf[path.basename(file).replace(/\.(glb|gltf)$/i, '')] || {};
  const brightness = c.darken != null ? +c.darken : null;
  const saturation = c.darkenSat != null ? +c.darkenSat : null;
  if (brightness == null) continue;
  const doc = await io.readBinary(fs.readFileSync(file));
  const root = doc.getRoot();
  let changed = 0;
  for (const tex of root.listTextures()) {
    if (!isBaseColorTexture(root, tex)) continue;
    const mime = tex.getMimeType();
    const img = tex.getImage();
    if (!img) continue;
    const pipe =
      saturation != null
        ? sharp(img, { failOn: 'none' }).modulate({ brightness, saturation })
        : sharp(img, { failOn: 'none' }).modulate({ brightness });
    const enc = mime === 'image/jpeg' ? 'jpeg' : mime === 'image/webp' ? 'webp' : 'png';
    tex.setImage(await pipe[enc]().toBuffer(), mime);
    changed++;
  }
  if (!changed) {
    console.log(`${path.basename(file)}: нет base-color текстур — пропущено`);
    continue;
  }
  fs.writeFileSync(file, await io.writeBinary(doc));
  console.log(
    `${path.basename(file)}: brightness ${brightness}, saturation ${saturation ?? '—'}, base-color текстур ${changed}`,
  );
}
