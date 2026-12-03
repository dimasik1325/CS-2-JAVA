// Electron main process — Zombies Shooter
const { app, BrowserWindow, ipcMain, Menu, protocol } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

// собственная схема app:// — нужна, чтобы fetch/ES-модули/загрузка .glb работали так же, как в браузере
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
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
    win.webContents.on('console-message', (...args) => { const e = args[0]; logs.push(e && e.message ? e.message : String(args[2])); });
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
          if (Date.now() - started < 58000) { setTimeout(poll, 500); return; }
        }
        await new Promise((r) => setTimeout(r, 400));
        // дождаться фоновой догрузки всех .glb (оружие/зомби/игроки) — на swiftshader в CI это дольше 30 с
        const mStart = Date.now();
        while (Date.now() - mStart < 150000) {
          let done = false;
          try { done = await win.webContents.executeJavaScript('Boolean(window.G && G.modelsLoaded)'); } catch (e) { /* ignore */ }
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
            res += '\n' + Object.entries(mi).map(([k, v]) => 'MODEL ' + k + ' ' + JSON.stringify(v)).join('\n');
          } catch (e) { res += '\nMODEL-ERROR ' + e.message; }
          try {
            const tpCheck = await win.webContents.executeJavaScript(`(async () => {
              G.settings.cameraMode = 'first';
              G.startGame('normal');
              G.toggleCameraMode();
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              return JSON.stringify(G.thirdPersonState());
            })()`);
            res += '\nTP-CHECK ' + tpCheck;
          } catch (e) { res += '\nTP-ERROR ' + e.message; }
          try {
            const matCheck = await win.webContents.executeJavaScript('JSON.stringify(G.materialAudit())');
            res += '\nMAT-CHECK ' + matCheck;
          } catch (e) { res += '\nMAT-ERROR ' + e.message; }
          try {
            const termCheck = await win.webContents.executeJavaScript('JSON.stringify(G.terminalAudit())');
            res += '\nTERM-CHECK ' + termCheck;
          } catch (e) { res += '\nTERM-ERROR ' + e.message; }
        } catch (e) { res = 'ERROR ' + e.message; }
        fs.writeFileSync(process.env.ZS_SMOKE, res + '\n' + logs.join('\n'));
        app.exit(0);
      };
      setTimeout(poll, 3500);
    });
  }
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.type === 'keyDown' && input.key === 'F12' && input.control && input.shift) win.webContents.toggleDevTools();
  });
}

ipcMain.handle('set-fullscreen', (_e, v) => { if (win) win.setFullScreen(!!v); return true; });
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
      return new Response(data, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' } });
    } catch (e) {
      return new Response('Not found', { status: 404 });
    }
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
