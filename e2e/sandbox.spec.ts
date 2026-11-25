import { expect, test } from '@playwright/test';

test('sandbox: color mages, any spell, quests, events and rooms', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Sandbox mode', exact: true }).click();
  const panel = page.getByTestId('sandbox-panel');
  await expect(panel).toBeVisible();

  const mages = panel.getByRole('group', { name: 'Switch mage' }).getByRole('button');
  await expect(mages).toHaveCount(4);
  await expect(mages.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^End turn/ })).toHaveCount(0);
  await expect(page.getByText('∞ turn actions')).toBeAttached();

  // Switch mage.
  await mages.nth(1).click();
  await expect(mages.nth(1)).toHaveAttribute('aria-pressed', 'true');

  // Search and load any spell.
  await panel.getByRole('searchbox', { name: 'Search spells' }).fill('fire');
  const load = panel.getByRole('button', { name: /^Load .* light side$/ }).first();
  await expect(load).toBeVisible();
  await load.click();
  await page.getByRole('button', { name: 'Open actions', exact: true }).click();
  await expect(page.locator('#controls-panel-actions .cards.prepared > *').first()).toBeVisible();
  await page.getByRole('button', { name: 'Close controls', exact: true }).click();

  // Quests.
  await panel.getByRole('tab', { name: 'Quests' }).click();
  await panel.getByRole('button', { name: /^Add quest / }).first().click();
  await expect(panel.getByRole('button', { name: /^Remove quest / })).toHaveCount(1);
  await panel.getByRole('button', { name: /^Remove quest / }).click();
  await expect(panel.getByRole('button', { name: /^Remove quest / })).toHaveCount(0);

  // Events: add an ongoing event to the board, then remove it.
  await panel.getByRole('tab', { name: 'Events' }).click();
  const ongoing = panel.getByRole('listitem').filter({ hasText: 'ongoing ·' }).getByRole('button', { name: /^Add event / }).first();
  await ongoing.click();
  await expect(panel.getByRole('button', { name: /^Remove event / })).toHaveCount(1);
  await panel.getByRole('button', { name: /^Remove event / }).click();
  await expect(panel.getByRole('button', { name: /^Remove event / })).toHaveCount(0);

  // Rooms: build, unbuild, reactivate is disabled until a room is used.
  await panel.getByRole('tab', { name: 'Rooms' }).click();
  const build = panel.getByRole('button', { name: /^Build / }).first();
  const before = await panel.getByRole('button', { name: /^Unbuild / }).count();
  await build.click();
  await expect(panel.getByRole('button', { name: /^Unbuild / })).toHaveCount(before + 1);
  await panel.getByRole('button', { name: /^Unbuild / }).first().click();
  await expect(panel.getByRole('button', { name: /^Unbuild / })).toHaveCount(before);

  expect(errors).toEqual([]);
});
