import { useEffect, useState } from 'react'

const read = () =>
  typeof document !== 'undefined' &&
  (document.documentElement.getAttribute('data-theme') === 'dark' || document.documentElement.classList.contains('dark'))

/** Live "is the app in dark mode" — follows `data-theme` on <html> (the app's single source of theme). */
export function useIsDarkMode(): boolean {
  const [dark, setDark] = useState(read)
  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => setDark(read()))
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class'] })
    setDark(read())
    return () => observer.disconnect()
  }, [])
  return dark
}

/** Switch the whole app between light and dark; DashboardLayout listens for `theme-changed` and stays in step. */
export function setAppTheme(theme: 'light' | 'dark') {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  root.classList.toggle('dark', theme === 'dark')
  try { localStorage.setItem('theme', theme) } catch { /* private mode: the theme still applies for this session */ }
  window.dispatchEvent(new CustomEvent('theme-changed', { detail: theme }))
}
