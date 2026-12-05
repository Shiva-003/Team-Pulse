import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// Accessibility: scan every page for WCAG 2 A/AA problems. Serious and critical ones fail the test.
const PAGES = ['/dashboard', '/habits', '/challenges', '/analytics', '/notifications', '/profile'];

async function scan(page: import('@playwright/test').Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const report = bad
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} element(s), e.g. ${v.nodes[0]?.target.join(' ')}`)
    .join('\n');
  expect(bad, `${label}\n${report}`).toEqual([]);
}

test('login page is accessible', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await scan(page, '/login');
});

for (const [role, email] of [
  ['employee', USERS.employee],
  ['manager', USERS.managerAlpha],
  ['admin', USERS.admin],
] as const) {
  test.describe(`${role} pages`, () => {
    for (const path of [
      ...PAGES,
      ...(role === 'admin' ? [] : ['/recommendations']),
      ...(role === 'employee' ? [] : ['/admin']),
    ]) {
      test(`${path} has no serious accessibility problems`, async ({ page }) => {
        await login(page, email);
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await scan(page, `${role} ${path}`);
      });
    }
  });
}

test('everything on the login form can be reached and used with the keyboard', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').focus();
  await page.keyboard.type(USERS.employee);
  await page.keyboard.press('Tab');
  await page.keyboard.type('ChangeMe123!');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/dashboard/);
});

test('every page has exactly one h1 and a skip-friendly landmark layout', async ({ page }) => {
  await login(page, USERS.employee);
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('main')).toHaveCount(1);
  }
});
