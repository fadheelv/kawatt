import { Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { PageBoundary } from './components/PageBoundary'
import { SourceProvider } from './components/SourceProvider'
import { useShownLocation } from './lib/useShownLocation'
import { About } from './pages/About'
import { Alerts } from './pages/Alerts'
import { HowItWorks } from './pages/HowItWorks'
import { Machine } from './pages/Machine'
import { NotFound } from './pages/NotFound'
import { Overview } from './pages/Overview'

export function App() {
  const location = useShownLocation()
  return (
    <SourceProvider>
      <Routes location={location}>
        <Route element={<AppShell />}>
          <Route index element={<Overview />} />
          <Route
            path="machines/:slug"
            element={
              <PageBoundary>
                <Machine />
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
