import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
import fs from 'fs';

fs.mkdirSync('/tmp/shots', { recursive: true });
const url = 'file://' + path.resolve('dist/index.html') + '?fast=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  headless: 'shell',
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

console.log('goto');
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });
console.log('ready, starting');
await page.evaluate(() => window.__game.start({ map: 'arena' }));
await new Promise(r => setTimeout(r, 4000));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 2000));

let st = await page.evaluate(() => window.__game.state());
console.log('S1', JSON.stringify({run: st.running, st: st.state, wave: st.wave, en: st.enemies, hp: st.hp, w: st.weapon && st.weapon.id, props: st.props, coll: st.colliders}));

// spawn + fire
await page.evaluate(() => { window.__game.spawn('grunt'); window.__game.spawn('tank'); });
await new Promise(r => setTimeout(r, 600));
await page.evaluate(() => { window.__game.look(0,0); window.__game.setFire(true); });
await new Promise(r => setTimeout(r, 800));
await page.evaluate(() => window.__game.setFire(false));
st = await page.evaluate(() => window.__game.state());
console.log('S2', JSON.stringify({en: st.enemies, ammo: st.weapon && st.weapon.ammo, score: st.score}));

await page.screenshot({ path: '/tmp/shots/v2-arena.png' });
console.log('shot arena');

// dungeon
await page.evaluate(() => window.__game.loadMap('dungeon'));
await new Promise(r => setTimeout(r, 3500));
st = await page.evaluate(() => window.__game.state());
console.log('S3', JSON.stringify({map: st.mapId, coll: st.colliders, spawns: st.spawnPoints}));
await page.screenshot({ path: '/tmp/shots/v2-dungeon.png' });
console.log('shot dungeon');

// wave spawn
await page.evaluate(() => window.__game.start({ map: 'dungeon' }));
await new Promise(r => setTimeout(r, 4000));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 3000));
st = await page.evaluate(() => window.__game.state());
console.log('S4', JSON.stringify({run: st.running, wave: st.wave, en: st.enemies, map: st.mapId}));
await page.screenshot({ path: '/tmp/shots/v2-dungeon-play.png' });

console.log('ERRORS', errors.length, errors.slice(0,8));
await browser.close();
console.log('DONE');
