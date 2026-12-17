/**
 * Rich body editor
 *
 * Lightweight WYSIWYG for message bodies: bold / italic / underline, headings, font, colour,
 * alignment and lists, with a Text ⇄ HTML switch. Built on contentEditable so it adds no dependency;
 * the component boundary (`value` / `onChange` as HTML) lets it be swapped for a full editor later.
 * Theme-accurate rendering of full HTML emails lives in Preview / FitEmailFrame — Text mode stays editable
 * so variables can be inserted at the caret.
 */

import { useEffect, useRef, useState } from 'react'
import { useIsDarkMode } from './useIsDarkMode'
import { AppIcon } from './AppIcon'
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered, Maximize2, Eye,
} from 'lucide-react'
import { DynamicDropdown } from '../DynamicData'
import { sanitizeHtml } from './sanitizeHtml'
import { EditorStatusBar } from './EditorStatusBar'
import { HtmlCodeEditor } from './HtmlCodeEditor'
import { countUsedTags, plainTextLength } from './templateVariables'

const FONTS = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New']
const COLORS = [
  { value: '#111827', label: 'Black text' },
  { value: '#13C296', label: 'Green text' },
  { value: '#DC2626', label: 'Red text' },
]

type Mode = 'text' | 'html'

function ToolButton({ label, onClick, children, active }: {
  label: string; onClick: () => void; children: React.ReactNode; active?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // Keep the text selection inside the editor when a toolbar button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex items-center justify-center min-w-7 h-7 px-1 rounded-md text-[11px] font-bold transition-colors ${
        active ? 'bg-[#13C296]/15 text-[#0f9f7a]' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
      }`}
    >
      {children}
    </button>
  )
}

const Divider = () => <span className="w-px h-4 mx-0.5 bg-gray-200 dark:bg-gray-700" />

export function RichBodyEditor({
  value, onChange, placeholder = 'Write your message…', minHeight = 170, onPreview, onFullscreen, fillHeight = false,
}: {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  minHeight?: number
  /** When set, an eye button opens the caller's preview. */
  onPreview?: () => void
  /** When set, a full-screen button opens the caller's focus view. */
  onFullscreen?: () => void
  /** Grow to fill the height the parent gives it (instead of a fixed minimum height). */
  fillHeight?: boolean
}) {
  const isDarkMode = useIsDarkMode()
  const [mode, setMode] = useState<Mode>('text')
  const stretch = fillHeight
  const [font, setFont] = useState(FONTS[0])
  const surfaceRef = useRef<HTMLDivElement>(null)

  // Push the value into the surface only when it changes from outside (mode switch / reset) —
  // writing it on every keystroke would reset the caret.
  useEffect(() => {
    const el = surfaceRef.current
    if (el && el.innerHTML !== value) el.innerHTML = sanitizeHtml(value)
  }, [value, mode])

  const exec = (command: string, arg?: string) => {
    surfaceRef.current?.focus()
    document.execCommand(command, false, arg)
    if (surfaceRef.current) onChange(surfaceRef.current.innerHTML)
  }

  return (
    <div className={fillHeight ? 'flex min-h-0 flex-1 flex-col' : ''}>
      <div className="flex items-center justify-between mb-1.5 flex-shrink-0">
        <span className="text-[12px] font-semibold text-gray-800 dark:text-gray-100">Email Body</span>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex p-0.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-[11px] font-semibold">
            {(['text', 'html'] as const).map((m) => (
              <button
                key={m} type="button" onClick={() => setMode(m)}
                className={`px-2.5 py-0.5 rounded-md transition-colors ${
                  mode === m ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {m === 'text' ? 'Text' : 'HTML'}
              </button>
            ))}
          </div>
          {onPreview && (
            <button
              type="button" onClick={onPreview}
              title="Preview on mobile, tablet and desktop" aria-label="Preview on devices"
              className="flex items-center justify-center w-7 h-7 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-[#0f9f7a] hover:bg-[#13C296]/10 transition-colors"
            >
              <AppIcon icon={Eye} size="xs" />
            </button>
          )}
          {onFullscreen && (
            <button
              type="button" onClick={onFullscreen}
              title="Full screen — editor with live preview" aria-label="Full screen"
              className="flex items-center justify-center w-7 h-7 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-[#0f9f7a] hover:bg-[#13C296]/10 transition-colors"
            >
              <AppIcon icon={Maximize2} size="xs" />
            </button>
          )}
        </div>
      </div>

      <div className={`${mode === 'text' ? 'rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden' : ''} ${stretch ? 'flex-1 min-h-0 flex flex-col' : ''}`}>
        {mode === 'text' && (
          <div className="flex flex-shrink-0 flex-wrap items-center gap-0.5 px-1.5 py-1 border-b border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40">
            <ToolButton label="Bold" onClick={() => exec('bold')}><AppIcon icon={Bold} size="xs" /></ToolButton>
            <ToolButton label="Italic" onClick={() => exec('italic')}><AppIcon icon={Italic} size="xs" /></ToolButton>
            <ToolButton label="Underline" onClick={() => exec('underline')}><AppIcon icon={Underline} size="xs" /></ToolButton>
            <Divider />
            {(['H1', 'H2', 'H3', 'H4'] as const).map((h) => (
              <ToolButton key={h} label={`Heading ${h.slice(1)}`} onClick={() => exec('formatBlock', h)}>{h}</ToolButton>
            ))}
            <Divider />
            <div className="w-32">
              <DynamicDropdown
                value={font}
                options={FONTS}
                onChange={(f) => { setFont(f); exec('fontName', f) }}
                isDarkMode={isDarkMode}
                variant="form"
                required
              />
            </div>
            <Divider />
            {COLORS.map((c) => (
              <ToolButton key={c.value} label={c.label} onClick={() => exec('foreColor', c.value)}>
                <span className="w-4 h-4 rounded-full border border-black/10" style={{ background: c.value }} />
              </ToolButton>
            ))}
            <Divider />
            <ToolButton label="Align left" onClick={() => exec('justifyLeft')}><AppIcon icon={AlignLeft} size="xs" /></ToolButton>
            <ToolButton label="Align center" onClick={() => exec('justifyCenter')}><AppIcon icon={AlignCenter} size="xs" /></ToolButton>
            <ToolButton label="Align right" onClick={() => exec('justifyRight')}><AppIcon icon={AlignRight} size="xs" /></ToolButton>
            <ToolButton label="Justify" onClick={() => exec('justifyFull')}><AppIcon icon={AlignJustify} size="xs" /></ToolButton>
            <Divider />
            <ToolButton label="Bullet list" onClick={() => exec('insertUnorderedList')}><AppIcon icon={List} size="xs" /></ToolButton>
            <ToolButton label="Numbered list" onClick={() => exec('insertOrderedList')}><AppIcon icon={ListOrdered} size="xs" /></ToolButton>
          </div>
        )}

        {mode === 'text' ? (
          <div
            ref={surfaceRef}
            contentEditable
            data-variable-target
            suppressContentEditableWarning
            data-placeholder={placeholder}
            onInput={(e) => onChange((e.currentTarget as HTMLDivElement).innerHTML)}
            style={stretch ? undefined : { minHeight }}
            className={`${stretch ? 'flex-1 min-h-0 overflow-y-auto ' : ''}px-3 py-2 text-[13px] text-gray-900 dark:text-gray-100 !outline-none [&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-gray-400 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-semibold [&_h4]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6`}
          />
        ) : (
          <HtmlCodeEditor value={value} onChange={onChange} fill={stretch} />
        )}
        <div className={`flex-shrink-0 ${mode === 'html' ? 'mt-1.5 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden' : ''}`}>
          <EditorStatusBar
            variables={countUsedTags(value)}
            characters={mode === 'html' ? value.length : plainTextLength(value)}
          />
        </div>
      </div>
    </div>
  )
}
