import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// Page speed on the built app. Budgets are generous on purpose: they catch real regressions, not laptop noise.
const BUDGET = { loadMs: 3000, lcpMs: 2500, jsKb: 400, cls: 0.1 };

test('login page loads fast and stays small', async ({ page }) => {
  const started = Date.now();
  await page.goto('/login', { waitUntil: 'load' });
  await page.waitForLoadState('networkidle');
  const loadMs = Date.now() - started;
  // sizes as the browser saw them: decoded = uncompressed, transfer = what crossed the network (gzip/brotli)
  const js = await page.evaluate(() => {
    const files = performance
      .getEntriesByType('resource')
      .filter((r) => r.name.includes('.js')) as PerformanceResourceTiming[];
    return {
      files: files.length,
      decodedKb: files.reduce((sum, f) => sum + f.decodedBodySize, 0) / 1024,
      transferKb: files.reduce((sum, f) => sum + f.transferSize, 0) / 1024,
    };
  });
  console.log(
    `  login: load ${loadMs}ms, ${js.files} JS files, ${js.decodedKb.toFixed(0)} KB uncompressed (${js.transferKb.toFixed(0)} KB transferred)`,
  );
  expect(loadMs).toBeLessThan(BUDGET.loadMs);
  expect(js.files).toBeGreaterThan(0); // proves we really measured something
  expect(js.decodedKb).toBeLessThan(BUDGET.jsKb * 2); // uncompressed is roughly 2-3x the gzip size
});

for (const [name, path] of [
  ['dashboard', '/dashboard'],
  ['habits', '/habits'],
  ['challenges', '/challenges'],
  ['analytics', '/analytics'],
  ['recommendations', '/recommendations'],
] as const) {
  test(`${name}: largest paint and layout shift are within budget`, async ({ page }) => {
    await login(page, USERS.employee);
    await page.addInitScript(() => {
      const w = window as unknown as { __lcp: number; __cls: number };
      w.__lcp = 0;
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { hadRecentInput: boolean; value: number }[]) {
          if (!e.hadRecentInput) w.__cls += e.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { lcp, cls } = await page.evaluate(() => {
      const w = window as unknown as { __lcp: number; __cls: number };
      return { lcp: w.__lcp, cls: w.__cls };
    });
    console.log(`  ${name}: LCP ${lcp.toFixed(0)}ms, layout shift ${cls.toFixed(3)}`);
    expect(lcp).toBeLessThan(BUDGET.lcpMs);
    expect(cls).toBeLessThan(BUDGET.cls);
  });
}

test('moving between pages does not reload the whole app (SPA)', async ({ page }) => {
  await login(page, USERS.employee);
  await page.evaluate(() => ((window as unknown as { __marker: string }).__marker = 'still-here'));
  await page.getByRole('navigation').getByRole('link', { name: 'Habits' }).click();
  await expect(page).toHaveURL(/\/habits/);
  await page.getByRole('navigation').getByRole('link', { name: 'Challenges' }).click();
  await expect(page).toHaveURL(/\/challenges/);
  expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBe('still-here');
});
