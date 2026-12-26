import { expect, test } from '@playwright/test';

const rub = (s: string) => s.replace(/[  ]/g, ' ');

test('исходное состояние: номер, статусы, итог 131 786 ₽', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('853933');
  await expect(page.locator('#status-title')).toHaveText('Счёт выставлен — можно оплачивать');
  expect(rub(await page.getByTestId('order-total').innerText())).toBe('131 786 ₽');
  expect(rub(await page.getByTestId('items-total').innerText())).toBe('131 786 ₽');
  await expect(page.getByTestId('item-10')).toContainText('Ищем подходящий товар');
  await expect(page.getByTestId('item-10')).toContainText('не входит в итог');
});

test('кнопка «Скачать счёт» отдаёт настоящий PDF', async ({ page, request }) => {
  await page.goto('./');
  const link = page.getByTestId('invoice-download').first();
  const href = await link.getAttribute('href');
  expect(href).toBeTruthy();

  const response = await request.get(new URL(href!, page.url()).toString());
  expect(response.ok()).toBe(true);
  const body = await response.body();
  expect(body.subarray(0, 5).toString()).toBe('%PDF-');

  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  expect(download.suggestedFilename()).toBe('invoice-DEMO-853933.pdf');
});

test('покупатель отвечает на вопрос и сообщает об оплате — статус меняется', async ({ page }) => {
  await page.goto('./?state=decision');
  await expect(page.locator('#status-title')).toHaveText('Нужен ваш ответ, чтобы продолжить');
  await expect(page.getByTestId('invoice-download')).toHaveCount(0);

  await page.getByRole('button', { name: /Да, выставить счёт/ }).click();
  await expect(page.locator('#status-title')).toHaveText('Счёт выставлен — можно оплачивать');
  await expect(page).not.toHaveURL(/state=/);

  await page.getByRole('button', { name: 'Сообщить об оплате' }).click();
  await expect(page.locator('#status-title')).toHaveText('Проверяем поступление оплаты');
  await expect(page).toHaveURL(/state=verifying/);
});

test('все демо-состояния открываются без ошибок', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const state of ['received', 'matching', 'decision', 'invoiced', 'verifying', 'assembling', 'shipped', 'completed']) {
    await page.goto(`./?state=${state}`);
    await expect(page.locator('#status-title')).not.toBeEmpty();
  }
  expect(errors).toEqual([]);
});
