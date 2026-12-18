/**
 * Focus view for the email body
 *
 * One near-full-screen window that serves both "full screen" and "preview":
 *   Editor  → the editor only (Email, or WhatsApp when the template has both)
 *   Preview → the preview only, with the channel switch and the device dropdown
 * Edits go straight to the caller's draft through `onBodyChange`; "Done" just closes.
 */

import { Fragment, useEffect, useState } from 'react'
import { useIsDarkMode } from './useIsDarkMode'
import { ThemeToggleButton } from './ThemeToggleButton'
import { AppIcon } from './AppIcon'
import { Code2, Eye, Mail, MessageCircle, MessageSquare, Smartphone, Tag } from 'lucide-react'
import { Modal } from './Modal'
import { DeviceSwitcher, type PreviewDeviceId } from '../device-preview/devicePreview'
import { RichBodyEditor } from './RichBodyEditor'
import { WhatsAppEditor, SmsEditor, PushEditor, ChannelSwitch, type PushDraft } from './ShortMessageEditors'
import { TemplatePreview, PreviewChannelSwitch, effectiveChannel, type PreviewChannel, type PreviewChannelFilter } from './TemplatePreview'
import { VariablesPanel } from './VariablesPanel'
import { useVariableInsertion } from './useVariableInsertion'
import { useColumnWidths } from './useColumnWidths'
import type { EmailScheme } from './emailDoc'
import type { CustomTag } from './templateVariables'

export type FocusView = 'edit' | 'preview'

const VIEWS: { id: FocusView; label: string; icon: typeof Eye }[] = [
  { id: 'edit', label: 'Editor', icon: Code2 },
  { id: 'preview', label: 'Preview', icon: Eye },
]

function useWindowWidth() {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

const CHANNEL_LABEL: Record<PreviewChannel, string> = { email: 'Email', whatsapp: 'WhatsApp', sms: 'SMS', push: 'Push' }
const CHANNEL_ICON = { email: Mail, whatsapp: MessageCircle, sms: MessageSquare, push: Smartphone } as const

export function FocusEditorModal({
  open, onClose, initialView, body, onBodyChange, subject, senderName, to, cc, customTags, onChangeCustomTags,
  channels = ['email'], whatsappBody = '', onWhatsappChange,
  smsBody = '', onSmsChange, push = { title: '', body: '', url: '' }, onPushChange,
  disabledChannels = [], onToggleChannel,
}: {
  open: boolean
  onClose: () => void
  initialView: FocusView
  body: string
  onBodyChange: (html: string) => void
  /** Header fields as typed — tags are filled in here for the preview. */
  subject: string
  senderName: string
  to: string
  cc: string
  customTags: CustomTag[]
  onChangeCustomTags: (tags: CustomTag[]) => void
  /** Channels the template covers — with both, the preview offers All / Email / WhatsApp. */
  channels?: PreviewChannel[]
  /** WhatsApp message shown (read-only) in the preview. */
  whatsappBody?: string
  /** Lets the WhatsApp message be written here too (shown as an Email / WhatsApp switch in the editor). */
  onWhatsappChange?: (body: string) => void
  /** SMS text and the push notification — each is editable here only when its change handler is given. */
  smsBody?: string
  onSmsChange?: (body: string) => void
  push?: PushDraft
  onPushChange?: (push: PushDraft) => void
  /** Channels switched off for this template — shown as slim strips and left out of the preview. */
  disabledChannels?: PreviewChannel[]
  /** Switch a channel on or off; when omitted the per-channel switches are hidden. */
  onToggleChannel?: (channel: PreviewChannel, on: boolean) => void
}) {
  const [view, setView] = useState<FocusView>(initialView)
  const [device, setDevice] = useState<PreviewDeviceId>('current')
  // The email preview follows the app's light / dark mode (the toggle in this header flips it, like the navbar's).
  const emailScheme: EmailScheme = useIsDarkMode() ? 'dark' : 'light'
  const [channelFilter, setChannelFilter] = useState<PreviewChannelFilter>('all')
  const [variablesOpen, setVariablesOpen] = useState(false)
  const [paneWidth, setPaneWidth] = useState(0)
  const { rememberTarget, insertTag, reset: resetTarget } = useVariableInsertion()
  const windowWidth = useWindowWidth()
  const { widths, dragging, startResize, reset: resetWidth } = useColumnWidths()

  useEffect(() => {
    if (!open) return
    setView(initialView)
    setDevice('current')
    setChannelFilter('all')
    setVariablesOpen(initialView === 'edit') // the tags sidebar starts open when the editor does
    resetTarget()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialView])

  // Opened on top of the composer: Esc closes only this view, not the composer behind it.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  const showEditor = view === 'edit'
  const showPreview = view === 'preview'
  const onChannels = channels.filter((c) => !disabledChannels.includes(c))
  const activeChannel = effectiveChannel(channelFilter, onChannels)
  // The editor can only edit WhatsApp when the caller gave us a way to save it.
  const canEdit: Record<PreviewChannel, boolean> = { email: true, whatsapp: Boolean(onWhatsappChange), sms: Boolean(onSmsChange), push: Boolean(onPushChange) }
  const editable: PreviewChannel[] = channels.filter((c) => canEdit[c])
  const editFilter = effectiveChannel(channelFilter, editable)
  const showEmailEditor = editable.includes('email') && (editFilter === 'all' || editFilter === 'email')
  const showEdit = (c: PreviewChannel) => editable.includes(c) && (editFilter === 'all' || editFilter === c)
  const sideEditors = (['whatsapp', 'sms', 'push'] as const).filter(showEdit)
  const bothChannels = channels.length > 1
  const columns: PreviewChannel[] = [...(showEmailEditor ? (['email'] as const) : []), ...sideEditors]
  const multiColumn = columns.length > 1

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="screen"
      compact
      closeOnBackdrop={false}
      header={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 pr-12">
          <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">{bothChannels ? 'Message' : 'Email body'}</h2>
          <div role="tablist" aria-label="View" className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
            {VIEWS.map(({ id, label, icon }) => (
              <button
                key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
                  view === id ? 'bg-white text-[#0f9f7a] shadow-sm dark:bg-gray-700' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                <AppIcon icon={icon} size="xs" />
                {label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {showEditor && (
              <button
                type="button" onClick={() => setVariablesOpen((o) => !o)} aria-pressed={variablesOpen}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-semibold transition-colors ${
                  variablesOpen
                    ? 'border-[#13C296]/50 bg-[#13C296]/10 text-[#0f9f7a]'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-[#13C296]/60 hover:text-[#0f9f7a] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200'
                }`}
              >
                <AppIcon icon={Tag} size="xs" className="text-[#13C296]" />
                Variables
              </button>
            )}
            <PreviewChannelSwitch value={channelFilter} onChange={setChannelFilter} channels={showEditor ? editable : onChannels} />
            {showPreview && onChannels.includes('email') && (activeChannel === 'all' || activeChannel === 'email') && <DeviceSwitcher value={device} onChange={setDevice} currentWidth={paneWidth || windowWidth} />}
            <ThemeToggleButton />
          </div>
        </div>
      }
      footer={
        <button
          type="button" onClick={onClose}
          className="h-9 rounded-lg bg-[#13C296] px-5 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-[#0E9F7A]"
        >
          Done
        </button>
      }
    >
      <div
        onFocusCapture={rememberTarget}
        className="flex h-full min-h-0 gap-0"
      >
        {showEditor && (
          // One column per channel, side by side; drag a divider to change a column's width. When the
          // columns don't all fit, the row scrolls sideways.
          <div className={`custom-scrollbar flex min-h-0 min-w-0 flex-1 overflow-x-auto pb-2 pr-3 ${dragging ? 'select-none [&_iframe]:pointer-events-none' : ''}`}>
            {columns.map((c, i) => {
              const off = disabledChannels.includes(c)
              const toggle = onToggleChannel
                ? <ChannelSwitch on={!off} onChange={(on) => onToggleChannel(c, on)} label={`Include ${CHANNEL_LABEL[c]}`} />
                : undefined
              if (off) {
                return (
                  <button
                    key={c} type="button" onClick={() => onToggleChannel?.(c, true)} disabled={!onToggleChannel}
                    title={`${CHANNEL_LABEL[c]} is off — click to include it`}
                    className={`group mx-2 flex min-h-0 flex-col items-center gap-3 rounded-xl border border-dashed border-gray-300 bg-gray-50/60 py-4 text-gray-400 transition-colors hover:border-[#13C296] hover:text-[#0f9f7a] dark:border-gray-700 dark:bg-gray-800/30 ${multiColumn ? 'w-11 flex-none' : 'min-w-0 flex-1 justify-center'}`}
                  >
                    <AppIcon icon={CHANNEL_ICON[c]} size="sm" />
                    <span className={`text-[12px] font-semibold ${multiColumn ? '[writing-mode:vertical-rl]' : ''}`}>{CHANNEL_LABEL[c]} · off{multiColumn ? '' : ' — click to turn on'}</span>
                  </button>
                )
              }
              const w = multiColumn ? widths[c] : undefined
              // Email stretches to fill spare room until it is sized by hand; the short-message channels default to 440px.
              const base = !multiColumn ? 'min-w-0 flex-1' : c === 'email' ? 'min-w-[280px] flex-1' : 'flex-none'
              const style = multiColumn ? (w ? { width: w, flex: '0 0 auto' } : c === 'email' ? { minWidth: 560 } : { width: 440 }) : undefined
              const fill = true // each editor fills its column's height
              return (
                <Fragment key={c}>
                  <div style={style} className={`flex min-h-0 flex-col gap-3 ${c === 'email' ? '' : 'overflow-y-auto'} ${base}`}>
                    {c === 'email' && (
                      <>
                        {multiColumn && (
                          <header className="flex items-center gap-2.5">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600"><AppIcon icon={Mail} size="xs" /></span>
                            <h3 className="text-[13px] font-bold text-gray-900 dark:text-gray-100">Email</h3>
                            <div className="ml-auto">{toggle}</div>
                          </header>
                        )}
                        <div className="flex min-h-0 flex-1 flex-col">
                          <RichBodyEditor fillHeight value={body} onChange={onBodyChange} placeholder="Write your email…" />
                        </div>
                      </>
                    )}
                    {c === 'whatsapp' && (
                      <WhatsAppEditor fill={fill} toggle={toggle} value={whatsappBody} onChange={(v) => onWhatsappChange?.(v)} />
                    )}
                    {c === 'sms' && (
                      <SmsEditor fill={fill} toggle={toggle} value={smsBody} onChange={(v) => onSmsChange?.(v)} />
                    )}
                    {c === 'push' && (
                      <PushEditor fill={fill} toggle={toggle} value={push} onChange={(v) => onPushChange?.(v)} />
                    )}
                  </div>
                  {multiColumn && (
                    <div
                      onPointerDown={(e) => startResize(c, e)} onDoubleClick={() => resetWidth(c)}
                      role="separator" aria-orientation="vertical" aria-label="Drag to change the width of this column (double-click to reset)"
                      title="Drag to resize · double-click to reset"
                      className="group flex w-4 flex-shrink-0 cursor-col-resize items-center justify-center"
                    >
                      <span className={`h-10 w-1 rounded-full bg-gray-300 transition-colors group-hover:bg-[#13C296] dark:bg-gray-600 ${i === columns.length - 1 ? 'opacity-60' : ''}`} />
                    </div>
                  )}
                </Fragment>
              )
            })}
          </div>
        )}

        {showPreview && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <TemplatePreview
              channels={onChannels}
              filter={channelFilter}
              email={{ senderName, to, cc, subject, body }}
              whatsappBody={whatsappBody}
              smsBody={smsBody}
              push={push}
              customTags={customTags}
              device={device}
              scheme={emailScheme}
              onWidth={setPaneWidth}
            />
          </div>
        )}

        {showEditor && variablesOpen && (
          <div className="ml-3 flex min-h-0">
            <VariablesPanel
              open
              onToggle={() => setVariablesOpen(false)}
              customTags={customTags}
              onChangeCustomTags={onChangeCustomTags}
              onInsert={insertTag}
            />
          </div>
        )}
      </div>
    </Modal>
  )
}
