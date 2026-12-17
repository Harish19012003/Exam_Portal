import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';

/**
 * Stable DynamicTable layout id shared by every exam of the same service + tab.
 * Column widths / visibility / density for Bio-Metric Center list (etc.) stay in sync
 * across exams. Extra exam-only columns are ignored when missing and kept when present.
 *
 * Falls back to null when service is empty — caller should use a per-exam id.
 */
export function examServiceLayoutTableId(serviceValue, view = DEFAULT_EXAM_VIEW) {
  const service = String(serviceValue ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const viewKey = String(view || DEFAULT_EXAM_VIEW).trim() || DEFAULT_EXAM_VIEW;
  if (!service) return null;
  return `exam_svc_${service}_${viewKey}_v1`;
}

/** Per-exam layout id (legacy / no-service fallback). */
export function examTableLayoutTableId(tableId, view = DEFAULT_EXAM_VIEW) {
  if (!tableId) return null;
  const viewKey = String(view || DEFAULT_EXAM_VIEW).trim() || DEFAULT_EXAM_VIEW;
  return `exam_table_${tableId}_${viewKey}_v1`;
}

/** Prefer shared service layout; otherwise per-exam. */
export function resolveExamLayoutTableId({ serviceValue, tableId, view = DEFAULT_EXAM_VIEW }) {
  return examServiceLayoutTableId(serviceValue, view) || examTableLayoutTableId(tableId, view);
}
