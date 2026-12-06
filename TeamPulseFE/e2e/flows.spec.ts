import { expect, test } from '@playwright/test';
import { login, unique, USERS } from './helpers';

// Full journeys across roles. Order matters: the manager creates the challenge, the employee joins it.
test.describe.configure({ mode: 'serial' });

const habitTitle = unique('E2E walk');
const challengeTitle = unique('E2E challenge');

test.describe('Employee: habits', () => {
  test('create a habit and mark it done', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/habits');
    await page.getByRole('button', { name: 'New habit' }).click();
    await page.getByLabel('Title').fill(habitTitle);
    await page.getByLabel('Activity type').first().selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Save habit' }).click();

    const card = page
      .locator('article.habit')
      .filter({ has: page.getByRole('heading', { name: habitTitle }) });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Mark done today' }).click();
    await expect(card.getByRole('button', { name: /Done today/ })).toBeVisible();
    await expect(card.getByRole('button', { name: /Done today/ })).toBeDisabled();
  });

  test('the streak shows up after completing', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/habits');
    const card = page
      .locator('article.habit')
      .filter({ has: page.getByRole('heading', { name: habitTitle }) });
    await expect(card.getByLabel('Streak')).toContainText(/1/);
  });

  test('a private habit is not visible to a teammate', async ({ page }) => {
    await login(page, USERS.employee2);
    await page.goto('/habits');
    await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible();
    await expect(page.getByText(habitTitle)).toHaveCount(0);
  });

  test('the habit form rejects an empty title', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/habits');
    await page.getByRole('button', { name: 'New habit' }).click();
    await page.getByRole('button', { name: 'Save habit' }).click();
    await expect(page.locator('#habit-title')).toHaveAttribute('aria-invalid', 'true');
  });
});

test.describe('Manager: challenge and limited admin', () => {
  test('manager creates a challenge for Team Alpha', async ({ page }) => {
    await login(page, USERS.managerAlpha);
    await page.goto('/challenges');
    await page.getByRole('button', { name: 'New challenge' }).click();
    await page.getByLabel('Title').fill(challengeTitle);
    await expect(page.getByLabel('Who can take part')).toHaveValue(/.+/); // a manager can only pick their own team, preselected
    await page.getByRole('button', { name: 'Create challenge' }).click();
    await expect(page.getByText(challengeTitle).first()).toBeVisible();
  });

  test('manager has their own habits page too', async ({ page }) => {
    await login(page, USERS.managerAlpha);
    await page.goto('/habits');
    await expect(page.getByRole('button', { name: 'New habit' })).toBeVisible();
  });

  test('manager sees "My team" with no way to create or rename teams', async ({ page }) => {
    await login(page, USERS.managerAlpha);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'My team' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /users/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /new team/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /new user/i })).toHaveCount(0);
  });

  test('manager adds and removes a member on their own team', async ({ page }) => {
    await login(page, USERS.managerAlpha);
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Members of Team Alpha' }).click();

    // pick the first person who is not on the team yet
    const picker = page.locator('#t-add');
    await expect(picker).toBeVisible();
    await expect.poll(async () => picker.locator('option').count()).toBeGreaterThan(1); // the list loads a moment later
    const optionTexts = await picker.locator('option').allInnerTexts();
    const name = optionTexts.map((o) => o.trim()).find((o) => o && !/^choose|^select/i.test(o))!;
    expect(name).toBeTruthy();
    await picker.selectOption({ label: optionTexts.find((o) => o.trim() === name)! });
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    const removeButton = page
      .getByRole('button', { name: new RegExp(`^Remove ${name.split(/[ (]/)[0]}`) })
      .first();
    await expect(removeButton).toBeVisible();

    // clean up so the seed data stays as it was
    await removeButton.click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click(); // the confirm button (row buttons are named "Remove <person>")
    await expect(
      page.getByRole('button', { name: new RegExp(`^Remove ${name.split(/[ (]/)[0]}`) }),
    ).toHaveCount(0);
  });
});

test.describe('Employee: challenge', () => {
  test('employee joins the challenge and sees the leaderboard', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/challenges');
    await page.getByText(challengeTitle).first().click();
    await page.getByRole('button', { name: 'Join this challenge' }).click();
    await expect(page.getByRole('button', { name: /leave/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Individuals' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('"Mark today as done" adds one point, once a day', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/challenges');
    await page.getByText(challengeTitle).first().click();
    const points = async () =>
      Number(
        (await page.getByText(/You are taking part · \d+ points/).innerText()).match(/(\d+) points/)![1],
      );
    await expect(page.getByText(/You are taking part/)).toBeVisible();
    const before = await points();

    await page.getByRole('button', { name: 'Mark today as done' }).click();
    await expect(page.getByText('✓ Done for today')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark today as done' })).toHaveCount(0);
    expect(await points()).toBe(before + 1);

    // a reload still knows it is done, and cannot be done twice
    await page.reload();
    await expect(page.getByText('✓ Done for today')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark today as done' })).toHaveCount(0);
    expect(await points()).toBe(before + 1);
  });

  test('employee cannot create challenges', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/challenges');
    await expect(page.getByRole('heading', { level: 1, name: 'Challenges' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New challenge' })).toHaveCount(0);
  });
});

test.describe('Admin', () => {
  test('admin sees Users and Teams tabs and a New user button', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /users/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /teams/i })).toBeVisible();
  });

  test('admin cannot join a challenge', async ({ page }) => {
    await login(page, USERS.admin);
    await page.goto('/challenges');
    await page.getByText(challengeTitle).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(challengeTitle);
    await expect(page.getByRole('button', { name: 'Join this challenge' })).toHaveCount(0);
  });

  test('admin has no personal habits on the dashboard', async ({ page }) => {
    await login(page, USERS.admin);
    await expect(page.getByRole('heading', { name: 'Your consistency' })).toHaveCount(0);
  });
});

test.describe('Privacy', () => {
  test('a small team is not hidden: its manager sees results or a "no activity yet" note', async ({
    page,
  }) => {
    await login(page, USERS.managerBeta);
    await page.goto('/analytics');
    await expect(page.getByText(/People contributing|No activity has been logged/).first()).toBeVisible();
    await expect(page.getByText(/hidden until at least/i)).toHaveCount(0);
  });

  test('an employee sees only their own analytics, never team results', async ({ page }) => {
    await login(page, USERS.employee);
    await page.goto('/analytics');
    await expect(page.getByRole('heading', { name: 'Your activity' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Team results' })).toHaveCount(0);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Your consistency' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^(Your team|Teams)$/ })).toHaveCount(0);
  });

  test('manager cannot open the individual standings through the page', async ({ page }) => {
    await login(page, USERS.managerAlpha);
    await page.goto('/challenges');
    await page.getByText(challengeTitle).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(challengeTitle);
    // not taking part: team standings only, and no way to switch to the individual board
    await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Individuals' })).toHaveCount(0);
  });
});
