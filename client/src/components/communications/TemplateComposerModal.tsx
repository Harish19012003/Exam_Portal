/**
 * Template composer modal
 *
 * One modal for designing a message template across channels (Email, WhatsApp) with a live Preview.
 * Persistence-free on purpose: the caller owns where the draft is saved (`onSave`), so the same
 * modal serves Platform templates, company templates, and the Panda Flow Message node.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useIsDarkMode } from './useIsDarkMode'
import { AppIcon } from './AppIcon'
import { DynamicDropdown } from '../DynamicData'
import { Mail, MessageCircle, MessageSquare, Smartphone, Maximize2, Eye, User, Users, Info, Save, SlidersHorizontal, Type, X, Send } from 'lucide-react'
import { TEMPLATE_CHANNELS, type CommunicationTemplateContent, type TemplateChannel } from './types'
import { Modal } from './Modal'
import { ThemeToggleButton } from './ThemeToggleButton'
import { RichBodyEditor } from './RichBodyEditor'
import { FocusEditorModal, type FocusView } from './FocusEditorModal'
import { WhatsAppEditor, SmsEditor, PushEditor } from './ShortMessageEditors'
import type { EmailScheme } from './emailDoc'
import { TemplatePreview, PreviewChannelSwitch, effectiveChannel, type PreviewChannelFilter } from './TemplatePreview'
import { useVariableInsertion } from './useVariableInsertion'
import { DeviceSwitcher, type PreviewDeviceId } from '../device-preview/devicePreview'
import { VariablesPanel, VariablesToggle, VARIABLE_COUNT } from './VariablesPanel'
import { findUnknownTags, type TemplateVariable } from './templateVariables'
import { BuiltInScopeProvider, ExtraVariablesLabelProvider, ExtraVariablesProvider } from './TemplateVariablesContext'

export type { TemplateChannel }

/** Everything the composer edits — the same shape the server stores (see ./types). */
export type CommunicationTemplateDraft = CommunicationTemplateContent

export const EMPTY_TEMPLATE_DRAFT: CommunicationTemplateDraft = {
  name: '',
  description: '',
  email: { accountKey: '', fromEmail: '', senderName: '', to: '', cc: '', bcc: '', subject: '', body: '' },
  whatsapp: { body: '' },
  sms: { body: '' },
  push: { title: '', body: '', url: '' },
  disabledChannels: [],
  customTags: [],
}

type TabId = TemplateChannel | 'preview'

const CHANNEL_META: Record<TemplateChannel, { label: string; icon: typeof Mail }> = {
  email: { label: 'Email', icon: Mail },
  whatsapp: { label: 'WhatsApp', icon: MessageCircle },
  sms: { label: 'SMS', icon: MessageSquare },
  push: { label: 'Push', icon: Smartphone },
}


/** An email account the template can be sent from (supplied by the caller — the composer stays storage-free). */
export interface EmailAccountChoice {
  key: string; label: string; enabled: boolean; isDefault: boolean
  /** The account's main From address and From name, and its alias addresses. */
  fromEmail: string
  fromName: string
  aliases: { email: string; name: string }[]
}

/**
 * The name mail goes out under when a template leaves "Sender name" empty — same rule as the server transport:
 * the alias's own name when sending from an alias, otherwise the account's From name.
 */
export function accountSenderName(accounts: EmailAccountChoice[] | undefined, accountKey: string, fromEmail: string): string {
  if (!accounts?.length) return ''
  const account = accounts.find((a) => a.key === accountKey && a.enabled)
    ?? accounts.find((a) => a.isDefault) ?? accounts[0]
  const alias = fromEmail ? account.aliases.find((a) => a.email.toLowerCase() === fromEmail.toLowerCase()) : undefined
  return alias?.name || account.fromName
}

/** Compact on/off switch for the open channel tab, shown in the tab bar. */
function ChannelSwitch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="inline-flex h-8 flex-shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-2 text-[12px] font-semibold text-gray-600 dark:text-gray-300" title={on ? `${label} is on — click to turn off` : `${label} is off — kept, but not sent`}>
      {label}
      <button
        type="button" role="switch" aria-checked={on} aria-label={`${label} channel`}
        onClick={() => onChange(!on)}
        className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full p-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#13C296]/40 ${
          on ? 'bg-[#13C296]' : 'bg-gray-200 dark:bg-gray-600'
        }`}
      >
        <span aria-hidden="true" className={`block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${on ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
    </label>
  )
}

/**
 * "Sender name" field. Empty in the template = follow the account's From name, so renaming it in Settings updates
 * every template still using it. Shows that name; typing a different one saves it as this template's own name.
 */
function SenderNameField({ value, accountName, onChange }: { value: string; accountName: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value || accountName)
  const lastSent = useRef(value)
  // The template was (re)loaded from outside — show its name, or the account's when it has none.
  useEffect(() => {
    if (value !== lastSent.current) { lastSent.current = value; setText(value || accountName) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  // Account switched or accounts loaded late: follow the new account name while the template has no name of its own.
  useEffect(() => {
    if (!lastSent.current) setText(accountName)
  }, [accountName])

  const send = (next: string) => { lastSent.current = next; onChange(next) }
  const custom = !!value && value !== accountName
  return (
    <div onBlur={() => { if (!text.trim()) setText(accountName) }}>
      <IconInput
        icon={User} value={text} placeholder="Enter sender name"
        onChange={(v) => { setText(v); send(v.trim() === accountName ? '' : v) }}
      />
      {accountName && (custom ? (
        <p className="mt-1 text-[11px] text-gray-500">
          Custom name for this template ·{' '}
          <button type="button" onClick={() => { setText(accountName); send('') }} className="font-semibold text-[#0E9F7A] hover:underline">
            Use account name ({accountName})
          </button>
        </p>
      ) : (
        <p className="mt-1 text-[11px] text-gray-400">From the email account — updates when its From name changes.</p>
      ))}
    </div>
  )
}

interface Props {
  open: boolean
  onClose: () => void
  onSave: (draft: CommunicationTemplateDraft) => void | Promise<void>
  mode?: 'create' | 'edit'
  initial?: Partial<CommunicationTemplateDraft>
  /** Channels offered as tabs; Preview is always added. */
  channels?: TemplateChannel[]
  /** Email accounts to choose "Send from" between. Omit to hide the field; pass `[]` to show a setup hint. */
  emailAccounts?: EmailAccountChoice[]
  /** More `{{tags}}` the host can fill in — e.g. the fields a Panda Flow collects. Shown under "From this flow". */
  extraVariables?: TemplateVariable[]
  /** Heading above `extraVariables` in the Variables panel. Defaults to "From this flow". */
  extraVariablesLabel?: string
  /** Placeholder for the email "To" field. */
  recipientPlaceholder?: string
  /** Built-in tags to suggest in the Variables panel (names); omit to suggest all. */
  builtInTags?: string[]
  /** Replaces the modal title (e.g. when it is opened from a flow node). */
  title?: string
}

const labelClass = 'block mb-1 text-[10px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400'
const inputClass =
  'w-full h-9 pl-9 pr-3 text-[13px] rounded-lg bg-gray-50/70 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 !outline-none focus:bg-white dark:focus:bg-gray-900 focus:border-[#13C296] focus:ring-1 focus:ring-[#13C296]/30 transition-colors'

/** "Send from": which saved email account sends this template. Empty value = the default account. */
function SendFromField({
  accounts, value, onChange, isDarkMode,
}: { accounts: EmailAccountChoice[]; value: string; onChange: (accountKey: string) => void; isDarkMode: boolean }) {
  if (accounts.length === 0) {
    return (
      <div>
        <label className={labelClass}>Send from</label>
        <p className="flex h-9 items-center text-[12px] text-gray-400">Add an email account in Settings → Integrations to choose a sender.</p>
      </div>
    )
  }
  const def = accounts.find((a) => a.isDefault) ?? accounts[0]
  const DEFAULT_LABEL = `Default account (${def.label})`
  // Two accounts may share a name — keep every choice unambiguous.
  const names = accounts.map((a, i) => {
    const base = accounts.findIndex((o) => o.label === a.label) === i ? a.label : `${a.label} (${i + 1})`
    return a.enabled ? base : `${base} — off`
  })
  const current = accounts.findIndex((a) => a.key === value)
  const chosen = current >= 0 ? accounts[current] : null
  return (
    <div>
      <label className={labelClass}>Send from</label>
      <DynamicDropdown
        value={chosen ? names[current] : DEFAULT_LABEL}
        options={[DEFAULT_LABEL, ...names]}
        onChange={(label) => onChange(label === DEFAULT_LABEL ? '' : accounts[names.indexOf(label)]?.key ?? '')}
        isDarkMode={isDarkMode} variant="form" required
      />
      {value && !chosen && <p className="mt-1 text-[11px] text-amber-600">That account was removed — the default account will be used.</p>}
      {chosen && !chosen.enabled && <p className="mt-1 text-[11px] text-amber-600">{chosen.label} is switched off — the default account will be used.</p>}
    </div>
  )
}

/** "From address": the account's main address or one of its aliases. Only shown when it has aliases. */
function FromAddressField({
  accounts, accountKey, value, onChange, isDarkMode,
}: { accounts: EmailAccountChoice[]; accountKey: string; value: string; onChange: (fromEmail: string) => void; isDarkMode: boolean }) {
  // The account that will actually send: the one picked, else the default.
  const account = accounts.find((a) => a.key === accountKey) ?? accounts.find((a) => a.isDefault) ?? accounts[0]
  if (!account) return null
  const MAIN = `Main address${account.fromEmail ? ` (${account.fromEmail})` : ''}`
  // No aliases: nothing to choose, but keep the field (read-only) so the form layout is the same for every account.
  if (account.aliases.length === 0) {
    return (
      <div>
        <label className={labelClass}>From address</label>
        <div
          title="This account has no alias addresses — add one in Settings → Integrations to send from another address."
          className="flex h-9 items-center rounded-lg border border-gray-200 bg-gray-50 px-3 text-[13px] text-gray-500 dark:border-gray-700 dark:bg-gray-800/40 dark:text-gray-400"
        >
          <span className="truncate">{account.fromEmail || 'Main address'}</span>
        </div>
        {value && <p className="mt-1 text-[11px] text-amber-600">That alias was removed — the main address will be used.</p>}
      </div>
    )
  }
  const names = account.aliases.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email))
  const index = account.aliases.findIndex((a) => a.email.toLowerCase() === value.toLowerCase())
  return (
    <div>
      <label className={labelClass}>From address</label>
      <DynamicDropdown
        value={index >= 0 ? names[index] : MAIN}
        options={[MAIN, ...names]}
        onChange={(label) => onChange(label === MAIN ? '' : account.aliases[names.indexOf(label)]?.email ?? '')}
        isDarkMode={isDarkMode} variant="form" required
      />
      {value && index < 0 && <p className="mt-1 text-[11px] text-amber-600">That alias was removed — the main address will be used.</p>}
    </div>
  )
}

function IconInput({
  icon, value, onChange, placeholder, error, target,
}: { icon: typeof Mail; value: string; onChange: (v: string) => void; placeholder: string; error?: boolean; target?: boolean }) {
  return (
    <div className="relative">
      <AppIcon icon={icon} size="xs" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        data-variable-target={target ? '' : undefined}
        className={`${inputClass} ${error ? '!border-red-400' : ''}`}
      />
    </div>
  )
}

export function TemplateComposerModal({
  open, onClose, onSave, mode = 'create', initial, channels = TEMPLATE_CHANNELS, emailAccounts, extraVariables = [], extraVariablesLabel = 'From this flow', recipientPlaceholder = 'Recipient email, or {{contact_email}}', builtInTags, title,
}: Props) {
  const isDarkMode = useIsDarkMode()
  const [draft, setDraft] = useState<CommunicationTemplateDraft>(EMPTY_TEMPLATE_DRAFT)
  const [tab, setTab] = useState<TabId>(channels[0] ?? 'preview')
  const [showCcBcc, setShowCcBcc] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [unknownTags, setUnknownTags] = useState<string[]>([])
  // null = closed; otherwise the focus view opens in that layout.
  const [focusView, setFocusView] = useState<FocusView | null>(null)
  const [variablesOpen, setVariablesOpen] = useState(() => localStorage.getItem('ev:composer:variables-open') !== '0')
  const { rememberTarget, insertTag, reset: resetTarget } = useVariableInsertion()
  useEffect(() => {
    if (!open) return
    setDraft({
      ...EMPTY_TEMPLATE_DRAFT,
      ...initial,
      email: { ...EMPTY_TEMPLATE_DRAFT.email, ...initial?.email },
      whatsapp: { ...EMPTY_TEMPLATE_DRAFT.whatsapp, ...initial?.whatsapp },
      sms: { ...EMPTY_TEMPLATE_DRAFT.sms, ...initial?.sms },
      push: { ...EMPTY_TEMPLATE_DRAFT.push, ...initial?.push },
      disabledChannels: initial?.disabledChannels ?? [],
      customTags: initial?.customTags ?? [],
    })
    resetTarget()
    setUnknownTags([])
    setTab(channels[0] ?? 'preview')
    setShowCcBcc(!!(initial?.email?.cc || initial?.email?.bcc))
    setSubmitted(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // The account's From name for the chosen account/address; also what previews show when the template has none.
  const accountName = accountSenderName(emailAccounts, draft.email.accountKey, draft.email.fromEmail)
  const shownSenderName = draft.email.senderName || accountName
  const previewDraft = shownSenderName === draft.email.senderName ? draft : { ...draft, email: { ...draft.email, senderName: shownSenderName } }

  const setEmail = (patch: Partial<CommunicationTemplateDraft['email']>) =>
    setDraft((d) => ({ ...d, email: { ...d.email, ...patch } }))

  const nameMissing = submitted && !draft.name.trim()
  const isOn = (c: TemplateChannel) => !draft.disabledChannels.includes(c)
  const onChannels = channels.filter(isOn)
  const toggleChannel = (c: TemplateChannel, on: boolean) =>
    setDraft((d) => ({ ...d, disabledChannels: on ? d.disabledChannels.filter((x) => x !== c) : [...d.disabledChannels.filter((x) => x !== c), c] }))
  // Only channels that are switched on count towards "has content" and the variable check.
  const hasContent: Record<TemplateChannel, boolean> = {
    email: Boolean(draft.email.subject.trim() || draft.email.body.replace(/<[^>]*>/g, '').trim()),
    whatsapp: Boolean(draft.whatsapp.body.trim()),
    sms: Boolean(draft.sms.body.trim()),
    push: Boolean(draft.push.title.trim() || draft.push.body.trim()),
  }
  const emptyContent = !onChannels.some((c) => hasContent[c])

  const toggleVariables = () =>
    setVariablesOpen((o) => { localStorage.setItem('ev:composer:variables-open', o ? '0' : '1'); return !o })

  const handleSave = async () => {
    setSubmitted(true)
    if (!draft.name.trim() || emptyContent) return
    const texts: Record<TemplateChannel, string[]> = {
      email: [draft.email.to, draft.email.subject, draft.email.body],
      whatsapp: [draft.whatsapp.body],
      sms: [draft.sms.body],
      push: [draft.push.title, draft.push.body, draft.push.url],
    }
    const unknown = findUnknownTags(onChannels.flatMap((c) => texts[c]), draft.customTags, extraVariables)
    setUnknownTags(unknown)
    if (unknown.length > 0) return
    setSaving(true)
    try { await onSave(draft) } finally { setSaving(false) }
  }

  const tabs = useMemo(
    () => [...channels.map((c) => ({ id: c as TabId, ...CHANNEL_META[c] })), { id: 'preview' as TabId, label: 'Preview', icon: Eye }],
    [channels],
  )

  return (
    <ExtraVariablesProvider value={extraVariables}>
    <ExtraVariablesLabelProvider value={extraVariablesLabel}>
    <BuiltInScopeProvider value={builtInTags ?? null}>
    <Modal
      open={open}
      onClose={onClose}
      size="full"
      compact
      fixedHeight
      closeOnBackdrop={false}
      footerJustify="justify-between"
      header={
        <div className="flex items-center gap-3 px-4 py-3 pr-12">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#13C296]/10 text-[#13C296]">
            <AppIcon icon={SlidersHorizontal} size="sm" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold leading-tight text-gray-900 dark:text-white">
              {title ?? (mode === 'edit' ? 'Edit Template' : 'Create Template')}
            </h2>
            <p className="text-[12px] text-gray-500 dark:text-gray-400 truncate">
              Design one template for {channels.map((c) => CHANNEL_META[c].label).join(' and ')}, with {'{{variables}}'} filled in when it's sent.
            </p>
          </div>
          <ThemeToggleButton className="ml-auto" />
        </div>
      }
      footer={
        <>
          <button
            type="button" onClick={onClose}
            className="h-9 px-4 rounded-lg border border-gray-200 dark:border-gray-700 text-[14px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button" onClick={handleSave} disabled={saving}
            className="h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#13C296] hover:bg-[#0E9F7A] text-white text-[14px] font-semibold shadow-sm transition-colors disabled:opacity-60"
          >
            <AppIcon icon={Save} size="xs" />
            {saving ? 'Saving…' : 'Save Template'}
          </button>
        </>
      }
    >
      <div className="flex h-full min-h-[460px] items-stretch gap-3" onFocusCapture={rememberTarget}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        <div className="flex-shrink-0">
          <div className="grid gap-3 sm:grid-cols-[3fr_7fr]">
            <div>
              <label className={labelClass}>Template name</label>
              <IconInput icon={Type} value={draft.name} onChange={(name) => setDraft((d) => ({ ...d, name }))} placeholder="e.g. Welcome email" error={nameMissing} />
              {nameMissing && <p className="mt-1 text-[11px] text-red-500">Give the template a name.</p>}
            </div>
            <div>
              <label className={labelClass}>Description</label>
              <IconInput icon={Info} value={draft.description} onChange={(description) => setDraft((d) => ({ ...d, description }))} placeholder="Brief description of template use case" />
            </div>
          </div>
        </div>

        <div className="flex flex-shrink-0 items-center justify-between gap-3">
        <div className="flex items-center gap-2">
        <div className="inline-flex p-0.5 rounded-xl bg-gray-100 dark:bg-gray-800/70">
          {tabs.map(({ id, label, icon }) => (
            <button
              key={id} type="button" onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12px] font-semibold transition-colors ${
                tab === id ? 'bg-white dark:bg-gray-700 text-[#0f9f7a] shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
              }`}
            >
              <AppIcon icon={icon} size="xs" />
              {label}
              {id !== 'preview' && (() => {
                const on = isOn(id as TemplateChannel)
                return (
                  <span
                    role="img" aria-label={on ? 'On' : 'Off'} title={on ? 'On' : 'Off'}
                    className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-[#13C296]' : 'bg-gray-300 dark:bg-gray-600'}`}
                  />
                )
              })()}
            </button>
          ))}
        </div>
          <button
            type="button" onClick={() => setFocusView('edit')} title="Full screen — every channel side by side" aria-label="Open full screen editor"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-500 transition-colors hover:bg-[#13C296]/10 hover:text-[#0f9f7a] dark:bg-gray-800/70"
          >
            <AppIcon icon={Maximize2} size="xs" />
          </button>
        </div>
          <div className="flex items-center gap-2">
            {tab !== 'preview' && (
              <ChannelSwitch label={CHANNEL_META[tab].label} on={isOn(tab)} onChange={(on) => toggleChannel(tab, on)} />
            )}
            <VariablesToggle open={variablesOpen} count={VARIABLE_COUNT(draft.customTags.length, extraVariables.length, builtInTags)} onClick={toggleVariables} />
          </div>
        </div>

        {unknownTags.length > 0 && (
          <p className="text-[12px] text-red-500">
            Unknown variable{unknownTags.length > 1 ? 's' : ''}: {unknownTags.map((t) => `{{${t}}}`).join(', ')}. Pick from the list, or create a custom tag.
          </p>
        )}
        {submitted && emptyContent && (
          <p className="text-[12px] text-amber-600 dark:text-amber-400">Add some content — {channels.map((c) => CHANNEL_META[c].label).join(' or ')} — before saving.</p>
        )}

        {tab === 'email' && (
          // The header fields stay at their natural size; the body editor keeps a tall minimum, so on a short window
          // this tab scrolls instead of squeezing the editor.
          <div className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
            <div className="flex-shrink-0">
              <div className="grid gap-3 sm:grid-cols-2">
                {emailAccounts && (
                  <>
                    <SendFromField
                      accounts={emailAccounts} value={draft.email.accountKey} isDarkMode={isDarkMode}
                      onChange={(accountKey) => setEmail({ accountKey, fromEmail: '' })}
                    />
                    <FromAddressField
                      accounts={emailAccounts} accountKey={draft.email.accountKey} value={draft.email.fromEmail} isDarkMode={isDarkMode}
                      onChange={(fromEmail) => setEmail({ fromEmail })}
                    />
                  </>
                )}
                <div>
                  <label className={labelClass}>Sender name</label>
                  <SenderNameField value={draft.email.senderName} accountName={accountName} onChange={(senderName) => setEmail({ senderName })} />
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className={labelClass}>To (recipient)</label>
                    {showCcBcc ? (
                      <button
                        type="button"
                        onClick={() => { setShowCcBcc(false); setEmail({ cc: '', bcc: '' }) }}
                        title="Remove CC and BCC" aria-label="Remove CC and BCC"
                        className="mb-1 inline-flex items-center gap-1 rounded px-1 text-[12px] font-semibold text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/30 transition-colors"
                      >
                        <AppIcon icon={X} size="xs" /> CC/BCC
                      </button>
                    ) : (
                      <button type="button" onClick={() => setShowCcBcc(true)} className="mb-1 text-[12px] font-semibold text-[#0f9f7a] hover:underline">
                        + Add CC/BCC
                      </button>
                    )}
                  </div>
                  <IconInput icon={Send} value={draft.email.to} onChange={(to) => setEmail({ to })} placeholder={recipientPlaceholder} target />
                </div>
                {showCcBcc && (
                  <>
                    <div>
                      <label className={labelClass}>CC (carbon copy)</label>
                      <IconInput icon={Users} value={draft.email.cc} onChange={(cc) => setEmail({ cc })} placeholder="Enter CC emails (comma-separated)" target />
                    </div>
                    <div>
                      <label className={labelClass}>BCC (blind carbon copy)</label>
                      <IconInput icon={Users} value={draft.email.bcc} onChange={(bcc) => setEmail({ bcc })} placeholder="Enter BCC emails (comma-separated)" target />
                    </div>
                  </>
                )}
                <div className="sm:col-span-2">
                  <label className={labelClass}>Email subject</label>
                  <IconInput icon={Mail} value={draft.email.subject} onChange={(subject) => setEmail({ subject })} placeholder="Enter email subject" target />
                </div>
              </div>
            </div>
            <div className="flex min-h-[560px] flex-1 flex-col">
            <RichBodyEditor fillHeight value={draft.email.body} onChange={(body) => setEmail({ body })} placeholder="Write your email…" onPreview={() => setFocusView('preview')} />
            </div>
          </div>
        )}

        {tab === 'whatsapp' && (
          <WhatsAppEditor fill value={draft.whatsapp.body} onChange={(body) => setDraft((d) => ({ ...d, whatsapp: { body } }))} />
        )}

        {tab === 'sms' && (
          <SmsEditor fill value={draft.sms.body} onChange={(body) => setDraft((d) => ({ ...d, sms: { body } }))} />
        )}

        {tab === 'push' && (
          <PushEditor fill value={draft.push} onChange={(push) => setDraft((d) => ({ ...d, push }))} />
        )}

        {tab === 'preview' && <PreviewPane draft={previewDraft} channels={onChannels} />}
      </div>

      <VariablesPanel
        open={variablesOpen}
        onToggle={toggleVariables}
        customTags={draft.customTags}
        onChangeCustomTags={(customTags) => setDraft((d) => ({ ...d, customTags }))}
        onInsert={insertTag}
      />
      </div>
      <FocusEditorModal
        open={focusView !== null}
        initialView={focusView ?? 'edit'}
        onClose={() => setFocusView(null)}
        body={draft.email.body}
        onBodyChange={(body) => setEmail({ body })}
        subject={draft.email.subject}
        senderName={shownSenderName}
        to={draft.email.to}
        cc={draft.email.cc}
        customTags={draft.customTags}
        onChangeCustomTags={(customTags) => setDraft((d) => ({ ...d, customTags }))}
        channels={channels}
        whatsappBody={draft.whatsapp.body}
        onWhatsappChange={(body) => setDraft((d) => ({ ...d, whatsapp: { body } }))}
        smsBody={draft.sms.body}
        onSmsChange={(body) => setDraft((d) => ({ ...d, sms: { body } }))}
        push={draft.push}
        onPushChange={(push) => setDraft((d) => ({ ...d, push }))}
        disabledChannels={draft.disabledChannels}
        onToggleChannel={toggleChannel}
      />
    </Modal>
    </BuiltInScopeProvider>
    </ExtraVariablesLabelProvider>
    </ExtraVariablesProvider>
  )
}

function PreviewPane({ draft, channels }: { draft: CommunicationTemplateDraft; channels: TemplateChannel[] }) {
  const [device, setDevice] = useState<PreviewDeviceId>('current')
  const [paneWidth, setPaneWidth] = useState(0)
  const [filter, setFilter] = useState<PreviewChannelFilter>('all')
  const scheme: EmailScheme = useIsDarkMode() ? 'dark' : 'light'
  const active = effectiveChannel(filter, channels)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="text-[12px] font-semibold text-gray-800 dark:text-gray-100">Preview</span>
          <PreviewChannelSwitch value={filter} onChange={setFilter} channels={channels} />
        </div>
        {channels.includes('email') && (active === 'all' || active === 'email') && (
          <div className="flex items-center gap-2">
            <DeviceSwitcher value={device} onChange={setDevice} currentWidth={paneWidth || window.innerWidth} />
          </div>
        )}
      </div>
      {channels.length === 0 && <p className="text-[13px] text-gray-500">Turn on a channel to see its preview.</p>}
      <TemplatePreview
        channels={channels}
        filter={filter}
        email={draft.email}
        whatsappBody={draft.whatsapp.body}
        smsBody={draft.sms.body}
        push={draft.push}
        customTags={draft.customTags}
        device={device}
        scheme={scheme}
        onWidth={setPaneWidth}
      />
    </div>
  )
}
