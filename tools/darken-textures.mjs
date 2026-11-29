// Затемняет и немного обесцвечивает текстуры модели: для «белых» зомби (тестексты
// с белой одеждой/инвентарём), чтобы они не смотрелись плоско-белыми в игре.
// Пользование: node tools/darken-textures.mjs [файлы ...]
// Факторы берутся из models/sketchfab.json: darken ( brightness ) и darkenSat (saturation).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const cfgPath = path.join(ROOT, 'models', 'sketchfab.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
// ключи в sketchfab.json — как названия файлов: zombie_armored, weapon_ak47
const conf = { ...(cfg.zombies || {}), ...(cfg.weapons || {}) };

const files = process.argv.slice(2);
const list = files.length ? files : fs.readdirSync(path.join(ROOT, 'models')).filter((f) => f.endsWith('.glb')).map((f) => path.join(ROOT, 'models', f));

for (const file of list) {
  const c = conf[path.basename(file).replace(/\.(glb|gltf)$/i, '')] || {};
  const brightness = c.darken != null ? +c.darken : null;
  const saturation = c.darkenSat != null ? +c.darkenSat : null;
  if (brightness == null) continue;
  const buf = fs.readFileSync(file);
  const doc = await io.readBinary(buf);
  const textures = doc.getRoot().listTextures();
  let changed = 0;
  for (const tex of textures) {
    const mime = tex.getMimeType();
    const img = tex.getImage();
    if (!img) continue;
    let pipe = sharp(img, { failOn: 'none' }).ensureAlpha();
    if (saturation != null) pipe = pipe.modulate({ brightness, saturation });
    else pipe = pipe.modulate({ brightness });
    const enc = mime === 'image/jpeg' ? 'jpeg' : mime === 'image/webp' ? 'webp' : 'png';
    const out = await pipe[enc]().toBuffer();
    tex.setImage(out, mime);
    changed++;
  }
  const out = await io.writeBinary(doc);
  fs.writeFileSync(file, out);
  console.log(`${path.basename(file)}: brightness ${brightness}, saturation ${saturation ?? '—'}, textures ${changed}`);
}
