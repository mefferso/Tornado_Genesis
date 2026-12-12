import { chromium, devices } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [baseURL, destination, mode] = process.argv.slice(2);
if (!baseURL || !destination || (mode && mode !== '--tour-only')) {
  throw new Error('Usage: node tests/capture-visual.mjs <lab-url> <output-directory> [--tour-only]');
}
await mkdir(destination, { recursive: true });
const executablePath = process.env.LAB_CHROMIUM;
const browser = await chromium.launch({
  executablePath,
  channel: executablePath ? undefined : 'chromium',
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const samples = [];
const stopNames = ['supercell', 'updraft', 'wall', 'tornado', 'decay'];
try {
  for (const mobile of [false, true]) {
    const options = mobile ? { ...devices['iPhone 13'], deviceScaleFactor: 1 } : {
      viewport: { width: 1440, height: 900 },
    };
    const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => console.error(error.message));
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
    await page.goto(baseURL);
    await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 });
    if (await page.locator('#viewport-error').isVisible()) throw new Error('WebGL rendering unavailable');
    const scene = page.locator('#viewport');
    const hasTour = await page.locator('#open-lab').count();
    const suffix = mobile ? '-mobile' : '';
    if (mode !== '--tour-only') {
      if (hasTour) await page.locator('#open-lab').click();
      await page.locator('#quality').selectOption('Low');
      const cases = mobile ? [
        ['survey', 3540, 'survey', '8.100 km AGL'], ['tornado', 4200, 'mature', '190 m AGL'],
      ] : [
        ['survey', 3540, 'survey', '8.100 km AGL'], ['survey', 4200, 'mature-survey', '8.100 km AGL'],
        ['inflow', 3120, 'updraft', '2.800 km AGL'], ['wall', 3540, 'wall', '105 m AGL'],
        ['tornado', 4050, 'developing', '190 m AGL'], ['tornado', 4200, 'mature', '190 m AGL'],
        ['tornado', 4920, 'decay', '190 m AGL'],
      ];
      for (const [camera, time, name, altitude] of cases) {
        await page.locator('#seek').fill(String(time));
        await page.locator('#camera').selectOption(camera);
        await page.waitForFunction(altitude =>
          document.querySelector('#view-alt').textContent === altitude, altitude, { timeout: 25000 });
        await scene.scrollIntoViewIfNeeded();
        await page.waitForTimeout(1100);
        await scene.screenshot({ path: resolve(destination, name + suffix + '.png'), timeout: 25000 });
        if (name === 'survey' || name === 'mature') {
          const stats = await page.evaluate(() => new Promise((resolve, reject) => {
            const values = [];
            const timeout = setTimeout(() => {
              observer.disconnect();
              reject(new Error('Timed out collecting frame-rate samples'));
            }, 45000);
            const observer = new MutationObserver(mutations => {
              for (const mutation of mutations) {
                const fps = parseFloat(mutation.target.textContent);
                if (Number.isFinite(fps)) values.push(fps);
              }
              if (values.length < 5) return;
              clearTimeout(timeout);
              observer.disconnect();
              const canvas = document.querySelector('#storm');
              resolve({ values, backing: [canvas.width, canvas.height], viewport: [canvas.clientWidth, canvas.clientHeight] });
            });
            observer.observe(document.querySelector('#fps'), { childList: true });
          }));
          samples.push({ name: name + suffix, ...stats });
        }
        console.log(name + suffix);
      }
    }
    if (hasTour) {
      if (mode === '--tour-only') {
        await page.screenshot({ path: resolve(destination, 'welcome' + suffix + '.png') });
        await page.locator('#start-tour').click();
      } else await page.locator('#reopen-tour').click();
      for (const [index, stop] of stopNames.entries()) {
        await page.waitForTimeout(1400);
        await page.screenshot({ path: resolve(destination, 'tour-' + (index + 1) + suffix + '.png'), timeout: 35000 });
        if (!mobile) await scene.screenshot({ path: resolve(destination, 'still-' + stop + '.png'), timeout: 35000 });
        if (stop === 'tornado') {
          if (await page.locator('#tour-late').count()) {
            await page.locator('#tour-late').click();
            await page.waitForTimeout(1100);
            await page.screenshot({ path: resolve(destination, 'tour-mature' + suffix + '.png'), timeout: 35000 });
          }
          await page.locator('#tour-wind').check();
          await page.waitForTimeout(1100);
          await page.screenshot({ path: resolve(destination, 'tour-wind' + suffix + '.png'), timeout: 35000 });
          if (!mobile) await scene.screenshot({ path: resolve(destination, 'still-tornado-wind.png'), timeout: 35000 });
        }
        if (index < stopNames.length - 1) await page.locator('#tour-next').click();
        console.log('tour-' + stop + suffix);
      }
    }
    await context.close();
  }
  if (samples.length) await writeFile(resolve(destination, 'performance.json'), JSON.stringify(samples, null, 2));
} finally {
  await browser.close();
}
