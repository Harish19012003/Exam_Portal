import { ObjectId } from '@mikro-orm/mongodb';
import { BaseRepository } from '../../../database/base.repository.js';
import { Notification } from '../../../database/entities/index.js';

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;

const mapRow = (repo, row) => ({
  ...repo.toPlain(row),
  id: String(row.id ?? row._id),
  created_at: row.created_at,
});

const encodeCursor = (row) => {
  const created = row.created_at instanceof Date
    ? row.created_at.toISOString()
    : new Date(row.created_at).toISOString();
  return `${created}|${String(row.id ?? row._id)}`;
};

const decodeCursor = (cursor) => {
  const raw = String(cursor || '').trim();
  if (!raw) return null;
  const sep = raw.lastIndexOf('|');
  if (sep <= 0) return null;
  const createdAt = new Date(raw.slice(0, sep));
  const id = raw.slice(sep + 1);
  if (Number.isNaN(createdAt.getTime()) || !OBJECT_ID.test(id)) return null;
  return { createdAt, id };
};

export class NotificationRepository extends BaseRepository {
  constructor() {
    super(Notification, { idField: 'id' });
  }

  async findByUserId(userId, { unreadOnly = false, type = '', limit = 20, cursor = '' } = {}) {
    const pageSize = Math.min(50, Math.max(1, Number(limit) || 20));
    const where = { user_id: String(userId) };
    if (unreadOnly) where.is_read = false;
    if (type) where.type = String(type);

    const decoded = decodeCursor(cursor);
    if (decoded) {
      where.$or = [
        { created_at: { $lt: decoded.createdAt } },
        { created_at: decoded.createdAt, _id: { $lt: new ObjectId(decoded.id) } },
      ];
    }

    const rows = await this.repo().find(where, {
      orderBy: { created_at: 'DESC', _id: 'DESC' },
      limit: pageSize + 1,
    });

    const hasMore = rows.length > pageSize;
    const page = hasMore ? rows.slice(0, pageSize) : rows;
    const items = page.map((r) => mapRow(this, r));
    return {
      items,
      hasMore,
      nextCursor: hasMore && page.length ? encodeCursor(page[page.length - 1]) : null,
    };
  }

  async countUnread(userId) {
    return this.repo().count({ user_id: String(userId), is_read: false });
  }

  async countByUserId(userId) {
    return this.repo().count({ user_id: String(userId) });
  }

  async markAsRead(notificationId, userId) {
    const em = this.em();
    const row = await em.findOne(Notification, {
      id: String(notificationId),
      user_id: String(userId),
    });
    if (!row) return false;
    em.assign(row, { is_read: true });
    await em.flush();
    return true;
  }

  async markAllAsRead(userId) {
    const em = this.em();
    return em.nativeUpdate(
      Notification,
      { user_id: String(userId), is_read: false },
      { is_read: true },
    );
  }
}

export const notificationRepository = new NotificationRepository();
