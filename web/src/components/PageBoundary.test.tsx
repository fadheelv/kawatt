import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { PageBoundary } from './PageBoundary'

test('a page that cannot load offers a reload instead of a blank screen', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Broken = () => {
    throw new TypeError('Failed to fetch dynamically imported module')
  }
  render(
    <PageBoundary>
      <Broken />
    </PageBoundary>,
  )
  expect(screen.getByText("This page couldn't load")).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
})
