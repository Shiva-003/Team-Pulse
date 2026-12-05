import { expect, test } from '@playwright/test';
import { login, navLabels, PASSWORD, USERS } from './helpers';

test.describe('Sign in and roles', () => {
  test('a wrong password shows an error and stays on the login page', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(USERS.employee);
    await page.getByLabel('Password').fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('an empty form shows field errors', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('#email-error')).toBeVisible();
    await expect(page.locator('#password-error')).toBeVisible();
  });

  test('logged-out visitors are sent to the login page', async ({ page }) => {
    for (const path of ['/dashboard', '/habits', '/admin', '/challenges']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('employee menu has no Admin', async ({ page }) => {
    await login(page, USERS.employee);
    const labels = await navLabels(page);
    expect(labels).toEqual(
      expect.arrayContaining([
        'Dashboard',
        'Habits',
        'Challenges',
        'Analytics',
        'Recommendations',
        'Notifications',
        'Profile',
      ]),
    );
    expect(labels).not.toContain('Admin');
  });

  test('manager menu has Admin (the limited team screen)', async ({ page }) => {
    await login(page, USERS.managerAlpha);
    expect(await navLabels(page)).toContain('Admin');
    expect(await navLabels(page)).toContain('Recommendations');
  });

  test('admin menu has Admin but no Recommendations (admins have no habits)', async ({ page }) => {
    await login(page, USERS.admin);
    expect(await navLabels(page)).toContain('Admin');
    expect(await navLabels(page)).not.toContain('Recommendations');
  });

  test('an employee who types /admin gets no admin tools', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/admin');
    await expect(page.getByRole('tab', { name: /users/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /new user/i })).toHaveCount(0);
  });

  test('signing out ends the session', async ({ page }) => {
    await login(page, USERS.employee);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/habits');
    await expect(page).toHaveURL(/\/login/);
  });

  test('the session survives a page reload (refresh cookie)', async ({ page }) => {
    await login(page, USERS.employee);
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome');
  });

  test('the access token is not kept in browser storage', async ({ page }) => {
    await login(page, USERS.employee);
    const stored = await page.evaluate(
      () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }),
    );
    expect(stored).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // a JWT starts with eyJ
    const cookies = await page.context().cookies();
    const refresh = cookies.find((c) => /refresh/i.test(c.name));
    expect(refresh?.httpOnly).toBe(true);
    void PASSWORD;
  });
});
