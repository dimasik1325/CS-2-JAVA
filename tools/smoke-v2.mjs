import puppeteer from 'puppeteer-core';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const chromium = require('@sparticuz/chromium');

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--no-sandbox', '--disable-setuid-sandbox'],
  headless: 'shell',
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push('CON: ' + msg.text());
});

await page.goto('file:///home/user/CS-2-JAVA/dist/index.html', { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game && window.__game.state, { timeout: 30000 });

// start game
await page.evaluate(() => window.__game.start({ map: 'arena', difficulty: 'normal' }));
await new Promise(r => setTimeout(r, 2500));
// skip tutorial if shown
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 1500));

const state1 = await page.evaluate(() => window.__game.state());
console.log('STATE1', JSON.stringify(state1, null, 1));
console.log('ERRORS', errors.slice(0, 15));

// spawn enemies
await page.evaluate(() => { window.__game.spawn('grunt'); window.__game.spawn('runner'); });
await new Promise(r => setTimeout(r, 800));
const state2 = await page.evaluate(() => window.__game.state());
console.log('ENEMIES', state2.enemies);

// fire
await page.evaluate(() => { window.__game.look(0, 0); window.__game.fireOnce(); });
await new Promise(r => setTimeout(r, 500));
const state3 = await page.evaluate(() => window.__game.state());
console.log('AFTER FIRE', state3.weapon);

// dungeon map
await page.evaluate(() => window.__game.loadMap('dungeon'));
await new Promise(r => setTimeout(r, 2500));
const state4 = await page.evaluate(() => window.__game.state());
console.log('DUNGEON', state4.mapId, 'colliders', state4.colliders, 'spawns', state4.spawnPoints);

// screenshot
await page.screenshot({ path: '/tmp/shots/v2-dungeon.png' });

console.log('TOTAL ERRORS', errors.length);
if (errors.length) console.log(errors.join('\n'));
await browser.close();
