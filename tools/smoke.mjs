import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
import fs from 'fs';

const url = 'file://' + path.resolve('dist/index.html') + '?test=1';
const outDir = '/tmp/shots';
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  headless: 'shell',
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => {
  const t = msg.type();
  if (t === 'error' || t === 'warning') errors.push(`[${t}] ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push('[pageerror] ' + err.message));

console.log('goto', url);
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });

// wait for menu or game
await page.waitForFunction(
  () => window.__game && window.__game.state().gameState !== 'loading',
  { timeout: 60000 }
);
let st = await page.evaluate(() => window.__game.state());
console.log('state after load:', JSON.stringify(st));

// if still loading assets... wait for menu
await page.waitForFunction(
  () => window.__game.state().gameState === 'menu' || window.__game.state().gameState === 'playing',
  { timeout: 60000 }
);
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: path.join(outDir, '01-menu-or-game.png') });
st = await page.evaluate(() => window.__game.state());
console.log('state:', JSON.stringify(st));

// start game if menu
if (st.gameState === 'menu') {
  await page.evaluate(() => window.__game.start());
  await new Promise((r) => setTimeout(r, 800));
}
// spawn enemies and look around
await page.evaluate(() => {
  window.__game.spawn('soldier', -3, 6);
  window.__game.spawn('alien', 4, 5);
  window.__game.spawn('soldier', 0, 2);
  window.__game.look(0, -0.08); // в центр
});
await new Promise((r) => setTimeout(r, 1200));
await page.screenshot({ path: path.join(outDir, '02-gameplay.png') });
st = await page.evaluate(() => window.__game.state());
console.log('gameplay state:', JSON.stringify(st));

// fire a few shots
await page.evaluate(() => {
  for (let i = 0; i < 5; i++) {
    document.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    document.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
  }
});
await new Promise((r) => setTimeout(r, 500));
await page.screenshot({ path: path.join(outDir, '03-shots.png') });

// switch weapon to pistol
await page.evaluate(() => window.__game.switchWeapon(1));
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: path.join(outDir, '04-pistol.png') });

// sniper
await page.evaluate(() => window.__game.switchWeapon(3));
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: path.join(outDir, '05-sniper.png') });

// back to ak
await page.evaluate(() => window.__game.switchWeapon(0));
await new Promise((r) => setTimeout(r, 400));

// ADS
await page.evaluate(() => {
  document.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
});
await new Promise((r) => setTimeout(r, 500));
await page.screenshot({ path: path.join(outDir, '06-ads.png') });
await page.evaluate(() => {
  document.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
});

st = await page.evaluate(() => window.__game.state());
console.log('final state:', JSON.stringify(st));
console.log('--- console errors/warnings ---');
console.log(errors.slice(0, 40).join('\n') || '(none)');

await browser.close();
console.log('DONE');
