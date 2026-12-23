import { expect, test as base, type Locator, type Page } from '@playwright/test'

/** Opens the app on the made-up computer and fails the test on any page error. */
export const test = base.extend<{ kaiju: Kaiju }>({
  kaiju: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
    await page.goto('/')
    await use(new Kaiju(page))
    expect(errors).toEqual([])
  },
})

export class Kaiju {
  readonly files: Locator
  readonly status: Locator
  readonly toast: Locator

  constructor(readonly page: Page) {
    this.files = page.getByRole('listbox', { name: 'Files' })
    this.status = page.locator('.status [role=status]')
    this.toast = page.locator('.toast')
  }

  item = (name: string) => this.files.getByRole('option', { name: `${name},` })
  names = () => this.files.locator('.item .name').allTextContents()

  async open(place: string) {
    await this.page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: place }).click()
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(place)
    await expect(this.files).toBeVisible()
  }
}

export { expect }
