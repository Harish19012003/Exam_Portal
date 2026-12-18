const STORAGE_KEY = 'ev:releaseSeen';

const readMap = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const writeMap = (map) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* quota / private mode — ignore */
  }
};

/** Key per stage+version so a new deploy re-opens What’s new / caution. */
export const releaseSeenKey = (stage, version) =>
  `${String(stage || 'unknown')}:${String(version || '0')}`;

export const hasSeenRelease = (stage, version) => {
  const key = releaseSeenKey(stage, version);
  return Boolean(readMap()[key]);
};

export const markReleaseSeen = (stage, version) => {
  const key = releaseSeenKey(stage, version);
  const next = { ...readMap(), [key]: Date.now() };
  writeMap(next);
};
