import { Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { NotFound } from './pages/NotFound'
import { Overview } from './pages/Overview'

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Overview />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
