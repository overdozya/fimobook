const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createSquadSyncManager } = load('src/features/squad/squad-sync.ts');

const squad = (name = '스쿼드 1', revision = 0, visibility = 'PUBLIC') => ({
  entries: [], formationId: '433', slotNumber: 1, name, revision, visibility,
});

function harness(cache, initialServer = [], overrides = {}) {
  let stored = cache;
  let server = structuredClone(initialServer);
  let state;
  const writes = [];
  const manager = createSquadSyncManager({
    initial: () => [squad()],
    normalize: (value) => value ?? [squad()],
    pristine: (value) => value.name === '스쿼드 1' && value.entries.length === 0,
    load: async () => structuredClone(stored),
    persist: async (value) => { stored = structuredClone(value); },
    loadServer: async () => structuredClone(server),
    saveServer: async (value, expectedRevision) => {
      writes.push({ value: structuredClone(value), expectedRevision });
      if (expectedRevision !== (server[0]?.revision ?? 0)) throw Object.assign(new Error('conflict'), { status: 409 });
      const saved = { ...structuredClone(value), revision: expectedRevision + 1 };
      server = [saved];
      return saved;
    },
    changed: (value) => { state = value; },
    ...overrides,
  });
  return { manager, writes, state: () => state, stored: () => stored, server: () => server,
    setServer: (value) => { server = structuredClone(value); },
    async connect() { manager.connect('test-token'); await manager.retry(); },
  };
}

test('a previously confirmed cache follows newer server content and private visibility without uploading', async (t) => {
  const old = squad('old', 1);
  const h = harness({ squads: [old], confirmed: [old] }, [squad('new on another device', 2, 'PRIVATE')]);
  t.after(() => h.manager.dispose());
  await h.connect();
  assert.equal(h.manager.current()[0].name, 'new on another device');
  assert.equal(h.manager.current()[0].visibility, 'PRIVATE');
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.state().conflicts, []);
});

test('legacy cache cannot overwrite server: draft is preserved until explicit resolution, keeping server privacy', async (t) => {
  const h = harness({ squads: [squad('offline legacy draft')] }, [squad('server', 4, 'PRIVATE')]);
  t.after(() => h.manager.dispose());
  await h.connect();
  assert.equal(h.manager.current()[0].name, 'offline legacy draft');
  assert.equal(h.manager.current()[0].visibility, 'PRIVATE');
  assert.deepEqual(h.state().conflicts, [1]);
  assert.equal(h.writes.length, 0);
  await h.manager.retry(1);
  assert.equal(h.server()[0].name, 'offline legacy draft');
  assert.equal(h.server()[0].visibility, 'PRIVATE');
  assert.equal(h.writes[0].expectedRevision, 4);
  assert.deepEqual(h.state().conflicts, []);
});

test('an offline edit against an unchanged baseline saves once and persists the acknowledged baseline', async (t) => {
  const base = squad('base', 3);
  const h = harness({ squads: [squad('offline edit', 3)], confirmed: [base] }, [base]);
  t.after(() => h.manager.dispose());
  await h.connect();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].expectedRevision, 3);
  assert.equal(h.stored().confirmed[0].name, 'offline edit');
  assert.equal(h.stored().confirmed[0].revision, 4);
});

test('different local and remote edits produce a conflict and preserve the local draft', async (t) => {
  const h = harness({ squads: [squad('local', 1)], confirmed: [squad('base', 1)] }, [squad('remote', 2)]);
  t.after(() => h.manager.dispose());
  await h.connect();
  assert.equal(h.manager.current()[0].name, 'local');
  assert.equal(h.stored().squads[0].name, 'local');
  assert.deepEqual(h.state().conflicts, [1]);
  assert.equal(h.writes.length, 0);
});

test('a server revision change between read and save is not retried as an unconditional overwrite', async (t) => {
  const h = harness({ squads: [squad('local', 1)], confirmed: [squad('base', 1)] }, [squad('base', 1)], {
    saveServer: async () => { h.setServer([squad('concurrent private edit', 2, 'PRIVATE')]); throw Object.assign(new Error('conflict'), { status: 409 }); },
  });
  t.after(() => h.manager.dispose());
  await h.connect();
  assert.equal(h.manager.current()[0].name, 'local');
  assert.equal(h.manager.current()[0].visibility, 'PRIVATE');
  assert.deepEqual(h.state().conflicts, [1]);
  assert.equal(h.server()[0].name, 'concurrent private edit');
});

test('failed privacy save rejects without showing PRIVATE or losing the existing public setting', async (t) => {
  const base = squad('saved', 1);
  const h = harness({ squads: [base], confirmed: [base] }, [base], {
    saveServer: async () => { throw new Error('offline'); },
  });
  t.after(() => h.manager.dispose());
  await h.connect();
  await assert.rejects(h.manager.setVisibility(1, 'PRIVATE'), /offline/);
  assert.equal(h.manager.current()[0].visibility, 'PUBLIC');
  assert.equal(h.server()[0].visibility, 'PUBLIC');
  assert.ok(h.state().error);
});

test('privacy change uses latest server content and keeps a conflicting local draft unsaved', async (t) => {
  const h = harness({ squads: [squad('local draft', 1)], confirmed: [squad('base', 1)] }, [squad('remote edit', 2)]);
  t.after(() => h.manager.dispose());
  await h.connect();
  await h.manager.setVisibility(1, 'PRIVATE');
  assert.equal(h.server()[0].name, 'remote edit');
  assert.equal(h.server()[0].visibility, 'PRIVATE');
  assert.equal(h.manager.current()[0].name, 'local draft');
  assert.equal(h.manager.current()[0].visibility, 'PRIVATE');
  await h.manager.retry();
  assert.equal(h.server()[0].name, 'remote edit');
  assert.deepEqual(h.state().conflicts, [1]);
});

test('an edit made during upload survives the acknowledgement and is saved using the new revision', async (t) => {
  const base = squad('base', 1);
  let finish;
  let saves = 0;
  const h = harness({ squads: [base], confirmed: [base] }, [base], {
    saveServer: async (value, revision) => {
      saves++;
      if (saves === 1) await new Promise((resolve) => { finish = resolve; });
      const saved = { ...value, revision: revision + 1 };
      h.setServer([saved]);
      return saved;
    },
  });
  t.after(() => h.manager.dispose());
  await h.connect();
  h.manager.edit((current) => current.map((value) => ({ ...value, name: 'first edit' })));
  const saving = h.manager.retry();
  while (!finish) await new Promise((resolve) => setImmediate(resolve));
  h.manager.edit((current) => current.map((value) => ({ ...value, name: 'second edit' })));
  finish();
  await saving;
  assert.equal(h.manager.current()[0].name, 'second edit');
  await h.manager.retry();
  assert.equal(h.server()[0].name, 'second edit');
  assert.equal(h.server()[0].revision, 3);
});

test('an account disposed during server hydration cannot upload its cached draft afterwards', async () => {
  let finish;
  let saves = 0;
  const h = harness({ squads: [squad('draft')], confirmed: [] }, [], {
    loadServer: () => new Promise((resolve) => { finish = resolve; }),
    saveServer: async () => { saves++; return squad('should not save'); },
  });
  h.manager.connect('test-token');
  while (!finish) await new Promise((resolve) => setImmediate(resolve));
  h.manager.dispose();
  finish([]);
  await h.manager.retry();
  assert.equal(saves, 0);
});

test('an older backend without revision support cannot receive an unguarded squad overwrite', async (t) => {
  const base = squad('base', 1);
  const h = harness({ squads: [squad('offline draft', 1)], confirmed: [base] }, [{ ...base, revision: undefined }]);
  t.after(() => h.manager.dispose());
  h.manager.connect('test-token');
  await assert.rejects(h.manager.retry(), /서버 업데이트/);
  assert.equal(h.writes.length, 0);
  assert.equal(h.manager.current()[0].name, 'offline draft');
  assert.match(h.state().error, /서버 업데이트/);
});
