import { devices, expect, test } from '@playwright/test';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const score = (page, nick) => page.locator('.score-chip').filter({ hasText: nick }).locator('.points');

async function join(page, nick) {
  await page.getByPlaceholder(/Твой ник/).fill(nick);
  await button(page, 'Войти в игру').click();
  await expect(page.getByRole('heading', { name: `Ты в игре, ${nick}!` })).toBeVisible();
}

async function choose(page, theme, price) {
  const row = page.locator('.board-row').filter({ hasText: theme });
  await button(row, String(price)).click();
}

async function stake(page, amount) {
  const special = page.locator('#special');
  await special.getByRole('spinbutton').fill(String(amount));
  await button(special, 'Поставить').click();
  await expect(special).toContainText(`Ставка принята: ${amount}`);
}

test('игрок и ведущий могут вернуться на главную с экрана ошибки', async ({ page, baseURL }) => {
  for (const url of ['/player/', '/host/']) {
    await page.goto(url);
    await page.getByRole('link', { name: 'На главную', exact: true }).click();
    await expect(page).toHaveURL(new URL('/', baseURL).href);
  }
});

test('табло показывает новое окно нажатия после ошибки и скрывает таймер по истечении времени', async ({ page: host, browser, baseURL }) => {
  const board = await host.context().newPage();
  const anna = await host.context().newPage();
  const boris = await browser.newPage({ baseURL });
  try {
    await host.goto('/');
    await host.getByLabel('Пакет вопросов').selectOption('test-pack');
    await button(host, 'Создать комнату').click();
    const joinLink = host.locator('#join-link');
    await expect(joinLink).toHaveAttribute('href', /\/player\/\?room=/);
    const url = await joinLink.getAttribute('href');
    await anna.goto(url);
    await join(anna, 'Анна');
    await boris.goto(url);
    await join(boris, 'Борис');
    await board.goto(await host.getByRole('link', { name: 'Открыть табло' }).getAttribute('href'));
    await host.getByLabel('Кнопка открыта, сек').fill('5');
    await button(host, 'Начать игру').click();
    await choose(host, 'География', 100);
    await button(host, 'Разрешить ответы').click();
    await button(anna, 'ОТВЕТИТЬ').click();
    const timer = board.getByRole('timer');
    await expect(timer).toBeHidden();
    await button(host, 'Неверно').click();
    await expect(timer).toHaveText(/^[1-5] с$/);
    await expect(button(host, 'Показать ответ')).toBeVisible({ timeout: 10000 });
    await expect(timer).toBeHidden();
  } finally {
    await boris.close();
  }
});

test('партия с двумя игроками от входа до итогов финала', async ({ page: host, browser, baseURL }) => {
  const annaContext = await browser.newContext({ ...devices['Pixel 7'], baseURL });
  const borisContext = await browser.newContext({ baseURL });
  try {
    const anna = await annaContext.newPage();
    const boris = await borisContext.newPage();
    const board = await host.context().newPage();

    await test.step('создать комнату и подключить участников', async () => {
      await host.goto('/');
      await host.getByLabel('Пакет вопросов').selectOption('test-pack-special');
      await button(host, 'Создать комнату').click();
      await expect(host.locator('#room-code')).toHaveText(/^[A-Z0-9]{5}$/);
      const code = await host.locator('#room-code').innerText();
      const joinLink = host.locator('#join-link');
      await expect(joinLink).toHaveAttribute('href', /\/player\/\?room=/);

      await anna.goto('/');
      await anna.getByPlaceholder('Код комнаты').fill(code);
      await button(anna, 'Присоединиться').click();
      await join(anna, 'Анна');
      await boris.goto(await joinLink.getAttribute('href'));
      await join(boris, 'Борис');
      await board.goto(await host.getByRole('link', { name: 'Открыть табло' }).getAttribute('href'));
      await expect(board.getByRole('img', { name: 'QR-код для входа игрокам' })).toBeVisible();
      await expect(host.getByRole('heading', { name: 'Игроки (2)', exact: true })).toBeVisible();
      await host.getByLabel('Кнопка открыта, сек').fill('60');
      await host.getByLabel('Таймер ответа, сек').fill('20');
      await button(host, 'Начать игру').click();
    });

    await test.step('реакции доступны при открытых настройках звука', async () => {
      await anna.setViewportSize({ width: 320, height: 640 });
      const reactions = anna.getByRole('group', { name: 'Реакции' });
      const fire = button(reactions, '🔥');
      await expect(fire).toBeVisible();
      const sound = anna.getByText('Звук и связь', { exact: true });
      await sound.click();
      const [panel, bar] = await Promise.all([anna.locator('.audio-settings').boundingBox(), reactions.boundingBox()]);
      expect(panel.y + panel.height).toBeLessThan(bar.y);
      await fire.click();
      const floats = board.locator('.reaction-float').filter({ hasText: '🔥' });
      await expect(floats).toHaveCount(1);
      await new Promise((resolve) => setTimeout(resolve, 120));
      await fire.click({ timeout: 750 });
      await expect(floats).toHaveCount(2);
      await sound.click();
    });

    await test.step('разыграть обычный вопрос и кота', async () => {
      await choose(host, 'География', 100);
      await expect(host.locator('#q-answer')).toHaveText('Париж');
      for (const page of [anna, boris, board]) {
        await expect(page.locator('#q-text')).toHaveText('Столица Франции?');
        await expect(page.locator('#q-answer')).toBeEmpty();
      }
      const timer = board.getByRole('timer', { name: 'Время для нажатия кнопки' });
      const remainingTime = /^\d+ с$/;
      await expect(timer).toBeHidden();
      await button(host, 'Разрешить ответы').click();
      await expect(timer).toHaveText(remainingTime);
      const firstTick = await timer.innerText();
      await expect(timer).not.toHaveText(firstTick);
      await button(host, 'Пауза').click();
      await expect(timer).toBeHidden();
      await board.reload();
      await expect(board.locator('#status-text')).toHaveText('Пауза');
      await expect(timer).toBeHidden();
      await button(host, 'Продолжить').click();
      await expect(timer).toHaveText(remainingTime);
      await board.reload();
      await expect(timer).toHaveText(remainingTime);
      await button(anna, 'ОТВЕТИТЬ').click();
      await expect(button(host, 'Верно')).toBeVisible();
      await expect(timer).toBeHidden();
      await host.reload();
      await button(host, 'Верно').click();
      await expect(score(board, 'Анна')).toHaveText('100');
      await expect(timer).toBeHidden();
      await expect(board.locator('#q-answer')).toHaveText('Ответ: Париж');
      await board.reload();
      await expect(board.locator('#q-answer')).toHaveText('Ответ: Париж');
      await button(host, 'К полю').click();
      await expect(board.locator('#q-answer')).toBeHidden();

      await choose(anna, 'География', 200);
      await anna.getByLabel('Кому передать').selectOption({ label: 'Борис' });
      await button(anna, 'Передать вопрос').click();
      await button(boris, '300').click();
      await button(host, 'Верно').click();
      await expect(score(board, 'Борис')).toHaveText('300');
      await button(host, 'К полю').click();
    });

    await test.step('обновить лимит по счёту и разыграть аукцион', async () => {
      await choose(host, 'Наука', 100);
      const amount = anna.getByRole('spinbutton', { name: 'Ваша ставка' });
      await expect(amount).toHaveAttribute('max', '100');
      await amount.fill('100');
      const adjustment = host.locator('#players-ctrl li').filter({ hasText: 'Анна' }).getByRole('spinbutton');
      await adjustment.fill('100');
      await adjustment.press('Enter');
      await expect(score(board, 'Анна')).toHaveText('200');
      await expect(amount).toHaveAttribute('max', '200');
      await expect(amount).toHaveValue('100');
      await expect(amount).toBeFocused();

      await amount.fill('160');
      await button(anna, 'Поставить').click();
      await expect(anna.locator('#special')).toContainText('Ваша ставка · 160');
      await boris.getByRole('spinbutton', { name: 'Ваша ставка' }).fill('220');
      await button(boris, 'Поставить').click();
      await expect(host.locator('#special-card')).toContainText('Ставок: 2/2');
      await button(host, 'Закрыть приём ставок').click();
      await expect(host.locator('#status-text')).toHaveText('Отвечает: Борис');
      await button(host, 'Верно').click();
      await expect(score(board, 'Борис')).toHaveText('520');
      await button(host, 'К полю').click();
    });

    await test.step('провести финал и показать итоги всем ролям', async () => {
      for (const [theme, price] of [['География', 300], ['Наука', 200], ['Наука', 300]]) {
        await choose(host, theme, price);
        await button(host, 'Пропустить вопрос').click();
      }
      await stake(anna, 75);
      await stake(boris, 120);
      await expect(board.getByText('Ставок: 2/2', { exact: true })).toBeVisible();
      await expect(board.getByText('Столица Австралии?', { exact: true })).toHaveCount(0);
      await button(host, 'Открыть вопрос (30 сек на ответы)').click();
      await expect(board.getByRole('timer')).toBeHidden();
      for (const [player, answer] of [[anna, 'Канберра'], [boris, 'Сидней']]) {
        await player.getByPlaceholder('Твой ответ…').fill(answer);
        await button(player, 'Отправить').click();
        await expect(player.locator('#special')).toContainText('Ответ отправлен');
      }

      await button(host, 'Закрыть приём ответов').click();
      await expect(board.getByRole('timer')).toBeHidden();
      const showResults = button(host, 'Показать итоги');
      const finalRow = (nick) => host.locator('.final-entry').filter({ hasText: nick });
      await button(finalRow('Анна'), 'Верно').click();
      await expect(finalRow('Анна')).toContainText('+75');
      await expect(showResults).toBeHidden();
      await button(finalRow('Борис'), 'Неверно').click();
      await expect(showResults).toBeVisible();
      await host.reload();
      await showResults.click();

      for (const page of [host, anna, boris, board]) {
        const rows = page.locator('#standings .standing-row');
        await expect(rows).toHaveText([/1\..*Борис.*400/, /2\..*Анна.*275/]);
      }
      await board.reload();
      await expect(board.locator('#standings .standing-row')).toHaveCount(2);
    });
  } finally {
    await Promise.all([annaContext.close(), borisContext.close()]);
  }
});

test('Кругозор на трёх телефонах с отключённым показом вопроса и перезагрузкой', async ({ browser, page: host, baseURL }, testInfo) => {
  const phones = ['iPhone 13', 'Pixel 7', 'Galaxy S9+'];
  const players = [];
  const board = await browser.newPage({ baseURL, viewport: { width: 1366, height: 768 } });
  try {
    await host.goto('/');
    await host.getByLabel('Пакет вопросов').selectOption('krugozor-media');
    await host.screenshot({ path: testInfo.outputPath('home.png') });
    await button(host, 'Создать комнату').click();
    await expect(host.locator('#join-link')).toHaveAttribute('href', /room=/);
    const link = await host.locator('#join-link').getAttribute('href');
    for (const [index, model] of phones.entries()) {
      const player = await browser.newPage({ ...devices[model], baseURL });
      players.push(player);
      await player.goto(link);
      await join(player, 'Игрок' + (index + 1));
    }
    await board.goto(await host.locator('#open-screen').getAttribute('href'));
    await host.locator('#set-show-question').uncheck();
    await button(host, 'Начать игру').click();
    await expect(board.locator('.cell')).toHaveCount(16);
    await board.screenshot({ path: testInfo.outputPath('board.png') });
    await choose(host, 'Блиц', 100);
    await expect(board.locator('#q-text')).toContainText('Красному Пятну');
    await Promise.all([host, board, ...players].map(page => page.reload()));
    await expect(board.locator('#q-text')).toContainText('Красному Пятну');
    await button(host, 'Разрешить ответы').click();
    for (const player of players) {
      await expect(button(player, 'ОТВЕТИТЬ')).toBeVisible();
      await expect(player.locator('body')).not.toContainText('Красному Пятну');
      await expect(player.locator('body')).not.toContainText('Юпитер');
      expect(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await button(players[1], 'ОТВЕТИТЬ').tap();
    await button(host, 'Верно').click();
    await expect(score(board, 'Игрок2')).toHaveText('100');
    await expect(board.locator('#q-answer')).toContainText('Юпитер');
  } finally {
    await Promise.all([...players, board].map(page => page.close()));
  }
});

test('снег можно отключить, а при уменьшении движения фон неподвижен', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const snow = button(page, 'Снег');
  const animation = () => page.evaluate(() => getComputedStyle(document.body, '::before').animationName);
  await expect.poll(animation).toBe('snowfall');
  await snow.click();
  await page.reload();
  await expect(snow).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(animation).toBe('none');
  await snow.click();
  await expect.poll(animation).toBe('snowfall');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(animation).toBe('none');
});

test('на коротком экране настройки звука расположены ниже ссылок', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/');
  const sound = page.locator('.audio-settings');
  await expect(sound).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 664 });
    const nav = await page.locator('nav').boundingBox();
    expect((await sound.boundingBox()).y).toBeGreaterThanOrEqual(nav.y + nav.height);
    await sound.locator('summary').click();
  }
});

test('вход на узком экране и проверка пакета без сохранения', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(button(page, 'Создать комнату')).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByLabel('Код комнаты').fill('123');
  await button(page, 'Присоединиться').click();
  await expect(page.getByRole('alert')).toContainText('5 символов');
  await page.getByRole('link', { name: 'Пакеты вопросов' }).click();
  const writes = [];
  page.on('request', request => {
    if (request.method() !== 'GET' && request.url().includes('/api/packs')) writes.push(request.method());
  });
  const quiz = page.locator('.pack-row').filter({ hasText: 'Кругозор' });
  await expect(quiz).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await button(quiz, 'Редактировать').click();
  await expect(page.locator('#pack-title')).toHaveValue('Кругозор · Медиамикс');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await button(page, 'Проверить пакет').click();
  await expect(page.locator('.toast')).toContainText('цены корректны');
  await page.locator('#pack-title').fill('');
  await button(page, 'Проверить пакет').click();
  await page.getByRole('link', { name: /Нет названия пакета/ }).click();
  await expect(page.locator('#pack-title')).toBeFocused();
  expect(writes).toEqual([]);
});

test('Медиамикс: все фото, мелодии и YouTube на трёх экранах', async ({ browser, page: host, baseURL }, testInfo) => {
  const player = await browser.newPage({ ...devices['Pixel 7'], baseURL });
  const board = await browser.newPage({ baseURL });
  const screens = [host, board, player];
  try {
    for (const screen of screens) {
      // Проверяем адреса встраивания независимо от доступа CI к YouTube.
      await screen.route('https://www.youtube.com/embed/**', route =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    }
    await host.goto('/');
    await host.getByLabel('Пакет вопросов').selectOption('krugozor-media');
    await button(host, 'Создать комнату').click();
    await expect(host.locator('#join-link')).toHaveAttribute('href', /room=/);
    await player.goto(await host.locator('#join-link').getAttribute('href'));
    await join(player, 'Марта');
    await board.goto(await host.locator('#open-screen').getAttribute('href'));
    await host.locator('#set-picker').selectOption('host');
    await host.locator('#set-show-question').check();
    await button(host, 'Начать игру').click();
    for (const theme of ['Где мы?', 'Угадай мелодию']) {
      const photo = theme === 'Где мы?';
      for (const price of [100, 200, 300, 400]) {
        await choose(host, theme, price);
        for (const screen of screens) {
          const media = screen.locator(photo ? '#q-media img' : '#q-media audio');
          await expect.poll(() => media.evaluate(el => el.naturalWidth || el.duration || 0)).toBeGreaterThan(3);
        }
        if (photo) await expect(board.locator('#q-media img')).toBeInViewport({ ratio: 1 });
        if (photo && price === 100) await board.screenshot({ path: testInfo.outputPath('photo.png') });
        if (!photo) {
          const audio = host.locator('#q-media audio');
          await audio.evaluate(el => el.play());
          await expect.poll(() => audio.evaluate(el => el.currentTime)).toBeGreaterThan(0);
          await audio.evaluate(el => el.pause());
          await expect(board.locator('.audio-progress')).toContainText('Пауза');
          await expect(player.locator('.audio-progress progress')).toBeVisible();
        }
        await button(host, 'Пропустить вопрос').click();
      }
    }
    await host.locator('.danger-zone summary').click();
    host.once('dialog', dialog => dialog.accept());
    await button(host, 'Завершить раунд').click();
    const clips = ['jNQXAC9IVRw', 'j_OyHUqIIOU', 'el4CQj-TCbA', 'bKk_7NIKY3Y'];
    for (const [index, id] of clips.entries()) {
      await choose(host, 'Видеовопросы', (index + 1) * 200);
      for (const screen of screens) {
        await expect(screen.locator('#q-media iframe')).toBeVisible();
        await expect(screen.locator('#q-media iframe')).toHaveAttribute('src', new RegExp('/embed/' + id));
      }
      await expect(board.locator('#q-media iframe')).toBeInViewport({ ratio: 1 });
      await button(host, 'Пропустить вопрос').click();
    }
  } finally {
    await Promise.all([player.close(), board.close()]);
  }
});
