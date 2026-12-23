import { updateExamRow, updateExamRowsBulkIndividual } from './examTableApi';

/**
 * Coalesces row PATCHes started in the same tick (range paste, fill-down, cut, undo/redo)
 * into one `bulk-patch` request per exam + view. A lone edit still uses the single-row
 * PATCH so other users get the in-place `row:updated` socket event.
 *
 * `update()` resolves with the saved row for single edits and `null` for batched ones
 * (callers fall back to their optimistic values). When the batch fails validation (e.g. a
 * Calling phone already on another center), rows are retried one at a time so only the
 * offending rows reject; any other batch failure rejects every row in it.
 */
const isValidationError = (err) => Number(err?.response?.status) === 400;

export const createExamRowPatchBatcher = () => {
  const queues = new Map();

  const flush = async (key) => {
    const queue = queues.get(key);
    queues.delete(key);
    if (!queue?.items.length) return;
    const { examId, view, items } = queue;

    if (items.length === 1) {
      const [item] = items;
      try {
        item.resolve(await updateExamRow(examId, item.rowId, item.values, view));
      } catch (err) {
        item.reject(err);
      }
      return;
    }

    // Same row edited twice in one tick: later values win, both callers share the result.
    const merged = new Map();
    items.forEach((item) => {
      const id = String(item.rowId);
      merged.set(id, { ...(merged.get(id) || {}), ...item.values });
    });
    try {
      await updateExamRowsBulkIndividual(
        examId,
        [...merged].map(([id, values]) => ({ id, values })),
        view,
      );
      items.forEach((item) => item.resolve(null));
    } catch (err) {
      if (!isValidationError(err)) {
        items.forEach((item) => item.reject(err));
        return;
      }
      // Sequential so within-paste duplicates resolve in order: the first row wins, later ones reject.
      for (const [id, values] of merged) {
        const owners = items.filter((item) => String(item.rowId) === id);
        try {
          const saved = await updateExamRow(examId, id, values, view);
          owners.forEach((item) => item.resolve(saved));
        } catch (rowErr) {
          owners.forEach((item) => item.reject(rowErr));
        }
      }
    }
  };

  const update = (examId, rowId, values, view) =>
    new Promise((resolve, reject) => {
      const key = `${examId}::${view}`;
      let queue = queues.get(key);
      if (!queue) {
        queue = { examId, view, items: [] };
        queues.set(key, queue);
        setTimeout(() => {
          void flush(key);
        }, 0);
      }
      queue.items.push({ rowId, values, resolve, reject });
    });

  return { update };
};
