// Скачивает .glb модели с Sketchfab (нужен API-токен: https://sketchfab.com/settings/password → API Token)
// Использование:  SKETCHFAB_API_TOKEN=xxxx node tools/fetch-sketchfab.js [--force] [--only name1,name2]
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MODELS = path.join(ROOT, 'models');
const CFG = JSON.parse(fs.readFileSync(path.join(MODELS, 'sketchfab.json'), 'utf8'));
const CREDITS_JSON = path.join(MODELS, 'credits.json');
const TOKEN = process.env.SKETCHFAB_API_TOKEN;
const FORCE = process.argv.includes('--force');
const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : null;
const API = 'https://api.sketchfab.com/v3';
const OK_LICENSES = ['CC Attribution', 'CC0 Public Domain', 'CC Attribution-ShareAlike', 'Free Standard'];


const credits = fs.existsSync(CREDITS_JSON) ? JSON.parse(fs.readFileSync(CREDITS_JSON, 'utf8')) : {};
const used = new Set(Object.values(credits).map((c) => c.uid));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url, auth = false) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: auth ? { Authorization: `Token ${TOKEN}` } : {} });
    if (r.status === 429) { await sleep(5000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${url}\n${(await r.text()).slice(0, 300)}`);
    return r.json();
  }
  throw new Error('Слишком много запросов к Sketchfab: ' + url);
}

const BAD_NAME = /\b(pack|set|collection|bundle|kit|arms|hands|scene|diorama|environment|map|level|lowpoly ?asset)s?\b/i;

async function search(entry, kind) {
  for (const q of [entry.query, ...(entry.fallback || []), kind === 'zombies' ? 'zombie' : null].filter(Boolean)) {
    const m = await searchOne(entry, kind, q);
    if (m) return m;
  }
  return null;
}

async function searchOne(entry, kind, q) {
  const isChar = kind === 'zombies' || kind === 'players';
  const p = new URLSearchParams({
    type: 'models', q, downloadable: 'true', sort_by: '-likeCount', count: '24',
    max_face_count: String(entry.maxFaces || (isChar ? 40000 : kind === 'props' ? 35000 : 25000)),
  });
  if (isChar) p.set('animated', 'true');
  const res = await api(`${API}/search?${p}`);
  const maxSize = (entry.maxMB || (isChar ? 45 : kind === 'props' ? 60 : 25)) * 1e6;
  for (const m of res.results) {
    if (used.has(m.uid)) continue;
    if (m.isAgeRestricted) continue;
    if (BAD_NAME.test(m.name)) continue;
    if (!OK_LICENSES.includes(m.license?.label)) continue;
    const glb = m.archives?.glb || m.archives?.gltf;
    if (!glb || glb.size > maxSize) continue;
    return m;
  }
  return null;
}

function optimize(src, dst, texSize) {
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js'), 'optimize', src, dst,
      '--compress', 'false', '--simplify', 'false', '--flatten', 'false', '--join', 'false', '--instance', 'false',
      '--palette', 'false', '--texture-compress', 'webp', '--texture-size', String(texSize)], { stdio: 'inherit' });
    return true;
  } catch (e) {
    console.warn('  оптимизация не удалась, сохраняю оригинал:', e.message);
    fs.copyFileSync(src, dst);
    return false;
  }
}

// сигнатура пост-обработки: если изменилась — нужно повторить fix-specgloss/darken
function ppSig(entry) {
  return JSON.stringify({ c: entry.color ?? null, m: entry.colorMix ?? null, d: entry.darken ?? null, s: entry.darkenSat ?? null });
}
// spec/gloss → metal/rough (старый формат → белые модели) + затемнение текстур
function postProcess(out, entry) {
  try { execFileSync(process.execPath, [path.join(__dirname, 'fix-specgloss.mjs'), out], { stdio: 'inherit' }); } catch (e) { console.warn('  fix-specgloss:', e.message); }
  if (entry.darken != null) {
    try { execFileSync(process.execPath, [path.join(__dirname, 'darken-textures.mjs'), out], { stdio: 'inherit' }); } catch (e) { console.warn('  darken-textures:', e.message); }
  }
}

async function main() {
  const tmp = path.join(ROOT, '.sketchfab-tmp');
  fs.mkdirSync(tmp, { recursive: true });
  let ok = 0, fail = 0;
  for (const kind of ['zombies', 'weapons', 'props', 'players']) {
    if (!CFG[kind]) continue;
    for (const [name, entry] of Object.entries(CFG[kind])) {
      if (ONLY && !ONLY.includes(name)) continue;
      const out = path.join(MODELS, name + '.glb');
      const prev = credits[name];
      if (!FORCE && fs.existsSync(out) && prev && (!entry.uid || entry.uid === prev.uid)) {
        if (prev.pp === ppSig(entry)) { console.log(`✓ ${name} уже есть (${prev.name})`); continue; }
        // модель та же, но изменились настройки пост-обработки — переделаем на месте
        console.log(`↻ ${name}: новые настройки пост-обработки, перерабатываю`);
        postProcess(out, entry);
        credits[name].pp = ppSig(entry);
        fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
        ok++; continue;
      }
      try {
        let info = null;
        if (entry.uid) {
          try { info = await api(`${API}/models/${entry.uid}`); if (!info.isDownloadable) { console.warn(`  ${entry.uid} не скачивается, ищу замену`); info = null; } }
          catch (e) { console.warn(`  ${entry.uid}: ${e.message.split('\n')[0]} — ищу замену`); }
        }
        if (!info) info = await search(entry, kind);
        if (!info) { console.warn(`✗ ${name}: подходящая модель не найдена по запросу "${entry.query}"`); fail++; continue; }
        console.log(`↓ ${name}: "${info.name}" от ${info.user?.displayName} [${info.license?.label}] ${info.uid}`);
        const dl = await api(`${API}/models/${info.uid}/download`, true);
        if (!dl.glb?.url) { console.warn(`✗ ${name}: у модели нет GLB-архива`); fail++; continue; }
        const r = await fetch(dl.glb.url);
        if (!r.ok) throw new Error('Ошибка скачивания ' + r.status);
        const raw = path.join(tmp, name + '.raw.glb');
        fs.writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
        const texSize = (kind === 'zombies' || kind === 'players' || /^prop_(house|building|warehouse)/.test(name)) ? 1024 : 512;
        optimize(raw, out, texSize);
        postProcess(out, entry);
        if (prev) used.delete(prev.uid);
        used.add(info.uid);
        credits[name] = {
          uid: info.uid, name: info.name, author: info.user?.displayName, authorUrl: info.user?.profileUrl,
          url: `https://sketchfab.com/3d-models/${info.slug || 'model'}-${info.uid}`.replace('/3d-models/model-', '/models/'), license: info.license?.label,
          sizeKB: Math.round(fs.statSync(out).size / 1024),
          pp: ppSig(entry),
        };
        fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
        ok++;
        await sleep(800);
      } catch (e) {
        console.warn(`✗ ${name}: ${e.message}`); fail++;
      }
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Скачано ${ok}, ошибок ${fail}`);
}

function finalize() {
  for (const k of Object.keys(credits)) if (!fs.existsSync(path.join(MODELS, k + '.glb'))) delete credits[k];
  fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
  const files = fs.readdirSync(MODELS).filter((f) => f.endsWith('.glb')).sort();
  fs.writeFileSync(path.join(MODELS, 'manifest.json'), JSON.stringify(files, null, 2));
  if (Object.keys(credits).length) {
    let md = '## Авторы 3D-моделей (Sketchfab)\n\n| Объект в игре | Модель | Автор | Лицензия |\n|---|---|---|---|\n';
    for (const [k, c] of Object.entries(credits)) md += `| ${k} | [${c.name}](${c.url}) | [${c.author}](${c.authorUrl}) | ${c.license} |\n`;
    fs.writeFileSync(path.join(MODELS, 'CREDITS.md'), md);
  }
  console.log(`Моделей в игре: ${files.length}`);
}

(async () => {
  if (!TOKEN) console.log('SKETCHFAB_API_TOKEN не задан — загрузка пропущена (используются уже имеющиеся модели / встроенные).');
  else await main();
  finalize();
})().catch((e) => { console.error(e); process.exit(1); });
