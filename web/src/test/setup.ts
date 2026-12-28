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

// Current Chrome returns a promise here, which an effect must not pass on.
vi.stubGlobal('scrollTo', () => Promise.resolve())

afterEach(cleanup)
