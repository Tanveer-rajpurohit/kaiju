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
