/**
 * HTML code editor
 *
 * Dark "code window" for pasting or uploading raw email HTML: line numbers, Upload, Expand to a
 * near-full-screen view, and a drag grip to resize. Plain textarea underneath (no syntax library),
 * so the content is exactly what was pasted — nothing is rewritten.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { AppIcon } from './AppIcon'
import { Moon, Sun, Upload } from 'lucide-react'
import { useAppFeedback } from './useAppFeedback'
import { highlightHtml } from './highlightHtml'
import './communications.css'

const MAX_UPLOAD_BYTES = 1024 * 1024 // 1 MB — plenty for an email, guards the textarea
const LINE_HEIGHT = 22
const MIN_HEIGHT = 150
const MAX_HEIGHT = 720
/** Default height of the code area (~12 lines); the grip below lets the user make it taller. */
const DEFAULT_HEIGHT = 280

export function HtmlCodeEditor({
  value, onChange, fill = false, defaultHeight = DEFAULT_HEIGHT,
}: {
  value: string
  onChange: (html: string) => void
  /** Fill the parent's height (expanded view) instead of using the resizable default height. */
  fill?: boolean
  defaultHeight?: number
}) {
  const feedback = useAppFeedback()
  const gutterRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLPreElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [height, setHeight] = useState(defaultHeight)
  const [caretLine, setCaretLine] = useState(0)
  const [scrollTop, setScrollTop] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)
  // The code window keeps its own light / dark choice (remembered), independent of the app theme.
  const [light, setLight] = useState(() => localStorage.getItem('ev:html-editor-theme') === 'light')
  const toggleTheme = () =>
    setLight((l) => { localStorage.setItem('ev:html-editor-theme', l ? 'dark' : 'light'); return !l })

  // Clearing 15k characters is not undoable here, so it takes two clicks.
  useEffect(() => {
    if (!confirmClear) return
    const t = setTimeout(() => setConfirmClear(false), 3000)
    return () => clearTimeout(t)
  }, [confirmClear])

  const updateCaretLine = (el: HTMLTextAreaElement) =>
    setCaretLine(el.value.slice(0, el.selectionStart).split('\n').length - 1)

  const lineCount = Math.max(1, value.split('\n').length)
  // Trailing newline keeps the backdrop's last empty line the same height as the textarea's.
  const highlighted = useMemo(() => highlightHtml(value) + '\n', [value])

  const handleUpload = async (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_UPLOAD_BYTES) {
      feedback.warning('That file is over 1 MB — email HTML should be smaller.')
      return
    }
    onChange(await file.text())
  }

  // Drag the bottom grip to resize.
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const startHeight = height
    const move = (ev: PointerEvent) =>
      setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, startHeight + ev.clientY - startY)))
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const headerButton = `inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[12px] font-medium transition-colors ${
    light ? 'text-gray-600 hover:text-gray-900 hover:bg-black/5' : 'text-gray-300 hover:text-white hover:bg-white/10'
  }`

  return (
    <div
      className={`${light ? 'html-code-light border-gray-200 bg-[#fafafa]' : 'border-gray-700 bg-[#2a2d37]'} flex flex-col overflow-hidden rounded-xl border ${fill ? 'flex-1 min-h-0' : ''}`}
    >
      <div className={`flex items-center justify-between gap-3 px-3 h-10 flex-shrink-0 border-b ${light ? 'bg-[#eef0f3] border-gray-200' : 'bg-[#1b1e26] border-white/5'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#c96464]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#d4a843]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#4fb58a]" />
          </span>
          <span className={`ml-1 text-[12px] font-semibold ${light ? 'text-gray-800' : 'text-gray-100'}`}>HTML</span>
          <span className="text-[12px] text-gray-500 truncate">
            · {value ? `${value.length.toLocaleString()} chars · ${lineCount.toLocaleString()} lines` : 'Paste or upload'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button" className={headerButton} onClick={toggleTheme}
            title={light ? 'Switch to dark editor' : 'Switch to light editor'}
            aria-label={light ? 'Switch to dark editor' : 'Switch to light editor'}
          >
            <AppIcon icon={light ? Moon : Sun} size="xs" />
          </button>
          <button type="button" className={headerButton} onClick={() => fileRef.current?.click()}>
            <AppIcon icon={Upload} size="xs" />
            Upload
          </button>
          {value && (
            <button
              type="button"
              className={`${headerButton} ${confirmClear ? '!text-red-500 hover:!bg-red-500/15' : '!text-gray-500'}`}
              onClick={() => { if (confirmClear) { onChange(''); setConfirmClear(false) } else setConfirmClear(true) }}
            >
              {confirmClear ? 'Click to confirm' : 'Clear'}
            </button>
          )}
          <input
            ref={fileRef} type="file" accept=".html,.htm,text/html" className="hidden"
            onChange={(e) => { void handleUpload(e.target.files?.[0]); e.target.value = '' }}
          />
        </div>
      </div>

      <div
        // `flex-1` would override the fixed height and let the gutter's line numbers stretch the box.
        className={`relative flex min-h-0 font-mono text-[12.5px] ${fill ? 'flex-1' : 'flex-none'}`}
        style={fill ? undefined : { height }}
      >
        {/* Current-line band — spans gutter and code, follows the caret and the scroll. */}
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 ${light ? 'bg-black/[0.045]' : 'bg-white/[0.05]'}`}
          style={{ top: 8 + caretLine * LINE_HEIGHT - scrollTop, height: LINE_HEIGHT }}
        />
        <div
          ref={gutterRef}
          aria-hidden
          className={`w-11 flex-shrink-0 overflow-hidden select-none text-right pr-3 pt-2 ${light ? 'text-gray-400' : 'text-gray-500'}`}
          style={{ lineHeight: `${LINE_HEIGHT}px` }}
        >
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className={i === caretLine ? (light ? 'text-gray-900' : 'text-gray-100') : ''}>{i + 1}</div>
          ))}
        </div>
        <div className="relative flex-1 min-w-0">
          <pre
            ref={backdropRef}
            aria-hidden
            className="html-code-backdrop absolute inset-0 m-0 pt-2 pr-3 overflow-hidden whitespace-pre pointer-events-none"
            style={{ lineHeight: `${LINE_HEIGHT}px` }}
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
          <textarea
            value={value}
            onChange={(e) => { onChange(e.target.value); updateCaretLine(e.target) }}
            onSelect={(e) => updateCaretLine(e.currentTarget)}
            onScroll={(e) => {
              const { scrollTop, scrollLeft } = e.currentTarget
              setScrollTop(scrollTop)
              if (gutterRef.current) gutterRef.current.scrollTop = scrollTop
              if (backdropRef.current) { backdropRef.current.scrollTop = scrollTop; backdropRef.current.scrollLeft = scrollLeft }
            }}
            spellCheck={false}
            wrap="off"
            data-variable-target
            placeholder="Paste HTML here or upload a file"
            style={{ lineHeight: `${LINE_HEIGHT}px` }}
            className={`html-code-input absolute inset-0 w-full h-full pt-2 pr-3 bg-transparent text-transparent placeholder:text-gray-500 !outline-none resize-none custom-scrollbar ${light ? 'caret-gray-900 selection:bg-[#13C296]/25' : 'caret-white selection:bg-white/20'}`}
          />
        </div>
      </div>

      {!fill && (
        <div
          onPointerDown={startResize}
          role="separator" aria-orientation="horizontal" aria-label="Drag to resize"
          className={`flex items-center justify-center h-3 flex-shrink-0 cursor-row-resize ${light ? 'bg-[#eef0f3]' : 'bg-[#1b1e26]'}`}
        >
          <span className={`w-10 h-0.5 rounded-full ${light ? 'bg-gray-300' : 'bg-gray-600'}`} />
        </div>
      )}
    </div>
  )
}
