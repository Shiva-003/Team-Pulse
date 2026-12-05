import { expect, test, type APIRequestContext } from '@playwright/test';
import { login, PASSWORD, unique } from './helpers';

// The full recommendation journey, in the browser:
// create a habit -> mark it done -> see a first suggestion -> earlier days arrive -> a timing suggestion -> accept it.
test.describe.configure({ mode: 'serial' });
test.use({ timezoneId: 'Asia/Kolkata' }); // UTC+5:30, so the times below are the same on every machine

const EMAIL = 'alpha3@teampulse.local';
const OTHER = 'alpha4@teampulse.local';
const habitTitle = unique('E2E timing');
const INTERNAL_KEY = process.env.INTERNAL_API_KEY ?? 'change-me-internal-key-0000';

async function userAndHabit(request: APIRequestContext) {
  const res = await request.post('/api/auth/login', { data: { email: EMAIL, password: PASSWORD } });
  const { user, accessToken } = (await res.json()).data;
  const habits = await request.get('/api/habits?pageSize=50', {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const habit = (await habits.json()).data.items.find((h: { title: string }) => h.title === habitTitle);
  return { userId: user.id as string, habitId: habit.id as string };
}

test('mark a habit done once and get a timing suggestion', async ({ page }) => {
  await login(page, EMAIL);
  await page.goto('/habits');
  await page.getByRole('button', { name: 'New habit' }).click();
  await page.getByLabel('Title').fill(habitTitle);
  await page.getByLabel('Activity type').first().selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Save habit' }).click();
  const card = page.locator('article.habit').filter({ has: page.getByRole('heading', { name: habitTitle }) });
  await card.getByRole('button', { name: 'Mark done today' }).click();
  await expect(card.getByRole('button', { name: /Done today/ })).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Recommendations' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Recommendations' })).toBeVisible();
  // the completion reaches the recommendation service as an event, a moment after the click: look again until it is there
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('article', { name: `Recommendation for ${habitTitle}` })).toContainText(
      /1 of 1 times/,
      { timeout: 2000 },
    );
  }).toPass({ timeout: 20_000 });
});

test('after a few days of the same routine, a timing suggestion appears', async ({ page, request }) => {
  await login(page, EMAIL);
  const { userId, habitId } = await userAndHabit(request);
  // the services learn from events, so replay three earlier mornings (07:40, 08:00 and 08:15 in India)
  for (const [n, utc] of [
    ['1', '02:10'],
    ['2', '02:30'],
    ['3', '02:45'],
  ] as const) {
    const res = await request.post('http://localhost:4007/internal/events', {
      headers: { 'x-internal-key': INTERNAL_KEY },
      data: {
        id: `e2e-${habitId}-${n}`,
        type: 'ActivityCompleted',
        occurredAt: `2026-01-0${n}T${utc}:00.000Z`,
        data: { userId, habitId, activityType: 'exercise' },
      },
    });
    expect(res.ok()).toBeTruthy();
  }
  await page.goto('/recommendations');
  const card = page.getByRole('article', { name: `Recommendation for ${habitTitle}` });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Best time:/)).toContainText(/7:30 AM/);
  await expect(card.getByRole('button', { name: /Accept 7:30 AM/ })).toBeVisible();
});

test('accepting saves the reminder time and it is still there after a reload', async ({ page }) => {
  await login(page, EMAIL);
  await page.goto('/recommendations');
  const card = page.getByRole('article', { name: `Recommendation for ${habitTitle}` });
  await card.getByRole('button', { name: /Accept 7:30 AM/ }).click();
  await expect(card.getByRole('status')).toContainText('Reminder time set to 7:30 AM');
  await expect(card.getByRole('button', { name: /Accept/ })).toHaveCount(0);
  await page.reload();
  await expect(card.getByRole('status')).toContainText('Reminder time set to 7:30 AM');
});

test('a teammate does not see it', async ({ page }) => {
  await login(page, OTHER);
  await page.goto('/recommendations');
  await expect(page.getByRole('heading', { level: 1, name: 'Recommendations' })).toBeVisible();
  await expect(page.getByText(habitTitle)).toHaveCount(0);
});

test('an admin has no Recommendations page', async ({ page }) => {
  await login(page, 'admin@teampulse.local');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Recommendations' })).toHaveCount(0);
  await page.goto('/recommendations');
  await expect(page).toHaveURL(/\/dashboard/);
});
