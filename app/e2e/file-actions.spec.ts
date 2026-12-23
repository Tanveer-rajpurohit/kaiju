import { expect, test } from './kaiju'

test.beforeEach(({ kaiju }) => kaiju.open('Documents'))

test('makes a folder and names it straight away', async ({ kaiju, page }) => {
  await page.getByRole('button', { name: 'New folder' }).click()
  const field = page.getByRole('textbox', { name: 'New name for New folder' })
  await expect(field).toBeFocused()
  await field.fill('Taxes')
  await field.press('Enter')
  await expect(kaiju.item('Taxes')).toHaveAttribute('aria-selected', 'true')
})

test('rename: Escape keeps the name, and a used name is refused', async ({ kaiju, page }) => {
  await kaiju.item('notes.txt').click()
  await page.keyboard.press('F2')
  await page.getByRole('textbox', { name: 'New name' }).fill('other.txt')
  await page.keyboard.press('Escape')
  await expect(kaiju.item('notes.txt')).toBeVisible()
  await page.keyboard.press('F2')
  await page.getByRole('textbox', { name: 'New name' }).fill('budget 2.xlsx')
  await page.keyboard.press('Enter')
  await expect(kaiju.toast).toContainText('already exists')
  await expect(kaiju.item('notes.txt')).toBeVisible()
})

test('delete goes to the bin and undo brings it back', async ({ kaiju, page }) => {
  await kaiju.item('Trips').click()
  await kaiju.item('notes.txt').click({ modifiers: ['Control'] })
  await expect(kaiju.status).toContainText('2 of 5 items selected')
  await page.keyboard.press('Delete')
  await expect(kaiju.toast).toContainText('2 items moved to the bin')
  await expect(kaiju.status).toContainText('3 items')
  await page.keyboard.press('Control+z')
  await expect(kaiju.item('Trips')).toBeVisible()
  await expect(kaiju.item('notes.txt')).toBeVisible()
})

test('a name clash asks, and keeping both keeps both', async ({ kaiju, page }) => {
  await kaiju.item('notes.txt').click()
  await page.keyboard.press('Control+c')
  await kaiju.open('Downloads')
  await kaiju.files.focus()
  await page.keyboard.press('Control+v')
  const dialog = page.getByRole('dialog', { name: 'This name is already used' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Keep both' }).click()
  await expect(kaiju.item('notes 2.txt')).toBeVisible()
  await expect(kaiju.item('notes.txt')).toBeVisible()
})

test('dragging onto a folder moves the item there', async ({ kaiju }) => {
  await kaiju.item('notes.txt').dragTo(kaiju.item('Trips'))
  await expect(kaiju.item('notes.txt')).toHaveCount(0)
  await kaiju.item('Trips').dblclick()
  await expect(kaiju.item('notes.txt')).toBeVisible()
})

test('cut and paste moves, and duplicate copies', async ({ kaiju, page }) => {
  await kaiju.item('budget 2.xlsx').click()
  await page.keyboard.press('Control+d')
  await expect(kaiju.item('budget 2 copy.xlsx')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Control+x')
  await kaiju.item('Empty').dblclick()
  await expect(page.getByText('This folder is empty')).toBeVisible()
  await kaiju.files.focus()
  await page.keyboard.press('Control+v')
  await expect(kaiju.item('budget 2 copy.xlsx')).toBeVisible()
})

test('right-click keeps the selection and offers actions for it', async ({ kaiju, page }) => {
  await kaiju.item('Trips').click()
  await kaiju.item('notes.txt').click({ modifiers: ['Control'] })
  await kaiju.item('Trips').click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeDisabled()
  await expect(kaiju.status).toContainText('2 of 5 items selected')
  await page.keyboard.press('Escape')
  await kaiju.item('Empty').click({ button: 'right' })
  await expect(kaiju.status).toContainText('1 of 5 items selected')
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await expect(page.getByRole('textbox', { name: 'New name for Empty' })).toBeFocused()
})
