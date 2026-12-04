// Скачивает реалистичные PBR .glb модели с Sketchfab (нужен API-токен: https://sketchfab.com/settings/password → API Token)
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
    if (r.status === 429) {
      await sleep(5000 * (i + 1));
      continue;
    }
    if (!r.ok) throw new Error(`${r.status} ${r.statusText} — ${url}\n${(await r.text()).slice(0, 300)}`);
    return r.json();
  }
  throw new Error('Слишком много запросов к Sketchfab: ' + url);
}

const BAD_COMMON =
  /\b(pack|set|collection|bundle|kit|diorama|voxel|minecraft|roblox|lego|cube|blocky|pixel|chibi|cartoon|toon|stylized|keychain|charm|earring|pendant|printable|stl)\b/i;
const BAD_WEAPON =
  /\b(hands?|arms?|fps[-_ ]?rig|viewmodel|bayonet|scabbard|sheath|holster|ammo[-_ ]?only|bullet[-_ ]?only|casing|attachment[-_ ]?only|scope[-_ ]?only|toy|nerf|water[-_ ]?gun)\b/i;
const BAD_PROP = /\b(miniature|toy|dollhouse|isometric[-_ ]?room)\b/i;
const WEAPON_ARM_BONES =
  /\b(upperarm|forearm|clavicle|bicep|shoulder[._ -]?[lr]|hand[._ -]?[lr]|wrist[._ -]?[lr])\b/i;

// анимированное оружие (перезарядка): подвижные детали — магазин, затвор, барабан, патроны и т.п.
const MAG_RE =
  /(^|[^a-z])(mag(?!num)|magazine|clip|drum|cylinder|shell|round|bullet|belt|rocket|grenade|ammo|cartridge|cassette|stripper)/i;
const PART_RE =
  /(^|[^a-z])(mag(?!num)|magazine|clip|drum|cylinder|shell|round|bullet|belt|rocket|grenade|ammo|cartridge|bolt|slide|charg|cocking|handle|lever|pump|forend|fore_end|hammer|chamber|breech|cover|lid|latch|release|catch|trigger|safety|selector|cassette|stripper)/i;
const isAnimEntry = (kind, entry) => kind === 'weapons' && entry.anim === true;
function animSig(entry) {
  return JSON.stringify({
    q: entry.animQuery || null,
    m: entry.match || null,
    r: entry.reject || null,
    x: (entry.exclude || []).length,
    v: 2,
  });
}

const BAD_WEAPON_STYLE =
  /\b(low[-_ ]?poly|lowpoly|stylized|stylised|fortnite|blaster|sci[-_ ]?fi|fantasy|cyberpunk|futuristic|skin|sticker|airsoft|prop[-_ ]?gun|wip|concept|sketch)\b/i;

function isNameAllowed(title, kind, name, entry = {}) {
  if (!title) return false;
  if (BAD_COMMON.test(title)) return false;
  if (entry.match && !new RegExp(entry.match, 'i').test(title)) return false;
  if (entry.reject && new RegExp(entry.reject, 'i').test(title)) return false;
  if (kind === 'weapons') {
    if (!entry._animMode && BAD_WEAPON.test(title)) return false;
    if (entry._animMode && /\b(toy|nerf|water[-_ ]?gun|bayonet|holster)\b/i.test(title)) return false;
    if (BAD_WEAPON_STYLE.test(title)) return false;
    // Не брать отдельные магазины, если ищем само оружие
    if (
      /\bmagazine\b/i.test(title) &&
      !/\b(with|and|\+|rifle|pistol|smg|shotgun|gun|ak|m4|scar|glock|mp5)\b/i.test(title)
    )
      return false;
  } else if (kind === 'props') {
    if (BAD_PROP.test(title)) return false;
    if (
      !/^prop_(ruin|building|house|warehouse|gas)/.test(name) &&
      /\b(full[-_ ]?scene|entire[-_ ]?city|city[-_ ]?map)\b/i.test(title)
    )
      return false;
  }
  return true;
}

// Проверка скачанного .glb: обязательны встроенные PBR-текстуры, достаточная детализация и отсутствие лишних FPS-рук у оружия
function inspectRawGlb(rawPath, kind, entry) {
  try {
    const buf = fs.readFileSync(rawPath);
    if (buf.length < 28 || buf.readUInt32LE(0) !== 0x46546c67)
      return { ok: false, reason: 'некорректный заголовок GLB' };
    const jsonLen = buf.readUInt32LE(12);
    const g = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    let verts = 0;
    for (const m of g.meshes || []) {
      for (const p of m.primitives || []) {
        const acc = g.accessors?.[p.attributes?.POSITION];
        if (acc) verts += acc.count || 0;
      }
    }
    const imgs = (g.images || []).length;
    const tex = (g.textures || []).length;
    const skins = (g.skins || []).length;
    const minVerts =
      entry.minVerts ?? (kind === 'weapons' ? 3500 : kind === 'props' ? 180 : kind === 'maps' ? 1000 : 400);
    if (verts < minVerts) return { ok: false, reason: `слишком мало вершин (${verts} < ${minVerts})` };
    if (imgs < 1 || tex < 1) return { ok: false, reason: `нет текстур (tex=${tex}, img=${imgs})` };
    let anim = null;
    if (entry._animMode) {
      const nodes = g.nodes || [];
      const parts = new Set(),
        mags = new Set();
      const clips = [];
      for (const an of g.animations || []) {
        let dur = 0;
        for (const smp of an.samplers || []) {
          const acc = g.accessors?.[smp.input];
          if (acc?.max?.[0] > dur) dur = acc.max[0];
        }
        clips.push({ name: an.name || '', dur: +dur.toFixed(2) });
        for (const ch of an.channels || []) {
          const nn = nodes[ch.target?.node]?.name || '';
          if (ch.target?.path === 'weights' || !nn) continue;
          if (PART_RE.test(nn)) parts.add(nn);
          if (MAG_RE.test(nn)) mags.add(nn);
        }
      }
      if (!clips.length) return { ok: false, reason: 'нет анимаций' };
      // animAny: скелетный FPS-риг (кости с произвольными именами) — достаточно наличия клипов
      if (!entry.animAny && !mags.size && !(entry.animAnyPart && parts.size))
        return {
          ok: false,
          reason: `нет анимированного магазина/патрона (детали: ${[...parts].slice(0, 6).join(', ') || '—'})`,
        };
      if (clips.every((c) => c.dur < 0.6)) return { ok: false, reason: 'анимация слишком короткая' };
      anim = {
        clips: clips.slice(0, 12),
        parts: [...parts].slice(0, 24),
        mags: [...mags].slice(0, 8),
        armRig: WEAPON_ARM_BONES.test(nodes.map((n) => n.name || '').join(' ')),
      };
    }
    if (kind === 'weapons' && entry.requireNormal !== false && !entry._animMode) {
      const mats = g.materials || [];
      const hasColor = mats.some(
        (m) =>
          m.pbrMetallicRoughness?.baseColorTexture ||
          m.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture,
      );
      const hasNormal = mats.some((m) => m.normalTexture);
      if (!hasColor || !hasNormal)
        return { ok: false, reason: `нет полного PBR-набора (color=${hasColor}, normal=${hasNormal})` };
    }
    if (kind === 'weapons' && entry._animMode) {
      const mats = g.materials || [];
      const hasColor = mats.some(
        (m) =>
          m.pbrMetallicRoughness?.baseColorTexture ||
          m.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture,
      );
      if (!hasColor) return { ok: false, reason: 'нет цветовой текстуры' };
    }
    if (kind === 'weapons' && !entry._animMode) {
      const nodeNames = (g.nodes || []).map((n) => n.name || '').join(' ');
      if (WEAPON_ARM_BONES.test(nodeNames)) {
        return { ok: false, reason: 'в модель оружия вшиты кости рук (FPS rig)' };
      }
    }
    return { ok: true, verts, imgs, tex, skins, anim };
  } catch (e) {
    return { ok: false, reason: 'ошибка чтения GLB: ' + e.message };
  }
}

async function gatherCandidates(entry, kind, name) {
  const out = [];
  const seen = new Set();
  const pushInfo = (m, explicit = false) => {
    if (!m || !m.uid || seen.has(m.uid)) return;
    if (!explicit && used.has(m.uid)) return;
    if (entry.exclude?.includes(m.uid)) return;
    if (m.isAgeRestricted) return;
    if (m.isDownloadable === false) return;
    if (m.license?.label && !OK_LICENSES.includes(m.license.label)) return;
    if (!explicit && !isNameAllowed(m.name || '', kind, name, entry)) return;
    if (!explicit && m.textureCount !== undefined && m.textureCount < 1) return;
    seen.add(m.uid);
    out.push({ info: m, explicit });
  };

  const explicitUids = [entry.uid, ...(entry.candidateUids || [])].filter(Boolean);
  for (const uid of explicitUids) {
    if (used.has(uid)) continue;
    try {
      const info = await api(`${API}/models/${uid}`);
      if (info && info.isDownloadable) pushInfo(info, true);
      else console.warn(`  ${uid}: недоступна для скачивания`);
    } catch (e) {
      console.warn(`  ${uid}: ${e.message.split('\n')[0]}`);
    }
  }

  const isChar = kind === 'zombies' || kind === 'players';
  const animMode = !!entry._animMode;
  const maxFaces =
    entry.maxFaces ||
    (animMode ? 260000 : isChar ? 50000 : kind === 'props' ? 75000 : kind === 'weapons' ? 120000 : 200000);
  const maxSize =
    (animMode
      ? entry.animMaxMB || 130
      : entry.maxMB || (isChar ? 45 : kind === 'props' ? 55 : kind === 'maps' ? 80 : 60)) * 1e6;
  const bases = [entry.query, ...(entry.fallback || []).slice(0, 2)].filter(Boolean);
  const queries = animMode
    ? entry.animQuery || [
        `${bases[0]} reload`,
        `${bases[0]} reload animation`,
        `${bases[0]} fps animation`,
        ...bases.slice(1).map((b) => `${b} reload`),
        `${bases[0]} animated`,
      ]
    : [entry.query, ...(entry.fallback || []), kind === 'zombies' ? 'zombie' : null].filter(Boolean);

  const searched = [];
  for (const q of queries) {
    if (out.length + searched.length >= 14) break;
    try {
      const p = new URLSearchParams({
        type: 'models',
        q,
        downloadable: 'true',
        sort_by: '-likeCount',
        count: '24',
        min_face_count: String(kind === 'weapons' ? entry.minFaces || 3000 : 120),
        max_face_count: String(maxFaces),
      });
      if (isChar || animMode) p.set('animated', 'true');
      const res = await api(`${API}/search?${p}`);
      const before = out.length;
      for (const m of res.results || []) {
        const glb = m.archives?.glb || m.archives?.gltf;
        if (!glb || glb.size > maxSize) continue;
        pushInfo(m, false);
      }
      // найденные по поиску — в отдельный список для ранжирования
      searched.push(...out.splice(before));
    } catch (e) {
      console.warn(`  поиск "${q}": ${e.message.split('\n')[0]}`);
    }
  }
  // ранжирование: реалистичность (лайки, staff pick, полный набор текстур, детализация)
  const score = ({ info: m }) => {
    const glb = m.archives?.glb || {};
    const faces = glb.faceCount || m.faceCount || 0;
    let s = Math.log10((m.likeCount || 0) + 1) * 3 + Math.log10((m.viewCount || 0) + 1) * 0.6;
    if (m.staffpickedAt) s += 3;
    if ((glb.textureCount || 0) >= 3) s += 2;
    if ((glb.textureMaxResolution || 0) >= 2048) s += 1;
    if (kind === 'weapons') {
      if (faces >= 8000 && faces <= 90000) s += 2.5;
      else if (faces < 5000) s -= 2;
      if (/\b(pbr|realistic|game[-_ ]?ready|textured|hq|high[-_ ]?poly|aaa)\b/i.test(m.name || '')) s += 1;
      if (animMode) {
        if (/reload/i.test(m.name || '')) s += 4;
        if (/\b(fps|first[-_ ]?person|animation|animated)\b/i.test(m.name || '')) s += 1.5;
        if ((m.animationCount || 0) > 0) s += 1;
        if (faces > 200000) s -= 2;
      }
    }
    return s;
  };
  searched.sort((a, b) => score(b) - score(a));
  out.push(...searched);
  return out;
}

function optimize(src, dst, texSize, rawStats, noSimplify = false) {
  // карты НЕ упрощаем: упрощение до ~26k вершин съедает стены домов (остаются «висящие» перекрытия)
  const canSimplify = !noSimplify && rawStats && rawStats.skins === 0 && rawStats.verts > 34000;
  const targetRatio = canSimplify ? Math.max(0.18, Math.min(0.75, 26000 / rawStats.verts)).toFixed(3) : null;
  const cli = path.join(ROOT, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');
  const args = [
    cli,
    'optimize',
    src,
    dst,
    '--compress',
    'false',
    '--simplify',
    canSimplify ? 'true' : 'false',
    ...(canSimplify ? ['--simplify-ratio', targetRatio, '--simplify-error', '0.02'] : []),
    '--flatten',
    'false',
    '--join',
    'false',
    '--instance',
    'false',
    '--palette',
    'false',
    '--texture-compress',
    'webp',
    '--texture-size',
    String(texSize),
  ];
  try {
    execFileSync(process.execPath, args, { stdio: 'inherit' });
    return true;
  } catch (e) {
    if (canSimplify) {
      try {
        execFileSync(
          process.execPath,
          [
            cli,
            'optimize',
            src,
            dst,
            '--compress',
            'false',
            '--simplify',
            'false',
            '--flatten',
            'false',
            '--join',
            'false',
            '--instance',
            'false',
            '--palette',
            'false',
            '--texture-compress',
            'webp',
            '--texture-size',
            String(texSize),
          ],
          { stdio: 'inherit' },
        );
        return true;
      } catch {}
    }
    console.warn('  оптимизация не удалась, сохраняю оригинал:', e.message);
    fs.copyFileSync(src, dst);
    return false;
  }
}

// сигнатура пост-обработки: если изменилась — нужно повторить fix-specgloss/darken
function ppSig(entry) {
  return JSON.stringify({
    c: entry.color ?? null,
    m: entry.colorMix ?? null,
    d: entry.darken ?? null,
    s: entry.darkenSat ?? null,
  });
}
function postProcess(out, entry) {
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'fix-specgloss.mjs'), out], { stdio: 'inherit' });
  } catch (e) {
    console.warn('  fix-specgloss:', e.message);
  }
  if (entry.darken != null) {
    try {
      execFileSync(process.execPath, [path.join(__dirname, 'darken-textures.mjs'), out], {
        stdio: 'inherit',
      });
    } catch (e) {
      console.warn('  darken-textures:', e.message);
    }
  }
}

async function main() {
  const tmp = path.join(ROOT, '.sketchfab-tmp');
  fs.mkdirSync(tmp, { recursive: true });
  let ok = 0,
    fail = 0;
  for (const kind of ['maps', 'weapons', 'zombies', 'props', 'players']) {
    if (!CFG[kind]) continue;
    for (const [name, entry] of Object.entries(CFG[kind])) {
      if (ONLY && !ONLY.includes(name)) continue;
      const out = path.join(MODELS, name + '.glb');
      const prev = credits[name];
      const prevExcluded = !!(prev && entry.exclude?.includes(prev.uid));
      // анимированная версия оружия (с перезарядкой): ищем, пока не найдена; неудачная попытка запоминается по сигнатуре
      const wantAnim =
        isAnimEntry(kind, entry) &&
        fs.existsSync(out) &&
        prev &&
        !prev.anim &&
        prev.animTried !== animSig(entry) &&
        !prevExcluded;
      entry._animMode =
        isAnimEntry(kind, entry) &&
        (wantAnim || !prev || prevExcluded || !fs.existsSync(out) || !!prev?.anim);
      if (
        !FORCE &&
        !prevExcluded &&
        !wantAnim &&
        fs.existsSync(out) &&
        prev &&
        (!entry.uid || entry.uid === prev.uid)
      ) {
        if (prev.pp === ppSig(entry)) {
          console.log(`✓ ${name} уже есть (${prev.name})`);
          continue;
        }
        console.log(`↻ ${name}: новые настройки пост-обработки, перерабатываю`);
        postProcess(out, entry);
        credits[name].pp = ppSig(entry);
        fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
        ok++;
        continue;
      }
      try {
        let candidates = await gatherCandidates(entry, kind, name);
        if (wantAnim && !candidates.length) {
          console.warn(`… ${name}: анимированная версия с перезарядкой не найдена — оставляю текущую модель`);
          credits[name].animTried = animSig(entry);
          fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
          continue;
        }
        if (entry._animMode && !candidates.length && !wantAnim) {
          entry._animMode = false;
          candidates = await gatherCandidates(entry, kind, name);
        }
        if (!candidates.length) {
          console.warn(`✗ ${name}: подходящая реалистичная модель не найдена по запросу "${entry.query}"`);
          fail++;
          continue;
        }
        let downloaded = false;
        let tries = 0;
        for (const { info } of candidates) {
          if (++tries > (entry._animMode ? entry.animTries || 4 : entry.maxTries || 6)) break;
          try {
            console.log(
              `↓ ${name}: пробую "${info.name}" от ${info.user?.displayName} [${info.license?.label}] ${info.uid}`,
            );
            const dl = await api(`${API}/models/${info.uid}/download`, true);
            if (!dl.glb?.url) {
              console.warn(`  пропуск ${info.uid}: нет GLB-архива`);
              continue;
            }
            const r = await fetch(dl.glb.url);
            if (!r.ok) {
              console.warn(`  пропуск ${info.uid}: HTTP ${r.status}`);
              continue;
            }
            const raw = path.join(tmp, name + '.raw.glb');
            fs.writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
            const check = inspectRawGlb(raw, kind, entry);
            if (!check.ok) {
              console.warn(`  отклонена ${info.uid} ("${info.name}"): ${check.reason}`);
              fs.rmSync(raw, { force: true });
              await sleep(400);
              continue;
            }
            const isHeroTex =
              kind === 'zombies' ||
              kind === 'players' ||
              kind === 'weapons' ||
              /^prop_(house|building|ruin|warehouse|gas|helicopter|bus|car_)/.test(name);
            const texSize = entry.texSize || (kind === 'maps' ? 2048 : isHeroTex ? 1024 : 512);
            optimize(raw, out, texSize, check, kind === 'maps' || !!entry.noSimplify);
            postProcess(out, entry);
            fs.rmSync(raw, { force: true });
            if (prev) used.delete(prev.uid);
            used.add(info.uid);
            credits[name] = {
              uid: info.uid,
              name: info.name,
              author: info.user?.displayName,
              authorUrl: info.user?.profileUrl,
              url: `https://sketchfab.com/3d-models/${info.slug || 'model'}-${info.uid}`.replace(
                '/3d-models/model-',
                '/models/',
              ),
              license: info.license?.label,
              sizeKB: Math.round(fs.statSync(out).size / 1024),
              pp: ppSig(entry),
              ...(check.anim ? { anim: check.anim } : {}),
            };
            fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
            ok++;
            downloaded = true;
            await sleep(750);
            break;
          } catch (candErr) {
            console.warn(`  ошибка кандидата ${info.uid}: ${candErr.message.split('\n')[0]}`);
          }
        }
        if (!downloaded && wantAnim) {
          console.warn(`… ${name}: ни одна анимированная версия не подошла — оставляю текущую модель`);
          credits[name].animTried = animSig(entry);
          fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
          continue;
        }
        if (!downloaded) {
          console.warn(
            `✗ ${name}: ни один из ${candidates.length} кандидатов не прошёл проверку PBR-текстур`,
          );
          fail++;
        }
      } catch (e) {
        console.warn(`✗ ${name}: ${e.message}`);
        fail++;
      }
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Скачано ${ok}, ошибок ${fail}`);
}

function finalize() {
  for (const k of Object.keys(credits)) if (!fs.existsSync(path.join(MODELS, k + '.glb'))) delete credits[k];
  fs.writeFileSync(CREDITS_JSON, JSON.stringify(credits, null, 2));
  const files = fs
    .readdirSync(MODELS)
    .filter((f) => f.endsWith('.glb'))
    .sort();
  fs.writeFileSync(path.join(MODELS, 'manifest.json'), JSON.stringify(files, null, 2));
  if (Object.keys(credits).length) {
    let md =
      '## Авторы 3D-моделей (Sketchfab)\n\n| Объект в игре | Модель | Автор | Лицензия |\n|---|---|---|---|\n';
    for (const [k, c] of Object.entries(credits))
      md += `| ${k} | [${c.name}](${c.url}) | [${c.author}](${c.authorUrl}) | ${c.license} |\n`;
    fs.writeFileSync(path.join(MODELS, 'CREDITS.md'), md);
  }
  console.log(`Моделей в игре: ${files.length}`);
}

(async () => {
  if (!TOKEN)
    console.log(
      'SKETCHFAB_API_TOKEN не задан — загрузка пропущена (используются уже имеющиеся модели / встроенные).',
    );
  else await main();
  finalize();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
