import { BaseRepository } from '../../../database/base.repository.js';
import { User } from '../../../database/entities/index.js';
import { invalidateAuthUserCache } from '../auth/auth-user.cache.js';
import { invalidateUsersListCache } from './user-list.cache.js';

/** Fields the User Management table / edit / access dialogs actually read. */
const LIST_FIELDS = [
  'email',
  'first_name',
  'last_name',
  'phone_number',
  'user_code',
  'role',
  'status',
  'is_primary',
  'permissions',
  'access_overrides',
  'tag_ids',
  'two_factor_enabled',
  'timezone',
  'avatar_url',
  'last_active_at',
  'created_at',
];

const LIST_CACHE_SKIP_KEYS = new Set(['last_active_at', 'password_hash']);

const shouldInvalidateUsersList = (data = {}) =>
  Object.keys(data).some((key) => !LIST_CACHE_SKIP_KEYS.has(key));

class UserRepository extends BaseRepository {
  constructor() {
    super(User, { idField: '_id' });
  }

  async findByEmail(email) {
    const row = await this.repo().findOne({ email });
    return row ? this.toPlain(row) : null;
  }

  async findAll() {
    const rows = await this.repo().findAll({
      fields: LIST_FIELDS,
      orderBy: [{ is_primary: 'DESC' }, { role: 'ASC' }, { created_at: 'ASC' }],
    });
    return rows.map((r) => ({
      id: String(r._id),
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      phone_number: r.phone_number || null,
      user_code: r.user_code || null,
      role: r.role,
      status: r.status,
      is_primary: Boolean(r.is_primary),
      permissions: r.permissions,
      access_overrides: r.access_overrides || null,
      tag_ids: Array.isArray(r.tag_ids) ? r.tag_ids.map(String) : [],
      two_factor_enabled: Boolean(r.two_factor_enabled),
      timezone: r.timezone || 'UTC',
      avatar_url: r.avatar_url || null,
      last_active_at: r.last_active_at || null,
    }));
  }

  /**
   * People who have at least one of `tagIds` (Mongo array $in).
   * Optional `search` filters name / email / user_code. Supports page+limit for the picker.
   */
  async findAssignableByTagIds(tagIds = [], { search = '', page = 1, limit = 40, all = false } = {}) {
    const wanted = [...new Set((tagIds || []).map(String).filter(Boolean))];
    if (!wanted.length) {
      return { rows: [], total: 0, page: 1, limit: 0, hasMore: false };
    }

    const filter = {
      tag_ids: { $in: wanted },
      // Missing status counts as active; only drop explicitly disabled accounts.
      status: { $nin: ['disabled', 'Disabled'] },
    };
    const q = String(search || '').trim();
    if (q) {
      const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tokens = q.split(/\s+/).map(escapeRe).filter(Boolean);
      // Prefer $regex objects so the same filter works in find() and aggregate $match.
      const fieldMatch = (pattern) => ({
        $or: [
          { first_name: { $regex: pattern, $options: 'i' } },
          { last_name: { $regex: pattern, $options: 'i' } },
          { email: { $regex: pattern, $options: 'i' } },
          { user_code: { $regex: pattern, $options: 'i' } },
        ],
      });
      if (tokens.length <= 1) {
        Object.assign(filter, fieldMatch(tokens[0] || escapeRe(q)));
      } else {
        // "Aadarsh Mishra" → each token must hit name / email / code somewhere.
        filter.$and = tokens.map((tok) => fieldMatch(tok));
      }
    }

    const fields = ['email', 'first_name', 'last_name', 'user_code', 'tag_ids', 'status'];
    const orderBy = { first_name: 'ASC', email: 'ASC' };
    const mapRow = (r) => {
      const plain = this.toPlain(r);
      const { password_hash, ...safe } = plain;
      return { ...safe, id: String(r._id) };
    };

    if (all) {
      const rows = await this.repo().find(filter, {
        fields,
        orderBy,
        limit: 10000,
      });
      const mapped = rows.map(mapRow);
      return { rows: mapped, total: mapped.length, page: 1, limit: mapped.length, hasMore: false };
    }

    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 40));
    const offset = (pageNum - 1) * pageSize;
    // One round-trip: total + page via $facet.
    const [facet] = await this.em().aggregate(User, [
      { $match: filter },
      {
        $facet: {
          meta: [{ $count: 'total' }],
          rows: [
            { $sort: { first_name: 1, email: 1 } },
            { $skip: offset },
            { $limit: pageSize },
            {
              $project: {
                _id: 1,
                email: 1,
                first_name: 1,
                last_name: 1,
                user_code: 1,
                tag_ids: 1,
                status: 1,
              },
            },
          ],
        },
      },
    ]);
    const total = Number(facet?.meta?.[0]?.total) || 0;
    const mapped = (facet?.rows || []).map(mapRow);
    return {
      rows: mapped,
      total,
      page: pageNum,
      limit: pageSize,
      hasMore: offset + mapped.length < total,
    };
  }

  /** Resolve a small set of user ids for assignee chips (no full-table scan). */
  async findAssignableByIds(ids = []) {
    const wanted = [...new Set((ids || []).map(String).filter(Boolean))];
    if (!wanted.length) return [];
    const rows = await this.repo().find(
      { _id: { $in: wanted } },
      { fields: ['email', 'first_name', 'last_name', 'user_code', 'tag_ids', 'status'] },
    );
    return rows.map((r) => {
      const plain = this.toPlain(r);
      const { password_hash, ...safe } = plain;
      return { ...safe, id: String(r._id) };
    });
  }

  async findById(id) {
    const row = await this.repo().findOne({ _id: String(id) });
    return row ? this.toPlain(row) : null;
  }

  /**
   * Slim projection for /auth/refresh — no password_hash, fewer fields over the wire from Mongo.
   */
  async findAuthSnapshot(id) {
    const row = await this.repo().findOne(
      { _id: String(id) },
      {
        fields: [
          'email',
          'first_name',
          'last_name',
          'phone_number',
          'user_code',
          'role',
          'status',
          'is_primary',
          'permissions',
          'access_overrides',
          'tag_ids',
          'two_factor_enabled',
          'timezone',
          'avatar_url',
        ],
      },
    );
    if (!row) return null;
    const plain = this.toPlain(row);
    delete plain.password_hash;
    delete plain.avatar_public_id;
    return plain;
  }

  _normalizeCreatePayload(data) {
    const payload = { ...data };
    if (payload.id && !payload._id) {
      payload._id = payload.id;
      delete payload.id;
    }
    if (typeof payload.permissions === 'string') {
      try {
        payload.permissions = JSON.parse(payload.permissions);
      } catch {
        payload.permissions = [];
      }
    }
    payload.is_primary = Boolean(payload.is_primary);
    payload.two_factor_enabled = Boolean(payload.two_factor_enabled);
    return payload;
  }

  async create(data) {
    const em = this.em();
    const entity = em.create(User, this._normalizeCreatePayload(data));
    await em.persist(entity).flush();
    await invalidateUsersListCache();
    return this.toPlain(entity);
  }

  /** Insert many users with one flush (used by bulk import). */
  async createMany(items = []) {
    if (!Array.isArray(items) || !items.length) return [];
    const em = this.em();
    const entities = items.map((data) => em.create(User, this._normalizeCreatePayload(data)));
    await em.persist(entities).flush();
    await invalidateUsersListCache();
    return entities.map((entity) => this.toPlain(entity));
  }

  /** Emails only — used to skip per-row uniqueness lookups during bulk import. */
  async listEmails() {
    const rows = await this.repo().findAll({ fields: ['email'] });
    return rows.map((r) => String(r.email || '').trim().toLowerCase()).filter(Boolean);
  }

  async update(id, data) {
    const em = this.em();
    const entity = await em.findOne(User, { _id: String(id) });
    if (!entity) return false;
    const payload = { ...data };
    if (typeof payload.permissions === 'string') {
      try {
        payload.permissions = JSON.parse(payload.permissions);
      } catch {
        // keep string only if parse fails — prefer array
      }
    }
    if (payload.two_factor_enabled !== undefined) {
      payload.two_factor_enabled = Boolean(payload.two_factor_enabled);
    }
    if (payload.is_primary !== undefined) {
      payload.is_primary = Boolean(payload.is_primary);
    }
    em.assign(entity, payload);
    await em.flush();
    await invalidateAuthUserCache(id);
    if (shouldInvalidateUsersList(payload)) await invalidateUsersListCache();
    return true;
  }

  async delete(id) {
    const removed = await super.delete(id);
    if (removed) await invalidateUsersListCache();
    return removed;
  }

  toPlain(entity) {
    if (!entity) return null;
    return {
      id: String(entity._id),
      email: entity.email,
      password_hash: entity.password_hash,
      first_name: entity.first_name,
      last_name: entity.last_name,
      phone_number: entity.phone_number || null,
      user_code: entity.user_code || null,
      role: entity.role,
      status: entity.status,
      is_primary: Boolean(entity.is_primary),
      permissions: entity.permissions,
      access_overrides: entity.access_overrides || null,
      tag_ids: Array.isArray(entity.tag_ids) ? entity.tag_ids.map(String) : [],
      two_factor_enabled: Boolean(entity.two_factor_enabled),
      timezone: entity.timezone || 'UTC',
      avatar_url: entity.avatar_url || null,
      avatar_public_id: entity.avatar_public_id || null,
      last_active_at: entity.last_active_at || null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}

export const userRepository = new UserRepository();
