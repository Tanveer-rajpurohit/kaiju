import { expect, test } from './kaiju'

test('100,000 files: draws only visible rows, jumps to the end and selects all', async ({ kaiju, page }) => {
  await page.goto('/?huge')
  await kaiju.open('Desktop')
  await expect(kaiju.status).toContainText('100,000 items')
  await page.getByRole('button', { name: 'List' }).click()
  await expect(kaiju.item('file 0.txt')).toBeVisible()
  expect(await kaiju.files.getByRole('option').count()).toBeLessThan(60)
  await kaiju.files.focus()
  await page.keyboard.press('End')
  await expect(kaiju.item('file 99999.txt')).toBeInViewport()
  expect(await kaiju.files.getByRole('option').count()).toBeLessThan(60)
  await page.keyboard.press('Control+a')
  await expect(kaiju.status).toContainText('100,000 of 100,000 items selected')
})
