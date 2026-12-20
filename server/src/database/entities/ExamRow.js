import { EntitySchema } from '@mikro-orm/mongodb';

export class ExamRow {}

export const ExamRowSchema = new EntitySchema({
  class: ExamRow,
  name: 'ExamRow',
  collection: 'exam_rows',
  properties: {
    _id: { type: 'ObjectId', primary: true },
    id: { type: 'string', serializedPrimaryKey: true },
    exam_id: { type: 'string' },
    /**
     * null / missing / center-list → shared center rows (Center list + Unique-import + Exam Day live).
     * 'exam-day' → legacy Exam Day snapshots (excluded from shared bag).
     * Op/Guard Calling is only in `exam_calling_rows` — never stored via row_view here.
     */
    row_view: { type: 'string', nullable: true },
    values: { type: 'json', default: {} },
    /**
     * Position in the Center list (ascending). Set on import/create from the file order;
     * null / missing for legacy rows → shown after numbered rows, newest first.
     */
    sort_order: { type: 'number', nullable: true },
    sys_created_by: { type: 'string', nullable: true },
    sys_updated_by: { type: 'string', nullable: true },
    sys_created_at: { type: 'Date', onCreate: () => new Date() },
    sys_updated_at: { type: 'Date', onCreate: () => new Date(), onUpdate: () => new Date() },
  },
  indexes: [
    { properties: ['exam_id'] },
    { properties: ['exam_id', 'row_view'] },
    /** Paginated center-list: filter exam + sort newest-first. */
    { properties: ['exam_id', 'sys_created_at'] },
    /** Center-list order (file order after import). */
    { properties: ['exam_id', 'sort_order'] },
    /** Compound index for filtered + sorted paginated list queries (avoids in-memory sort). */
    { properties: ['exam_id', 'row_view', 'sort_order', 'sys_created_at'] },
    /** Recency / incremental sync lookups per view. */
    { properties: ['exam_id', 'row_view', 'sys_updated_at'] },
    /** Point / bulk lookups by serialized row id within an exam. */
    { properties: ['exam_id', 'id'] },
  ],
});
