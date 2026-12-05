const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
(async () => {
  const browser = await puppeteer.launch({
    args: [...chromium.args, '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    executablePath: await chromium.executablePath(),
    headless: 'shell',
    defaultViewport: {width: 800, height: 600}
  });
  const page = await browser.newPage();
  page.on('console', m => console.log('CONSOLE:', m.text()));
  page.on('pageerror', e => console.log('PAGEERROR:', e.message));
  await page.setContent(`<canvas id="c"></canvas><script>
    const gl = document.getElementById('c').getContext('webgl2');
    window.RESULT = gl ? ('OK ' + gl.getParameter(gl.VERSION)) : 'NO WEBGL';
    if (gl) { gl.clearColor(1,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT); }
  </script>`);
  await new Promise(r => setTimeout(r, 500));
  console.log('WEBGL:', await page.evaluate(() => window.RESULT));
  await page.screenshot({path: '/tmp/wtest/shot.png'});
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
