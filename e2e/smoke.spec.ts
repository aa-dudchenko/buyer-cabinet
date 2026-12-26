import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

// у каждого теста свой «IP», чтобы параллельные тесты не делили один rate limit
const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    const octet = () => Math.floor(Math.random() * 254) + 1;
    await use({ 'X-Forwarded-For': `10.${octet()}.${octet()}.${octet()}` });
  },
});

const STATES = ['received', 'matching', 'decision', 'invoiced', 'verifying', 'assembling', 'shipped', 'completed'];
const rub = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const title = (page: Page) => page.locator('#status-title');
const isLive = () => test.info().project.name.startsWith('live');

test('исходное состояние: номер, статусы, итог 131 786 ₽', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('853933');
  await expect(title(page)).toHaveText('Счёт выставлен — можно оплачивать');
  expect(rub(await page.getByTestId('order-total').innerText())).toBe('131 786 ₽');
  expect(rub(await page.getByTestId('items-total').innerText())).toBe('131 786 ₽');
  await expect(page.getByTestId('item-10')).toContainText('Ищем подходящий товар');
  await expect(page.getByTestId('item-10')).toContainText('не входит в итог');
  await expect(page.getByTestId('demo-mode')).toHaveText(isLive() ? 'Данные на сервере' : 'Работает в браузере, без сервера');
});

test('кнопка «Скачать счёт» отдаёт настоящий PDF', async ({ page }) => {
  await page.goto('./');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('invoice-download').first().click()]);
  expect(download.suggestedFilename()).toBe('invoice-DEMO-853933.pdf');
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');
});

test('ответ и оплата сохраняются после перезагрузки', async ({ page }) => {
  await page.goto('./?state=decision');
  await expect(title(page)).toHaveText('Нужен ваш ответ, чтобы продолжить');
  await expect(page).not.toHaveURL(/state=/);
  await expect(page.getByTestId('invoice-download')).toHaveCount(0);

  await page.getByRole('button', { name: /Нет, дождаться/ }).click();
  await expect(title(page)).toHaveText('Ищем оставшиеся товары');
  await page.getByRole('button', { name: /Выставить счёт на 9/ }).click();
  await expect(title(page)).toHaveText('Счёт выставлен — можно оплачивать');
  await page.getByRole('button', { name: 'Сообщить об оплате' }).click();
  await expect(title(page)).toHaveText('Проверяем поступление оплаты');

  await page.reload();
  await expect(title(page)).toHaveText('Проверяем поступление оплаты');
});

test('действия менеджера доводят заявку до конца', async ({ page }) => {
  await page.goto('./?state=verifying');
  for (const [action, expected] of [
    ['Подтвердить оплату', 'Оплата получена — комплектуем заказ'],
    ['Отгрузить', 'Заказ в пути'],
    ['Исключить позицию 10', 'Заказ в пути'],
    ['Отметить доставку', 'Заказ выполнен'],
  ] as const) {
    await page.getByRole('button', { name: action }).click();
    await expect(title(page)).toHaveText(expected);
  }
  await expect(page.getByTestId('item-10')).toContainText('не оплачивается');
  await expect(page.getByRole('group', { name: 'Действия за менеджера' })).toHaveCount(0);
});

test('ошибочное сообщение об оплате: менеджер не нашёл платёж, покупатель сообщает снова', async ({ page }) => {
  await page.goto('./?state=invoiced');
  await page.getByRole('button', { name: 'Сообщить об оплате' }).click();
  await page.getByRole('button', { name: 'Платёж не найден' }).click();
  await expect(title(page)).toHaveText('Платёж пока не нашли');
  await expect(page.getByRole('button', { name: 'Отменить заявку' })).toBeVisible();
  await page.getByRole('button', { name: 'Сообщить об оплате' }).click();
  await expect(title(page)).toHaveText('Проверяем поступление оплаты');
});

test('двойные клики: действие выполняется один раз, файл скачивается один', async ({ page }) => {
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.goto('./?state=invoiced');
  await page.getByTestId('invoice-download').first().dblclick();
  await expect.poll(() => downloads).toBe(1);
  await page.getByRole('button', { name: 'Сообщить об оплате' }).dblclick();
  await expect(title(page)).toHaveText('Проверяем поступление оплаты');
  await expect(page.getByText('Вы сообщили об оплате', { exact: true })).toHaveCount(2); // шаг оплаты и одна запись истории
  await expect(page.getByText('Заявка успела измениться')).toHaveCount(0);
  expect(downloads).toBe(1);
});

test('счёт не скачался и копировать нельзя: страница говорит об этом', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } }));
  await page.goto('./');
  await expect(title(page)).toHaveText('Счёт выставлен — можно оплачивать');
  await page.route(/\/pdf$|\.pdf$/, (r) => r.abort());
  await page.getByTestId('invoice-download').first().click();
  await expect(page.getByText('Счёт не скачался. Нет связи с сервером')).toBeVisible();
  await page.getByRole('button', { name: 'Скопировать ИНН' }).click();
  await expect(page.getByText('Браузер не дал скопировать ИНН')).toBeVisible();
});

test('первое действие сразу в двух вкладках: одна сессия, вторая вкладка узнаёт об изменении', async ({ page, context }) => {
  test.skip(!isLive(), 'сессии есть только на сервере');
  const second = await context.newPage();
  const cookies = new Set<string>();
  for (const p of [page, second]) {
    p.on('response', async (r) => {
      const cookie = r.request().method() === 'POST' && (await r.headerValue('set-cookie'));
      if (cookie) cookies.add(cookie);
    });
    await p.goto('./');
    await expect(title(p)).toHaveText('Счёт выставлен — можно оплачивать');
  }
  await Promise.all([
    page.getByRole('button', { name: 'Сообщить об оплате' }).click(),
    second.getByRole('button', { name: 'Подтвердить оплату' }).click(),
  ]);
  // кто успел первым, того и действие; второй видит предупреждение
  const conflicts = async () => (await page.getByText('Заявка успела измениться').count()) + (await second.getByText('Заявка успела измениться').count());
  await expect.poll(conflicts).toBe(1);
  expect(cookies.size).toBe(1);
  await page.reload();
  await second.reload();
  await expect(title(second)).toHaveText(await title(page).innerText());
});

test('две вкладки: действие на устаревшем экране не проходит молча', async ({ page, context }) => {
  test.skip(!isLive(), 'общее состояние вкладок есть только на сервере');
  await page.goto('./?state=invoiced');
  await page.getByRole('button', { name: 'Подбор', exact: false }).first().click();
  await page.getByRole('button', { name: /Счёт$/ }).click();
  await expect(title(page)).toHaveText('Счёт выставлен — можно оплачивать');
  const second = await context.newPage();
  await second.goto('./');
  await second.getByRole('button', { name: 'Подтвердить оплату' }).click();
  await expect(title(second)).toHaveText('Оплата получена — комплектуем заказ');

  await page.getByRole('button', { name: 'Сообщить об оплате' }).click();
  await expect(page.getByText('Заявка успела измениться')).toBeVisible();
  await expect(title(page)).toHaveText('Оплата получена — комплектуем заказ');
});

test('API пропал посреди работы: покупатель видит ошибку, демо продолжает работать', async ({ page }) => {
  test.skip(!isLive(), 'проверяем отказ сервера');
  await page.goto('./');
  await expect(page.getByTestId('demo-mode')).toHaveText('Данные на сервере');
  await page.route('**/api/**', (r) => r.abort());
  await page.getByRole('button', { name: 'Сообщить об оплате' }).click();
  await expect(page.getByText('Нет связи с сервером')).toBeVisible();
  await expect(title(page)).toHaveText('Счёт выставлен — можно оплачивать');

  await page.getByRole('button', { name: /В доставке/ }).click();
  await expect(title(page)).toHaveText('Заказ в пути');
  await expect(page.getByTestId('demo-mode')).toHaveText('Работает в браузере, без сервера');
  // сделанное в браузере переживает перезагрузку, даже если сервер уже вернулся
  await page.unroute('**/api/**');
  await page.reload();
  await expect(title(page)).toHaveText('Заказ в пути');
  await page.getByRole('button', { name: 'Подключиться' }).click();
  await expect(page.getByText('не переносится')).toBeVisible();
  await expect(page.getByTestId('demo-mode')).toHaveText('Данные на сервере');
});

test('тема: как в системе, выбор переживает перезагрузку и доходит до соседней вкладки', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');

  const second = await context.newPage();
  await second.goto('./');
  await page.getByRole('button', { name: 'Включить тёмную тему' }).click();
  await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
  // тема стоит ещё до загрузки приложения — светлой вспышки нет
  await page.route('**/assets/*.js', (r) => r.abort());
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('режим для слабовидящих: настройки сохраняются, 200% без прокрутки, контраст 7:1', async ({ page }) => {
  const html = page.locator('html');
  const settings = page.getByText('Настройки отображения');
  await page.goto('./?state=invoiced');
  await expect(title(page)).toHaveText('Счёт выставлен — можно оплачивать');
  await page.getByRole('button', { name: 'Для слабовидящих' }).click();
  await page.getByRole('radio', { name: '200%' }).check();
  await page.getByRole('radio', { name: 'Увеличенные' }).check();

  for (const [name, theme] of [['Чёрным по белому', 'light'], ['Белым по чёрному', 'dark']] as const) {
    await page.getByRole('radio', { name }).check();
    await expect(html).toHaveAttribute('data-theme', theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
    const { violations } = await new AxeBuilder({ page }).options({ rules: { 'color-contrast-enhanced': { enabled: true } } }).analyze();
    expect(violations.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  }

  // при следующем визите режим действует сразу, а настройки свёрнуты и не отодвигают заявку
  await page.reload();
  await expect(html).toHaveAttribute('data-vision', '200');
  await expect(html).toHaveAttribute('data-vision-spacing', 'wide');
  await expect(settings).toBeVisible();
  await expect(page.getByRole('radio', { name: '200%' })).toBeHidden();
  await settings.click();
  await expect(page.getByRole('radio', { name: '200%' })).toBeChecked();

  await page.getByRole('button', { name: 'Обычная версия' }).click();
  await expect(html).not.toHaveAttribute('data-vision');
});

for (const state of STATES) {
  test(`состояние ${state}: без ошибок, без горизонтальной прокрутки, доступность`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      // на статике ответ /api — ожидаемый промах, после которого включается локальный режим
      if (m.type() === 'error' && (isLive() || !/Failed to load resource/.test(m.text()))) errors.push(m.text());
    });
    await page.goto(`./?state=${state}`);
    await expect(page).not.toHaveURL(/state=/);
    await expect(page.getByRole('button', { disabled: false }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.locator('.demo__steps li').nth(STATES.indexOf(state)).getByRole('button')).toHaveAttribute('aria-current', 'step');
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await page.getByRole('button', { name: 'Включить тёмную тему' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      // цвета меняются плавно: контраст меряем после перехода, а не посреди него
      await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      expect(violations.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
