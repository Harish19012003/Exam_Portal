/**
 * Variables side panel for the template composer
 *
 * Collapsible list of `{{tags}}` — built-in plus per-template custom tags. Clicking a tag inserts it
 * into whichever field was last focused (the parent supplies `onInsert`).
 */

import { useState } from 'react'
import { AppIcon } from './AppIcon'
import { Tag, Search, Plus, ChevronsRight, Trash2 } from 'lucide-react'
import {
  BUILT_IN_VARIABLES, validateCustomTagName, validateCustomTagValue, type CustomTag,
} from './templateVariables'
import { useBuiltInScope, useExtraVariables, useExtraVariablesLabel } from './TemplateVariablesContext'

const smallInput =
  'w-full h-8 px-2.5 text-[12px] rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 !outline-none focus:border-[#13C296] focus:ring-1 focus:ring-[#13C296]/30 transition-colors'

// Keeps the caret in the field the user was typing in when a tag button is pressed.
const keepFocus = (e: React.MouseEvent) => e.preventDefault()

/** Always-visible show / hide switch in the composer's tab row. */
/**
 * Re-opens the Variables panel. Shown only while the panel is closed — the open panel has its own heading and
 * "Hide" link, so a toolbar button would repeat it.
 */
export function VariablesToggle({ open, count, onClick }: { open: boolean; count: number; onClick: () => void }) {
  if (open) return null
  return (
    <button
      type="button" onClick={onClick}
      title="Show the variables panel"
      className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-gray-100 px-2.5 text-[12px] font-semibold text-gray-700 transition-colors hover:bg-[#13C296]/10 hover:text-[#0f9f7a] dark:bg-gray-800/70 dark:text-gray-200"
    >
      <AppIcon icon={Tag} size="xs" className="text-[#13C296]" />
      Variables
      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#13C296]/15 px-1.5 text-[11px] font-bold text-[#0f9f7a]">
        {count}
      </span>
    </button>
  )
}

function TagChip({ name, title, label, onInsert, onRemove, custom }: {
  name: string; title: string; label?: string; onInsert: () => void; onRemove?: () => void; custom?: boolean
}) {
  const showHeader = Boolean(label && label.trim() && label.trim().toLowerCase() !== name)
  return (
    <div className="group flex items-center gap-1">
      <button
        type="button" title={title} onMouseDown={keepFocus} onClick={onInsert}
        className={`flex-1 min-w-0 min-h-7 px-2.5 py-1 rounded-md text-left transition-colors ${
          custom
            ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20'
            : 'bg-[#13C296]/10 text-[#0f9f7a] hover:bg-[#13C296]/20'
        }`}
      >
        {showHeader ? (
          <span className="block text-[10px] font-sans font-semibold leading-tight text-gray-600 dark:text-gray-300 truncate">
            {label}
          </span>
        ) : null}
        <span className={`block font-mono text-[12px] truncate ${showHeader ? 'mt-0.5' : ''}`}>
          {`{{${name}}}`}
        </span>
      </button>
      {onRemove && (
        <button
          type="button" onClick={onRemove} aria-label={`Remove ${name}`} title="Remove tag"
          className="flex-shrink-0 p-1.5 rounded-md text-gray-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition"
        >
          <AppIcon icon={Trash2} size="xs" />
        </button>
      )}
    </div>
  )
}

/** Tags the panel lists: the built-ins in scope (all when `builtInScope` is omitted), plus custom and host tags. */
export const VARIABLE_COUNT = (custom: number, extra = 0, builtInScope?: string[] | null) =>
  (builtInScope ? BUILT_IN_VARIABLES.filter((v) => builtInScope.includes(v.name)).length : BUILT_IN_VARIABLES.length) + custom + extra

export function VariablesPanel({
  open, onToggle, customTags, onChangeCustomTags, onInsert,
}: {
  open: boolean
  onToggle: () => void
  customTags: CustomTag[]
  onChangeCustomTags: (tags: CustomTag[]) => void
  onInsert: (name: string) => void
}) {
  const extraVars = useExtraVariables()
  const scope = useBuiltInScope()
  const extraLabel = useExtraVariablesLabel()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const q = query.trim().toLowerCase()
  const scoped = scope ? BUILT_IN_VARIABLES.filter((v) => scope.includes(v.name)) : BUILT_IN_VARIABLES
  const builtIn = scoped.filter((v) => !q || v.name.includes(q))
  const custom = customTags.filter((t) => !q || t.name.includes(q))
  const fromHost = extraVars.filter(
    (v) =>
      !q ||
      v.name.includes(q) ||
      v.sample.toLowerCase().includes(q) ||
      v.hint.toLowerCase().includes(q),
  )

  const create = () => {
    const cleanName = name.trim().toLowerCase()
    const problem = validateCustomTagName(cleanName, customTags) ?? validateCustomTagValue(value)
    if (problem) { setError(problem); return }
    onChangeCustomTags([...customTags, { id: `tag_${Math.random().toString(36).slice(2, 8)}`, name: cleanName, value: value.trim() }])
    setName(''); setValue(''); setError(null); setAdding(false)
  }

  return (
    <aside className="w-64 flex-shrink-0 self-stretch min-h-0 flex flex-col rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/40">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-2">
        <div className="flex items-center gap-2 text-[12px] font-bold tracking-wider text-gray-800 dark:text-gray-100">
          <AppIcon icon={Tag} size="sm" className="text-[#13C296]" />
          VARIABLES
        </div>
        <button
          type="button" onClick={onToggle} title="Hide variables" aria-label="Hide variables"
          className="inline-flex items-center gap-1 h-7 pl-2 pr-1.5 rounded-lg text-[12px] font-semibold text-gray-500 hover:text-[#0f9f7a] hover:bg-[#13C296]/10 transition-colors"
        >
          Hide <AppIcon icon={ChevronsRight} size="xs" />
        </button>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <AppIcon icon={Search} size="xs" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tags…" className={`${smallInput} pl-8`} />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar border-t border-gray-100 dark:border-gray-800 px-3 py-2.5 space-y-3">
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-bold tracking-wider text-gray-500">CUSTOM TAGS</h4>
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0f9f7a] hover:underline">
                <AppIcon icon={Plus} size="xs" /> Add
              </button>
            )}
          </div>

          {adding ? (
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-2.5 space-y-2">
              <input value={name} onChange={(e) => { setName(e.target.value); setError(null) }} placeholder="name (e.g. support_link)" className={`${smallInput} font-mono`} />
              <input value={value} onChange={(e) => { setValue(e.target.value); setError(null) }} placeholder="text, or a link / image URL" className={smallInput} />
              {error && <p className="text-[11px] text-red-500">{error}</p>}
              <div className="flex items-center gap-2">
                <button type="button" onClick={create} className="flex-1 h-8 rounded-lg bg-[#13C296] hover:bg-[#0E9F7A] text-white text-[12px] font-semibold transition-colors">Create</button>
                <button type="button" onClick={() => { setAdding(false); setError(null); setName(''); setValue('') }} className="h-8 px-3 rounded-lg text-[12px] font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">Cancel</button>
              </div>
            </div>
          ) : customTags.length === 0 ? (
            <p className="text-[12px] leading-snug text-gray-400">
              Fixed text, links or image URLs that belong to this template only.
            </p>
          ) : null}

          {custom.map((t) => (
            <TagChip key={t.id} custom name={t.name} title={t.value} onInsert={() => onInsert(t.name)}
              onRemove={() => onChangeCustomTags(customTags.filter((c) => c.id !== t.id))} />
          ))}
        </section>

        {extraVars.length > 0 && (
          <section className="space-y-1.5">
            <h4 className="text-[11px] font-bold tracking-wider text-gray-500 uppercase">{extraLabel}</h4>
            {fromHost.map((v) => (
              <TagChip
                key={v.name}
                name={v.name}
                label={v.sample}
                title={`${v.hint} — e.g. ${v.sample}`}
                onInsert={() => onInsert(v.name)}
              />
            ))}
            {fromHost.length === 0 && <p className="text-[12px] text-gray-400">No table fields match “{query}”.</p>}
          </section>
        )}

        {/* A host can scope built-ins down to none (e.g. System templates carry their own full list). */}
        {scoped.length > 0 && (
          <section className="space-y-1.5">
            <h4 className="text-[11px] font-bold tracking-wider text-gray-500">BUILT-IN</h4>
            {builtIn.map((v) => (
              <TagChip
                key={v.name}
                name={v.name}
                label={v.hint}
                title={`${v.hint} — e.g. ${v.sample}`}
                onInsert={() => onInsert(v.name)}
              />
            ))}
          </section>
        )}
        {builtIn.length === 0 && custom.length === 0 && fromHost.length === 0 && q && <p className="text-[12px] text-gray-400">No tags match “{query}”.</p>}
      </div>

      <p className="px-3 py-2 border-t border-gray-100 dark:border-gray-800 text-[11px] text-gray-400">
        Click a tag to insert it where you were typing.
      </p>
    </aside>
  )
}
