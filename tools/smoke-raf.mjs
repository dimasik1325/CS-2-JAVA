import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
console.log('args has throttle-disable:', chromium.args.filter(a=>a.includes('throttl')||a.includes('background')).join(', '));
const url = 'file://' + path.resolve('dist/index.html') + '?raf=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
  headless: 'shell', defaultViewport: { width: 800, height: 600 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });

// measure raw rAF over 2 seconds
const res = await page.evaluate(() => new Promise(resolve => {
  let n = 0;
  const t0 = performance.now();
  function f() {
    n++;
    if (performance.now() - t0 < 2000) requestAnimationFrame(f);
    else resolve({ n, ms: performance.now() - t0 });
  }
  requestAnimationFrame(f);
}));
console.log('raw rAF', res, '=> fps', (res.n / (res.ms/1000)).toFixed(1));

// start game and measure fps counter over time
await page.evaluate(() => { window.__game.start(); });
await new Promise(r => setTimeout(r, 4000));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 3000));
const a = await page.evaluate(() => window.__game.state().fps);
await new Promise(r => setTimeout(r, 2000));
const b = await page.evaluate(() => window.__game.state().fps);
console.log('game fps', a, '->', b);

// fire test with longer wait for sniper draw+cd
await page.evaluate(() => window.__game.setFire(true));
await new Promise(r => setTimeout(r, 3000));
await page.evaluate(() => window.__game.setFire(false));
const st = await page.evaluate(() => window.__game.state());
console.log('after 3s fire', JSON.stringify({ammo: st.weapon.ammo, score: st.score, wave: st.wave, en: st.enemies}));
await browser.close();
