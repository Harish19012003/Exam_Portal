/**
 * Email document + fit-to-width frame
 *
 *   buildEmailDoc  → turns the template body into a complete HTML document for a preview iframe.
 *                    A pasted full email (<html>/<head>/<body>) is used AS-IS, like a mail client would —
 *                    nesting it inside another page throws away its <body> styles.
 *   FitEmailFrame  → renders that document at a fixed reading width (≥ 720px) and scales it down to fit,
 *                    so a 600px email is never clipped or pushed off-centre in a narrow pane.
 */

import { useEffect, useRef, useState } from 'react'

const META = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
const EMPTY = '<p style="margin:16px;color:#9ca3af">No email body yet.</p>'

export type EmailScheme = 'light' | 'dark'

/** True when the body is a complete email document (keeps its own <style> / dark-mode rules). */
export const isFullEmailDoc = (html: string): boolean => {
  const body = html.trim()
  return /<html[\s>]/i.test(body) || /<body[\s>]/i.test(body)
}

/**
 * Make the preview show the chosen colour scheme whatever the viewer's own setting is: an email's
 * `@media (prefers-color-scheme: dark)` rules are switched always-on (dark) or switched off (light).
 */
const forceScheme = (doc: string, scheme: EmailScheme): string =>
  doc.replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, scheme === 'dark' ? '@media all' : '@media not all')

export function buildEmailDoc(html: string, scheme: EmailScheme = 'light'): string {
  return forceScheme(buildDoc(html, scheme), scheme)
}

function buildDoc(html: string, scheme: EmailScheme): string {
  const body = html.trim() || EMPTY
  const hasHtml = /<html[\s>]/i.test(body)
  const hasBody = /<body[\s>]/i.test(body)

  // A fragment (what the visual editor produces): wrap it in a minimal page.
  if (!hasHtml && !hasBody) {
    // A plain fragment has no dark styles of its own; in dark it gets a simple dark page so the toggle still shows something.
    const page = scheme === 'dark' ? 'background:#0b1210;color:#e5e7eb' : 'color:#111827'
    return `<!doctype html><html><head>${META}</head><body style="margin:0;font-family:Arial,sans-serif;font-size:14px;${page}">${body}</body></html>`
  }

  // A complete email: keep it exactly as written, only making sure charset + viewport exist.
  let doc = body
  if (/<head[\s>]/i.test(doc)) doc = doc.replace(/<head[^>]*>/i, (m) => m + META)
  else if (hasHtml) doc = doc.replace(/<html[^>]*>/i, (m) => `${m}<head>${META}</head>`)
  else doc = `<html><head>${META}</head>${doc}</html>`
  return /^\s*<!doctype/i.test(doc) ? doc : `<!doctype html>${doc}`
}

export function FitEmailFrame({ doc, minWidth = 720, scheme = 'light' }: { doc: string; minWidth?: number; scheme?: EmailScheme }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const width = Math.max(minWidth, size.w)
  const scale = size.w > 0 ? Math.min(1, size.w / width) : 1
  const frameBg = scheme === 'dark' ? 'bg-[#0b1210]' : 'bg-white'

  return (
    <div ref={boxRef} className={`relative min-h-0 w-full flex-1 overflow-hidden ${frameBg}`}>
      <iframe
        title="Email preview" sandbox="" srcDoc={doc}
        className={`absolute left-0 top-0 border-0 ${frameBg}`}
        style={{ width, height: size.h / scale, transform: `scale(${scale})`, transformOrigin: 'top left' }}
      />
    </div>
  )
}
