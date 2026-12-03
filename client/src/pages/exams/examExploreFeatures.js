import { DEFAULT_EXAM_TABLE_FEATURES } from './examTableConfig';

/** Auto-filled, audit and computed fields are never copied when duplicating a row. */
export const SKIP_DUPLICATE_KEYS = new Set([
  'created_by', 'createdby', 'created_by_user', 'modify_by', 'modified_by',
  'updated_by', 'modifyby', 'modifiedby', 'created_at', 'updated_at',
]);

export const tableFeaturesFor = (saved) => ({
  ...DEFAULT_EXAM_TABLE_FEATURES,
  ...(saved || {}),
  enableAddColumn: false,
  enableSubRows: false,
  rowActions: (() => {
    const rowActions = {
      ...DEFAULT_EXAM_TABLE_FEATURES.rowActions,
      ...(saved?.rowActions || {}),
      showExplore: false,
    };
    // After forcing explore off, Edit+Delete-only lists must stay compact — don’t
    // keep a saved “default/comfortable” width that looks like left padding.
    if (!rowActions.showDuplicate) {
      rowActions.widthPreset = 'compact';
      rowActions.width = 72;
    }
    return rowActions;
  })(),
});
