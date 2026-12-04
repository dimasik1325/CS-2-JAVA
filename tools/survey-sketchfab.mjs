// Обзор кандидатов на Sketchfab: запускается в CI, если есть models/survey.json.
// Формат survey.json:
//   { "groups": [ { "cat": "map", "queries": ["..."], "user": "name"?, "animated": true?, "limit": 60,
//                   "minFaces"?, "maxFaces"?, "maxBytes"?, "inspect": true? } ] }
// Пишет models/_survey.json (компактный список) и миниатюры models/_survey/<cat>_<idx>_<uid>.jpg.
// inspect: скачивает GLB (нужен SKETCHFAB_API_TOKEN) и записывает имена анимаций / костей рук.
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfgPath = path.join(root, 'models', 'survey.json');
if (!fs.existsSync(cfgPath)) {
  console.log('survey.json нет — пропуск');
  process.exit(0);
}
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const TOKEN = process.env.SKETCHFAB_API_TOKEN;
const API = 'https://api.sketchfab.com/v3';
const OK = ['CC Attribution', 'CC0 Public Domain', 'CC Attribution-ShareAlike', 'Free Standard'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, auth = false) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: auth && TOKEN ? { Authorization: `Token ${TOKEN}` } : {} });
    if (r.status === 429) {
      await sleep(5000 * (i + 1));
      continue;
    }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r.json();
  }
  throw new Error('429 ' + url);
}
const ARM =
  /\b(upperarm|forearm|clavicle|bicep|shoulder[._ -]?[lr]|hand[._ -]?[lr]|wrist[._ -]?[lr])\b|arm[._ -]?[lr]\b|hand/i;
function glbInfo(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const g = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const nodes = g.nodes || [];
  const clips = (g.animations || []).map((an) => {
    let dur = 0;
    const moved = new Set();
    for (const smp of an.samplers || []) {
      const acc = g.accessors?.[smp.input];
      if (acc?.max?.[0] > dur) dur = acc.max[0];
    }
    for (const ch of an.channels || []) moved.add(nodes[ch.target?.node]?.name || '');
    return { n: (an.name || '').slice(0, 60), d: +dur.toFixed(2), ch: moved.size };
  });
  const names = nodes.map((n) => n.name || '');
  return {
    clips: clips.slice(0, 40),
    nClips: clips.length,
    arm: names.some((n) => ARM.test(n)),
    skins: (g.skins || []).length,
    nodes: names
      .filter((n) => /mag|clip|bolt|slide|shell|rocket|hand|arm|cyl|belt|drum/i.test(n))
      .slice(0, 30),
  };
}

const outDir = path.join(root, 'models', '_survey');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const groups = cfg.groups || [
  {
    cat: 'x',
    queries: cfg.queries,
    limit: cfg.limit,
    minFaces: cfg.minFaces,
    maxFaces: cfg.maxFaces,
    maxBytes: cfg.maxBytes,
  },
];
const all = [];
for (const gr of groups) {
  const seen = new Map();
  for (const q of gr.queries) {
    let url =
      `${API}/search?type=models&downloadable=true&sort_by=${gr.sort || '-likeCount'}&count=24&q=${encodeURIComponent(q)}` +
      (gr.user ? `&user=${encodeURIComponent(gr.user)}` : '') +
      (gr.animated ? '&animated=true' : '') +
      (gr.minFaces ? `&min_face_count=${gr.minFaces}` : '') +
      (gr.maxFaces ? `&max_face_count=${gr.maxFaces}` : '');
    for (let page = 0; page < (gr.pages || 1) && url; page++) {
      let j;
      try {
        j = await get(url);
      } catch (e) {
        console.log('ошибка', q, e.message);
        break;
      }
      for (const m of j.results || []) {
        const glb = m.archives?.glb || {};
        const lic = m.license?.label || '';
        if (!OK.includes(lic)) continue;
        if (glb.size && glb.size > (gr.maxBytes || 160e6)) continue;
        if (gr.animated && !m.animationCount) continue;
        if (seen.has(m.uid)) {
          seen.get(m.uid).q.push(q);
          continue;
        }
        const thumb = (m.thumbnails?.images || [])
          .filter((t) => t.width >= 256)
          .sort((a, b) => a.width - b.width)[0];
        seen.set(m.uid, {
          cat: gr.cat,
          uid: m.uid,
          name: m.name,
          user: m.user?.username,
          lic,
          likes: m.likeCount,
          faces: m.faceCount,
          glbMB: glb.size ? +(glb.size / 1e6).toFixed(1) : null,
          tex: glb.textureCount,
          anim: m.animationCount,
          q: [q],
          thumb: thumb?.url || null,
        });
      }
      url = j.next || null;
      await sleep(700);
    }
    await sleep(500);
  }
  const list = [...seen.values()].sort((a, b) => b.likes - a.likes).slice(0, gr.limit || 60);
  let i = 0;
  for (const it of list) {
    it.idx = i++;
    if (it.thumb) {
      try {
        const r = await fetch(it.thumb);
        if (r.ok)
          fs.writeFileSync(
            path.join(outDir, `${gr.cat}_${String(it.idx).padStart(3, '0')}_${it.uid}.jpg`),
            Buffer.from(await r.arrayBuffer()),
          );
      } catch (e) {
        /* ignore */
      }
    }
    if (gr.inspect && TOKEN && (it.glbMB || 0) <= (gr.inspectMB || 60)) {
      try {
        const dl = await get(`${API}/models/${it.uid}/download`, true);
        const r = await fetch(dl.glb.url);
        const buf = Buffer.from(await r.arrayBuffer());
        Object.assign(it, glbInfo(buf));
      } catch (e) {
        it.err = String(e.message).slice(0, 80);
      }
      await sleep(800);
    }
    delete it.thumb;
    all.push(it);
  }
  console.log(`survey ${gr.cat}: ${list.length}`);
}
fs.writeFileSync(path.join(root, 'models', '_survey.json'), JSON.stringify(all, null, 1));
console.log(`survey: ${all.length} кандидатов`);
