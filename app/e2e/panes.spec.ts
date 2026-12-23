import { expect, test } from './kaiju'

test('files move and copy between two panes', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await page.getByRole('button', { name: 'Two panes' }).click()
  const second = page.getByRole('listbox', { name: 'Files in the second pane' })
  await expect(second.getByRole('option', { name: 'Trips,' })).toBeVisible()
  await second.getByRole('option', { name: 'Trips,' }).dblclick()
  await expect(second.getByRole('option', { name: 'Lisbon.txt,' })).toBeVisible()
  await expect(kaiju.item('notes.txt')).toBeVisible()

  await kaiju.item('notes.txt').dragTo(second)
  await expect(second.getByRole('option', { name: 'notes.txt,' })).toBeVisible()
  await expect(kaiju.item('notes.txt')).toHaveCount(0)

  await kaiju.item('budget 2.xlsx').click()
  await page.keyboard.press('Control+c')
  await second.click({ position: { x: 200, y: 400 } })
  await page.keyboard.press('Control+v')
  await expect(second.getByRole('option', { name: 'budget 2.xlsx,' })).toBeVisible()
  await expect(kaiju.item('budget 2.xlsx')).toBeVisible()
  await page.getByRole('button', { name: 'Two panes' }).click()
  await expect(page.getByRole('listbox')).toHaveCount(1)
})

test('tabs keep their own place', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await page.keyboard.press('Control+t')
  await kaiju.open('Downloads')
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveText(['Documents', 'Downloads'])
  await tabs.nth(0).click()
  await expect(kaiju.item('Trips')).toBeVisible()
  await page.keyboard.press('Control+Tab')
  await expect(kaiju.item('film.mp4')).toBeVisible()
  await page.keyboard.press('Control+w')
  await expect(kaiju.item('Trips')).toBeVisible()
  await expect(tabs).toHaveCount(0)
})
