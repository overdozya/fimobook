const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createSquadCache } = load('src/features/squad/squad-cache.ts');

test('account deletion waits for an already running native cache write and rejects all delayed writes', async () => {
  const values = new Map();
  const events = [];
  let finishWrite;
  const cache = createSquadCache({
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      await new Promise((resolve) => { finishWrite = resolve; });
      values.set(key, value);
      events.push('write');
    },
    removeItem: async (key) => { values.delete(key); events.push('delete'); },
  });
  const pending = cache.write('user:1', 'private squad');
  while (!finishWrite) await new Promise((resolve) => setImmediate(resolve));
  let deleted = false;
  const deletion = cache.purge('user:1').then(() => { deleted = true; });
  await cache.write('user:1', 'late old-account server response');
  assert.equal(deleted, false);
  finishWrite();
  await Promise.all([pending, deletion]);
  assert.deepEqual(events, ['write', 'delete']);
  assert.equal(values.has('user:1'), false);
  assert.equal(await cache.read('user:1'), null);
  await cache.write('user:1', 'another late write');
  assert.equal(values.has('user:1'), false);
});

test('purging account A cannot purge or block writes for newly signed in account B', async () => {
  const values = new Map();
  const cache = createSquadCache({
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async (key) => { values.delete(key); },
  });
  await cache.write('user:1', 'A');
  await Promise.all([cache.purge('user:1'), cache.write('user:2', 'B')]);
  assert.equal(await cache.read('user:1'), null);
  assert.equal(await cache.read('user:2'), 'B');
});

test('a slow cache read that completes after deletion does not restore deleted private data', async () => {
  let finishRead;
  const cache = createSquadCache({
    getItem: () => new Promise((resolve) => { finishRead = resolve; }),
    setItem: async () => {}, removeItem: async () => {},
  });
  const reading = cache.read('user:1');
  while (!finishRead) await new Promise((resolve) => setImmediate(resolve));
  await cache.purge('user:1');
  finishRead('deleted private squad');
  assert.equal(await reading, null);
});

test('failed cache cleanup rejects visibly and still prevents delayed writes from recreating the account cache', async () => {
  let writes = 0;
  const cache = createSquadCache({
    getItem: async () => 'old data', setItem: async () => { writes++; },
    removeItem: async () => { throw new Error('storage unavailable'); },
  });
  await assert.rejects(cache.purge('user:1'), /storage unavailable/);
  await cache.write('user:1', 'late data');
  assert.equal(writes, 0);
  assert.equal(await cache.read('user:1'), null);
});
