/**
 * Device preview kit
 *
 * Shared pieces for previewing content "as on a device":
 *   - PREVIEW_DEVICES   → Current device / Mobile / Tablet / Desktop with real pixel sizes
 *   - DeviceSwitcher    → dropdown picker; each option shows its pixel size
 *   - ScaledDeviceFrame → a bezel at the device's true width, scaled down to fit the available space
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIsDarkMode } from '../communications/useIsDarkMode'
import { DynamicDropdown } from '../DynamicData'
import { Laptop, Monitor, Smartphone, Tablet } from 'lucide-react'
import { PhoneChrome, TabletChrome, LaptopChrome } from './DeviceChromes'

export type PreviewDeviceId = 'current' | 'mobile' | 'tablet' | 'desktop'

export interface PreviewDevice {
  id: PreviewDeviceId
  label: string
  icon: typeof Monitor
  /** Viewport width in CSS px — undefined for "current" (measured live). */
  width?: number
  /** Viewport height in CSS px shown inside the bezel. */
  height?: number
  note: string
}

export const PREVIEW_DEVICES: PreviewDevice[] = [
  { id: 'current', label: 'Current device', icon: Monitor, note: 'Your screen, no frame' },
  { id: 'mobile', label: 'Mobile', icon: Smartphone, width: 390, height: 760, note: 'Phones, e.g. iPhone 14' },
  { id: 'tablet', label: 'Tablet', icon: Tablet, width: 768, height: 680, note: 'iPad, portrait' },
  { id: 'desktop', label: 'Desktop', icon: Laptop, width: 1280, height: 800, note: 'Typical laptop screen (16:10)' },
]

const sizeText = (d: PreviewDevice, currentWidth: number) =>
  d.width ? `${d.width} × ${d.height} px` : `${currentWidth} px wide (live)`

export function DeviceSwitcher({
  value, onChange, currentWidth,
}: { value: PreviewDeviceId; onChange: (id: PreviewDeviceId) => void; currentWidth: number }) {
  const isDarkMode = useIsDarkMode()
  // The shared dropdown takes plain strings, so each option carries its pixel size in the label.
  const labels = useMemo(
    () => PREVIEW_DEVICES.map((d) => `${d.label} · ${sizeText(d, currentWidth)}`),
    [currentWidth],
  )
  const current = Math.max(0, PREVIEW_DEVICES.findIndex((d) => d.id === value))
  return (
    <div className="w-60 max-w-full" aria-label="Preview device">
      <DynamicDropdown
        value={labels[current]}
        options={labels}
        onChange={(label) => {
          const next = PREVIEW_DEVICES[labels.indexOf(label)]
          if (next) onChange(next.id)
        }}
        isDarkMode={isDarkMode}
        variant="form"
        required
        minMenuWidth={260}
      />
    </div>
  )
}

// Bezel thickness added around the screen, per chrome (see DeviceChromes).
const CHROME = {
  mobile: { x: 20, y: 20 },
  tablet: { x: 28, y: 28 },
  // LAPTOP_BEZEL: sides 10+10 + base overhang 40+40 · top 18 + bottom 12 + base 14
  desktop: { x: 100, y: 44 },
} as const

/**
 * Renders `children(width, height)` inside a bezel at the device's true size, scaled to fit.
 * By default it fits the available WIDTH; `fitHeight` also keeps it within the parent's
 * content height (so the whole device is visible without scrolling).
 */
export function ScaledDeviceFrame({
  device, children, fitHeight = false,
}: {
  device: Exclude<PreviewDeviceId, 'current'>
  children: (size: { width: number; height: number }) => ReactNode
  fitHeight?: boolean
}) {
  const spec = PREVIEW_DEVICES.find((d) => d.id === device) as PreviewDevice & { width: number; height: number }
  const boxRef = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  const [availableH, setAvailableH] = useState(0)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const parent = fitHeight ? el.parentElement : null
    const measure = () => {
      setAvailable(el.clientWidth)
      if (parent) {
        const cs = getComputedStyle(parent)
        setAvailableH(parent.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom))
      }
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (parent) ro.observe(parent)
    measure()
    return () => ro.disconnect()
  }, [fitHeight])

  const bezel = CHROME[device]
  const outerW = spec.width + bezel.x
  const outerH = spec.height + bezel.y
  const byWidth = available > 0 ? (available - 24) / outerW : 1
  const byHeight = fitHeight && availableH > 0 ? availableH / outerH : Infinity
  const scale = Math.max(0.1, Math.min(1, byWidth, byHeight))
  const Chrome = device === 'mobile' ? PhoneChrome : device === 'tablet' ? TabletChrome : LaptopChrome

  return (
    <div ref={boxRef} className="flex w-full justify-center">
      <div style={{ width: outerW * scale, height: outerH * scale }}>
        <div style={{ width: outerW, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <Chrome width={spec.width} height={spec.height}>
            {children({ width: spec.width, height: spec.height })}
          </Chrome>
        </div>
      </div>
    </div>
  )
}
