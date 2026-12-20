import { ObjectId } from '@mikro-orm/mongodb';
import { getDb, getEm } from '../../../database/connection.js';
import { Device } from '../../../database/entities/index.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { invalidateDeviceListCache } from './device-list-cache.js';

/**
 * Param rows in `device_param`: system fields plus one top-level key per custom field.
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

export class DeviceRepository {
  async #findRaw(id) {
    const em = getEm();
    const [doc] = await em.aggregate(Device, [{ $match: { _id: new ObjectId(String(id)) } }]);
    return doc || null;
  }

  async findById(id) {
    return toApi(await this.#findRaw(id));
  }

  async findByIds(ids) {
    const list = [...new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean))];
    if (!list.length) return [];
    const em = getEm();
    const docs = await em.aggregate(Device, [
      { $match: { _id: { $in: list.map((id) => new ObjectId(id)) } } },
    ]);
    return docs.map(toApi);
  }

  async findAll() {
    const em = getEm();
    const docs = await em.aggregate(Device, [{ $sort: { created_at: -1 } }]);
    return docs.map(toApi);
  }

  async findByExamId(examId) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return [];
    const docs = await em.aggregate(Device, [
      { $match: { exam_id: id } },
      { $sort: { created_at: -1 } },
    ]);
    return docs.map(toApi);
  }

  async countByExamId(examId) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return 0;
    const [row] = await em.aggregate(Device, [
      { $match: { exam_id: id } },
      { $count: 'total' },
    ]);
    return Number(row?.total) || 0;
  }

  /** One page, same newest-first order as findByExamId. */
  async findPageByExamId(examId, page, limit) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return [];
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Number(limit) || 50);
    const docs = await em.aggregate(Device, [
      { $match: { exam_id: id } },
      { $sort: { created_at: -1 } },
      { $skip: (safePage - 1) * safeLimit },
      { $limit: safeLimit },
    ]);
    return docs.map(toApi);
  }

  /**
   * Slim Param read for TrustView shift expansion — only shift-related keys.
   * Avoids hydrating every custom column and never falls back to a full collection scan.
   */
  async findParamShiftSlice(examId = '') {
    const em = getEm();
    const project = {
      exam_id: 1,
      shift_code: 1,
      Shift_code: 1,
      SHIFT_CODE: 1,
      date: 1,
      Date: 1,
      DATE: 1,
      shift: 1,
      Shift: 1,
      SHIFT: 1,
      currentshift: 1,
      Currentshift: 1,
      CURRENTSHIFT: 1,
    };
    const hasShiftCode = {
      $or: [
        { shift_code: { $exists: true, $nin: [null, ''] } },
        { Shift_code: { $exists: true, $nin: [null, ''] } },
        { SHIFT_CODE: { $exists: true, $nin: [null, ''] } },
      ],
    };
    const id = String(examId || '').trim();
    if (id) {
      const scoped = await em.aggregate(Device, [
        { $match: { exam_id: id } },
        { $project: project },
      ]);
      if (scoped.length) return scoped.map(toApi);
      // Legacy rows without exam_id — capped projected scan, not findAll().
      const legacy = await em.aggregate(Device, [
        {
          $match: {
            $and: [
              {
                $or: [
                  { exam_id: null },
                  { exam_id: { $exists: false } },
                  { exam_id: '' },
                ],
              },
              hasShiftCode,
            ],
          },
        },
        { $project: project },
        { $limit: 5000 },
      ]);
      return legacy.map(toApi);
    }
    const docs = await em.aggregate(Device, [
      { $match: hasShiftCode },
      { $project: project },
      { $limit: 5000 },
    ]);
    return docs.map(toApi);
  }

  /** @param {object} data flat custom field values (already validated/encoded) */
  async create(data) {
    const em = getEm();
    const now = new Date();
    const insertedId = await em.insert(Device, { ...(data || {}), version: 1, created_at: now, updated_at: now });
    await invalidateDeviceListCache(data?.exam_id);
    return String(insertedId);
  }

  async createMany(list) {
    const em = getEm();
    const now = new Date();
    const rows = Array.isArray(list) ? list : [];
    if (!rows.length) return 0;
    // Chunk large imports to keep memory / oplog pressure down.
    const size = 1000;
    for (let i = 0; i < rows.length; i += size) {
      const slice = rows.slice(i, i + size);
      await em.insertMany(
        Device,
        slice.map((data) => ({ ...(data || {}), version: 1, created_at: now, updated_at: now })),
      );
    }
    await invalidateDeviceListCache(rows[0]?.exam_id);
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
    const docs = await em.aggregate(Device, pipeline);
    return (docs || []).map((d) => {
      const row = { id: String(d._id) };
      keys.forEach((k) => {
        row[k] = d[k];
      });
      return row;
    });
  }

  async deleteByExamId(examId) {
    const em = getEm();
    const id = String(examId || '').trim();
    if (!id) return 0;
    const removed = await em.nativeDelete(Device, { exam_id: id });
    await invalidateDeviceListCache(id);
    return removed;
  }

  /** Projected field keys for sync signature / dedupe (lighter than full findByExamId). */
  async listSignatureSlice(examId, fieldKeys = []) {
    return this.listUniqueFieldSlice(examId, fieldKeys);
  }

  async update(id, data, version) {
    const em = getEm();
    const doc = await this.#findRaw(id);
    if (!doc) throw new AppError('Device not found', 404, ERROR_CODES.NOT_FOUND);

    const current = doc.version ?? 1;
    const conflict = () =>
      new AppError(
        'Device was modified by another user. Please refresh and try again.',
        409,
        ERROR_CODES.CONFLICT_VERSION_MISMATCH,
      );
    if (version !== undefined && version !== null && version !== current) throw conflict();

    const legacy = doc.values && typeof doc.values === 'object' ? doc.values : null;
    const { exam_id: _ignoreExamId, ...safeData } = data || {};
    const update = {
      $set: { ...(legacy || {}), ...safeData, version: current + 1, updated_at: new Date() },
    };
    if (doc.values !== undefined) update.$unset = { values: '' };

    const where = { _id: doc._id, ...(doc.version !== undefined ? { version: doc.version } : {}) };
    const n = affected(await em.nativeUpdate(Device, where, update));
    if (n === 0) throw conflict();
    await invalidateDeviceListCache(doc.exam_id);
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
    const docs = await em.aggregate(Device, [
      { $match: { _id: { $in: list.map((p) => new ObjectId(String(p.id))) } } },
    ]);
    const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
    const now = new Date();
    const ops = list.map((patch) => {
      const doc = byId.get(String(patch.id));
      if (!doc) throw new AppError('Device not found', 404, ERROR_CODES.NOT_FOUND);
      const current = doc.version ?? 1;
      const legacy = doc.values && typeof doc.values === 'object' ? doc.values : null;
      const { exam_id: _ignoreExamId, ...safeData } = patch.values || {};
      const update = {
        $set: { ...(legacy || {}), ...safeData, version: current + 1, updated_at: now },
      };
      if (doc.values !== undefined) update.$unset = { values: '' };
      return { updateOne: { filter: { _id: doc._id }, update } };
    });
    const res = await getDb().collection('device_param').bulkWrite(ops, { ordered: false });
    const updated = Number(res?.matchedCount ?? res?.modifiedCount ?? 0) || 0;
    const examIds = [...new Set(docs.map((doc) => String(doc.exam_id || '').trim()).filter(Boolean))];
    await Promise.all(examIds.map((examId) => invalidateDeviceListCache(examId)));
    return updated;
  }

  async deleteMany(ids) {
    const em = getEm();
    const list = (ids || []).map((v) => new ObjectId(String(v)));
    const removed = await em.nativeDelete(Device, { _id: { $in: list } });
    await invalidateDeviceListCache();
    return removed;
  }
}

export const deviceRepository = new DeviceRepository();
