import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
import fs from 'fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const url = 'file://' + path.resolve('dist/index.html') + '?play=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  headless: 'shell', defaultViewport: { width: 960, height: 540 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,200)); });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });

// low quality before start
await page.evaluate(() => {
  window.__game.setSetting('quality', 'low');
  window.__game.setSetting('shadows', false);
  window.__game.setSetting('resolutionScale', 0.6);
  window.__game.setSetting('showFps', true);
});

await page.evaluate(() => window.__game.start({ map: 'arena' }));
// wait until playing (tutorial auto-shows)
await page.waitForFunction(() => window.__game.state().state === 'paused' || window.__game.state().state === 'playing', { timeout: 30000 });
await new Promise(r => setTimeout(r, 2000));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });

// wait for playing ticks
await page.waitForFunction(() => (window.__game.tickN() || 0) > 5, { timeout: 20000 }).catch(() => {});
let st = await page.evaluate(() => window.__game.state());
console.log('A', JSON.stringify({tick: st.debug.tickN, raf: st.debug.rafN, wave: st.wave, en: st.enemies, fps: st.fps, state: st.state}));

// wait more for invuln to expire + draw
await page.evaluate(() => { window.__game.skipDraw(); window.__game.setGod(true); });
await new Promise(r => setTimeout(r, 3000));
st = await page.evaluate(() => window.__game.state());
console.log('B', JSON.stringify({tick: st.debug.tickN, wave: st.wave, en: st.enemies, fps: st.fps, ammo: st.weapon.ammo, spawnQ: st.debug.spawnQ}));

// force spawn and kill
await page.evaluate(() => { window.__game.spawn('grunt'); window.__game.spawn('runner'); });
await new Promise(r => setTimeout(r, 1500));
st = await page.evaluate(() => window.__game.state());
console.log('C', JSON.stringify({en: st.enemies, wave: st.wave}));

// fire
await page.evaluate(() => { window.__game.skipDraw(); window.__game.setFire(true); });
await new Promise(r => setTimeout(r, 2000));
await page.evaluate(() => window.__game.setFire(false));
st = await page.evaluate(() => window.__game.state());
console.log('D', JSON.stringify({ammo: st.weapon.ammo, score: st.score, kills: st.kills, tick: st.debug.tickN}));

await page.screenshot({ path: '/tmp/shots/v2-play.png' });
console.log('shot play');

// dungeon
await page.evaluate(() => window.__game.start({ map: 'dungeon' }));
await page.waitForFunction(() => window.__game.state().state === 'paused' || window.__game.state().state === 'playing', { timeout: 30000 });
await new Promise(r => setTimeout(r, 1500));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 4000));
st = await page.evaluate(() => window.__game.state());
console.log('E', JSON.stringify({map: st.mapId, coll: st.colliders, tick: st.debug.tickN, wave: st.wave, en: st.enemies}));
await page.screenshot({ path: '/tmp/shots/v2-dungeon-play.png' });
console.log('shot dungeon-play');

console.log('ERRORS', errors.length, errors.slice(0,5));
await browser.close();
console.log('DONE');
