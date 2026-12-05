// ============================================================
// ARENA STRIKE — legal: license texts, attribution runtime,
// privacy policy, EULA stub, export compliance flags
// ============================================================

export const LICENSES = [
  {
    id: 'game',
    name: 'Arena Strike',
    holder: 'dimasik1325',
    license: 'All rights reserved',
    url: 'https://github.com/dimasik1325/CS-2-JAVA',
    note: 'Игровой код и контент, созданные для данного проекта.',
  },
  {
    id: 'three',
    name: 'three.js',
    holder: 'three.js authors',
    license: 'MIT',
    url: 'https://github.com/mrdoob/three.js',
    note: '3D-движок, используемый для рендеринга.',
  },
  {
    id: 'ak47',
    name: 'AK-47 weapon pack',
    holder: 'DuqueCD7',
    license: 'CC-BY 4.0',
    url: 'https://sketchfab.com',
    note: 'Модель AK-47 (оригинал недоступен для прямой загрузки; используется замена).',
  },
  {
    id: 'shotgun',
    name: 'FP Shotgun',
    holder: 'Andrei Milin',
    license: 'CC-BY 4.0',
    url: 'https://sketchfab.com',
    note: 'Модель дробовика от первого лица.',
  },
  {
    id: 'sniper',
    name: 'FP Sniper',
    holder: 'WillyG99',
    license: 'CC-BY 4.0',
    url: 'https://sketchfab.com',
    note: 'Модель снайперской винтовки от первого лица.',
  },
  {
    id: 'pistol',
    name: 'FP Pistol',
    holder: 'Martin Trafas',
    license: 'CC-BY 4.0',
    url: 'https://sketchfab.com',
    note: 'Модель пистолета от первого лица.',
  },
  {
    id: 'soldier',
    name: 'Soldier character',
    holder: 'SpatialNeglect',
    license: 'CC-BY 4.0',
    url: 'https://sketchfab.com',
    note: 'Модель солдата для ИИ.',
  },
  {
    id: 'alien',
    name: 'Alien character',
    holder: 'JonnyMANSON',
    license: 'CC-BY 4.0',
    url: 'https://sketchfab.com',
    note: 'Модель инопланетянина для ИИ.',
  },
  {
    id: 'dungeon',
    name: 'Dungeon map (warkarma)',
    holder: 'three.js examples',
    license: 'MIT',
    url: 'https://github.com/mrdoob/three.js',
    note: 'Карта dungeon_warkarma.glb из примеров three.js.',
  },
  {
    id: 'esbuild',
    name: 'esbuild',
    holder: 'Evan Wallace',
    license: 'MIT',
    url: 'https://github.com/evanw/esbuild',
    note: 'Бандлер исходников в единый файл.',
  },
  {
    id: 'zig',
    name: 'Zig Compiler',
    holder: 'Zig Software Foundation',
    license: 'MIT',
    url: 'https://ziglang.org',
    note: 'Компиляция Windows-лаунчера .exe.',
  },
];

// ------------------------------------------------------------
// Privacy policy (local-first)
// ------------------------------------------------------------
export const PRIVACY = {
  title: 'Политика конфиденциальности',
  updated: '2026-12-04',
  summary: 'Игра не отправляет персональные данные на внешние серверы.',
  points: [
    'Сохранения (рекорды, прогресс, настройки) хранятся локально в localStorage вашего браузера.',
    'Телеметрия выключена по умолчанию; при включении считаются только игровые счётчики без ПИИ.',
    'Нет аккаунтов, нет чатов с внешними игроками, нет аналитики третьих сторон.',
    'Сетевой режим (если включён) общается только с сервером, указанным вами вручную.',
    'Вы можете очистить все данные через сброс прогресса в настройках.',
    'Файлы cookie не используются для отслеживания.',
  ],
};

// ------------------------------------------------------------
// EULA stub
// ------------------------------------------------------------
export const EULA = {
  title: 'Лицензионное соглашение',
  version: '1.0',
  sections: [
    {
      h: '1. Предоставление лицензии',
      p: 'Правообладатель предоставляет вам неисключительную, непередаваемую лицензию на использование игры Arena Strike в личных некоммерческих целях.',
    },
    {
      h: '2. Ограничения',
      p: 'Запрещено распространять модифицированные копии без указания авторства оригинала, а также использовать игру для нарушения законодательства.',
    },
    {
      h: '3. Сторонние ассеты',
      p: 'Модели и материалы третьих лиц используются по их лицензиям (CC-BY 4.0, MIT). Атрибуты приведены в разделе «Кредиты».',
    },
    {
      h: '4. Отказ от гарантий',
      p: 'Игра предоставляется «как есть», без гарантий работоспособности на всех устройствах.',
    },
    {
      h: '5. Данные',
      p: 'Прогресс хранится локально. Онлайн-передача персональных данных не осуществляется.',
    },
  ],
};

// ------------------------------------------------------------
// Attribution builder (for README / release notes)
// ------------------------------------------------------------
export function buildAttributionTable() {
  const lines = [
    '| Ассет | Автор | Лицензия |',
    '| --- | --- | --- |',
  ];
  for (const l of LICENSES) {
    if (l.id === 'game' || l.id === 'esbuild' || l.id === 'zig' || l.id === 'three') continue;
    lines.push(`| ${l.name} | ${l.holder} | ${l.license} |`);
  }
  return lines.join('\n');
}

// ------------------------------------------------------------
// Export control-ish flags (offline build)
// ------------------------------------------------------------
export const COMPLIANCE = {
  usesEncryption: false, // no custom crypto; localStorage only
  usesNetwork: false, // default offline build
  usesAds: false,
  usesIap: false,
  usesAnalytics: false,
  gdprReady: true, // no PII collection
  coppa: false, // not directed at children specifically
  offlinePlayable: true,
  openSourceParts: true,
};

// ------------------------------------------------------------
// Runtime credits page model
// ------------------------------------------------------------
export function creditsModel() {
  const byLicense = {};
  for (const l of LICENSES) {
    if (!byLicense[l.license]) byLicense[l.license] = [];
    byLicense[l.license].push(l);
  }
  return {
    total: LICENSES.length,
    byLicense,
    open: LICENSES.filter((l) => l.license === 'MIT').length,
    creative: LICENSES.filter((l) => l.license.startsWith('CC')).length,
  };
}

// ------------------------------------------------------------
// Version stamp for About dialog
// ------------------------------------------------------------
export function aboutText(build) {
  const b = build || {};
  return [
    `Arena Strike ${b.version || '1.1.0'} (${b.codename || 'Deep Strike'})`,
    `Сборка: ${b.buildDate || '2026-12-04'}`,
    `Ветка: ${b.gitBranch || 'arena'}`,
    `Движок: ${b.engine || 'three.js'}`,
    `Рендер: ${b.renderer || 'WebGL2'}`,
    '',
    'Открытая сборка с атрибуцией CC-BY / MIT.',
    'Исходники: github.com/dimasik1325/CS-2-JAVA',
  ].join('\n');
}
