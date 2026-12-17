/**
 * Editors for the short-message channels (WhatsApp, SMS, Push)
 *
 * Shared by the template composer and the focus editor so both behave the same. Each editor has a channel
 * header above a single bordered box; every field is marked `data-variable-target`, so the Variables panel can insert `{{tags}}`
 * into whichever one was last used.
 *
 * `fill` — stretch to the available height (one editor on its own); otherwise a compact fixed height, so several
 * can be stacked in a column without squashing each other.
 */

import type { ReactNode } from 'react'
import { AppIcon } from './AppIcon'
import { MessageCircle, MessageSquare, Smartphone } from 'lucide-react'
import { EditorStatusBar } from './EditorStatusBar'
import { countUsedTags } from './templateVariables'
import { PUSH_BODY_LIMIT, PUSH_TITLE_LIMIT, smsSegments } from './ChannelPreviews'
import { WHATSAPP_LIMIT } from './WhatsAppPreview'

const TONES = {
  whatsapp: 'bg-[#25D366]/15 text-[#128C7E]',
  sms: 'bg-sky-500/15 text-sky-600',
  push: 'bg-amber-500/15 text-amber-600',
} as const

const labelCls = 'mb-1 block text-[12px] font-semibold text-gray-700 dark:text-gray-300'
const fieldCls =
  'w-full rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2 text-[13px] text-gray-900 !outline-none transition-colors placeholder:text-gray-400 focus:border-[#13C296] focus:bg-white focus:ring-1 focus:ring-[#13C296]/30 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-100 dark:focus:bg-gray-900'

/** A channel icon + title (with an optional right-hand note) above the editor. No outer frame — the editor box is the only border. */
function ChannelCard({
  tone, icon, title, note, toggle, fill, children,
}: { tone: keyof typeof TONES; icon: typeof MessageCircle; title: string; note?: ReactNode; toggle?: ReactNode; fill?: boolean; children: ReactNode }) {
  return (
    <section className={`flex flex-col gap-2.5 ${fill ? 'min-h-[240px] flex-1' : 'flex-none'}`}>
      <header className="flex items-center gap-2.5">
        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${TONES[tone]}`}><AppIcon icon={icon} size="xs" /></span>
        <h3 className="text-[13px] font-bold text-gray-900 dark:text-gray-100">{title}</h3>
        <div className="ml-auto flex items-center gap-2.5">
          {note && <span className="text-[11px] text-gray-400">{note}</span>}
          {toggle}
        </div>
      </header>
      {children}
    </section>
  )
}

function MessageBox({
  value, onChange, placeholder, limit, fill, hint,
}: { value: string; onChange: (v: string) => void; placeholder: string; limit?: number; fill?: boolean; hint: string }) {
  return (
    <>
      <div className={`flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-gray-50/70 transition-colors focus-within:border-[#13C296] focus-within:ring-1 focus-within:ring-[#13C296]/30 dark:border-gray-700 dark:bg-gray-800/50 ${fill ? 'min-h-0 flex-1' : ''}`}>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          data-variable-target
          className={`w-full resize-none bg-transparent p-3 text-[13px] text-gray-900 !outline-none placeholder:text-gray-400 dark:text-gray-100 ${fill ? 'min-h-[96px] flex-1' : 'h-28'}`}
        />
        <EditorStatusBar quiet variables={countUsedTags(value)} characters={value.length} limit={limit} />
      </div>
      <p className="text-[11px] leading-relaxed text-gray-400">{hint}</p>
    </>
  )
}

export function WhatsAppEditor({ value, onChange, fill, toggle }: { value: string; onChange: (v: string) => void; fill?: boolean; toggle?: ReactNode }) {
  return (
    <ChannelCard tone="whatsapp" icon={MessageCircle} title="WhatsApp message" fill={fill} toggle={toggle}>
      <MessageBox
        value={value} onChange={onChange} limit={WHATSAPP_LIMIT} fill={fill}
        placeholder="Hi {{contact_person}}, welcome to {{company_name}}!"
        hint={'*bold*  _italic_  ~strike~ — business messages may need an approved template.'}
      />
    </ChannelCard>
  )
}

export function SmsEditor({ value, onChange, fill, toggle }: { value: string; onChange: (v: string) => void; fill?: boolean; toggle?: ReactNode }) {
  const { segments, encoding, perSegment } = smsSegments(value)
  return (
    <ChannelCard
      tone="sms" icon={MessageSquare} title="SMS message" fill={fill} toggle={toggle}
      note={`${segments} message${segments === 1 ? '' : 's'} · ${encoding}`}
    >
      <MessageBox
        value={value} onChange={onChange} fill={fill}
        placeholder="Hi {{contact_person}}, your {{company_name}} account is ready: {{login_page}}"
        hint={`${perSegment} characters per message, each part billed. Emoji or accents count as Unicode (70).`}
      />
    </ChannelCard>
  )
}

export interface PushDraft { title: string; body: string; url: string }

export function PushEditor({ value, onChange, fill, toggle }: { value: PushDraft; onChange: (v: PushDraft) => void; fill?: boolean; toggle?: ReactNode }) {
  const set = (patch: Partial<PushDraft>) => onChange({ ...value, ...patch })
  const count = (n: number, max: number) => <span className={n > max ? 'font-semibold text-red-500' : 'text-gray-400'}>{n} / {max}</span>
  return (
    <ChannelCard tone="push" icon={Smartphone} title="Push notification" fill={fill} toggle={toggle}>
      <div>
        <div className="flex items-baseline justify-between"><label className={labelCls}>Title</label><span className="text-[11px]">{count(value.title.length, PUSH_TITLE_LIMIT)}</span></div>
        <input value={value.title} onChange={(e) => set({ title: e.target.value })} data-variable-target placeholder="Welcome to {{company_name}}" className={fieldCls} />
      </div>
      <div className={`flex flex-col ${fill ? 'min-h-0 flex-1' : ''}`}>
        <div className="flex items-baseline justify-between"><label className={labelCls}>Message</label><span className="text-[11px]">{count(value.body.length, PUSH_BODY_LIMIT)}</span></div>
        <textarea
          value={value.body} onChange={(e) => set({ body: e.target.value })} data-variable-target
          placeholder="Hi {{contact_person}}, your account is ready."
          className={`${fieldCls} resize-none ${fill ? 'min-h-[96px] flex-1' : 'h-28'}`}
        />
      </div>
      <div>
        <label className={labelCls}>Opens when tapped <span className="font-normal text-gray-400">(optional)</span></label>
        <input value={value.url} onChange={(e) => set({ url: e.target.value })} data-variable-target placeholder="{{login_page}}" className={fieldCls} />
        <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400">A page or app screen. Long text is cut off on the lock screen.</p>
      </div>
    </ChannelCard>
  )
}

/** On / off switch for a channel in its column header. */
export function ChannelSwitch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} title={on ? 'Included — click to switch off' : 'Off — click to include'}
      onClick={() => onChange(!on)}
      className={`relative h-5 w-9 flex-shrink-0 rounded-full transition-colors ${on ? 'bg-[#13C296]' : 'bg-gray-300 dark:bg-gray-600'}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  )
}
