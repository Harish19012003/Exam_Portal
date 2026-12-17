/**
 * When an exam is created, apply every service+tab field preset so explore tabs
 * open with columns already set (no manual “Load preset” step).
 */
import { DEFAULT_EXAM_VIEW, EXAM_VIEW_KEYS } from '@exam-view/shared';
import * as repo from './exam-table.repository.js';
import * as presetRepo from '../exam-presets/exam-preset.repository.js';

const presetViewKey = (preset) => String(preset?.view || DEFAULT_EXAM_VIEW).trim() || DEFAULT_EXAM_VIEW;

const applyPresetFields = async (tableId, preset, view) => {
  const fields = Array.isArray(preset?.fields) ? preset.fields : [];
  await repo.applyFields(tableId, fields, view);
  if (preset?.features) await repo.saveFeatures(tableId, preset.features, view);
};

/**
 * Create the exam table (if needed) and copy matching presets into empty tabs.
 * Idempotent: never overwrites a tab that already has fields.
 *
 * @returns {{ applied: string[], skipped: string[] }}
 */
export const bootstrapTableFromServicePresets = async (examId, serviceValue, userId) => {
  const id = String(examId || '').trim();
  const service = String(serviceValue || '').trim();
  if (!id || !service) return { applied: [], skipped: [] };
  if (!(await repo.examExists(id))) return { applied: [], skipped: [] };

  await presetRepo.ensurePresetTable();
  const presets = await presetRepo.listPresets();
  const wanted = service.toLowerCase();
  const byView = new Map();
  for (const preset of presets) {
    if (String(preset?.serviceValue || '').trim().toLowerCase() !== wanted) continue;
    if (!Array.isArray(preset.fields) || !preset.fields.length) continue;
    const viewKey = presetViewKey(preset);
    if (!EXAM_VIEW_KEYS.includes(viewKey)) continue;
    if (!byView.has(viewKey)) byView.set(viewKey, preset);
  }
  if (!byView.size) return { applied: [], skipped: [] };

  let table = await repo.findTableByExamId(id);
  if (!table) {
    await repo.createTable(id, userId);
    table = await repo.findTableByExamId(id);
  }
  if (!table?.id) return { applied: [], skipped: [] };

  const applied = [];
  const skipped = [];
  for (const viewKey of EXAM_VIEW_KEYS) {
    const preset = byView.get(viewKey);
    if (!preset) continue;
    const current = await repo.listFields(table.id, viewKey);
    if (current.length) {
      skipped.push(viewKey);
      continue;
    }
    await applyPresetFields(table.id, preset, viewKey);
    applied.push(viewKey);
  }
  return { applied, skipped };
};
