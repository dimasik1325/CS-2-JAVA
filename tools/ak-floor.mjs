import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html') + '?test=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader'],
  headless: 'shell', defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game && window.__game.state().gameState === 'playing', { timeout: 60000 });
await new Promise(r => setTimeout(r, 600));
await page.evaluate(() => window.__game.look(-Math.PI/2, -0.25)); // look at lit floor to the right
await new Promise(r => setTimeout(r, 400));
await page.screenshot({ path: '/tmp/shots/ak-floor.png' });
console.log('ok');
await browser.close();
