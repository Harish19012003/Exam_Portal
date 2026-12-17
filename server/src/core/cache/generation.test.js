import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

describe('cache generation bump', () => {
  let bumpGeneration;
  let getGeneration;
  let getOrSet;
  let cacheKey;

  before(async () => {
    // env is loaded at import — tests assume CACHE_DRIVER=memory (default).
    ({ bumpGeneration, getGeneration, getOrSet, cacheKey } = await import('./index.js'));
  });

  it('increments generation and ignores prior keys conceptually', async () => {
    const examId = `test-exam-${Date.now()}`;
    const g0 = await getGeneration(examId);
    assert.equal(g0, 0);

    const key1 = cacheKey('exam', 'rows', examId, g0, 'center-list');
    await getOrSet(key1, async () => ({ rows: [{ id: 'a' }], total: 1 }));

    const g1 = await bumpGeneration(examId);
    assert.ok(g1 >= 1);

    const g2 = await getGeneration(examId);
    assert.equal(g2, g1);

    const key2 = cacheKey('exam', 'rows', examId, g2, 'center-list');
    const data = await getOrSet(key2, async () => ({ rows: [{ id: 'b' }], total: 1 }));
    assert.equal(data.rows[0].id, 'b');
  });
});
