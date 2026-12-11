/**
 * Soft/hard TTL envelope + jitter helpers for stale-while-revalidate.
 */

export const jitteredMs = (baseMs, jitterMs) => {
  const base = Math.max(0, Number(baseMs) || 0);
  const jitter = Math.max(0, Number(jitterMs) || 0);
  if (!jitter) return base;
  const delta = Math.floor(Math.random() * (jitter * 2 + 1)) - jitter;
  return Math.max(1_000, base + delta);
};

export const wrapEnvelope = (data, softTtlMs, hardTtlMs, jitterMs) => {
  const soft = jitteredMs(softTtlMs, jitterMs);
  const hard = Math.max(soft + 1_000, jitteredMs(hardTtlMs, jitterMs));
  const now = Date.now();
  return {
    v: 1,
    data,
    softExpiresAt: now + soft,
    hardExpiresAt: now + hard,
  };
};

export const readEnvelope = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.v !== 1 || !Object.prototype.hasOwnProperty.call(raw, 'data')) return null;
  return raw;
};

export const envelopeState = (envelope, now = Date.now()) => {
  if (!envelope) return 'miss';
  if (now >= (envelope.hardExpiresAt || 0)) return 'miss';
  if (now >= (envelope.softExpiresAt || 0)) return 'stale';
  return 'fresh';
};
