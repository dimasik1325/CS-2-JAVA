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
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[err]', e.message));
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game && window.__game.state().gameState === 'playing', { timeout: 60000 });
await new Promise((r) => setTimeout(r, 1000));

const info = await page.evaluate(() => {
  const g = window.__game;
  // find camera & vm via three internals exposed? we didn't expose. expose via hack:
  return g.debugViewmodel ? g.debugViewmodel() : 'no debugViewmodel';
});
console.log(info);
await browser.close();
