import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';

const url = 'file://' + path.resolve('dist/index.html') + '?test=err2';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  headless: 'shell',
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', async (m) => {
  let text = m.text();
  try {
    const args = await Promise.all(m.args().map(a => a.evaluate(v => {
      if (v instanceof Error) return v.stack || v.message;
      if (v && typeof v === 'object' && v.message) return v.message + '\n' + (v.stack||'');
      return String(v);
    })));
    text = text + ' :: ' + args.join(' | ');
  } catch(e) {}
  logs.push(`[${m.type()}] ${text}`);
});
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));

await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });
await page.evaluate(() => window.__game.start({ map: 'arena' }));
await new Promise((r) => setTimeout(r, 3500));
console.log(logs.join('\n'));
await browser.close();
