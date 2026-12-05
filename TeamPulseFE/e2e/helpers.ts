import { expect, type Page } from '@playwright/test';

export const PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe123!';

export const USERS = {
  admin: 'admin@teampulse.local',
  managerAlpha: 'manager.alpha@teampulse.local',
  managerBeta: 'manager.beta@teampulse.local',
  employee: 'alpha1@teampulse.local',
  employee2: 'alpha2@teampulse.local',
  betaEmployee: 'beta1@teampulse.local',
};

// Sign in through the real login form
export async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

// Names in the left menu
export async function navLabels(page: Page): Promise<string[]> {
  const links = page.getByRole('navigation').getByRole('link');
  return (await links.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
}

// A name that is unique per run, so repeated runs do not clash
export const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;
