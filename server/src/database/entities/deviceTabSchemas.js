import { EntitySchema } from '@mikro-orm/mongodb';
import { DEVICE_TAB_COLLECTIONS, DEVICE_ENROLLMENT_SOURCE_COLLECTIONS } from '@exam-view/shared';

/**
 * Build MikroORM schemas for Device Master bio tabs:
 *   device_<name>       — flat rows (exam_id + custom field keys)
 *   device_<name>_meta  — singleton field layout / features
 *
 * Enrollment tabs share two source collections (device_transactions,
 * device_biometric_enrollments); those are registered once by collection name.
 */
const toPascal = (collection) =>
  String(collection || '')
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

const makeRowSchema = ({ collection, examScoped }) => {
  const className = toPascal(collection);
  const Row = {
    [className]: class {},
  }[className];

  const properties = {
    _id: { type: 'ObjectId', primary: true },
    id: { type: 'string', serializedPrimaryKey: true },
    version: { type: 'number', default: 1 },
    created_at: { type: 'Date', onCreate: () => new Date() },
    updated_at: { type: 'Date', onCreate: () => new Date(), onUpdate: () => new Date() },
  };
  const indexes = [{ properties: ['updated_at'] }];

  if (examScoped === true) {
    properties.exam_id = { type: 'string', nullable: true };
    indexes.push({ properties: ['exam_id'] });
  }

  return {
    className,
    entityClass: Row,
    schema: new EntitySchema({
      class: Row,
      name: className,
      collection,
      properties,
      indexes,
    }),
  };
};

const makeMetaSchema = ({ collection }) => {
  const metaCollection = `${collection}_meta`;
  const className = `${toPascal(collection)}Meta`;
  const Meta = {
    [className]: class {},
  }[className];

  return {
    className,
    entityClass: Meta,
    schema: new EntitySchema({
      class: Meta,
      name: className,
      collection: metaCollection,
      properties: {
        _id: { type: 'string', primary: true },
        fields: { type: 'json', default: [] },
        features: { type: 'json', nullable: true },
        updated_by: { type: 'string', nullable: true },
        updated_at: { type: 'Date', onCreate: () => new Date(), onUpdate: () => new Date() },
      },
    }),
  };
};

/** Dedupe by Mongo collection so shared enrollment sources register once. */
const collectionDefs = (() => {
  const map = new Map();
  for (const view of DEVICE_TAB_COLLECTIONS) {
    const collection = String(view.collection || '').trim();
    if (!collection || map.has(collection)) continue;
    map.set(collection, { collection, examScoped: view.examScoped === true, tab: view.key });
  }
  for (const source of DEVICE_ENROLLMENT_SOURCE_COLLECTIONS) {
    const collection = String(source.collection || '').trim();
    if (!collection || map.has(collection)) continue;
    map.set(collection, {
      collection,
      examScoped: source.examScoped === true,
      tab: `source:${source.key}`,
    });
  }
  return [...map.values()];
})();

const built = collectionDefs.flatMap((def) => {
  const row = makeRowSchema({
    collection: def.collection,
    examScoped: def.examScoped === true,
  });
  const meta = makeMetaSchema({ collection: def.collection });
  return [
    { tab: def.tab, collection: def.collection, kind: 'row', ...row },
    { tab: def.tab, collection: def.collection, kind: 'meta', ...meta },
  ];
});

export const deviceTabEntitySchemas = built.map((b) => b.schema);

/** Legacy: first tab that owned each collection (still useful for non-shared tabs). */
export const deviceTabEntityByTab = built.reduce((acc, item) => {
  if (!acc[item.tab]) acc[item.tab] = {};
  acc[item.tab][item.kind] = item.entityClass;
  return acc;
}, {});

/** Prefer this for storage lookups — keyed by Mongo collection name. */
export const deviceTabEntityByCollection = built.reduce((acc, item) => {
  if (!acc[item.collection]) acc[item.collection] = {};
  acc[item.collection][item.kind] = item.entityClass;
  return acc;
}, {});
