import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html');
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader'],
  headless: 'shell', defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[err]', e.message));
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game && window.__game.state().gameState === 'menu', { timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
await page.screenshot({ path: '/tmp/shots/00-menu.png' });
console.log('menu shot ok');
await browser.close();
