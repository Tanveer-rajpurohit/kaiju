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
