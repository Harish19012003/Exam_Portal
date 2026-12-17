import { getOrm } from '../../../database/connection.js';

export const isSequenceField = (f) => f?.dataType === 'sequence';

export const normalizeSequence = (raw = {}) => {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hasPrefix = Object.prototype.hasOwnProperty.call(src, 'prefix');
  const prefix = String(hasPrefix ? src.prefix ?? '' : 'CC').slice(0, 32);
  let startAt = Math.floor(Number(src.startAt));
  if (!Number.isFinite(startAt) || startAt < 0) startAt = 1001;
  let padLength = Math.floor(Number(src.padLength));
  if (!Number.isFinite(padLength) || padLength < 1) padLength = 4;
  padLength = Math.min(12, padLength);
  let next = Math.floor(Number(src.next));
  if (!Number.isFinite(next) || next < 0) next = startAt;
  return { prefix, startAt, padLength, next };
};

export const formatSequence = (prefix, n, padLength) => {
  const seq = normalizeSequence({ prefix, padLength, startAt: n, next: n });
  const num = Math.max(0, Math.floor(Number(n) || 0));
  return `${seq.prefix}${String(num).padStart(seq.padLength, '0')}`;
};

const counterId = (scope, fieldKey) => `${String(scope)}:${String(fieldKey)}`;

const countersCol = () => getOrm().em.getConnection().getDb().collection('sequence_counters');

const isBlank = (v) => v === undefined || v === null || v === '';

/** Force sequence fields into a consistent shape before they are persisted. */
export const normalizeSequenceField = (field) => {
  if (!isSequenceField(field)) return field;
  return {
    ...field,
    required: false,
    unique: true,
    autoFill: 'none',
    sequence: normalizeSequence(field.sequence),
  };
};

export async function syncSequenceCounter(scope, field) {
  if (!isSequenceField(field)) return;
  const seq = normalizeSequence(field.sequence);
  await countersCol().updateOne(
    { _id: counterId(scope, field.key) },
    { $set: { next: seq.next, updated_at: new Date() } },
    { upsert: true },
  );
}

export async function syncSequenceCounters(scope, fields) {
  const list = (fields || []).filter(isSequenceField);
  if (!list.length) return;
  await Promise.all(list.map((f) => syncSequenceCounter(scope, f)));
}

export async function readSequenceNext(scope, field) {
  const seq = normalizeSequence(field.sequence);
  const doc = await countersCol().findOne({ _id: counterId(scope, field.key) });
  const live = doc == null ? null : Number(doc.next);
  return Number.isFinite(live) ? live : seq.next;
}

/** Overlay live counter values onto field defs for the field builder UI. */
export async function mergeLiveSequenceNext(scope, fields) {
  const list = Array.isArray(fields) ? fields : [];
  if (!list.some(isSequenceField)) return list;
  return Promise.all(
    list.map(async (f) => {
      if (!isSequenceField(f)) return f;
      const seq = normalizeSequence(f.sequence);
      const next = await readSequenceNext(scope, f);
      return { ...f, unique: true, required: false, sequence: { ...seq, next } };
    }),
  );
}

/** Atomically reserve `count` numbers; returns the first number in the range. */
export async function takeSequenceRange(scope, field, count) {
  const seq = normalizeSequence(field.sequence);
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n) return seq.next;

  const id = counterId(scope, field.key);
  const col = countersCol();
  const result = await col.findOneAndUpdate(
    { _id: id },
    [
      {
        $set: {
          next: { $add: [{ $ifNull: ['$next', seq.next] }, n] },
          updated_at: new Date(),
        },
      },
    ],
    { upsert: true, returnDocument: 'before', includeResultMetadata: true },
  );

  const prevDoc = result?.value ?? null;
  if (!prevDoc || prevDoc.next == null || !Number.isFinite(Number(prevDoc.next))) {
    return seq.next;
  }
  return Number(prevDoc.next);
}

export async function allocateSequenceCodes(scope, field, count) {
  const seq = normalizeSequence(field.sequence);
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n) return [];
  const start = await takeSequenceRange(scope, field, n);
  return Array.from({ length: n }, (_, i) => formatSequence(seq.prefix, start + i, seq.padLength));
}

/**
 * Fill blank sequence fields on one row or many.
 * `allowProvided`: keep non-blank values (import); otherwise always allocate (create).
 */
export async function applySequences(scope, fields, rows, { allowProvided = false } = {}) {
  const seqFields = (fields || []).filter(isSequenceField);
  if (!seqFields.length) return rows;

  const many = Array.isArray(rows);
  const list = many ? rows.map((r) => ({ ...(r || {}) })) : [{ ...(rows || {}) }];

  for (const field of seqFields) {
    const needIdx = [];
    list.forEach((row, i) => {
      if (allowProvided && !isBlank(row[field.key])) return;
      needIdx.push(i);
    });
    if (!needIdx.length) continue;
    const codes = await allocateSequenceCodes(scope, field, needIdx.length);
    needIdx.forEach((i, j) => {
      list[i][field.key] = codes[j];
    });
  }

  return many ? list : list[0];
}

/** Drop sequence keys from an update payload so codes stay stable. */
export const stripSequenceKeys = (fields, values) => {
  const keys = new Set((fields || []).filter(isSequenceField).map((f) => f.key));
  if (!keys.size || !values || typeof values !== 'object') return values || {};
  return Object.fromEntries(Object.entries(values).filter(([k]) => !keys.has(k)));
};
