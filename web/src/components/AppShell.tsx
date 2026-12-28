import { useLayoutEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { NavLink } from './PageLink'
import { SOURCE_CODE } from '../lib/links'
import { pageArrived } from '../lib/pageMove'
import { Logo } from './Logo'
import { DemoBanner } from './DemoBanner'

const PAGES = [
  ['/', 'Overview'],
  ['/alerts', 'Alerts'],
  ['/how-it-works', 'How it works'],
  ['/about', 'About the data'],
] as const

export function AppShell() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    pageArrived()
  }, [pathname])
  return (
    <>
      <DemoBanner />
      <div className="mx-auto flex min-h-[calc(100dvh-2.25rem)] max-w-[76rem] flex-col px-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 pt-5 pb-7">
          <NavLink
            to="/"
            className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight"
          >
            <Logo />
            Kawatt
          </NavLink>
          <nav
            aria-label="Main"
            className="flex flex-wrap gap-x-3 text-[15px] min-[400px]:gap-x-4 sm:gap-x-7 sm:text-base"
          >
            {PAGES.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end
                className="py-1 underline-offset-6 hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline aria-[current=page]:decoration-2"
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main>
          <Outlet />
        </main>
        <footer className="mt-auto flex flex-wrap justify-between gap-x-8 gap-y-2 pt-16 pb-8 text-sm text-ink-soft">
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
