/** Pure helpers for the documentation page (no React). */

/** Does a flow match the search text (title, summary, steps, notes, chip labels)? */
export const flowMatches = (flow, query) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    flow.title,
    flow.summary,
    ...(flow.steps || []),
    ...(flow.notes || []),
    ...(flow.chips || []).map((c) => c.label),
  ]
    .join(' ')
    .toLowerCase();
  return q.split(/\s+/).every((word) => haystack.includes(word));
};

/** Smoothly scroll to a flow card and flash it briefly. */
export const scrollToFlow = (id) => {
  const el = document.getElementById(`docs-${id}`);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  el.classList.add('is-flash');
  window.setTimeout(() => el.classList.remove('is-flash'), 1400);
};
