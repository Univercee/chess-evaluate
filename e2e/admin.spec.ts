import { expect, test } from '@playwright/test';
import { ADMIN, ADMIN_PASSWORD, ADMIN_USER } from './fixtures';

test('admin panel: log in, edit and save SEO, log out', async ({ page, request }) => {
  await page.goto(ADMIN);
  await page.getByLabel('Логин').fill(ADMIN_USER);
  await page.getByLabel('Пароль').fill('wrong password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByText('Неверный логин или пароль')).toBeVisible();

  await page.getByLabel('Пароль').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByText('Общие настройки')).toBeVisible();

  // The home page's h1, English tab (the default)
  const heading = `E2E heading ${Date.now()}`;
  await page.getByLabel('Заголовок на странице (h1)').fill(heading);
  // The support pages: an address and a link that opens it
  const support = page.getByRole('region', { name: 'Поддержка проекта' });
  await expect(support.getByRole('link', { name: 'Открыть ↗' }).first()).toHaveAttribute('href', 'https://boosty.to/checkblade');
  await support.getByLabel('Boosty').fill('https://boosty.to/e2e');
  await expect(support.getByRole('link', { name: 'Открыть ↗' }).first()).toHaveAttribute('href', 'https://boosty.to/e2e');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText(/^Сохранено\. Опубликуйте/)).toBeVisible();

  // The public endpoint the site's build reads
  const published = await (await request.get(`${ADMIN}/api/seo`)).json();
  expect(published.pages.home.en.heading).toBe(heading);
  expect(published.support.boosty).toBe('https://boosty.to/e2e');

  // No GitHub token on this server: publishing is off
  await expect(page.getByRole('button', { name: 'Опубликовать' })).toBeDisabled();

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();
});
