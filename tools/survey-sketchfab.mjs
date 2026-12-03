// Обзор кандидатов на Sketchfab (для выбора карты): запускается в CI, если есть models/survey.json.
// Пишет models/_survey.json (компактный список) и миниатюры models/_survey/<uid>.jpg
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfgPath = path.join(root, 'models', 'survey.json');
if (!fs.existsSync(cfgPath)) { console.log('survey.json нет — пропуск'); process.exit(0); }
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const API = 'https://api.sketchfab.com/v3';
const OK = ['CC Attribution', 'CC0 Public Domain', 'CC Attribution-ShareAlike', 'Free Standard'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url);
    if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.json();
  }
  throw new Error('429 ' + url);
}
const outDir = path.join(root, 'models', '_survey');
fs.mkdirSync(outDir, { recursive: true });
const seen = new Map();
for (const q of cfg.queries) {
  const url = `${API}/search?type=models&downloadable=true&sort_by=${cfg.sort || '-likeCount'}&count=24&q=${encodeURIComponent(q)}` +
    (cfg.minFaces ? `&min_face_count=${cfg.minFaces}` : '') + (cfg.maxFaces ? `&max_face_count=${cfg.maxFaces}` : '');
  let j;
  try { j = await get(url); } catch (e) { console.log('ошибка', q, e.message); continue; }
  for (const m of j.results || []) {
    const glb = m.archives?.glb || {};
    const lic = m.license?.label || '';
    if (!OK.includes(lic)) continue;
    if (glb.size && glb.size > (cfg.maxBytes || 160e6)) continue;
    if (seen.has(m.uid)) { seen.get(m.uid).q.push(q); continue; }
    const thumb = (m.thumbnails?.images || []).filter((t) => t.width >= 256).sort((a, b) => a.width - b.width)[0];
    seen.set(m.uid, {
      uid: m.uid, name: m.name, user: m.user?.username, lic, likes: m.likeCount, views: m.viewCount, faces: m.faceCount,
      glbMB: glb.size ? +(glb.size / 1e6).toFixed(1) : null, tex: glb.textureCount, texRes: glb.textureMaxResolution, anim: m.animationCount,
      q: [q], thumb: thumb?.url || null,
    });
  }
  await sleep(600);
}
const list = [...seen.values()].sort((a, b) => b.likes - a.likes).slice(0, cfg.limit || 120);
let i = 0;
for (const it of list) {
  it.idx = i++;
  if (!it.thumb) continue;
  try {
    const r = await fetch(it.thumb);
    if (r.ok) fs.writeFileSync(path.join(outDir, `${String(it.idx).padStart(3, '0')}_${it.uid}.jpg`), Buffer.from(await r.arrayBuffer()));
  } catch (e) { /* ignore */ }
}
fs.writeFileSync(path.join(root, 'models', '_survey.json'), JSON.stringify(list.map(({ thumb, ...r }) => r), null, 1));
console.log(`survey: ${list.length} кандидатов`);
