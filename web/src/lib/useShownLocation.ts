import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigationType } from 'react-router'

/** True after a swipe back that the browser has already drawn itself. */
let drawn = false
const positions = new Map<string, number>()

function canMove(): boolean {
  return (
    'startViewTransition' in document &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * The location of the page on the screen. It follows the address after the browser has taken a
 * picture of the old page, so links and the back button move to the next page in the same way.
 */
export function useShownLocation() {
  const location = useLocation()
  const back = useNavigationType() === 'POP'
  const [shown, setShown] = useState(location)
  const path = useRef(shown.pathname)

  const moves = shown.pathname !== location.pathname && canMove() && !(back && drawn)
  if (shown !== location && !moves) setShown(location)

  useEffect(() => {
    // The browser would scroll the old page before its picture is taken.
    window.history.scrollRestoration = 'manual'
    const note = (event: PopStateEvent) => {
      drawn = event.hasUAVisualTransition
    }
    window.addEventListener('popstate', note)
    return () => window.removeEventListener('popstate', note)
  }, [])

  useLayoutEffect(() => {
    if (!moves) return
    const move = document.startViewTransition(() => flushSync(() => setShown(location)))
    // A second click ends the first movement early, which is fine.
    move.ready.catch(() => {})
  }, [location, moves])

  useLayoutEffect(() => {
    if (path.current !== shown.pathname) {
      path.current = shown.pathname
      window.scrollTo(0, back ? (positions.get(shown.key) ?? 0) : 0)
    }
    const save = () => positions.set(shown.key, window.scrollY)
    save()
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [shown, back])

  return shown
}
