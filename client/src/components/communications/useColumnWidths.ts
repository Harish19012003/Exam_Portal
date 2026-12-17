/**
 * Resizable editor columns
 *
 * Remembers a pixel width per channel column. A column with no saved width keeps its default (flexible or
 * fixed — the caller decides). Dragging a handle reads the column's current width, so it works from either state.
 * Double-click a handle to put that column back to its default.
 */

import { useState } from 'react'

// v2: the default widths grew, so widths saved by hand under the old key are dropped.
const KEY = 'ev:editor-column-widths:v2'
export const COLUMN_MIN = 280
export const COLUMN_MAX = 1100

type Widths = Record<string, number>

const load = (): Widths => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Widths
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number' && v >= COLUMN_MIN && v <= COLUMN_MAX))
  } catch { return {} }
}
const save = (w: Widths) => { try { localStorage.setItem(KEY, JSON.stringify(w)) } catch { /* ignore */ } }

export function useColumnWidths() {
  const [widths, setWidths] = useState<Widths>(load)
  const [dragging, setDragging] = useState(false)

  const startResize = (id: string, e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault()
    const column = e.currentTarget.previousElementSibling as HTMLElement | null
    if (!column) return
    const startX = e.clientX
    const startW = column.getBoundingClientRect().width
    let latest = startW
    setDragging(true)
    const move = (ev: PointerEvent) => {
      latest = Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, startW + ev.clientX - startX))
      setWidths((w) => ({ ...w, [id]: latest }))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setWidths((w) => { const next = { ...w, [id]: Math.round(latest) }; save(next); return next })
      setDragging(false)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const reset = (id: string) =>
    setWidths((w) => { const { [id]: _drop, ...rest } = w; save(rest); return rest })

  return { widths, dragging, startResize, reset }
}
