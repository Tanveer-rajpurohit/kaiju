import { expect, test } from './kaiju'

test('projects show their branch and edited files, and open in a tool', async ({ kaiju, page }) => {
  await kaiju.place('Projects').click()
  const card = page.locator('.cards li')
  await expect(card).toContainText('website')
  await expect(card).toContainText('Rust')
  await expect(card).toContainText('main')
  await expect(card).toContainText('3 edited files')
  await page.getByRole('button', { name: 'Open website in VS Code' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-opened', 'editor /Users/me/Code/website')
  await page.getByRole('button', { name: /^website/ }).click()
  await expect(kaiju.item('readme.md')).toBeVisible()
})
