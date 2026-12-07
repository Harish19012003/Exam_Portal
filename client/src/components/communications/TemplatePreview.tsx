/**
 * Message preview (shared): Email, WhatsApp, SMS, Push
 *
 * `PreviewChannelSwitch` is the All / Email / WhatsApp / SMS / Push switch; `TemplatePreview` draws the chosen
 * channel(s). Used by the template composer's Preview tab and the focus editor.
 */

import { AppIcon } from './AppIcon'
import { LayoutGrid, Mail, MessageCircle, MessageSquare, Smartphone } from 'lucide-react'
import type { EmailScheme } from './emailDoc'
import { useRef, useState, type CSSProperties } from 'react'
import { EmailPreviewPane } from './EmailPreviewPane'
import { WhatsAppPreview } from './WhatsAppPreview'
import { PushPreview, SmsPreview } from './ChannelPreviews'
import { PREVIEW_DEVICES, type PreviewDeviceId } from '../device-preview/devicePreview'
import { resolveTags, type CustomTag } from './templateVariables'
import { useExtraVariables } from './TemplateVariablesContext'

export type PreviewChannel = 'email' | 'whatsapp' | 'sms' | 'push'
export type PreviewChannelFilter = 'all' | PreviewChannel

const labelClass = 'block mb-1 text-[10px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400'

const CHANNEL_FILTERS: { id: PreviewChannel; label: string; icon: typeof Mail }[] = [
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'sms', label: 'SMS', icon: MessageSquare },
  { id: 'push', label: 'Push', icon: Smartphone },
]

/** The filter that is actually in effect — falls back when the chosen channel is not available. */
export const effectiveChannel = (filter: PreviewChannelFilter, channels: PreviewChannel[]): PreviewChannelFilter =>
  channels.length < 2 ? (channels[0] ?? 'all') : filter === 'all' || channels.includes(filter) ? filter : 'all'

export function PreviewChannelSwitch({
  value, onChange, channels,
}: { value: PreviewChannelFilter; onChange: (v: PreviewChannelFilter) => void; channels: PreviewChannel[] }) {
  if (channels.length < 2) return null
  const items = [{ id: 'all' as PreviewChannelFilter, label: 'All', icon: LayoutGrid }, ...CHANNEL_FILTERS.filter((c) => channels.includes(c.id))]
  return (
    <div role="tablist" aria-label="Channel" className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
      {items.map(({ id, label, icon }) => (
        <button
          key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
            value === id ? 'bg-white text-[#0f9f7a] shadow-sm dark:bg-gray-700' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
          }`}
        >
          <AppIcon icon={icon} size="xs" />
          {label}
        </button>
      ))}
    </div>
  )
}

export interface TemplatePreviewProps {
  channels: PreviewChannel[]
  filter: PreviewChannelFilter
  email: { senderName: string; to: string; cc: string; subject: string; body: string }
  whatsappBody: string
  smsBody?: string
  push?: { title: string; body: string; url?: string }
  customTags: CustomTag[]
  device: PreviewDeviceId
  onWidth?: (w: number) => void
  /** Colour scheme the email is previewed in (default light). Callers pass the app's current theme. */
  scheme?: EmailScheme
}

const WA_MIN = 280
const WA_MAX = 640
const WA_DEFAULT = 420
const WA_KEY = 'ev:preview-side-width'

/** Width of the side-column — drag the divider to change it; remembered; double-click resets. */
function useWhatsappWidth(rowRef: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(() => {
    const saved = Number(localStorage.getItem(WA_KEY))
    return saved >= WA_MIN && saved <= WA_MAX ? saved : WA_DEFAULT
  })
  const [dragging, setDragging] = useState(false)

  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault()
    const rect = rowRef.current?.getBoundingClientRect()
    if (!rect) return
    let latest = width
    setDragging(true)
    const move = (ev: PointerEvent) => {
      latest = Math.min(WA_MAX, Math.max(WA_MIN, rect.right - ev.clientX))
      setWidth(latest)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      try { localStorage.setItem(WA_KEY, String(Math.round(latest))) } catch { /* ignore */ }
      setDragging(false)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const reset = () => {
    setWidth(WA_DEFAULT)
    try { localStorage.removeItem(WA_KEY) } catch { /* ignore */ }
  }
  return { width, dragging, startDrag, reset }
}

export function TemplatePreview({
  channels, filter, email, whatsappBody, smsBody = '', push = { title: '', body: '' }, customTags, device, onWidth, scheme = 'light',
}: TemplatePreviewProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const { width: sideWidth, dragging, startDrag, reset } = useWhatsappWidth(rowRef)
  const active = effectiveChannel(filter, channels)
  const show = (c: PreviewChannel) => channels.includes(c) && (active === 'all' || active === c)
  const showEmail = show('email')
  const side = (['whatsapp', 'sms', 'push'] as const).filter(show)
  const both = showEmail && side.length > 0
  const labelled = both || side.length > 1
  const deviceLabel = PREVIEW_DEVICES.find((d) => d.id === device)?.label
  const extra = useExtraVariables()
  const tag = (t: string) => resolveTags(t, customTags, false, extra)

  const card = (c: (typeof side)[number]) => (
    <div key={c} className="w-full">
      {labelled && <p className={labelClass}>{c === 'whatsapp' ? 'WhatsApp' : c === 'sms' ? 'SMS' : 'Push'}</p>}
      {c === 'whatsapp' && <WhatsAppPreview body={tag(whatsappBody)} senderName={email.senderName} />}
      {c === 'sms' && <SmsPreview body={tag(smsBody)} senderName={email.senderName} />}
      {c === 'push' && <PushPreview title={tag(push.title)} body={tag(push.body)} url={push.url} />}
    </div>
  )

  return (
    <div
      ref={rowRef}
      style={{ '--side-w': `${sideWidth}px` } as CSSProperties}
      className={`flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:gap-0 ${dragging ? 'select-none [&_iframe]:pointer-events-none' : ''}`}
    >
      {showEmail && (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {both && <p className={labelClass}>Email{device !== 'current' && deviceLabel ? ` · ${deviceLabel}` : ''}</p>}
          <EmailPreviewPane
            senderName={email.senderName}
            to={tag(email.to)}
            cc={email.cc}
            subject={tag(email.subject)}
            html={resolveTags(email.body, customTags, true, extra)}
            device={device}
            onWidth={onWidth}
            scheme={scheme}
          />
        </div>
      )}
      {both && (
        <div
          onPointerDown={startDrag} onDoubleClick={reset}
          role="separator" aria-orientation="vertical" aria-label="Drag to change the width of the phone previews (double-click to reset)"
          title="Drag to resize · double-click to reset"
          className="group hidden w-4 flex-shrink-0 cursor-col-resize items-center justify-center lg:flex"
        >
          <span className="h-10 w-1 rounded-full bg-gray-300 transition-colors group-hover:bg-[#13C296] dark:bg-gray-600" />
        </div>
      )}
      {side.length > 0 && (
        // Phone-style previews keep their own column next to the email (or the middle of the pane when alone);
        // the device choice only applies to the email.
        <div className={`flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto ${both ? 'lg:w-[var(--side-w)] lg:flex-none' : 'mx-auto w-full max-w-[420px] flex-1'}`}>
          {side.map(card)}
        </div>
      )}
    </div>
  )
}
