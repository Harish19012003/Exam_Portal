import { ObjectId } from '@mikro-orm/mongodb';
import { getEm } from '../../../database/connection.js';
import { Consignee } from '../../../database/entities/index.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';

/**
 * Consignee documents are flat: system fields plus one top-level key per custom field.
 * Documents written before this change keep their values under `values`; they are still
 * read (flattened) and are rewritten flat the next time they are edited.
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

export class ConsigneeRepository {
  async #findRaw(id) {
    const em = getEm();
    const [doc] = await em.aggregate(Consignee, [{ $match: { _id: new ObjectId(String(id)) } }]);
    return doc || null;
  }

  async findById(id) {
    return toApi(await this.#findRaw(id));
  }

  async findAll() {
    const em = getEm();
    const docs = await em.aggregate(Consignee, [{ $sort: { created_at: -1 } }]);
    return docs.map(toApi);
  }

  /** Projected unique-field scan for import checks (id + unique keys only). */
  async listUniqueFieldSlice(fieldKeys = []) {
    const em = getEm();
    const keys = [...new Set((fieldKeys || []).map(String).filter(Boolean))];
    if (!keys.length) return [];
    const project = { _id: 1 };
    keys.forEach((k) => {
      project[k] = 1;
      project[`values.${k}`] = 1;
    });
    const docs = await em.aggregate(Consignee, [{ $project: project }]);
    return (docs || []).map((d) => {
      const legacy = d.values && typeof d.values === 'object' ? d.values : {};
      const row = { id: String(d._id) };
      keys.forEach((k) => {
        row[k] = d[k] ?? legacy[k];
      });
      return row;
    });
  }

  async deleteAll() {
    const em = getEm();
    return em.nativeDelete(Consignee, {});
  }

  /** @param {object} data flat custom field values (already validated/encoded) */
  async create(data) {
    const em = getEm();
    const now = new Date();
    const insertedId = await em.insert(Consignee, { ...(data || {}), version: 1, created_at: now, updated_at: now });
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
        Consignee,
        slice.map((data) => ({ ...(data || {}), version: 1, created_at: now, updated_at: now })),
      );
    }
    return rows.length;
  }

  async update(id, data, version) {
    const em = getEm();
    const doc = await this.#findRaw(id);
    if (!doc) throw new AppError('Consignee not found', 404, ERROR_CODES.NOT_FOUND);

    const current = doc.version ?? 1;
    const conflict = () =>
      new AppError(
        'Consignee was modified by another user. Please refresh and try again.',
        409,
        ERROR_CODES.CONFLICT_VERSION_MISMATCH,
      );
    if (version !== undefined && version !== null && version !== current) throw conflict();

    const legacy = doc.values && typeof doc.values === 'object' ? doc.values : null;
    const update = {
      $set: { ...(legacy || {}), ...(data || {}), version: current + 1, updated_at: new Date() },
    };
    if (doc.values !== undefined) update.$unset = { values: '' };

    const where = { _id: doc._id, ...(doc.version !== undefined ? { version: doc.version } : {}) };
    const n = affected(await em.nativeUpdate(Consignee, where, update));
    if (n === 0) throw conflict();
    return true;
  }

  async deleteMany(ids) {
    const em = getEm();
    const list = (ids || []).map((v) => new ObjectId(String(v)));
    return em.nativeDelete(Consignee, { _id: { $in: list } });
  }
}

export const consigneeRepository = new ConsigneeRepository();
