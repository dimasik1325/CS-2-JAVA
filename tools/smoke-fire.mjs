import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import path from 'path';
const url = 'file://' + path.resolve('dist/index.html') + '?fire=1';
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
  headless: 'shell', defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('ERR', e.message));
page.on('console', m => { if (m.type()==='error') console.log('CON', m.text()); });
await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => window.__game, { timeout: 30000 });
await page.evaluate(() => window.__game.start());
await new Promise(r => setTimeout(r, 4000));
await page.evaluate(() => { try { window.__game.tutorialDone(); } catch(e){} });
await new Promise(r => setTimeout(r, 1500));

const before = await page.evaluate(() => window.__game.state());
console.log('before', before.weapon.id, before.weapon.ammo, 'draw?');

// multiple fire attempts
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => { window.__game.setFire(true); });
  await new Promise(r => setTimeout(r, 400));
  await page.evaluate(() => { window.__game.setFire(false); });
  await new Promise(r => setTimeout(r, 500));
}
const after = await page.evaluate(() => window.__game.state());
console.log('after', after.weapon && after.weapon.ammo, 'score', after.score, 'enemies', after.enemies);

// try switch to ak47 and auto fire
await page.evaluate(() => window.__game.switchWeapon('primary'));
// unlock and equip ak
const r = await page.evaluate(() => {
  window.__game.unlockAll();
  return true;
});
await page.evaluate(() => window.__game.switchWeapon('secondary'));
await new Promise(r => setTimeout(r, 600));
const w2 = await page.evaluate(() => window.__game.state().weapon);
console.log('after switch', w2);

await page.evaluate(() => window.__game.setFire(true));
await new Promise(r => setTimeout(r, 1500));
await page.evaluate(() => window.__game.setFire(false));
const after2 = await page.evaluate(() => window.__game.state());
console.log('after autofire', after2.weapon && after2.weapon.ammo, 'score', after2.score, 'kills', after2.kills);
await browser.close();
