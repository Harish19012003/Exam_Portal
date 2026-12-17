/**
 * Light / dark switch for the full-screen template windows, where the app's own top bar is covered.
 * The icon shows the mode you will switch TO (a Moon while light, a Sun while dark).
 */

import { Moon, Sun } from 'lucide-react'
import { setAppTheme, useIsDarkMode } from './useIsDarkMode'

export function ThemeToggleButton({ className = '' }: { className?: string }) {
  const isDarkMode = useIsDarkMode()
  return (
    <button
      type="button"
      onClick={() => setAppTheme(isDarkMode ? 'light' : 'dark')}
      title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-full shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition-colors ${
        isDarkMode ? 'bg-gray-800 text-gray-400 hover:text-yellow-400' : 'border border-gray-100 bg-white text-[#4B5563] hover:text-gray-900'
      } ${className}`}
    >
      {isDarkMode ? <Sun className="h-[18px] w-[18px]" strokeWidth={2} /> : <Moon className="h-[18px] w-[18px]" strokeWidth={2} />}
    </button>
  )
}
