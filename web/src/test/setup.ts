import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// jsdom has no layout, and Recharts waits for a size before it draws.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 800, 288)
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { value: 800 },
  offsetHeight: { value: 288 },
  clientWidth: { value: 800 },
  clientHeight: { value: 288 },
})

// Current Chrome returns a promise here, which an effect must not pass on.
vi.stubGlobal('scrollTo', () => Promise.resolve())

afterEach(cleanup)
