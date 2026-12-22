import { updateExamRow, updateExamRowsBulkIndividual } from './examTableApi';

/**
 * Coalesces row PATCHes started in the same tick (range paste, fill-down, cut, undo/redo)
 * into one `bulk-patch` request per exam + view. A lone edit still uses the single-row
 * PATCH so other users get the in-place `row:updated` socket event.
 *
 * `update()` resolves with the saved row for single edits and `null` for batched ones
 * (callers fall back to their optimistic values). A failed batch rejects every row in it.
 */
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
      items.forEach((item) => item.reject(err));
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
