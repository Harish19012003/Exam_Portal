import { EntitySchema } from '@mikro-orm/mongodb';

/**
 * Reusable message templates (Email + WhatsApp today) written in Settings → Communication Templates.
 * One template carries the content for every channel; a channel can be switched off (kept, not sent).
 * Variables are written as `{{name}}`; `custom_tags` are tags that exist only inside this template.
 */
export class CommunicationTemplate {}

export const CommunicationTemplateSchema = new EntitySchema({
  class: CommunicationTemplate,
  name: 'CommunicationTemplate',
  collection: 'communication_templates',
  properties: {
    _id: { type: 'ObjectId', primary: true },
    id: { type: 'string', serializedPrimaryKey: true },
    name: { type: 'string' },
    description: { type: 'string', default: '' },
    email: { type: 'json', default: {} },
    whatsapp: { type: 'json', default: {} },
    disabled_channels: { type: 'json', default: [] },
    custom_tags: { type: 'json', default: [] },
    /** Soft delete: hidden from the list, restorable. */
    archived: { type: 'boolean', default: false },
    created_by: { type: 'string', nullable: true },
    updated_by: { type: 'string', nullable: true },
    created_at: { type: 'Date', onCreate: () => new Date() },
    updated_at: { type: 'Date', onCreate: () => new Date(), onUpdate: () => new Date() },
  },
  indexes: [{ properties: ['updated_at'] }, { properties: ['archived', 'updated_at'] }],
});
