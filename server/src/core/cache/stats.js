/** In-process counters for System Health / logs (reset on process restart). */

const counters = {
  hit: 0,
  miss: 0,
  soft_refresh: 0,
  bypass: 0,
  set_error: 0,
  lock_wait: 0,
};

export const bumpStat = (key) => {
  if (Object.prototype.hasOwnProperty.call(counters, key)) counters[key] += 1;
};

export const getCacheStats = () => ({ ...counters });

export const resetCacheStats = () => {
  Object.keys(counters).forEach((k) => {
    counters[k] = 0;
  });
};
