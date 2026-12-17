/**
 * WhatsApp message preview
 *
 * A phone-width chat card: business header, one outgoing bubble (timestamp + read ticks), and the
 * character count. WhatsApp's own text formatting is rendered — *bold*, _italic_, ~strike~, `mono`,
 * ```block``` — so the preview matches what the recipient sees. Rendered as React nodes, never raw HTML.
 */

import { Fragment, type ReactNode } from 'react'
import { AppIcon } from './AppIcon'
import { CheckCheck, MessageCircle } from 'lucide-react'
import { EmptyPreview } from './ChannelPreviews'

/** WhatsApp's cap for a message body. */
export const WHATSAPP_LIMIT = 1024

// Like WhatsApp, markers only format at word edges — so snake_case_names and 2*3*4 are left alone.
const TOKEN = /(```[\s\S]+?```|`[^`\n]+`|(?<!\w)\*[^*\n]+\*(?!\w)|(?<!\w)_[^_\n]+_(?!\w)|(?<!\w)~[^~\n]+~(?!\w))/g

/** Turn WhatsApp-style markup into React nodes (formatting can nest, e.g. *_both_*). */
export function renderWhatsAppText(text: string): ReactNode[] {
  return text.split(TOKEN).map((part, i) => {
    if (!part) return null
    const inner = part.slice(1, -1)
    if (part.startsWith('```') && part.endsWith('```') && part.length > 6) {
      return <code key={i} className="block rounded bg-black/5 px-1.5 py-1 font-mono text-[12px] dark:bg-white/10">{part.slice(3, -3).replace(/^\n/, '')}</code>
    }
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <code key={i} className="rounded bg-black/5 px-1 font-mono text-[12px] dark:bg-white/10">{inner}</code>
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <strong key={i}>{renderWhatsAppText(inner)}</strong>
    if (part.length > 2 && part.startsWith('_') && part.endsWith('_')) return <em key={i}>{renderWhatsAppText(inner)}</em>
    if (part.length > 2 && part.startsWith('~') && part.endsWith('~')) return <s key={i}>{renderWhatsAppText(inner)}</s>
    return <Fragment key={i}>{part}</Fragment>
  })
}

export function WhatsAppPreview({ body, senderName, fill }: { body: string; senderName?: string; /** Stretch to the height of the space it is in. */ fill?: boolean }) {
  const empty = !body.trim()
  if (empty) return <EmptyPreview fill={fill} icon={MessageCircle} text="Your WhatsApp message will appear here as you type." />
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <div className={`flex min-h-[180px] w-full flex-col ${fill ? 'flex-1' : 'self-start'} overflow-hidden rounded-2xl border border-gray-200 bg-[#e7ddd3] shadow-sm dark:border-gray-700 dark:bg-gray-800`}>
      <div className="flex items-center gap-2.5 bg-white/80 px-3 py-2 dark:bg-gray-900/80">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#13C296]/15 text-[#0f9f7a]">
          <AppIcon icon={MessageCircle} size="xs" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13px] font-semibold text-gray-900 dark:text-gray-100">{senderName?.trim() || 'Your business'}</p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Business account</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-start p-3">
        {(
          <div className="ml-auto max-w-[88%] break-words rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-[13px] text-gray-900 shadow-sm dark:bg-emerald-900/60 dark:text-gray-100">
            <div className="whitespace-pre-wrap">{renderWhatsAppText(body)}</div>
            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-gray-500 dark:text-gray-300">
              {time}
              <AppIcon icon={CheckCheck} size="xs" className="text-sky-500" />
            </div>
          </div>
        )}
      </div>

      <div className={`border-t border-black/5 bg-white/60 px-3 py-1.5 text-right text-[11px] dark:border-white/10 dark:bg-gray-900/60 ${body.length > WHATSAPP_LIMIT ? 'font-semibold text-red-500' : 'text-gray-500 dark:text-gray-400'}`}>
        {body.length} / {WHATSAPP_LIMIT} characters
      </div>
    </div>
  )
}
