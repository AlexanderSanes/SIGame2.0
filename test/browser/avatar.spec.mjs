import { devices, expect, test } from '@playwright/test';

const photoLimit = 5 * 1024 * 1024;

test('фото из камеры до 5 МБ кадрируется пальцем и сохраняется при входе', async ({ page: host, browser, baseURL }) => {
  await host.goto('/');
  await host.getByRole('button', { name: 'Создать комнату' }).click();
  const joinLink = host.locator('#join-link');
  await expect(joinLink).toHaveAttribute('href', /\/player\/\?room=/);
  const phone = await browser.newContext({ ...devices['iPhone 13'], baseURL });
  try {
    const player = await phone.newPage();
    await player.goto(await joinLink.getAttribute('href'));
    const jpeg = Buffer.from(await player.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#dc242c';
      ctx.fillRect(0, 0, 360, 360);
      ctx.fillStyle = '#1a4ad6';
      ctx.fillRect(360, 0, 360, 360);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    }), 'base64');
    const photo = (size) => {
      const buffer = Buffer.alloc(size);
      jpeg.copy(buffer);
      return { name: 'IMG_1234.JPG', mimeType: 'application/octet-stream', buffer };
    };
    const file = player.locator('#avatar-input');
    const dialog = player.getByRole('dialog', { name: 'Кадрирование аватарки' });
    await file.setInputFiles(photo(photoLimit + 1));
    await expect(player.locator('#error')).toHaveText('Фото должно быть не больше 5 МБ.');
    await expect(dialog).toBeHidden();

    await file.setInputFiles(photo(photoLimit));
    await expect(dialog).toBeVisible();
    const pixel = (id) => player.locator(id).evaluate((canvas) => Array.from(canvas.getContext('2d').getImageData(192, 128, 1, 1).data));
    const before = await pixel('#avatar-crop-canvas');
    expect(before[2]).toBeGreaterThan(before[0]);

    const stage = await player.locator('#avatar-stage').boundingBox();
    const touch = { x: stage.x + stage.width * 0.2, y: stage.y + stage.height / 2 };
    const cdp = await phone.newCDPSession(player);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...touch, x: touch.x + stage.width * 0.55 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await pixel('#avatar-crop-canvas');
    expect(after[0]).toBeGreaterThan(after[2]);
    await player.getByRole('slider', { name: 'Масштаб' }).fill('1.5');
    await player.getByRole('button', { name: 'Применить' }).click();
    await expect(dialog).toBeHidden();

    const preview = await pixel('#avatar-canvas');
    expect(preview[0]).toBeGreaterThan(preview[2]);
    await player.getByRole('button', { name: 'Изменить кадр' }).click();
    await expect(player.getByRole('slider', { name: 'Масштаб' })).toHaveValue('1.5');
    await player.getByRole('slider', { name: 'Масштаб' }).fill('1');
    await player.getByRole('button', { name: 'Отмена' }).click();
    expect(await pixel('#avatar-canvas')).toEqual(preview);

    await player.getByPlaceholder(/Твой ник/).fill('Фотограф');
    await player.getByRole('button', { name: 'Войти в игру' }).click();
    await expect(player.getByRole('heading', { name: 'Ты в игре, Фотограф!' })).toBeVisible();
    const saved = player.locator('#player-list img');
    await expect(saved).toHaveAttribute('src', /^\/avatars\/.*\.jpg$/);
    const result = await saved.evaluate(async (image) => {
      await image.decode();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return { width: image.naturalWidth, height: image.naturalHeight, color: Array.from(ctx.getImageData(192, 128, 1, 1).data) };
    });
    expect([result.width, result.height]).toEqual([256, 256]);
    expect(result.color[0]).toBeGreaterThan(result.color[2]);

    const board = await host.context().newPage();
    await board.goto(await host.getByRole('link', { name: 'Открыть табло' }).getAttribute('href'));
    const boardAvatar = board.locator('#score-strip img');
    await expect(boardAvatar).toHaveCSS('width', '200px');
    await expect(boardAvatar).toHaveCSS('height', '200px');
    await board.setViewportSize({ width: 390, height: 640 });
    await expect(boardAvatar).toHaveCSS('width', '72px');
  } finally {
    await phone.close();
  }
});

test('ползунки громкости выровнены на узком экране', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/player/?room=AAAAA');
  await page.getByText('Звук и связь', { exact: true }).click();
  const effects = page.getByRole('slider', { name: 'Эффекты' });
  const media = page.getByRole('slider', { name: 'Медиа' });
  const [first, second] = await Promise.all([effects.boundingBox(), media.boundingBox()]);
  expect(first.x).toBeCloseTo(second.x);
  expect(first.width).toBeCloseTo(second.width);
  expect(first.y).toBeLessThan(second.y);
  await page.getByRole('button', { name: 'Проверить связь' }).click();
  await expect(page.getByRole('button', { name: /Задержка: \d+ мс/ })).toBeVisible();
});
