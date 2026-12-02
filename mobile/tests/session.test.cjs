const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createSessionManager } = load('src/features/auth/session-manager.ts');
const user = { userId: 42, email: null, displayName: '테스트', nicknameChangeRequired: false };
const login = { ...user, token: 'access-1', refreshToken: 'refresh-1' };
const stored = { token: login.token, refreshToken: login.refreshToken, user };
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
function fixture(overrides = {}) {
  let saved = stored, current;
  const manager = createSessionManager({
    load: async () => saved, save: async (value) => { saved = value; }, remove: async () => { saved = null; },
    currentUser: async () => user, refresh: async () => ({ ...login, token: 'access-2', refreshToken: 'refresh-2' }),
    changed: (value) => { current = value; }, ...overrides,
  });
  return { manager, saved: () => saved, current: () => current };
}

test('offline restore preserves saved identity and credentials', async () => {
  const f = fixture({ currentUser: async () => { throw Object.assign(new Error('offline'), { status: 0 }); } });
  await f.manager.restore();
  assert.deepEqual(f.current(), stored);
  assert.deepEqual(f.saved(), stored);
});

test('service failure neither refreshes nor deletes login', async () => {
  let calls = 0;
  const f = fixture({ currentUser: async () => { throw { status: 503 }; }, refresh: async () => { calls++; } });
  await f.manager.restore();
  assert.equal(calls, 0);
  assert.equal(f.current().token, login.token);
});

test('expired access token refreshes once across concurrent requests', async () => {
  let calls = 0; const work = deferred();
  const f = fixture({ refresh: () => { calls++; return work.promise; } });
  await f.manager.restore();
  const requests = [f.manager.refresh(login.token), f.manager.refresh(login.token), f.manager.refresh(login.token)];
  work.resolve({ ...login, token: 'access-2', refreshToken: 'refresh-2' });
  assert.deepEqual(await Promise.all(requests), ['access-2', 'access-2', 'access-2']);
  assert.equal(calls, 1);
  assert.equal(f.saved().refreshToken, 'refresh-2');
  assert.equal(f.manager.resolveToken(login.token), 'access-2');
});

test('logout wins over a delayed refresh and leaves storage empty', async () => {
  const work = deferred(); const f = fixture({ refresh: () => work.promise });
  await f.manager.restore();
  const request = f.manager.refresh(login.token);
  await f.manager.clear();
  work.resolve({ ...login, token: 'late-access' });
  assert.equal(await request, null);
  assert.equal(f.current(), null);
  assert.equal(f.saved(), null);
  assert.equal(f.manager.resolveToken(login.token), null);
});

test('new account wins over old account refresh and late invalidation', async () => {
  const work = deferred(); const f = fixture({ refresh: () => work.promise });
  await f.manager.restore();
  const request = f.manager.refresh(login.token);
  await f.manager.accept({ ...login, userId: 99, token: 'other-access', refreshToken: 'other-refresh' });
  work.resolve({ ...login, token: 'late-access' });
  assert.equal(await request, null);
  await f.manager.invalidate(login.token);
  assert.equal(f.current().user.userId, 99);
  assert.equal(f.saved().token, 'other-access');
  assert.equal(f.manager.resolveToken(login.token), null);
});

test('refresh rejection clears session only for confirmed authentication failure', async () => {
  for (const status of [401, 503, 0]) {
    const f = fixture({ refresh: async () => { throw { status }; } });
    await f.manager.restore();
    await assert.rejects(f.manager.refresh(login.token));
    assert.equal(f.current() === null, status === 401);
    assert.equal(f.saved() === null, status === 401);
  }
});

test('late secure-store write cannot restore session after logout', async () => {
  const writing = deferred(); let saved = null;
  const f = fixture({ save: async (value) => { await writing.promise; saved = value; }, remove: async () => { saved = null; } });
  const accepting = f.manager.accept(login);
  await new Promise((resolve) => setImmediate(resolve));
  const clearing = f.manager.clear();
  writing.resolve();
  await assert.rejects(accepting);
  await clearing;
  assert.equal(saved, null);
  assert.equal(f.current(), null);
});

test('private squad cache is isolated from guests and other accounts', () => {
  const { squadStorageKey } = load('src/features/squad/storage-key.ts');
  assert.notEqual(squadStorageKey(null), squadStorageKey(42));
  assert.notEqual(squadStorageKey(42), squadStorageKey(99));
  assert.equal(squadStorageKey(42), squadStorageKey(42));
});

test('late account deletion result cannot log out a different login generation', async () => {
  const f = fixture(); await f.manager.accept(login);
  const deleting = f.manager.generation();
  await f.manager.accept({ ...login, token: 'other-login', userId: 99 });
  await f.manager.clear(deleting);
  assert.equal(f.current().user.userId, 99);
  assert.equal(f.saved().token, 'other-login');
});
