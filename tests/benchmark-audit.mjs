import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';

const [url, out] = process.argv.slice(2);
if (!url || !out) throw new Error('Usage: node tests/benchmark-audit.mjs <lab-url> <results.json>');
const executablePath = process.env.LAB_CHROMIUM;
const browser = await chromium.launch({
  executablePath,
  channel: executablePath ? undefined : 'chromium',
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const cases = [
  { name: 'low-survey', camera: 'survey', time: 2760 },
  { name: 'low-tornado', camera: 'tornado', time: 4200 },
  { name: 'balanced-tour' },
];
const results = [];

async function setup(page, scene) {
  await page.goto(url);
  if (scene.camera) {
    await page.locator('#open-lab').click();
    await page.locator('#quality').selectOption('Low');
    await page.locator('#seek').fill(String(scene.time));
    await page.locator('#camera').selectOption(scene.camera);
    return;
  }
  await page.locator('#start-tour').click();
  for (let i = 0; i < 3; i++) await page.locator('#tour-next').click();
  if (await page.locator('#tour-early').count()) {
    await page.locator('#tour-early').click();
    return;
  }
  // The audit baseline starts its rewind at 64 and has no 66:00 checkpoint.
  await page.locator('#tour-replay').click();
  await page.locator('#tour-play').click();
  await page.waitForFunction(() => parseInt(document.querySelector('#tour-time').textContent) >= 66, null,
    { timeout: 90000 });
  await page.locator('#tour-play').click();
}

async function measure(page, touring) {
  return page.evaluate(async touring => {
    const clock = document.querySelector(touring ? '#tour-time' : '#time');
    const canvas = document.querySelector('#storm');
    const readTime = () => clock.textContent.split(':').reduce((a, v) => a * 60 + Number(v), 0);
    const initial = readTime();
    const backing = [canvas.width, canvas.height];
    const start = performance.now();
    const play = document.querySelector('#tour-play');
    const wind = document.querySelector('#tour-wind');
    let playToClockMs = null;
    const observer = new MutationObserver(() => {
      if (playToClockMs === null && readTime() !== initial) playToClockMs = performance.now() - start;
    });
    if (touring) {
      observer.observe(clock, { childList: true });
      play.click();
    }
    const data = await new Promise(resolve => {
      let previous;
      const frames = [];
      function sample(now) {
        if (previous !== undefined) frames.push(now - previous);
        previous = now;
        if (now - start < 5400) {
          requestAnimationFrame(sample);
          return;
        }
        observer.disconnect();
        resolve({
          frames, initial, elapsed: now - start, advanced: readTime() - initial, backing,
          endBacking: [canvas.width, canvas.height], playToClockMs,
        });
      }
      requestAnimationFrame(sample);
    });
    if (touring) {
      if (play.getAttribute('aria-pressed') === 'true') play.click();
      const toggleStart = performance.now();
      wind.click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      data.toggleTwoFrameMs = performance.now() - toggleStart;
    }
    return data;
  }, touring);
}

try {
  for (const scene of cases) {
    for (let run = 1; run <= 3; run++) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      await setup(page, scene);
      await page.waitForTimeout(4200);
      const touring = !scene.camera;
      const data = await measure(page, touring);
      if (touring) {
        const box = await page.locator('#storm').boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const start = performance.now();
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 50, y + 16, { steps: 2 });
        await page.mouse.up();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        data.orbitTwoFrameMs = performance.now() - start;
      }
      results.push({ scene: scene.name, run, ...data });
      console.log(scene.name, run, data.frames.length, data.advanced, data.backing);
      await page.close();
    }
  }
  await writeFile(out, JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
