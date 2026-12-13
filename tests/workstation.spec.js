import { expect, test } from '@playwright/test';

test('production assets, rendered views, camera, slicing, and timeline', async ({ page }, testInfo) => {
  const errors = [];
  const assets = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.location().url + ' ' + message.text());
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.includes('/assets/')) assets.push([url.pathname, response.status()]);
  });
  const response = await page.goto('./');
  expect(response.ok()).toBe(true);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#viewport-error')).toBeHidden();
  await page.getByRole('button', { name: 'Open full lab' }).click();
  // SwiftShader throughput differs across hosted runners. Exercise the low-cost
  // render path before waiting for the frame-rate counter to accumulate samples.
  await page.locator('#quality').selectOption('Low');
  await expect(page.locator('#fps')).toContainText(/\d+(\.\d+)? FPS/, { timeout: 25000 });
  expect(assets).toHaveLength(2);
  expect(assets.every(([path,status]) => path.startsWith('/Tornado_Genesis/assets/') && status === 200)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('full-supercell.png') });
  await page.locator('#stage').selectOption('10');
  await expect(page.locator('#time')).toHaveText('70:00');
  await expect(page.locator('#story-title')).toHaveText('A surface-connected vortex');
  await expect(page.locator('#camera')).toHaveValue('survey');
  await expect(page.locator('#view-alt')).toHaveText('8.100 km AGL');
  await page.locator('#camera').selectOption('tornado');
  await expect(page.locator('#view-alt')).toHaveText('190 m AGL', { timeout: 15000 });
  await page.locator('#suggested').click();
  await expect(page.locator('#slice')).toBeChecked();
  await expect(page.locator('#slice-alt')).toHaveValue('25');
  await expect(page.locator('#slice-map')).toBeVisible();
  await page.locator('#slice-map').focus();
  await expect(page.locator('#probe')).toContainText('s⁻¹');
  await page.locator('#slice-preset').selectOption('10');
  await expect(page.locator('#slice-alt')).toHaveValue('10');
  await expect(page.locator('#view-alt')).toHaveText('190 m AGL');
  await page.locator('#clip').selectOption('1');
  await page.locator('#field').selectOption('stretching');
  await expect(page.locator('#legend')).toContainText('s⁻²');
  await page.locator('#clouds').uncheck();
  await page.locator('#slice').uncheck();
  await expect(page.locator('#slice-map')).toBeHidden();
  await page.locator('#clouds').check();
  await page.locator('#clip').selectOption('0');
  await page.locator('#seek').fill('4380');
  await expect(page.locator('#time')).toHaveText('73:00');
  await page.screenshot({ path: testInfo.outputPath('tornado-close.png') });
  await page.locator('#stage').selectOption('9');
  await page.locator('#stage').selectOption('10');
  await page.locator('#navigation').selectOption('fly');
  await page.locator('#camera-alt').fill('40');
  await page.locator('#camera-alt').press('Tab');
  await expect(page.locator('#view-alt')).toHaveText('40 m AGL');
  await page.locator('#storm').focus();
  await page.keyboard.down('e');
  await expect(page.locator('#view-alt')).not.toHaveText('40 m AGL');
  await page.keyboard.up('e');
  await page.locator('#back').click();
  await expect(page.locator('#time')).toHaveText('69:50');
  await expect(page.locator('#story-title')).toHaveText('Circulation precedes condensation');
  await page.locator('#next').click();
  await expect(page.locator('#time')).toHaveText('70:00');
  await page.locator('#play').click();
  await expect(page.locator('#time')).not.toHaveText('70:00');
  await page.locator('#play').click();
  await page.locator('#restart').click();
  await expect(page.locator('#time')).toHaveText('00:00');
  await expect(page.locator('#story-title')).toHaveText('Before the storm');
  expect(errors).toEqual([]);
});

test('mobile layout keeps the viewport and controls reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#viewport-error')).toBeHidden();
  await page.getByRole('button', { name: 'Open full lab' }).click();
  await expect(page.locator('#storm')).toBeVisible();
  await page.locator('#stage').selectOption('0');
  await expect(page.locator('#story-title')).toHaveText('Before the storm');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('workspace modes, 2 m camera, guided stops, and 3D fields preserve the timeline', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('./');
  await page.getByRole('button', { name: 'Open full lab' }).click();
  await page.locator('#quality').selectOption('Low');
  await page.locator('#camera').selectOption('eye');
  await expect(page.locator('#view-alt')).toHaveText('2 m AGL', { timeout: 25000 });
  await page.locator('#mode-select').selectOption('science');
  await expect(page.locator('#iso-enable')).toBeChecked();
  await expect(page.locator('#clouds')).not.toBeChecked();
  await expect(page.locator('#time')).toHaveText('59:00');
  await expect(page.locator('#view-alt')).toHaveText('2 m AGL');
  await page.locator('#mode-select').selectOption('hybrid');
  await expect(page.locator('#clouds')).toBeChecked();
  await page.locator('#xray').uncheck();
  await page.locator('#flow-top').fill('500');
  await page.locator('#flow-mode').selectOption('parcel');
  await expect(page.locator('#flow-caption')).toContainText('evolving storm-relative');
  await page.locator('#hide-panels').click();
  await expect(page.locator('#layer-panel')).toBeHidden();
  await page.locator('#show-panels').click();
  await page.locator('#guide').click();
  await expect(page.locator('#guide-progress')).toContainText('1 / 10');
  await page.locator('#guide-next').click();
  await expect(page.locator('#time')).toHaveText('14:00');
  await expect(page.locator('#iso-field')).toHaveValue('tilting');
  await page.locator('#guide').click();
  await page.locator('#camera').selectOption('roof');
  await expect(page.locator('#view-alt')).toHaveText('22.000 km AGL', { timeout: 25000 });
  await page.locator('#camera-tools summary').click();
  await page.locator('#save-bookmark').click();
  await page.locator('#camera').selectOption('eye');
  await expect(page.locator('#view-alt')).toHaveText('2 m AGL', { timeout: 25000 });
  await page.locator('#restore-bookmark').click();
  await expect(page.locator('#view-alt')).toHaveText('22.000 km AGL');
  await expect(page.locator('#time')).toHaveText('14:00');
  expect(errors).toEqual([]);
});

test('one-action tour frames each stop and keeps the full lab state', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('./');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#stage')).toBeHidden();
  await page.getByRole('button', { name: 'Start the tour' }).click();
  await expect(page.getByRole('heading', { name: 'See the whole supercell' })).toBeFocused();
  await expect(page.locator('#tour-time')).toHaveText('46:00');
  for (const name of ['survey', 'mesocyclone', 'wall-cloud']) {
    await page.waitForTimeout(900);
    await page.locator('#viewport').screenshot({ path: testInfo.outputPath('photo-' + name + '.png') });
    if (name !== 'wall-cloud') await page.locator('#tour-next').click();
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('#tour-flow')).not.toBeChecked();
  await page.locator('#tour-flow').check();
  await page.locator('#tour-next').click();
  await expect(page.locator('#tour-time')).toHaveText('66:00');
  await expect(page.locator('#tour-play')).toHaveText('Watch it form');
  await expect(page.locator('#tour-story')).toContainText('Dust is already spinning');
  const initialFraming = await page.locator('#storm').boundingBox();
  await page.locator('#tour-wind').check();
  expect(await page.locator('#storm').boundingBox()).toEqual(initialFraming);
  await expect(page.locator('#tour-story')).toContainText('Wind extends outside the rings');
  await expect(page.locator('#tour-time')).toHaveText('66:00');
  await expect(page.locator('#tornado-wind')).toBeChecked();
  await expect(page.locator('#dust')).toBeChecked();
  await page.locator('#tour-late').click();
  await expect(page.locator('#tour-time')).toHaveText('70:00');
  await page.locator('#tour-wind').uncheck();
  await expect(page.locator('#tour-time')).toHaveText('70:00');
  await page.locator('#tour-center').click();
  await expect(page.locator('#tour-time')).toHaveText('70:00');
  await page.locator('#tour-replay').click();
  await expect(page.locator('#tour-play')).toHaveText('Pause');
  await page.locator('#tour-play').click();
  await expect(page.locator('#tour-play')).toHaveText('Watch it form');
  await page.locator('#tour-next').click();
  await expect(page.locator('#tour-time')).toHaveText('82:00');
  await page.locator('#tour-wind').check();
  await expect(page.locator('#tour-time')).toHaveText('82:00');
  await expect(page.locator('#tour-next')).toHaveText('Finish');
  await page.locator('#open-lab').click();
  await expect(page.locator('#time')).toHaveText('59:00');
  await page.locator('#quality').selectOption('Low');
  await page.locator('#stage').selectOption('10');
  await page.locator('#camera').selectOption('tornado');
  await expect(page.locator('#view-alt')).toHaveText('190 m AGL');
  await page.locator('#funnel').uncheck();
  await page.getByRole('button', { name: 'Resume introduction' }).click();
  await expect(page.locator('#tour-time')).toHaveText('82:00');
  await expect(page.locator('#tour-wind')).toBeChecked();
  await page.locator('#tour-next').click();
  await expect(page.getByRole('heading', { name: 'Tour complete' })).toBeVisible();
  await page.locator('#start-tour').click();
  await expect(page.locator('#tour-time')).toHaveText('46:00');
  await page.locator('#open-lab').click();
  await expect(page.locator('#time')).toHaveText('70:00');
  await expect(page.locator('#view-alt')).toHaveText('190 m AGL');
  await expect(page.locator('#funnel')).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('phone tour keeps the scene visible and supports touch orbit and pinch', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.locator('#loading')).toBeHidden();
    await page.locator('#start-tour').tap();
    for (let i = 0; i < 3; i++) await page.locator('#tour-next').tap();
    await page.locator('#tour-replay').tap();
    await expect(page.locator('#tour-time')).toHaveText('66:00');
    await expect(page.locator('#tour-play')).toHaveText('Watch it form');
    await page.locator('#tour-back').tap();
    await page.locator('#tour-next').tap();
    const canvas = page.locator('#storm');
    const rect = await canvas.boundingBox();
    expect(rect.height).toBeGreaterThan(420);
    await expect(page.locator('#tour-next')).toBeInViewport({ ratio: 1 });
    await page.locator('#tour-look summary').tap();
    await expect(page.locator('#tour-story')).toBeHidden();
    const session = await context.newCDPSession(page);
    const touch = (type, points = []) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
    const shot = () => canvas.screenshot();
    const [x, y] = [Math.round(rect.width / 2), Math.round(rect.y + rect.height / 2)];
    const initial = await shot();
    await touch('touchStart', [[x,y]]);
    await touch('touchMove', [[x+48,y+29]]);
    await touch('touchEnd');
    await expect.poll(async () => (await shot()).equals(initial)).toBe(false);
    const orbited = await shot();
    await touch('touchStart', [[x-35,y],[x+35,y]]);
    await touch('touchMove', [[x-75,y],[x+75,y]]);
    await touch('touchEnd');
    await expect.poll(async () => (await shot()).equals(orbited)).toBe(false);
    await expect(page.locator('#tour-time')).toHaveText('66:00');
    const zoomed = await shot();
    await page.locator('#tour-center').tap();
    await expect.poll(async () => (await shot()).equals(zoomed)).toBe(false);
    await expect(page.locator('#tour-time')).toHaveText('66:00');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  } finally {
    await context.close();
  }
});

test('missing WebGL 2 provides the full still-image tour', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (name, ...args) {
      return name === 'webgl2' ? null : original.call(this, name, ...args);
    };
  });
  await page.goto('./');
  await expect(page.locator('#viewport-error')).toContainText('Interactive 3D is unavailable');
  await expect(page.locator('#storm')).toBeHidden();
  await expect(page.locator('#open-lab')).toBeDisabled();
  await page.locator('#start-tour').click();
  await expect(page.locator('#tour-play')).toBeHidden();
  await expect(page.locator('#welcome-help')).not.toContainText('Drag');
  const assertStill = async name => {
    const img = page.locator('#tour-image');
    await expect(img).toHaveAttribute('src', new RegExp('/' + name + '\\.webp$'));
    await expect.poll(() => img.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
  };
  for (const name of ['supercell', 'updraft', 'wall', 'tornado-early', 'decay']) {
    await assertStill(name);
    await expect(page.locator('#tour-story')).not.toContainText(/Replay|Play this|Show air paths/);
    if (name === 'tornado-early' || name === 'decay') {
      await page.locator('#tour-wind').check();
      await assertStill(name + '-wind');
      if (name === 'tornado-early') {
        for (const [width,height] of [[320,568],[375,667],[390,844],[844,390],[720,450]]) {
          await page.setViewportSize({width,height});
          for (const open of [true,false]) {
            await page.locator('#tour-look').evaluate((node,show) => node.open = show, open);
            const imageHeight = await page.locator('#tour-image').evaluate(img =>
              Math.min(img.clientHeight, img.clientWidth * img.naturalHeight / img.naturalWidth));
            expect(imageHeight).toBeGreaterThanOrEqual(140);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            await page.locator('#tour-next').scrollIntoViewIfNeeded();
            await expect(page.locator('#tour-next')).toBeInViewport();
          }
        }
      }
      await page.locator('#tour-late').click();
      const milestone = name === 'tornado-early' ? 'tornado' : 'decay-late';
      await assertStill(milestone + '-wind');
      await page.locator('#tour-wind').uncheck();
      await assertStill(milestone);
    }
    if (name !== 'decay') await page.locator('#tour-next').click();
  }
});

test('compact interactive tour preserves scene size and reachable controls', async ({ page }) => {
  await page.goto('./');
  await page.locator('#start-tour').click();
  for (let i = 0; i < 3; i++) await page.locator('#tour-next').click();
  await page.locator('#tour-wind').check();
  for (const [width,height] of [[320,568],[375,667],[390,844],[844,390],[720,450]]) {
    await page.setViewportSize({width,height});
    for (const open of [true,false]) {
      await page.locator('#tour-look').evaluate((node,show) => node.open = show, open);
      expect((await page.locator('#storm').boundingBox()).height).toBeGreaterThanOrEqual(240);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await page.locator('.tour-controls > button').evaluateAll(buttons =>
        buttons.every(button => button.scrollWidth <= button.clientWidth + 1))).toBe(true);
      await page.locator('#tour-next').scrollIntoViewIfNeeded();
      await expect(page.locator('#tour-next')).toBeInViewport();
    }
  }
});

test('the paused introduction idles the renderer and wakes for navigation and overlays', async ({ page }) => {
  await page.addInitScript(() => {
    window.tourDraws = 0;
    for (const name of ['drawArrays', 'drawElements']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) {
        window.tourDraws++;
        return original.apply(this, args);
      };
    }
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await page.locator('#start-tour').click();
  for (let stop = 0; stop < 3; stop++) await page.locator('#tour-next').click();
  await expect(page.locator('#tour-time')).toHaveText('66:00');
  await expect.poll(() => page.evaluate(() => window.tourDraws)).toBeGreaterThan(0);
  const stable = async () => page.evaluate(async () => {
    const start = window.tourDraws;
    await new Promise(resolve => setTimeout(resolve, 300));
    return start === window.tourDraws;
  });
  await expect.poll(stable).toBe(true);
  const baseline = await page.evaluate(() => window.tourDraws);
  await page.locator('#tour-wind').check();
  await expect.poll(() => page.evaluate(() => window.tourDraws)).toBeGreaterThan(baseline);
  await expect(page.locator('#tour-time')).toHaveText('66:00');
  await expect.poll(stable).toBe(true);
});
