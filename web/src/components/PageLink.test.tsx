import { fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { open, serve, summary } from '../test/server'

afterEach(() => {
  Reflect.deleteProperty(document, 'startViewTransition')
  Reflect.deleteProperty(window, 'matchMedia')
})

function browser({ still }: { still: boolean }) {
  const start = vi.fn((change: () => Promise<void>) => void change())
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
