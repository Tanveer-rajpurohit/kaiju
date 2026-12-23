import { expect, test } from './kaiju'

test('sorts from the headings in list view', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await page.getByRole('button', { name: 'List' }).click()
  const wait = (names: string[]) => expect.poll(kaiju.names).toEqual(names)
  await wait(['Empty', 'Trips', 'budget 2.xlsx', 'budget 10.xlsx', 'notes.txt'])
  await page.getByRole('button', { name: 'Sort by name' }).click()
  await wait(['Trips', 'Empty', 'notes.txt', 'budget 10.xlsx', 'budget 2.xlsx'])
  await page.getByRole('button', { name: 'Sort by size' }).click()
  await wait(['Trips', 'Empty', 'budget 10.xlsx', 'budget 2.xlsx', 'notes.txt'])
})

test('columns show the folders above and look inside the selected one', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await page.getByRole('button', { name: 'Columns' }).click()
  await expect(page.locator('.column')).toHaveCount(4)
  await kaiju.item('Trips').click()
  await expect(page.getByRole('listbox', { name: 'Trips' }).getByRole('option', { name: 'Lisbon.txt' })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trips')
  await kaiju.files.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Documents')
  await expect(kaiju.item('Trips')).toHaveAttribute('aria-selected', 'true')
})

test('the gallery shows the selected file large and moves sideways', async ({ kaiju, page }) => {
  await kaiju.open('Downloads')
  await page.getByRole('button', { name: 'Gallery' }).click()
  await kaiju.item('notes.txt').click()
  await expect(page.locator('.stage')).toContainText('Buy milk')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.stage strong')).toHaveText('photo.jpg')
})

test('each folder keeps its own view, also after a restart', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await page.getByRole('button', { name: 'List' }).click()
  await kaiju.open('Downloads')
  await page.getByRole('button', { name: 'Gallery' }).click()
  await page.reload()
  await kaiju.open('Documents')
  await expect(page.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
  await kaiju.open('Downloads')
  await expect(page.getByRole('button', { name: 'Gallery' })).toHaveAttribute('aria-pressed', 'true')
})

test('a folder seen before keeps its view when another one is changed', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await kaiju.open('Downloads')
  await page.getByRole('button', { name: 'List' }).click()
  await kaiju.open('Documents')
  await expect(page.getByRole('button', { name: 'Icons' })).toHaveAttribute('aria-pressed', 'true')
})

test('the list sorts by date', async ({ kaiju, page }) => {
  await kaiju.open('Documents')
  await page.getByRole('button', { name: 'List' }).click()
  await page.getByRole('button', { name: 'Date modified' }).click()
  await expect.poll(kaiju.names).toEqual(['Trips', 'Empty', 'notes.txt', 'budget 10.xlsx', 'budget 2.xlsx'])
})
