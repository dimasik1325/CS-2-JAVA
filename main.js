// Electron main process — Zombies Shooter
const { app, BrowserWindow, ipcMain, Menu, protocol } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

// собственная схема app:// — нужна, чтобы fetch/ES-модули/загрузка .glb работали так же, как в браузере
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

// Папка "models" рядом с .exe — сюда можно положить свои .glb модели (например, с Sketchfab)
function externalModelsDir() {
  const base = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));
  const dir = path.join(base, 'models');
  return fs.existsSync(dir) ? dir : null;
}

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#000000',
    title: 'Zombies Shooter',
    icon: path.join(__dirname, 'src', 'img', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadURL('app://game/src/index.html');
  win.once('ready-to-show', () => win.show());
  // самопроверка для CI: ZS_SMOKE=1 — загрузить игру, проверить состояние и выйти
  if (process.env.ZS_SMOKE) {
    const logs = [];
    win.webContents.on('console-message', (...args) => {
      const e = args[0];
      logs.push(e && e.message ? e.message : String(args[2]));
    });
    win.webContents.on('did-finish-load', () => {
      const started = Date.now();
      const poll = async () => {
        try {
          const ready = await win.webContents.executeJavaScript(
            'Boolean(window.G && G.state !== "loading" && document.getElementById("loading")?.classList.contains("hidden"))',
          );
          if (!ready && Date.now() - started < 58000) {
            setTimeout(poll, 500);
            return;
          }
        } catch (e) {
          if (Date.now() - started < 58000) {
            setTimeout(poll, 500);
            return;
          }
        }
        await new Promise((r) => setTimeout(r, 400));
        // дождаться фоновой догрузки всех .glb (оружие/зомби/игроки) — на swiftshader в CI это дольше 30 с
        const mStart = Date.now();
        while (Date.now() - mStart < 150000) {
          let done = false;
          try {
            done = await win.webContents.executeJavaScript('Boolean(window.G && G.modelsLoaded)');
          } catch (e) {
            /* ignore */
          }
          if (done) break;
          await new Promise((r) => setTimeout(r, 500));
        }
        logs.push(`[smoke] models wait ${Date.now() - mStart} ms`);
        await new Promise((r) => setTimeout(r, 600));
        let res = 'no-result';
        try {
          res = await win.webContents.executeJavaScript(
            'JSON.stringify({state: G.state, loadingHidden: document.getElementById("loading").classList.contains("hidden"), zombies: G.zombies.length, renderer: !!G.renderer, cameraMode: G.settings.cameraMode, wardrobeReady: !!document.getElementById("wardrobe")})',
          );
          try {
            const mi = JSON.parse(await win.webContents.executeJavaScript('JSON.stringify(G.modelReport())'));
            res +=
              '\n' +
              Object.entries(mi)
                .map(([k, v]) => 'MODEL ' + k + ' ' + JSON.stringify(v))
                .join('\n');
          } catch (e) {
            res += '\nMODEL-ERROR ' + e.message;
          }
          try {
            const tpCheck = await win.webContents.executeJavaScript(`(async () => {
              G.settings.cameraMode = 'first';
              G.startGame('normal');
              G.toggleCameraMode();
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              return JSON.stringify(G.thirdPersonState());
            })()`);
            res += '\nTP-CHECK ' + tpCheck;
          } catch (e) {
            res += '\nTP-ERROR ' + e.message;
          }
          try {
            const matCheck = await win.webContents.executeJavaScript('JSON.stringify(G.materialAudit())');
            res += '\nMAT-CHECK ' + matCheck;
          } catch (e) {
            res += '\nMAT-ERROR ' + e.message;
          }
          try {
            const termCheck = await win.webContents.executeJavaScript('JSON.stringify(G.terminalAudit())');
            res += '\nTERM-CHECK ' + termCheck;
          } catch (e) {
            res += '\nTERM-ERROR ' + e.message;
          }
          // скриншоты для визуальной проверки (ZS_SHOTS=папка): превью оружия, перезарядка, карта
          if (process.env.ZS_SHOTS) {
            const dir = process.env.ZS_SHOTS;
            let nShots = 0;
            try {
              fs.mkdirSync(dir, { recursive: true });
              const js = (code) => win.webContents.executeJavaScript(code);
              const frames = (n = 3) =>
                js(
                  `new Promise((r) => { let k = ${n}; const f = () => (--k <= 0 ? r(1) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
                );
              const snap = async (name, rect, width = 640) => {
                await frames(3);
                let img = rect
                  ? await win.webContents.capturePage(rect)
                  : await win.webContents.capturePage();
                if (width && img.getSize().width > width) img = img.resize({ width });
                fs.writeFileSync(path.join(dir, name + '.jpg'), img.toJPEG(78));
                nShots++;
              };
              await js(
                `(G.settings.cameraMode = 'first', G.state !== 'playing' && G.startGame('normal'), G.debugResume(), G.debugFreeze = true, true)`,
              );
              const ids = JSON.parse(await js('JSON.stringify(G.weaponIds())'));
              // 1) превью в оружейной (десктоп и телефонная раскладка)
              for (const [tag, W, H] of [
                ['pc', 1280, 720],
                ['phone', 844, 390],
              ]) {
                win.setMinimumSize(320, 240);
                win.setContentSize(W, H);
                await new Promise((r) => setTimeout(r, 400));
                for (const id of ids) {
                  const r = await js(`JSON.stringify(G.debugInvPreview('${id}'))`).then(JSON.parse);
                  if (!r || !r.w) continue;
                  await snap(
                    `inv_${tag}_${id}`,
                    { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: r.w + 12, height: r.h + 12 },
                    0,
                  );
                }
                await js('G.debugResume()');
              }
              win.setContentSize(1280, 720);
              await new Promise((r) => setTimeout(r, 400));
              // 2) карта
              const views = JSON.parse(
                await js(
                  `JSON.stringify((() => { const s = G.world?.playerStart || { x: 0, z: 0 }; return [[s.x, s.z, 0, 0], [s.x, s.z, Math.PI / 2, 0], [s.x, s.z, Math.PI, 0], [s.x, s.z, -Math.PI / 2, 0], [s.x, s.z, 0.6, -0.35], [s.x, s.z, 0, -1.25, 60], [s.x, s.z, 2.4, -0.9, 30]]; })())`,
                ),
              );
              await js(`G.debugReload('glock', 0)`);
              for (let i = 0; i < views.length; i++) {
                const v = views[i];
                await js(`G.debugLook(${v.join(',')})`);
                await snap(`map_${i}`, null, 960);
              }
              await js(`G.debugLook(${views[0].slice(0, 2).join(',')}, 0.4, -0.05)`);
              // трассер выстрела от 1-го лица (кадр заморожен — трассер остаётся видимым)
              try {
                await js(`(G.debugLook(${views[0].slice(0, 2).join(',')}, 0.3, 0.02), G.debugFire())`);
                await snap('tracer_fp', null, 960);
                await js('G.debugClearTracers()');
              } catch (e) {
                res += '\nTRACER-ERROR ' + e.message;
              }
              // 2b) графика: пост-обработка выкл / вкл / + GTAO (тот же ракурс) и машины крупно
              try {
                const gv = views[4].join(',');
                const gfx = JSON.parse(
                  await js(
                    'JSON.stringify({ postfx: G.settings.postfx, bloom: G.settings.bloom, ao: G.settings.ao, motionBlur: G.settings.motionBlur, active: !!G.postfx, hdr: !!G.postfx?.hdr, res: G.renderSize() })',
                  ),
                );
                res += '\nGFX ' + JSON.stringify(gfx);
                for (const [tag, p, a] of [
                  ['off', false, false],
                  ['on', true, false],
                  ['ao', true, true],
                ]) {
                  await js(
                    `(G.settings.postfx = ${p}, G.settings.bloom = ${p}, G.settings.ao = ${a}, G.applySettings('postfx'), G.applySettings('ao'), true)`,
                  );
                  await new Promise((r) => setTimeout(r, 900));
                  await js(`G.debugLook(${gv})`);
                  await snap(`gfx_${tag}`, null, 960);
                  res += ` ${tag}:${await js('!!G.postfx')}${a ? '/ao=' + (await js('!!G.postfx?.aoPass')) : ''}`;
                }
                // motion blur: камера поворачивается во время съёмки
                await js(
                  `(G.settings.motionBlur = true, G.settings.motionBlurAmt = 1, G.applySettings('motionBlur'), true)`,
                );
                await new Promise((r) => setTimeout(r, 600));
                await js(
                  `(G.debugLook(${gv}), G.debugFreeze = false, G._spin = setInterval(() => { G.player.yaw += 0.045; }, 16), true)`,
                );
                await new Promise((r) => setTimeout(r, 350));
                await snap('gfx_blur', null, 960);
                res += ` blur:${await js('!!G.postfx?.blurPass')}`;
                await js('(clearInterval(G._spin), G.debugFreeze = true, true)');
                // разрешение экрана из настроек: 640 и 2560 по ширине → размер буфера кадра
                for (const rw of [640, 2560, 'auto']) {
                  await js(
                    `(G.settings.resolution = ${JSON.stringify(rw)}, G.settings.dynRes = false, G.applySettings('resolution'), true)`,
                  );
                  await new Promise((r) => setTimeout(r, 300));
                  res += ` res${rw}:${await js('JSON.stringify(G.renderSize())')}`;
                }
                await js(`(G.settings.dynRes = true, G.applySettings('dynRes'), true)`);
                const car = JSON.parse(await js('JSON.stringify(G.debugCarView ? G.debugCarView() : null)'));
                if (car) {
                  await js(`G.debugLook(${car.join(',')})`);
                  await snap('cars_0', null, 960);
                }
                await js(
                  `(G.settings.postfx = ${gfx.postfx}, G.settings.bloom = ${gfx.bloom}, G.settings.ao = ${gfx.ao}, G.settings.motionBlur = ${gfx.motionBlur}, G.applySettings('postfx'), true)`,
                );
              } catch (e) {
                res += '\nGFX-ERROR ' + e.message;
              }
              // 3) перезарядка: несколько кадров для каждого оружия
              const rl = (
                process.env.ZS_SHOTS_RELOAD ||
                'glock,deagle,m9,m1911,revolver,uzi,mp5,mp7,p90,ak47,scar,awp,spas12,m1014,sks,mosin,flamethrower,saiga12,rpg,barrett'
              ).split(',');
              for (const id of rl)
                for (const u of [0, 0.12, 0.3, 0.5, 0.7, 0.88]) {
                  await js(`G.debugReload('${id}', ${u})`);
                  await snap(`reload_${id}_${String(Math.round(u * 100)).padStart(2, '0')}`);
                }
              await js(`G.debugReload('glock', 0), G.debugFreeze = false, true`);
              // 4) заставка
              await js(
                `(G.debugFreeze = false, document.getElementById('hud').classList.add('hidden'), G.debugSplash())`,
              );
              let t0 = Date.now();
              for (const t of [700, 1800, 2900, 4600, 6600, 8300, 9300, 11000]) {
                await new Promise((r) => setTimeout(r, Math.max(0, t - (Date.now() - t0))));
                await snap(`splash_${String(t).padStart(5, '0')}`, null, 960);
              }
            } catch (e) {
              res += '\nSHOTS-ERROR ' + e.message;
            }
            res += `\nSHOTS ${nShots}`;
          }
        } catch (e) {
          res = 'ERROR ' + e.message;
        }
        fs.writeFileSync(process.env.ZS_SMOKE, res + '\n' + logs.join('\n'));
        app.exit(0);
      };
      setTimeout(poll, 3500);
    });
  }
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
    if (input.type === 'keyDown' && input.key === 'F12' && input.control && input.shift)
      win.webContents.toggleDevTools();
  });
}

ipcMain.handle('set-fullscreen', (_e, v) => {
  if (win) win.setFullScreen(!!v);
  return true;
});
ipcMain.handle('is-fullscreen', () => (win ? win.isFullScreen() : false));
ipcMain.handle('quit', () => app.quit());
ipcMain.handle('external-models', () => {
  const dir = externalModelsDir();
  if (!dir) return { dir: null, files: [] };
  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.glb'));
  return { dir: 'app://ext', files };
});

app.whenReady().then(() => {
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    const baseDir = u.host === 'ext' ? externalModelsDir() : __dirname;
    if (!baseDir) return new Response('Not found', { status: 404 });
    const file = path.normalize(path.join(baseDir, rel));
    if (!file.startsWith(path.normalize(baseDir))) return new Response('Forbidden', { status: 403 });
    try {
      const data = await fs.promises.readFile(file);
      return new Response(data, {
        headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' },
      });
    } catch (e) {
      return new Response('Not found', { status: 404 });
    }
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
