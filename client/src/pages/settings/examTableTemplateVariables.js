import { examViewLabel } from '@exam-view/shared';
import { TAG_NAME_RE } from '../../components/communications/templateVariables';

/**
 * @param {Map<string, { name: string, sample: string, hint: string }>} byKey
 * @param {object[]} fields
 * @param {string} scopeHint
 */
const addFields = (byKey, fields, scopeHint) => {
  for (const field of Array.isArray(fields) ? fields : []) {
    const name = String(field?.key || '')
      .trim()
      .toLowerCase();
    if (!name || !TAG_NAME_RE.test(name) || byKey.has(name)) continue;
    const label = String(field?.label || name).trim() || name;
    byKey.set(name, {
      name,
      // Column header shown above {{key}} in the Variables panel
      sample: label.slice(0, 64),
      hint: scopeHint ? `${label} · ${scopeHint}` : label,
    });
  }
};

/**
 * Turn Field-preset columns into `{{tag}}` suggestions for the email/WhatsApp composer.
 * Dedupes by field key so the Variables panel lists each table column once.
 * `sample` is the table header (label) so the Variables panel can show it next to {{key}}.
 *
 * @param {Array<{ serviceValue?: string, name?: string, view?: string, fields?: object[] }>} presets
 * @param {object[]} [examHeaders] Parent exam form / published exam-table-config fields
 * @returns {Array<{ name: string, sample: string, hint: string }>}
 */
export const templateVariablesFromExamPresets = (presets = [], examHeaders = []) => {
  const byKey = new Map();

  addFields(byKey, examHeaders, 'Exam header');

  for (const preset of Array.isArray(presets) ? presets : []) {
    const service = String(preset?.serviceValue || preset?.name || '').trim() || 'Exam';
    const viewLabel = examViewLabel(preset?.view) || String(preset?.view || 'table');
    addFields(byKey, preset?.fields, `${service} · ${viewLabel}`);
  }

  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
};
