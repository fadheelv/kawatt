import { Suspense, lazy } from 'react'
import { Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { PageBoundary } from './components/PageBoundary'
import { SourceProvider } from './components/SourceProvider'
import { About } from './pages/About'
import { Alerts } from './pages/Alerts'
import { HowItWorks } from './pages/HowItWorks'
import { NotFound } from './pages/NotFound'
import { Overview } from './pages/Overview'

// The chart library is most of the code, and only this page needs it.
const Machine = lazy(() => import('./pages/Machine').then((m) => ({ default: m.Machine })))

export function App() {
  return (
    <SourceProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Overview />} />
          <Route
            path="machines/:slug"
            element={
              <PageBoundary>
                <Suspense fallback={<p>Loading…</p>}>
                  <Machine />
                </Suspense>
              </PageBoundary>
            }
          />
          <Route path="alerts" element={<Alerts />} />
          <Route path="how-it-works" element={<HowItWorks />} />
          <Route path="about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </SourceProvider>
  )
}
