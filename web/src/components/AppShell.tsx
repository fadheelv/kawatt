import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { SOURCE_CODE } from '../lib/links'
import { DemoBanner } from './DemoBanner'

const PAGES = [
  ['/', 'Overview'],
  ['/alerts', 'Alerts'],
  ['/how-it-works', 'How it works'],
  ['/about', 'About the data'],
] as const

export function AppShell() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <>
      <DemoBanner />
      <div className="mx-auto flex min-h-[calc(100dvh-2.25rem)] max-w-6xl flex-col px-4 sm:px-6">
        <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 py-5">
          <NavLink to="/" className="wider text-3xl font-extrabold">
            Kawatt
          </NavLink>
          <nav
            aria-label="Main"
            className="flex flex-wrap gap-x-3.5 text-[15px] sm:gap-x-6 sm:text-base"
          >
            {PAGES.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end
                className="border-b-2 border-transparent py-1 font-medium hover:border-ink-soft aria-[current=page]:border-wire"
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main>
          <Outlet />
        </main>
        <footer className="mt-auto flex flex-wrap justify-between gap-x-8 gap-y-2 py-8 text-sm text-ink-soft">
          <p>Machine-level energy monitoring for factories.</p>
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            <a href={SOURCE_CODE} className="underline underline-offset-4 hover:text-ink">
              Source code
            </a>
            <a
              href="https://doi.org/10.21227/cg5v-dk02"
              className="underline underline-offset-4 hover:text-ink"
            >
              Dataset
            </a>
          </p>
        </footer>
      </div>
    </>
  )
}
