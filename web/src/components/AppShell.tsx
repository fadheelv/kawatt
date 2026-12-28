import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { DemoBanner } from './DemoBanner'

const PAGES = [
  ['/', 'Overview'],
  ['/alerts', 'Alerts'],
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
      <div className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 py-5">
          <NavLink to="/" className="wide text-2xl font-extrabold tracking-tight">
            Kawatt
          </NavLink>
          <nav aria-label="Main" className="flex gap-5">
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
      </div>
    </>
  )
}
