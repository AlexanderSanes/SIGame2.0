import { expect, test } from '@playwright/test';

test('встроенный YouTube получает origin без пути комнаты', async ({ page, baseURL }) => {
  const embed = 'https://www.youtube-nocookie.com/embed/**';
  await page.route(embed, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/player/?room=AAAAA');
  const request = page.waitForRequest(embed);
  await page.evaluate(async () => {
    const { renderMedia } = await import('/shared/media.js');
    const container = document.createElement('div');
    document.body.append(container);
    renderMedia(container, [{ type: 'youtube', src: 'https://youtu.be/dQw4w9WgXcQ' }]);
  });
  expect(await (await request).headerValue('referer')).toBe(`${baseURL}/`);
});
