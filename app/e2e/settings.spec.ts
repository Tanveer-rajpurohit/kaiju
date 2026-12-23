import { expect, test } from './kaiju'

test('a theme is used at once and kept', async ({ kaiju, page }) => {
  await expect(kaiju.files).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const before = await ground()
  await page.getByRole('radio', { name: 'Midnight' }).check({ force: true })
  await expect.poll(ground).not.toBe(before)
  const midnight = await ground()
  await page.reload()
  expect(await ground()).toBe(midnight)
})

test('hidden files have a button, and folder sizes can be shown', async ({ kaiju, page }) => {
  await page.getByRole('button', { name: 'Hidden files' }).click()
  await expect(kaiju.item('.models')).toBeVisible()
  await page.getByRole('button', { name: 'List' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: /Show folder sizes/ }).check()
  await page.keyboard.press('Escape')
  await expect(kaiju.item('.models')).toContainText('5.1 GB')
})

test('a folder can be kept in the sidebar', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await kaiju.item('Trips').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Add to sidebar' }).click()
  await kaiju.open('Trips')
  await expect(kaiju.item('Lisbon.txt')).toBeVisible()
})
