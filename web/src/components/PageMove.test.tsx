import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from '../App'
import { createQueryClient } from '../lib/api'
import { open, serve, summary } from '../test/server'

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'startViewTransition')
  Reflect.deleteProperty(window, 'matchMedia')
})

function browser({ still }: { still: boolean }) {
  // Like the real one, it draws the old page before it asks for the new one.
  const start = vi.fn((change: () => void) => {
    setTimeout(() => act(change))
    return { ready: Promise.resolve() }
  })
  Object.assign(document, { startViewTransition: start })
  Object.assign(window, { matchMedia: () => ({ matches: still }) })
  return start
}

test('changing the page moves from the old to the new one', async () => {
  serve({ '/summary': summary() })
  open('/about')
  const start = browser({ still: false })
  fireEvent.click(await screen.findByRole('link', { name: 'Alerts' }))
  expect(start).toHaveBeenCalledOnce()
  expect(await screen.findByRole('heading', { name: 'Alerts', level: 1 })).toBeInTheDocument()
})

test('without motion, the page changes at once', async () => {
  serve({ '/summary': summary() })
  open('/about')
  const start = browser({ still: true })
  fireEvent.click(await screen.findByRole('link', { name: 'Alerts' }))
  expect(start).not.toHaveBeenCalled()
  expect(await screen.findByRole('heading', { name: 'Alerts', level: 1 })).toBeInTheDocument()
})

test('a click that opens a new tab is left to the browser', async () => {
  serve({ '/summary': summary() })
  open('/about')
  const start = browser({ still: false })
  fireEvent.click(await screen.findByRole('link', { name: 'Alerts' }), { metaKey: true })
  expect(start).not.toHaveBeenCalled()
})

/** Opens the page with the history of the browser, then goes to Alerts and back. */
async function goBack({ shownByBrowser = false } = {}) {
  serve({ '/summary': summary() })
  window.history.replaceState(null, '', '/about')
  render(
    <QueryClientProvider client={createQueryClient()}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>,
  )
  const start = browser({ still: false })
  const position = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(640)
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(((_: number, y: number) => {
    position.mockReturnValue(y)
  }) as typeof window.scrollTo)
  fireEvent.scroll(window)
  fireEvent.click(await screen.findByRole('link', { name: 'Alerts' }))
  await screen.findByRole('heading', { name: 'Alerts', level: 1 })
  expect(scroll).toHaveBeenLastCalledWith(0, 0)
  start.mockClear()
  if (shownByBrowser)
    window.addEventListener(
      'popstate',
      (event) => Object.assign(event, { hasUAVisualTransition: true }),
      { capture: true, once: true },
    )
  act(() => window.history.back())
  await screen.findByRole('heading', { name: 'About the data', level: 1 })
  return { start, scroll }
}

test('the back button moves too, and returns to the same place on the page', async () => {
  const { start, scroll } = await goBack()
  expect(start).toHaveBeenCalledOnce()
  expect(scroll).toHaveBeenLastCalledWith(0, 640)
})

test('a swipe back that the browser has already drawn is not drawn again', async () => {
  const { start, scroll } = await goBack({ shownByBrowser: true })
  expect(start).not.toHaveBeenCalled()
  expect(scroll).toHaveBeenLastCalledWith(0, 640)
})
