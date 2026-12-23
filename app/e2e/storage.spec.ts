import { expect, test } from './kaiju'

test.beforeEach(async ({ kaiju }) => {
  await kaiju.place('What takes space').click()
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

test('installed apps show their hidden data', async ({ kaiju, page }) => {
  await kaiju.place('Apps').click()
  const rows = page.locator('.apps ol li')
  await expect(rows.nth(0)).toContainText('Movie Maker')
  await expect(rows.nth(0)).toContainText('5.4 GB')
  await expect(rows.nth(0)).toContainText('3 GB hidden')
  await expect(rows.nth(0)).toContainText('Your choice')
  await expect(rows.filter({ hasText: 'Video Runtime' })).toContainText('Keep')
  await page.getByRole('button', { name: 'Remove apps' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-opened', 'manage apps')
})

test('places that could not be opened are listed by name', async ({ kaiju, page }) => {
  await kaiju.place('Home').click()
  await page.getByRole('button', { name: 'See what fills Computer' }).click()
  await page.getByText('2 places could not be opened').click()
  await expect(page.getByText('/System/private')).toBeVisible()
})
