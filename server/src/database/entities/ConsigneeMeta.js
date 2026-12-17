import { EntitySchema } from '@mikro-orm/core';

export class ConsigneeMeta {}

/** Singleton document: _id always "1" */
export const ConsigneeMetaSchema = new EntitySchema({
  class: ConsigneeMeta,
  name: 'ConsigneeMeta',
  collection: 'consignee_meta',
  properties: {
    _id: { type: 'string', primary: true },
    fields: { type: 'json', default: [] },
    features: { type: 'json', nullable: true },
    updated_by: { type: 'string', nullable: true },
    updated_at: { type: 'Date', onCreate: () => new Date(), onUpdate: () => new Date() },
  },
});
