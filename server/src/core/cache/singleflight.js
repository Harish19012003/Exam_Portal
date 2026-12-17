/** In-process coalescing: one loader per key; waiters share the same promise. */

const inflight = new Map();

export const singleflight = async (key, loader) => {
  const k = String(key);
  const existing = inflight.get(k);
  if (existing) return existing;

  const promise = (async () => loader())().finally(() => {
    if (inflight.get(k) === promise) inflight.delete(k);
  });
  inflight.set(k, promise);
  return promise;
};
