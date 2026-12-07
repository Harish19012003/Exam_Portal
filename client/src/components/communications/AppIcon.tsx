import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const SIZE: Record<IconSize, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-8 h-8',
  xl: 'w-10 h-10',
}

/** Lucide icon at one of the app's standard sizes. */
export function AppIcon({
  icon: Icon, size = 'sm', className = '', strokeWidth = 2,
}: { icon: LucideIcon; size?: IconSize; className?: string; strokeWidth?: number }): ReactNode {
  return <Icon className={`${SIZE[size]} ${className}`.trim()} strokeWidth={strokeWidth} aria-hidden="true" />
}
