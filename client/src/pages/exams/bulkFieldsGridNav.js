/** Arrow / Enter navigation inside the bulk fields spreadsheet grid. */
export function handleBulkFieldsGridKeyDown(e, row, isLast, addRow) {
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.tagName === 'INPUT') {
    const tr = e.target.closest('tr');
    const sib = e.key === 'ArrowDown' ? tr?.nextElementSibling : tr?.previousElementSibling;
    const target = sib?.querySelector(`[data-col="${e.target.dataset.col}"]`);
    if (target) {
      e.preventDefault();
      target.focus();
    }
    return;
  }
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type === 'text') {
    e.preventDefault();
    if (isLast) addRow(row.rid);
    else {
      const next = e.target.closest('tr')?.nextElementSibling?.querySelector(`[data-col="${e.target.dataset.col}"]`);
      next?.focus();
    }
  }
}