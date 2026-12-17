import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { wrapEnvelope, readEnvelope, envelopeState, jitteredMs } from './envelope.js';

describe('cache envelope', () => {
  it('marks fresh then stale then miss', () => {
    const now = 1_000_000;
    const env = {
      v: 1,
      data: { ok: true },
      softExpiresAt: now + 1_000,
      hardExpiresAt: now + 5_000,
    };
    assert.equal(envelopeState(env, now), 'fresh');
    assert.equal(envelopeState(env, now + 2_000), 'stale');
    assert.equal(envelopeState(env, now + 6_000), 'miss');
  });

  it('wrapEnvelope sets soft before hard', () => {
    const wrapped = wrapEnvelope({ a: 1 }, 90_000, 600_000, 0);
    assert.equal(wrapped.v, 1);
    assert.deepEqual(wrapped.data, { a: 1 });
    assert.ok(wrapped.softExpiresAt < wrapped.hardExpiresAt);
    assert.equal(readEnvelope(wrapped)?.data.a, 1);
  });

  it('jitteredMs stays within band', () => {
    for (let i = 0; i < 40; i += 1) {
      const v = jitteredMs(90_000, 30_000);
      assert.ok(v >= 60_000 && v <= 120_000, `got ${v}`);
    }
  });
});
