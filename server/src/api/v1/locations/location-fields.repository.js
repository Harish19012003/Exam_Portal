import { getEm } from '../../../database/connection.js';
import { LocationMeta } from '../../../database/entities/index.js';

export const LOCATION_TABLE = 'locations';
export const LOCATION_RESERVED_KEYS = ['id', 'version', 'created_at', 'updated_at', 'values', '_id'];

/** Always-present Location DB columns (cannot be removed or key-renamed). */
export const LOCATION_FIXED_FIELDS = Object.freeze([
  {
    id: 'loc_fixed_center_code',
    key: 'center_code',
    label: 'Center code',
    dataType: 'text',
    required: true,
    unique: true,
    order: 1,
  },
  {
    id: 'loc_fixed_state',
    key: 'state',
    label: 'State',
    dataType: 'text',
    required: false,
    order: 2,
  },
  {
    id: 'loc_fixed_city_name',
    key: 'city_name',
    label: 'City name',
    dataType: 'text',
    required: false,
    order: 3,
  },
  {
    id: 'loc_fixed_center_name',
    key: 'center_name',
    label: 'Center name',
    dataType: 'text',
    required: false,
    order: 4,
  },
  {
    id: 'loc_fixed_center_address',
    key: 'center_address',
    label: 'Center address',
    dataType: 'text',
    required: false,
    order: 5,
  },
]);

export const LOCATION_FIXED_KEYS = Object.freeze(LOCATION_FIXED_FIELDS.map((f) => f.key));

const META_ID = '1';

export const isMissingMetaTable = () => false;

const normalizeField = (def, i) => ({
  ...def,
  key: def.key,
  label: def.label,
  dataType: def.dataType || 'text',
  order: def.order ?? i + 1,
});

/** Merge any missing fixed columns into the stored field list (stable ids/keys). */
export const withFixedFields = (fields = []) => {
  const list = Array.isArray(fields) ? fields.map((d, i) => normalizeField(d, i)) : [];
  const byKey = new Map(list.map((f) => [String(f.key), f]));
  const merged = LOCATION_FIXED_FIELDS.map((fixed, i) => {
    const existing = byKey.get(fixed.key);
    byKey.delete(fixed.key);
    if (!existing) return normalizeField({ ...fixed }, i);
    return normalizeField(
      {
        ...existing,
        id: existing.id || fixed.id,
        key: fixed.key,
        label: existing.label || fixed.label,
        dataType: existing.dataType || fixed.dataType,
        required: fixed.key === 'center_code' ? true : existing.required,
        unique: fixed.key === 'center_code' ? true : existing.unique,
        order: i + 1,
      },
      i,
    );
  });
  const extras = [...byKey.values()].map((f, i) => normalizeField(f, merged.length + i));
  return [...merged, ...extras];
};

const ensureMeta = async (em) => {
  let meta = await em.findOne(LocationMeta, { _id: META_ID });
  if (!meta) {
    meta = em.create(LocationMeta, {
      _id: META_ID,
      fields: LOCATION_FIXED_FIELDS.map((f, i) => normalizeField({ ...f }, i)),
      features: null,
    });
    em.persist(meta);
    await em.flush();
    return meta;
  }

  const current = Array.isArray(meta.fields) ? meta.fields : [];
  const merged = withFixedFields(current);
  const missingFixed = LOCATION_FIXED_KEYS.some((k) => !current.some((f) => f.key === k));
  if (missingFixed || current.length === 0) {
    em.assign(meta, { fields: merged, updated_at: new Date() });
    await em.flush();
  }
  return meta;
};

export const listFields = async () => {
  const em = getEm();
  const meta = await ensureMeta(em);
  return withFixedFields(Array.isArray(meta.fields) ? meta.fields : []);
};

export const getFeatures = async () => {
  const em = getEm();
  const meta = await ensureMeta(em);
  return meta.features ?? null;
};

export const saveFeatures = async (features, userId) => {
  const em = getEm();
  const meta = await ensureMeta(em);
  em.assign(meta, {
    features,
    updated_by: userId || null,
    updated_at: new Date(),
  });
  await em.flush();
};

/** Persist field definitions only (no DDL). Always keeps fixed columns. */
export const applyFields = async (fields) => {
  const em = getEm();
  const meta = await ensureMeta(em);
  const normalized = withFixedFields(fields || []);
  em.assign(meta, { fields: normalized, updated_at: new Date() });
  await em.flush();
};
