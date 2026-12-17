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

test('admin panel: the content plan colors its cells, marks one published and cancels a post', async ({ page }) => {
  await page.goto(`${ADMIN}/#plan`);
  await page.getByLabel('Логин').fill(ADMIN_USER);
  await page.getByLabel('Пароль').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();

  // A dev log due yesterday: its channels (the rubric's) are overdue
  const title = `E2E dev log ${Date.now()}`;
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(Date.now() - 24 * 60 * 60 * 1000);
  await page.getByRole('button', { name: 'Новый пост' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новый пост' });
  await dialog.getByLabel('Название').fill(title);
  await dialog.getByLabel('Дата выпуска').fill(yesterday);
  await dialog.getByRole('button', { name: 'Добавить' }).click();

  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row.getByRole('button', { name: 'Telegram: Просрочен' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Boosty: Просрочен' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'TikTok: Не планируется' })).toBeVisible();

  // Telegram isn't linked on this server: no publication form, a hint instead
  await row.getByRole('button', { name: 'Telegram: Просрочен' }).click();
  const telegram = page.getByRole('dialog', { name: `${title} · Telegram` });
  await expect(telegram.getByText('Публикация отсюда — когда Telegram будет подключён')).toBeVisible();
  await expect(telegram.getByRole('region', { name: 'Публикация' })).toHaveCount(0);
  await telegram.getByRole('button', { name: 'Отмена' }).click();

  // Boosty published by hand, with a link and views
  await row.getByRole('button', { name: 'Boosty: Просрочен' }).click();
  const cell = page.getByRole('dialog', { name: `${title} · Boosty` });
  await expect(cell.getByText('Нет данных о статистике: у Boosty нет API')).toBeVisible();
  await cell.getByLabel('Выпущен').check();
  await cell.getByPlaceholder('Ссылка на пост').fill('https://boosty.to/checkblade/posts/1');
  await cell.getByLabel('Просмотры').fill('1500');
  await cell.getByRole('button', { name: 'Сохранить' }).click();
  await expect(row.getByRole('button', { name: 'Boosty: Выпущен' })).toContainText('1.5K');

  // Cancelled: hidden until the filter shows it, its open cells no longer overdue
  await row.getByRole('button', { name: title }).click();
  const edit = page.getByRole('dialog', { name: 'Пост' });
  await edit.getByLabel('Отменён').check();
  await edit.getByRole('button', { name: 'Сохранить' }).click();
  await expect(row).toHaveCount(0);
  await page.getByLabel('Отменённые').check();
  await expect(row.getByRole('button', { name: 'Telegram: Отменён' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Boosty: Выпущен' })).toBeVisible();
});
