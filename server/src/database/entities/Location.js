import { EntitySchema } from '@mikro-orm/mongodb';

/**
 * Locations are schema-less: custom field values live as top-level keys on the document
 * (e.g. `{ center_code: 'C001', state: 'MH' }`), so only the system fields are declared here.
 */
export class Location {}

export const LocationSchema = new EntitySchema({
  class: Location,
  name: 'Location',
  collection: 'locations',
  properties: {
    _id: { type: 'ObjectId', primary: true },
    id: { type: 'string', serializedPrimaryKey: true },
    version: { type: 'number', default: 1 },
    created_at: { type: 'Date', onCreate: () => new Date() },
    updated_at: { type: 'Date', onCreate: () => new Date(), onUpdate: () => new Date() },
  },
  indexes: [{ properties: ['updated_at'] }],
});
