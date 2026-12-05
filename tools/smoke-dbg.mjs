import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html') + '?dbg=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  headless: 'shell', defaultViewport: { width: 800, height: 600 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
page.on('console', m => { if (m.type()==='error') console.log('CON', m.text().slice(0,400)); });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });
await page.evaluate(() => window.__game.start());
await new Promise(r => setTimeout(r, 5000));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 2500));

const s1 = await page.evaluate(() => window.__game.state());
console.log('S1 debug', JSON.stringify(s1.debug), 'state', s1.state, 'run', s1.running);

await page.evaluate(() => window.__game.setFire(true));
await new Promise(r => setTimeout(r, 800));
const s2 = await page.evaluate(() => window.__game.state());
console.log('FIRE debug', JSON.stringify(s2.debug), 'ammo', s2.weapon.ammo);
await page.evaluate(() => window.__game.setFire(false));

// damage
const d = await page.evaluate(() => {
  const r = window.__game.damage(30);
  const s = window.__game.state();
  return { ret: r, hp: s.hp, invuln: s.debug.invuln, god: s.debug.god, alive: s.debug.alive, gt: s.debug.gameTime };
});
console.log('DMG', d);
await browser.close();
