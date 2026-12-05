import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html') + '?deep=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  headless: 'shell', defaultViewport: { width: 800, height: 600 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
page.on('console', m => { const t=m.text(); if(m.type()==='error'||t.includes('fail')||t.includes('Error')) console.log('['+m.type()+']', t.slice(0,300)); });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });

// patch: watch startRun
await page.evaluate(() => {
  window.__errs = [];
  const orig = console.error;
  console.error = (...a) => { window.__errs.push(a.map(String).join(' ')); orig(...a); };
  window.addEventListener('error', e => window.__errs.push('win:' + e.message));
});

await page.evaluate(() => window.__game.start());
// poll state during load
for (let i = 0; i < 8; i++) {
  await new Promise(r => setTimeout(r, 700));
  const s = await page.evaluate(() => {
    const st = window.__game.state();
    return { t: Date.now()%100000, run: st.running, state: st.state, wave: st.wave, en: st.enemies, map: st.mapId, coll: st.colliders, props: st.props };
  });
  console.log('poll', i, JSON.stringify(s));
}
const errs = await page.evaluate(() => window.__errs);
console.log('ERRS', errs);

// After load, check director directly via side effects: killAll / skipWave
const r = await page.evaluate(() => {
  try { window.__game.tutorialDone(); } catch(e) {}
  const killed = window.__game.killAll();
  const st = window.__game.state();
  return { killed, wave: st.wave, en: st.enemies, state: st.state, run: st.running };
});
console.log('after tutorial+kill', r);

await new Promise(r => setTimeout(r, 2000));
const s2 = await page.evaluate(() => window.__game.state());
console.log('later', JSON.stringify({wave: s2.wave, en: s2.enemies, state: s2.state, score: s2.score, kills: s2.kills}));

// try fire via weapon debug
const fire = await page.evaluate(() => {
  const s = window.__game.state();
  window.__game.setFire(true);
  return { ammo: s.weapon && s.weapon.ammo, id: s.weapon && s.weapon.id };
});
console.log('fire start', fire);
await new Promise(r => setTimeout(r, 1000));
await page.evaluate(() => window.__game.setFire(false));
const s3 = await page.evaluate(() => window.__game.state());
console.log('after fire', JSON.stringify({ammo: s3.weapon && s3.weapon.ammo, score: s3.score}));

await browser.close();
