import { expect, test } from './kaiju'

test.beforeEach(async ({ kaiju, page }) => {
  await expect(kaiju.item('Documents')).toBeVisible()
  await page.getByRole('button', { name: 'What takes space' }).click()
})

test('ranks hidden folders and says how important they are', async ({ page }) => {
  await page.getByRole('button', { name: 'Home folder' }).click()
  const rows = page.locator('.space ol li')
  await expect(rows.nth(0)).toContainText('.models')
  await expect(rows.nth(0)).toContainText('Your choice')
  await expect(rows.nth(1)).toContainText('Library')
})

test('tells when the total is incomplete', async ({ page }) => {
  await page.getByRole('button', { name: /^Computer.*used of/ }).click()
  await expect(page.getByText('2 places could not be opened')).toBeVisible()
})

test('only safe items can be cleared, after a question', async ({ page, kaiju }) => {
  await page.getByRole('button', { name: 'Home folder' }).click()
  await expect(page.getByRole('button', { name: /^Clear / })).toHaveCount(0)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('button', { name: 'Caches', exact: true }).click()
  await page.getByRole('button', { name: 'Clear browser' }).click()
  const dialog = page.getByRole('dialog', { name: 'Clear browser?' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByText('Safe to clear')).toBeVisible()
  await page.getByRole('button', { name: 'Clear browser' }).click()
  await dialog.getByRole('button', { name: 'Move to bin' }).click()
  await expect(kaiju.toast).toContainText('Empty the bin to get the space back')
  await expect(page.locator('.space ol')).not.toContainText('Library')
})

test('leaving the space view goes back to files', async ({ kaiju }) => {
  await kaiju.open('Documents')
  await expect(kaiju.item('Trips')).toBeVisible()
})
