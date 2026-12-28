import type { PointerEvent } from 'react'
import { SLOT_MS, clamp } from '../lib/day'

/** An invisible slider over a chart. Pointer, touch and keyboard choose a time to look back at. */
export function Timeline(props: {
  label: string
  valueText: string
  start: number
  slots: number
  at: number | null
  left: number
  height: number
  /** Null means the present. */
  onLook: (time: number | null) => void
}) {
  const { start, slots, at, left, height, onLook } = props
  function follow(event: PointerEvent<HTMLInputElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const slot = clamp((event.clientX - box.left) / box.width, 0, 1) * slots
    onLook(slot >= slots - 1 ? null : start + slot * SLOT_MS)
  }
  return (
    <input
      type="range"
      className="timeline absolute top-0 m-0"
      // Not a measured width: before the first measurement it would be wider than a phone.
      style={{ left, width: `calc(100% - ${left}px)`, height }}
      aria-label={props.label}
      aria-valuetext={props.valueText}
      min={0}
      max={slots - 1}
      value={at ?? slots - 1}
      onChange={(event) => {
        const slot = Number(event.target.value)
        onLook(slot === slots - 1 ? null : start + (slot + 0.5) * SLOT_MS)
      }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onLook(null)}
      onKeyDown={(event) => event.key === 'Escape' && onLook(null)}
    />
  )
}
