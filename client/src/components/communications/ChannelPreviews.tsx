/**
 * SMS and Push previews (+ the limits and counting they share with the editors)
 *
 * Phone-style cards like the WhatsApp one. Text arrives with {{variables}} already filled in.
 */

import { AppIcon } from './AppIcon'
import { Link2, MessageSquare, Smartphone } from 'lucide-react'

// ─── Limits ───────────────────────────────────────────────────────────────────

/** Push notifications get cut off on the lock screen past roughly these lengths. */
export const PUSH_TITLE_LIMIT = 65
export const PUSH_BODY_LIMIT = 240

const GSM7 = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'.split(''),
)
const GSM7_EXT = new Set('^{}\\[~]|€'.split(''))

/** How many SMS parts a message is billed as. Plain GSM-7 text fits 160 chars (153 per part when split); anything else is Unicode: 70 (67). */
export function smsSegments(text: string): { segments: number; encoding: 'GSM-7' | 'Unicode'; perSegment: number } {
  const chars = Array.from(text)
  const unicode = chars.some((c) => !GSM7.has(c) && !GSM7_EXT.has(c))
  if (unicode) {
    const n = chars.length
    return { segments: n === 0 ? 0 : n <= 70 ? 1 : Math.ceil(n / 67), encoding: 'Unicode', perSegment: n <= 70 ? 70 : 67 }
  }
  const n = chars.reduce((sum, c) => sum + (GSM7_EXT.has(c) ? 2 : 1), 0)
  return { segments: n === 0 ? 0 : n <= 160 ? 1 : Math.ceil(n / 153), encoding: 'GSM-7', perSegment: n <= 160 ? 160 : 153 }
}

// ─── Empty state ──────────────────────────────────────────────────────────────

/** Small placeholder shown instead of a mock phone while there is nothing to preview. */
export function EmptyPreview({ icon, text, fill }: { icon: typeof MessageSquare; text: string; fill?: boolean }) {
  return (
    <div className={`${fill ? 'flex-1' : ''} flex w-full items-center gap-3 rounded-xl border border-dashed border-gray-300 px-4 py-5 text-gray-400 dark:border-gray-700 dark:text-gray-500`}>
      <AppIcon icon={icon} size="sm" />
      <p className="text-[12px]">{text}</p>
    </div>
  )
}

// ─── SMS ──────────────────────────────────────────────────────────────────────

export function SmsPreview({ body, senderName, fill }: { body: string; senderName?: string; /** Stretch to the height of the space it is in. */ fill?: boolean }) {
  const empty = !body.trim()
  if (empty) return <EmptyPreview fill={fill} icon={MessageSquare} text="Your text message will appear here as you type." />
  const { segments, encoding } = smsSegments(body)
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <div className={`flex min-h-[170px] w-full flex-col ${fill ? 'flex-1' : 'self-start'} overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 shadow-sm dark:border-gray-700 dark:bg-gray-800`}>
      <div className="flex items-center gap-2.5 bg-white/80 px-3 py-2 dark:bg-gray-900/80">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/15 text-sky-600">
          <AppIcon icon={MessageSquare} size="xs" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13px] font-semibold text-gray-900 dark:text-gray-100">{senderName?.trim() || 'Your business'}</p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Text message</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-3">
        {(
          <div>
            <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-gray-200 px-3 py-2 text-[13px] text-gray-900 dark:bg-gray-700 dark:text-gray-100">{body}</div>
            <p className="mt-1 text-[10px] text-gray-400">{time}</p>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-black/5 bg-white/60 px-3 py-1.5 text-[11px] text-gray-500 dark:border-white/10 dark:bg-gray-900/60 dark:text-gray-400">
        <span>{encoding}</span>
        <span>{body.length} characters · {segments} message{segments === 1 ? '' : 's'}</span>
      </div>
    </div>
  )
}

// ─── Push ─────────────────────────────────────────────────────────────────────

export function PushPreview({ title, body, url, fill }: { title: string; body: string; url?: string; fill?: boolean }) {
  const empty = !title.trim() && !body.trim()
  if (empty) return <EmptyPreview fill={fill} icon={Smartphone} text="Your notification will appear here as you type." />
  return (
    <div className={`flex min-h-[170px] w-full flex-col ${fill ? 'flex-1' : 'self-start'} overflow-hidden rounded-2xl border border-gray-200 bg-gradient-to-b from-slate-700 to-slate-900 shadow-sm dark:border-gray-700`}>
      <div className="flex flex-1 flex-col justify-center p-3">
        {(
          <div className="rounded-2xl bg-white/90 p-3 shadow-md backdrop-blur dark:bg-gray-100/90">
            <div className="mb-1 flex items-center gap-2 text-[11px] text-gray-500">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#13C296] text-white"><AppIcon icon={Smartphone} size="xs" /></span>
              <span className="font-semibold uppercase tracking-wide">Exam Portal</span>
              <span>· now</span>
            </div>
            <p className="line-clamp-2 text-[13px] font-semibold text-gray-900">{title || <span className="text-gray-400">No title</span>}</p>
            <p className="mt-0.5 line-clamp-4 whitespace-pre-wrap text-[12px] text-gray-700">{body}</p>
          </div>
        )}
        {url?.trim() && (
          <p className="mt-2 flex items-center gap-1.5 truncate text-[11px] text-slate-300"><AppIcon icon={Link2} size="xs" />Opens {url}</p>
        )}
      </div>
      <div className="flex items-center justify-between bg-black/20 px-3 py-1.5 text-[11px] text-slate-300">
        <span className={title.length > PUSH_TITLE_LIMIT ? 'font-semibold text-red-300' : ''}>Title {title.length} / {PUSH_TITLE_LIMIT}</span>
        <span className={body.length > PUSH_BODY_LIMIT ? 'font-semibold text-red-300' : ''}>Message {body.length} / {PUSH_BODY_LIMIT}</span>
      </div>
    </div>
  )
}
