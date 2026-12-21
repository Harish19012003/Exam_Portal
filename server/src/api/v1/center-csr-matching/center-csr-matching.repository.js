import { ObjectId } from '@mikro-orm/mongodb';
import { getDb, getEm } from '../../../database/connection.js';
import { CenterCsrMatching } from '../../../database/entities/index.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';

/**
 * Display order = import order (first row in the file is first). New single rows append at the end.
 * `_id` breaks ties for rows inserted together (same `created_at`) so file order is kept.
 */
const IMPORT_ORDER_SORT = { created_at: 1, _id: 1 };

/**
 * Rows are flat documents in `device_center_csr_matching`: system fields plus one top-level key per custom field.
 * Each row belongs to one bio exam via `exam_id`.
 */
const toApi = (doc) => {
  if (!doc) return null;
  const { _id, version, created_at, updated_at, values, ...flat } = doc;
  return {
    id: String(_id),
    version: version ?? 1,
    created_at,
    updated_at,
    ...(values && typeof values === 'object' ? values : {}),
    ...flat,
  };
};

const affected = (res) => {
  if (typeof res === 'number') return res;
  return res?.affectedRows ?? res?.modifiedCount ?? res?.matchedCount ?? null;
};

export class CenterCsrMatchingRepository {
  async #findRaw(id) {
    const em = getEm();
    const [doc] = await em.aggregate(CenterCsrMatching, [{ $match: { _id: new ObjectId(String(id)) } }]);
    return doc || null;
  }

  async findById(id) {
    return toApi(await this.#findRaw(id));
  }

  async findByIds(ids) {
    const list = [...new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean))];
    if (!list.length) return [];
    const em = getEm();
    const docs = await em.aggregate(CenterCsrMatching, [
      { $match: { _id: { $in: list.map((id) => new ObjectId(id)) } } },
    ]);
    return docs.map(toApi);
  }

  async findAll() {
    const em = getEm();
    const docs = await em.aggregate(CenterCsrMatching, [{ $sort: IMPORT_ORDER_SORT }]);
    return docs.map(toApi);
  }

  async findByExamId(examId) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return [];
    // Aggregate keeps schema-less custom top-level keys (em.find would drop them).
    const docs = await em.aggregate(CenterCsrMatching, [
      { $match: { exam_id: id } },
      { $sort: IMPORT_ORDER_SORT },
    ]);
    return docs.map(toApi);
  }

  async countByExamId(examId) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return 0;
    const [row] = await em.aggregate(CenterCsrMatching, [
      { $match: { exam_id: id } },
      { $count: 'total' },
    ]);
    return Number(row?.total) || 0;
  }

  /** One page, same import order as findByExamId. */
  async findPageByExamId(examId, page, limit) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return [];
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Number(limit) || 50);
    const docs = await em.aggregate(CenterCsrMatching, [
      { $match: { exam_id: id } },
      { $sort: IMPORT_ORDER_SORT },
      { $skip: (safePage - 1) * safeLimit },
      { $limit: safeLimit },
    ]);
    return docs.map(toApi);
  }

  /** @param {object} data flat custom field values (already validated/encoded) */
  async create(data) {
    const em = getEm();
    const now = new Date();
    const insertedId = await em.insert(CenterCsrMatching, {
      ...(data || {}),
      version: 1,
      created_at: now,
      updated_at: now,
    });
    return String(insertedId);
  }

  async createMany(list) {
    const em = getEm();
    const now = new Date();
    const rows = Array.isArray(list) ? list : [];
    if (!rows.length) return 0;
    const size = 1000;
    for (let i = 0; i < rows.length; i += size) {
      const slice = rows.slice(i, i + size);
      await em.insertMany(
        CenterCsrMatching,
        slice.map((data) => ({ ...(data || {}), version: 1, created_at: now, updated_at: now })),
      );
    }
    return rows.length;
  }

  /**
   * Projected unique-field scan for import / “become unique” checks.
   * Pass examId to scope; omit / empty for whole collection (field-config validation).
   */
  async listUniqueFieldSlice(examId, fieldKeys = []) {
    const em = getEm();
    const id = String(examId || '').trim();
    const keys = [...new Set((fieldKeys || []).map(String).filter(Boolean))];
    if (!keys.length) return [];
    const project = { _id: 1 };
    keys.forEach((k) => {
      project[k] = 1;
    });
    const pipeline = [];
    if (id) pipeline.push({ $match: { exam_id: id } });
    pipeline.push({ $project: project });
    const docs = await em.aggregate(CenterCsrMatching, pipeline);
    return (docs || []).map((d) => {
      const row = { id: String(d._id) };
      keys.forEach((k) => {
        row[k] = d[k];
      });
      return row;
    });
  }

  async update(id, data, version) {
    const em = getEm();
    const doc = await this.#findRaw(id);
    if (!doc) throw new AppError('Center-CSR-Matching row not found', 404, ERROR_CODES.NOT_FOUND);

    const current = doc.version ?? 1;
    const conflict = () =>
      new AppError(
        'Row was modified by another user. Please refresh and try again.',
        409,
        ERROR_CODES.CONFLICT_VERSION_MISMATCH,
      );
    if (version !== undefined && version !== null && version !== current) throw conflict();

    const legacy = doc.values && typeof doc.values === 'object' ? doc.values : null;
    // Never let a patch move the row to another exam.
    const { exam_id: _ignoreExamId, ...safeData } = data || {};
    const update = {
      $set: { ...(legacy || {}), ...safeData, version: current + 1, updated_at: new Date() },
    };
    if (doc.values !== undefined) update.$unset = { values: '' };

    const where = { _id: doc._id, ...(doc.version !== undefined ? { version: doc.version } : {}) };
    const n = affected(await em.nativeUpdate(CenterCsrMatching, where, update));
    if (n === 0) throw conflict();
    return true;
  }

  /**
   * Apply many partial updates in one bulkWrite.
   * `patches`: [{ id, values }] — values are already validated custom fields.
   */
  async updateMany(patches) {
    const list = Array.isArray(patches) ? patches.filter((p) => p?.id) : [];
    if (!list.length) return 0;
    const em = getEm();
    const docs = await em.aggregate(CenterCsrMatching, [
      { $match: { _id: { $in: list.map((p) => new ObjectId(String(p.id))) } } },
    ]);
    const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
    const now = new Date();
    const ops = list.map((patch) => {
      const doc = byId.get(String(patch.id));
      if (!doc) throw new AppError('Center-CSR-Matching row not found', 404, ERROR_CODES.NOT_FOUND);
      const current = doc.version ?? 1;
      const legacy = doc.values && typeof doc.values === 'object' ? doc.values : null;
      const { exam_id: _ignoreExamId, ...safeData } = patch.values || {};
      const update = {
        $set: { ...(legacy || {}), ...safeData, version: current + 1, updated_at: now },
      };
      if (doc.values !== undefined) update.$unset = { values: '' };
      return { updateOne: { filter: { _id: doc._id }, update } };
    });
    const res = await getDb().collection('device_center_csr_matching').bulkWrite(ops, { ordered: false });
    return Number(res?.matchedCount ?? res?.modifiedCount ?? 0) || 0;
  }

  async deleteMany(ids) {
    const em = getEm();
    const list = (ids || []).map((v) => new ObjectId(String(v)));
    return em.nativeDelete(CenterCsrMatching, { _id: { $in: list } });
  }

  async deleteByExamId(examId) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return 0;
    return em.nativeDelete(CenterCsrMatching, { exam_id: id });
  }
}

export const centerCsrMatchingRepository = new CenterCsrMatchingRepository();
