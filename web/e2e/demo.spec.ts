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

const api = /localhost:8000/

test('a sleeping server shows a snapshot until the live demo is back', async ({ page }) => {
  await page.route(api, (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('This is a snapshot from Tue 27 Mar, 14:00')
  const machine = page.locator('a[href="/machines/pelletizer-1"]').last()
  await expect(machine).toContainText('Simulated')
  await checkPage(page)
  await machine.click()
  await expect(page.locator('.power-line path')).toBeVisible()
  await page.getByRole('button', { name: '7 days' }).click()
  await expect(page.locator('.power-line path')).toBeVisible()
  await checkPage(page)

  await page.unroute(api)
  await expect(page.getByRole('status')).toBeEmpty({ timeout: 15_000 })
  await expect(page.locator('.power-line path')).toBeVisible()
})

test('going back returns to the same place on the page', async ({ page }) => {
  // Low enough that the page has to scroll.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 500 })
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

for (const height of [650, 900]) {
  test(`the text of every machine stays in its own row, ${height} pixels high`, async ({
    page,
  }) => {
    const { width } = page.viewportSize()!
    // 320 is the smallest phone.
    await page.setViewportSize({ width: height === 650 && width < 400 ? 320 : width, height })
    await page.route(api, (route) => route.abort())
    await page.route('**/snapshot/summary.json', async (route) => {
      const response = await route.fetch()
      const summary = await response.json()
      const statuses = ['off_hours', 'high_usage', 'offline', 'off', 'normal', 'off_hours']
      summary.machines.forEach((machine: object, i: number) =>
        Object.assign(machine, { status: statuses[i], scenario: true }),
      )
      await route.fulfill({ response, json: summary })
    })
    await page.goto('/')
    const rows = page.getByRole('listitem').filter({ has: page.locator('a[href^="/machines/"]') })
    await expect(rows).toHaveCount(6)
    await expect(rows.filter({ hasText: 'Simulated' })).toHaveCount(6)
    const tooTall = await rows.evaluateAll((all) =>
      all
        .filter((row) => {
          const link = row.querySelector('a')!
          return [...link.children].some(
            (part) => part.getBoundingClientRect().height > row.getBoundingClientRect().height,
          )
        })
        .map((row) => row.textContent),
    )
    expect(tooTall).toEqual([])
  })
}
