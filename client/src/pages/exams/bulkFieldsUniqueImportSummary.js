import { uniqueRowKeysLabel } from './examUniqueRows';

export function buildUniqueImportSummary(rows, activeUniqueKeys, activeUniqueAggregates) {
  if (!activeUniqueKeys.length && !activeUniqueAggregates.length) return '';
  const keyPart = activeUniqueKeys.length
    ? `Unique key: ${uniqueRowKeysLabel(
        rows.map((r) => ({ key: r.key, label: r.label })),
        activeUniqueKeys,
      ) || activeUniqueKeys.join(' · ')}`
    : '';
  const resultPart = activeUniqueAggregates
    .map((rule) => {
      const target =
        rows.find((r) => r.key === rule.targetKey)?.label || rule.targetKey;
      const whereField =
        rule.whereKey &&
        (rows.find((r) => r.key === rule.whereKey)?.label || rule.whereKey);
      const whereOpLabel =
        rule.whereOp === 'neq'
          ? '≠'
          : rule.whereOp === 'filled'
            ? 'filled'
            : rule.whereOp === 'empty'
              ? 'empty'
              : '=';
      const wherePart = whereField
        ? rule.whereOp === 'filled' || rule.whereOp === 'empty'
          ? ` where ${whereField} ${whereOpLabel}`
          : ` where ${whereField} ${whereOpLabel} ${rule.whereValue || ''}`
        : '';
      if (rule.op === 'count') return `Count${wherePart} → ${target}`;
      const source =
        rows.find((r) => r.key === rule.sourceKey)?.label || rule.sourceKey || 'source';
      return `Sum(${source})${wherePart} → ${target}`;
    })
    .join(' · ');
  return [keyPart, resultPart].filter(Boolean).join(' · ');
}