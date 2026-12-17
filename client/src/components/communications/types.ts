/**
 * Communication template types — the same shape the server stores and returns
 * (server/src/api/v1/communication-templates). Tags are written as `{{name}}`.
 */

export type TemplateChannel = 'email' | 'whatsapp' | 'sms' | 'push'

/** Channels the portal can currently send. SMS / Push editors exist in the composer but are not offered yet. */
export const TEMPLATE_CHANNELS: TemplateChannel[] = ['email', 'whatsapp']

/** A tag that exists only inside one template and carries a fixed value (text, link or image URL). */
export interface TemplateCustomTag { id: string; name: string; value: string }

/** Everything the template composer edits. */
export interface CommunicationTemplateContent {
  name: string
  description: string
  /** `accountKey` — the saved email account it is sent from (empty = the default one); `fromEmail` — which of that account's addresses. */
  email: { accountKey: string; fromEmail: string; senderName: string; to: string; cc: string; bcc: string; subject: string; body: string }
  whatsapp: { body: string }
  sms: { body: string }
  push: { title: string; body: string; url: string }
  disabledChannels: TemplateChannel[]
  customTags: TemplateCustomTag[]
}

/** A saved template as the API returns it. */
export interface CommunicationTemplate extends CommunicationTemplateContent {
  id: string
  archived: boolean
  /** Channels that are switched on and have something to send. */
  channels: TemplateChannel[]
  createdBy: string | null
  createdAt: string
  updatedAt: string
}
