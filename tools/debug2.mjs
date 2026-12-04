import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';

const url = 'file://' + path.resolve('dist/index.html') + '?test=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader'],
  headless: 'shell',
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[err]', e.message));
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game && window.__game.state().gameState === 'playing', { timeout: 60000 });
await new Promise((r) => setTimeout(r, 800));

console.log(await page.evaluate(() => window.__game.debugViewmodel()));

// look up at sky so viewmodel is against bright bg
await page.evaluate(() => window.__game.look(0, 0.35));
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: '/tmp/shots/dbg-ak-sky.png' });

// look at bright left wall (x=-24 lit? sun from +x so -x wall dark, +x wall lit) — look right
await page.evaluate(() => window.__game.look(-Math.PI/2, -0.1));
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: '/tmp/shots/dbg-ak-right.png' });

// close-up: move player near center, look at sky
await page.evaluate(() => {
  window.__game.look(Math.PI, 0.2); // look +z toward lit wall behind spawn
});
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: '/tmp/shots/dbg-ak-back.png' });

await browser.close();
console.log('done');
