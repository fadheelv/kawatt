import { expect, test, type Page } from '@playwright/test'

const BANNER = 'Public data from a factory in Brazil, replayed. Not live.'

async function checkPage(page: Page) {
  await expect(page.getByText(BANNER)).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, 'horizontal scrolling').toBe(0)
}

test('a visitor can follow a machine from the overview to its data', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))

  await page.goto('/')
  const machine = page.locator('a[href="/machines/pelletizer-1"]').last()
  await expect(machine).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Used today')).toBeVisible()
  await checkPage(page)

  const slider = page.getByRole('slider')
  await slider.focus()
  await page.keyboard.press('Home')
  await expect(page.getByRole('button', { name: 'Back to now' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to now' }).click()
  await expect(page.getByRole('button', { name: 'Back to now' })).toBeHidden()

  await machine.click()
  await expect(page.getByRole('heading', { name: 'Pelletizer 1' })).toBeVisible()
  await expect(page.locator('.power-line path')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Energy by day' })).toBeVisible()
  await checkPage(page)
  await page.getByRole('button', { name: '19–23 Feb' }).click()
  await expect(page.getByRole('rowheader', { name: 'Fri 23 Feb' })).toBeVisible()
  await expect(page.locator('.power-line path')).toBeVisible()
  await checkPage(page)

  await page.getByRole('link', { name: 'Alerts', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Alerts' })).toBeVisible()
  await page.getByLabel('Type').selectOption({ label: 'No sensor data' })
  await expect(page).toHaveURL(/kind=offline/)
  await page.reload()
  await expect(page.getByLabel('Type')).toHaveValue('offline')
  await checkPage(page)

  await page.getByRole('link', { name: 'How it works' }).click()
  // Always there. The worked example is not: on some days of the replay no machine runs.
  await expect(page.getByText('Readings stored')).toBeVisible()
  await checkPage(page)

  await page.getByRole('link', { name: 'About the data' }).click()
  await expect(page.getByRole('link', { name: /IMDELD/ })).toBeVisible()
  await checkPage(page)

  expect(problems).toEqual([])
})

test('a sleeping server shows a snapshot until the live demo is back', async ({ page }) => {
  const api = /localhost:8000/
  await page.route(api, (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('This is a snapshot from Wed 28 Mar, 18:45')
  const fan = page.locator('a[href="/machines/exhaust-fan-2"]').last()
  await expect(fan).toContainText('Simulated')
  await checkPage(page)
  await fan.click()
  await expect(page.locator('.power-line path')).toBeVisible()
  await page.getByRole('button', { name: '7 days' }).click()
  await expect(page.locator('.power-line path')).toBeVisible()
  await checkPage(page)

  await page.unroute(api)
  await expect(page.getByRole('status')).toBeEmpty({ timeout: 15_000 })
  await expect(page.locator('.power-line path')).toBeVisible()
})

test('going back returns to the same place on the page', async ({ page }) => {
  await page.goto('/')
  const machine = page.getByRole('link', { name: /Double-pole Contactor 2/ })
  await machine.scrollIntoViewIfNeeded()
  await expect(page.getByRole('slider')).toBeAttached()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const place = await page.evaluate(() => window.scrollY)
  expect(place).toBeGreaterThan(0)
  await machine.click()
  await expect(page.locator('h1')).toHaveText('Double-pole Contactor 2')
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Factory power')
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - place))
    .toBeLessThan(60)
})
