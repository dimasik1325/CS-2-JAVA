import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html') + '?why=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  headless: 'shell', defaultViewport: { width: 800, height: 600 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERR', e.message));
page.on('console', m => { if (m.type()==='error') console.log('CON', m.text().slice(0,300)); });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });
await page.evaluate(() => window.__game.start());
await new Promise(r => setTimeout(r, 4500));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 1500));

// Expose deeper internals via a one-off probe that re-imports nothing —
// instead patch __game to report more by reading closure? Can't.
// So: check if setFire actually flips something observable by watching ammo over time with auto weapon.

// Unlock and force ak47 (auto)
await page.evaluate(() => {
  window.__game.unlockAll();
  // switch to secondary (pistol) then we need primary ak — equipLoadout not exposed;
  // use switchWeapon repeatedly
});
// The active weapon is sniper (last primary unlocked). Switch to secondary (pistol auto? no semi)
// Actually let's just fire many times by toggling fire edge for semi-auto

const log = [];
for (let i = 0; i < 6; i++) {
  await page.evaluate(() => window.__game.setFire(true));
  await new Promise(r => setTimeout(r, 250));
  await page.evaluate(() => window.__game.setFire(false));
  await new Promise(r => setTimeout(r, 250));
  const s = await page.evaluate(() => window.__game.state());
  log.push({ i, ammo: s.weapon && s.weapon.ammo, score: s.score, en: s.enemies, wave: s.wave, state: s.state, run: s.running });
}
console.log(JSON.stringify(log, null, 1));

// Check: is drawT/cooldown stuck? Try damage API to prove game logic works
const dmg = await page.evaluate(() => {
  const before = window.__game.state().hp;
  window.__game.damage(30);
  const after = window.__game.state().hp;
  return { before, after };
});
console.log('damage works?', dmg);

await browser.close();
