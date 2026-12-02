const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createSessionManager } = load('src/features/auth/session-manager.ts');
const api = load('src/services/api.ts', { 'expo-constants': { expoConfig: null }, 'react-native': { Platform: { OS: 'web' } } });
const originalFetch = global.fetch;
test.afterEach(() => { global.fetch = originalFetch; });
const user = { userId: 42, email: null, displayName: '테스트', nicknameChangeRequired: false };
const auth = { ...user, token: 'access-1', refreshToken: 'refresh-1' };

async function authFixture(t, refresh) {
  const manager = createSessionManager({ load: async () => null, save: async () => {}, remove: async () => {},
    changed: () => {}, currentUser: (token) => api.requestJson('/me', { token }), refresh });
  await manager.accept(auth);
  const unregister = api.registerAuthenticatedSession(manager); t.after(unregister);
  return manager;
}

test('concurrent HTTP 401 responses share one refresh and retry with the rotated token', async (t) => {
  let refreshes = 0;
  const manager = await authFixture(t, async () => { refreshes++; await new Promise((resolve) => setImmediate(resolve)); return { ...auth, token: 'access-2', refreshToken: 'refresh-2' }; });
  let requests = 0;
  global.fetch = async (_, options) => { requests++; return options.headers.Authorization === 'Bearer access-1' ? new Response('{}', { status: 401 }) : Response.json({ ok: true }); };
  assert.deepEqual(await Promise.all([api.requestJson('/one', { token: auth.token }), api.requestJson('/two', { token: auth.token })]), [{ ok: true }, { ok: true }]);
  assert.equal(refreshes, 1); assert.equal(requests, 4); assert.equal(manager.current().token, 'access-2');
});

test('second 401 after refresh clears invalid credentials including boot restoration', async (t) => {
  let refreshes = 0;
  const manager = await authFixture(t, async () => { refreshes++; return { ...auth, token: 'access-2' }; });
  global.fetch = async () => new Response('{}', { status: 401 });
  await manager.restore();
  assert.equal(refreshes, 1);
  assert.equal(manager.current(), null);
});

test('server errors preserve login and never trigger refresh', async (t) => {
  let refreshes = 0;
  const manager = await authFixture(t, async () => { refreshes++; return auth; });
  global.fetch = async () => new Response('upstream stack trace with secrets', { status: 503 });
  await assert.rejects(api.requestJson('/failure', { token: auth.token }), (error) => error.status === 503 && !error.message.includes('secrets'));
  assert.equal(refreshes, 0); assert.equal(manager.current().token, auth.token);
});

test('rate limit exposes countdown from JSON or Retry-After without exposing internal errors', async () => {
  global.fetch = async () => Response.json({ code: 'COMMUNITY_RATE_LIMITED', message: '60초 후 다시 시도해주세요.', retryAfterSeconds: 60 }, { status: 429 });
  await assert.rejects(api.requestJson('/limited'), (error) => error.retryAfterSeconds === 60 && error.code === 'COMMUNITY_RATE_LIMITED');
  global.fetch = async () => new Response('SQL secret', { status: 429, headers: { 'Retry-After': '12' } });
  await assert.rejects(api.requestJson('/limited'), (error) => error.retryAfterSeconds === 12 && !error.message.includes('SQL'));
});

test('timeout continues through body download after headers arrive', async () => {
  global.fetch = async (_, options) => ({ ok: true, status: 200,
    text: () => new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })) });
  await assert.rejects(api.requestJson('/slow-body', { timeoutMs: 15 }), (error) => error.code === 'REQUEST_TIMEOUT');
});

test('caller cancellation stays distinguishable from a timeout or network error', async () => {
  const controller = new AbortController();
  global.fetch = async (_, options) => new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
  const request = api.requestJson('/cancelled', { signal: controller.signal });
  controller.abort();
  await assert.rejects(request, (error) => error.name === 'AbortError');
});

test('invalid success JSON is a readable error and 204 deletion needs no JSON', async () => {
  global.fetch = async () => new Response('broken-json');
  await assert.rejects(api.requestJson('/invalid'), (error) => error.code === 'INVALID_RESPONSE');
  global.fetch = async () => new Response(null, { status: 204 });
  assert.equal(await api.requestJson('/deleted', { method: 'DELETE' }), undefined);
});

test('late 401 cannot clear a new login even when the server reissues the same JWT string', async (t) => {
  let refreshes = 0, respond;
  const manager = await authFixture(t, async () => { refreshes++; return auth; });
  global.fetch = () => new Promise((resolve) => { respond = resolve; });
  const oldRequest = api.requestJson('/previous-login', { token: auth.token });
  await manager.accept({ ...auth, refreshToken: 'new-refresh' });
  respond(new Response('{}', { status: 401 }));
  await assert.rejects(oldRequest, (error) => error.status === 401);
  assert.equal(refreshes, 0);
  assert.equal(manager.current().refreshToken, 'new-refresh');
});
