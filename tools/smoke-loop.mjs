import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html') + '?loop=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  headless: 'shell', defaultViewport: { width: 800, height: 600 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
page.on('console', m => console.log('[' + m.type() + ']', m.text().slice(0,200)));
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });
await page.evaluate(() => window.__game.start());
await new Promise(r => setTimeout(r, 3500));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 2000));

const probe = await page.evaluate(() => {
  const s = window.__game.state();
  return {
    running: s.running, state: s.state, paused: s.paused,
    fps: s.fps, wave: s.wave, enemies: s.enemies,
    weapon: s.weapon, audio: s.audio,
  };
});
console.log('PROBE', JSON.stringify(probe, null, 1));

// instrument: count rAF over 1s
const rafs = await page.evaluate(() => new Promise(res => {
  let n = 0;
  const t0 = performance.now();
  function f() {
    n++;
    if (performance.now() - t0 < 1000) requestAnimationFrame(f);
    else res(n);
  }
  requestAnimationFrame(f);
}));
console.log('rAF per sec', rafs);

// check if tick is scheduled: look at gameTime via debug — add probe
const hasLoop = await page.evaluate(() => {
  // check if __game.state changes fps over time
  return new Promise(res => {
    const a = window.__game.state().fps;
    setTimeout(() => {
      const b = window.__game.state().fps;
      res({ a, b });
    }, 1200);
  });
});
console.log('fps over time', hasLoop);
await browser.close();
