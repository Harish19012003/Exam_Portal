/**
 * Device chromes
 *
 * Phone / tablet / laptop bezels used by every "preview on a device" modal.
 * `width` / `height` are the SCREEN size inside the bezel.
 */

import type { ReactNode } from 'react'

export function PhoneChrome({
  width,
  height,
  children,
}: {
  width: number
  height: number
  children: ReactNode
}) {
  return (
    <div
      className="relative rounded-[2rem] border-[10px] border-gray-800 dark:border-gray-700 bg-gray-800 shadow-2xl"
      style={{ width: width + 20 }}
    >
      <div className="absolute top-0 left-1/2 -translate-x-1/2 z-10 w-20 h-4 bg-gray-800 rounded-b-xl" />
      <div
        className="overflow-y-auto custom-scrollbar bg-white dark:bg-gray-950 rounded-[1.35rem]"
        style={{ width, height }}
      >
        {children}
      </div>
    </div>
  )
}

export function TabletChrome({
  width,
  height,
  children,
}: {
  width: number
  height: number
  children: ReactNode
}) {
  return (
    <div
      className="relative rounded-[1.35rem] border-[14px] border-gray-700 dark:border-gray-600 bg-gray-700 shadow-2xl"
      style={{ width: width + 28 }}
    >
      <div
        className="overflow-y-auto custom-scrollbar bg-white dark:bg-gray-950 rounded-lg"
        style={{ width, height }}
      >
        {children}
      </div>
    </div>
  )
}

/** Bezel geometry — keep in sync with CHROME.desktop in devicePreview.tsx. */
export const LAPTOP_BEZEL = { side: 10, top: 18, bottom: 12, baseOverhang: 40, base: 14 } as const

export function LaptopChrome({
  width,
  height,
  children,
}: {
  width: number
  height: number
  children: ReactNode
}) {
  const b = LAPTOP_BEZEL
  return (
    <div className="flex flex-col items-center">
      {/* Lid */}
      <div
        className="relative rounded-t-[18px] bg-gray-900 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-black/40 dark:bg-gray-950 dark:ring-white/10"
        style={{ width: width + b.side * 2, padding: `${b.top}px ${b.side}px ${b.bottom}px` }}
      >
        {/* Camera */}
        <span className="absolute left-1/2 top-[6px] h-[6px] w-[6px] -translate-x-1/2 rounded-full bg-gray-700 ring-1 ring-gray-600" />
        {/* Screen */}
        <div
          className="overflow-y-auto custom-scrollbar rounded-[4px] bg-white dark:bg-gray-950"
          style={{ width, height }}
        >
          {children}
        </div>
      </div>
      {/* Base: aluminium deck with the opening notch */}
      <div
        className="relative rounded-b-[14px] rounded-t-[3px] bg-gradient-to-b from-gray-300 via-gray-200 to-gray-400 shadow-[0_10px_24px_-8px_rgba(15,23,42,0.35)] dark:from-gray-600 dark:via-gray-500 dark:to-gray-700"
        style={{ width: width + b.side * 2 + b.baseOverhang * 2, height: b.base }}
      >
        <span className="absolute left-1/2 top-0 h-[5px] w-[18%] -translate-x-1/2 rounded-b-[6px] bg-gray-400/80 dark:bg-gray-700" />
        <span className="absolute inset-x-0 top-0 h-px bg-white/70 dark:bg-white/20" />
      </div>
    </div>
  )
}
