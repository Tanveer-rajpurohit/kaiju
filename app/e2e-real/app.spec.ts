import { chromium, expect, test, type Browser } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Kaiju } from '../e2e/kaiju'

const PORT = 9333
const target = resolve('..', 'target')
// Everything this test changes is inside this folder, which it makes and removes.
const trial = join(target, 'real-app-trial')
let app: ChildProcess
let browser: Browser

test.skip(process.platform !== 'win32', 'The window can only be driven this way on Windows')

test.beforeEach(async () => {
  rmSync(trial, { recursive: true, force: true })
  mkdirSync(join(trial, 'Inner'), { recursive: true })
  writeFileSync(join(trial, 'one.txt'), 'first')
  writeFileSync(join(trial, 'Café 🎬.txt'), 'second')
  writeFileSync(join(trial, 'Inner', 'one.txt'), 'already here')
  app = spawn(join(target, 'release', 'kaiju.exe'), {
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
  })
  await expect(async () => {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)
  }).toPass({ timeout: 20_000 })
})

test.afterEach(async () => {
  await browser?.close()
  app.kill()
  rmSync(trial, { recursive: true, force: true })
})

test('real files: browse, clash, move, bin and undo', async () => {
  const page = browser.contexts()[0]!.pages()[0]!
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  const kaiju = new Kaiju(page)
  const go = async (name: string) => {
    // Long folders only draw what is on screen, so find the folder by its name.
    await page.getByRole('searchbox').fill('')
    const row = kaiju.files.getByRole('option', { name: `${name}, Folder`, exact: true })
    await expect(async () => {
      if (!(await row.count())) await kaiju.files.hover().then(() => page.mouse.wheel(0, 400))
      await row.dblclick({ timeout: 500 })
    }).toPass()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
  }

  const [drive, ...folders] = trial.split('\\')
  await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: `(${drive})` }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(drive!)
  for (const folder of folders) await go(folder)
  await expect.poll(kaiju.names).toEqual(['Inner', 'Café 🎬.txt', 'one.txt'])
  await page.screenshot({ path: join(target, 'shots', 'real-files.png') })

  await kaiju.item('one.txt').click()
  await page.keyboard.press('Control+x')
  await go('Inner')
  await kaiju.files.focus()
  await page.keyboard.press('Control+v')
  await page.getByRole('dialog').getByRole('button', { name: 'Keep both' }).click()
  await expect(kaiju.item('one 2.txt')).toBeVisible()
  expect(readFileSync(join(trial, 'Inner', 'one 2.txt'), 'utf8')).toBe('first')
  expect(readFileSync(join(trial, 'Inner', 'one.txt'), 'utf8')).toBe('already here')
  expect(existsSync(join(trial, 'one.txt'))).toBe(false)

  await kaiju.item('one 2.txt').click()
  await page.keyboard.press('Delete')
  await expect(kaiju.item('one 2.txt')).toHaveCount(0)
  expect(existsSync(join(trial, 'Inner', 'one 2.txt'))).toBe(false)
  await page.keyboard.press('Control+z')
  await expect(kaiju.item('one 2.txt')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(kaiju.item('one 2.txt')).toHaveCount(0)
  expect(readFileSync(join(trial, 'one.txt'), 'utf8')).toBe('first')
  expect(errors).toEqual([])
})
