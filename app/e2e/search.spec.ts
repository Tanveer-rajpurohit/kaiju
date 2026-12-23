import { expect, test } from './kaiju'

test('finds files in inner folders, and clearing goes back', async ({ kaiju, page }) => {
  const field = page.getByRole('searchbox')
  await field.fill('budget 10')
  await expect(kaiju.item('budget 10.xlsx')).toBeVisible()
  await expect(kaiju.status).toContainText('1 result')
  await field.fill('zebra')
  await expect(page.getByText('No names match “zebra”')).toBeVisible()
  await field.press('Escape')
  await expect(kaiju.item('Documents')).toBeVisible()
})

test('says where each result is, and can show it there', async ({ kaiju, page }) => {
  await page.getByRole('searchbox').fill('notes')
  await expect(kaiju.item('notes.txt')).toHaveCount(2)
  await expect(kaiju.files.locator('.place')).toHaveText(['HomeDocuments', 'HomeDownloads'])
  await expect(kaiju.files.locator('mark').first()).toHaveText('notes')
  await kaiju.item('notes.txt').nth(1).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Show in its folder' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Downloads')
  await expect(kaiju.item('notes.txt')).toHaveAttribute('aria-selected', 'true')
})

test('can search the whole home folder from inside another one', async ({ kaiju, page }) => {
  await kaiju.open('Pictures')
  await page.getByRole('searchbox').fill('lisbon')
  await expect(page.getByText('No names match')).toBeVisible()
  await page.getByRole('button', { name: 'Whole home folder' }).click()
  await expect(kaiju.item('Lisbon.txt')).toBeVisible()
})
