import { expect, test } from './kaiju'

test('goes into folders, back, forward and up', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await kaiju.item('Trips').dblclick()
  await expect(kaiju.item('Lisbon.txt')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(kaiju.item('Trips')).toBeVisible()
  await page.getByRole('button', { name: 'Forward' }).click()
  await expect(kaiju.item('Lisbon.txt')).toBeVisible()
  await page.getByRole('navigation', { name: 'Path' }).getByRole('button', { name: 'Documents' }).click()
  await expect(kaiju.item('Trips')).toBeVisible()
  await expect(kaiju.status).toContainText('5 items')
})

test('opens a file in its app', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await kaiju.item('notes.txt').dblclick()
  await expect(page.locator('html')).toHaveAttribute('data-opened', '/Users/me/Documents/notes.txt')
})

test('says why a folder cannot be opened and offers a way back', async ({ kaiju, page }) => {
  await kaiju.item('Locked').dblclick()
  await expect(page.getByText('You do not have permission to open this folder')).toBeVisible()
  await page.getByRole('button', { name: 'Go back' }).click()
  await expect(kaiju.item('Locked')).toBeVisible()
})

test('an empty folder says so', async ({ kaiju, page }) => {
  await kaiju.open('Pictures')
  await expect(page.getByText('This folder is empty')).toBeVisible()
})

test('hidden files can be shown', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await expect(kaiju.item('.secret')).toHaveCount(0)
  await kaiju.files.click({ button: 'right', position: { x: 600, y: 400 } })
  await page.getByRole('menuitem', { name: 'Show hidden files' }).click()
  await expect(kaiju.item('.secret')).toBeVisible()
})

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [1120, 640]) {
    test(`fits the window, ${colorScheme}, ${width}px`, async ({ kaiju, page }) => {
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width, height: 600 })
      await kaiju.open('Documents')
      await page.getByRole('button', { name: 'List' }).click()
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(over).toBeLessThanOrEqual(0)
      await expect(kaiju.item('budget 2.xlsx')).toBeInViewport()
    })
  }
}

test('recent folders leave out the ones only passed through', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await kaiju.item('Trips').dblclick()
  await expect(kaiju.item('Lisbon.txt')).toBeVisible()
  await page.waitForTimeout(3_200)
  await kaiju.place('Home').click()
  await expect(page.locator('.recent .name')).toHaveText(['Trips'])
})
