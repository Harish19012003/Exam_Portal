/**
 * Generic same-tick row-patch batcher for server-backed tables with a `/bulk-patch` endpoint.
 * - 1 row in a tick → `updateSingle(item)`
 * - 2+ rows in a tick (range paste, fill-down, cut, undo/redo) → 1 `updateBulk(patches)` call
 *
 * Same row edited twice in one tick is merged (later values win).
 * On failure, every promise in the batch rejects.
 */
export const createRowPatchBatcher = ({ updateSingle, updateBulk }) => {
  let queue = [];
  let scheduled = false;

  const flush = async () => {
    const items = queue;
    queue = [];
    scheduled = false;
    if (!items.length) return;

    if (items.length === 1) {
      const [item] = items;
      try {
        item.resolve(await updateSingle(item));
      } catch (err) {
        item.reject(err);
      }
      return;
    }

    const merged = new Map();
    items.forEach((item) => {
      const id = String(item.rowId);
      const prev = merged.get(id);
      merged.set(id, {
        id,
        values: { ...(prev?.values || {}), ...(item.values || {}) },
        version: item.version ?? prev?.version,
      });
    });

    try {
      const result = await updateBulk([...merged.values()]);
      items.forEach((item) => item.resolve(result));
    } catch (err) {
      items.forEach((item) => item.reject(err));
    }
  };

  const update = (rowId, values, extra = {}) =>
    new Promise((resolve, reject) => {
      queue.push({ rowId, values, ...extra, resolve, reject });
      if (!scheduled) {
        scheduled = true;
        setTimeout(() => {
          void flush();
        }, 0);
      }
    });

  return { update };
};
