/** Lets the browser draw the way from one page to the next. Elements with the same name move. */
let arrived: (() => void) | null = null

/** Called once the new page is in the document. */
export function pageArrived() {
  arrived?.()
  arrived = null
}

export function canMove(): boolean {
  return (
    'startViewTransition' in document &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function movePage(change: () => void) {
  document.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        arrived = resolve
        // The old page is only a picture until then, so never wait for long.
        setTimeout(pageArrived, 500)
        change()
      }),
  )
}
