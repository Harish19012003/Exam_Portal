/** Tiny TTL map used as L1 (and as sole store when CACHE_DRIVER=memory). */

export const createMemoryStore = () => {
  const map = new Map();

  const get = (key) => {
    const hit = map.get(key);
    if (!hit) return null;
    if (hit.expiresAt && hit.expiresAt <= Date.now()) {
      map.delete(key);
      return null;
    }
    return hit.value;
  };

  const set = (key, value, ttlMs) => {
    const ttl = Math.max(0, Number(ttlMs) || 0);
    map.set(key, {
      value,
      expiresAt: ttl > 0 ? Date.now() + ttl : 0,
    });
  };

  const del = (key) => {
    map.delete(key);
  };

  const clearPrefix = (prefix) => {
    const p = String(prefix || '');
    if (!p) {
      map.clear();
      return;
    }
    for (const key of map.keys()) {
      if (String(key).startsWith(p)) map.delete(key);
    }
  };

  const size = () => map.size;

  return { get, set, del, clearPrefix, size };
};
