const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createConsentCoordinator } = load('src/features/ads/consent-coordinator.ts');

const allowed = { canRequestAds: true, privacyOptionsRequired: true };
const denied = { canRequestAds: false, privacyOptionsRequired: true };
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
function harness(overrides = {}) {
  const states = [];
  const calls = { gather: 0, current: 0, form: 0, initialize: 0 };
  const operations = {
    gather: async () => allowed,
    current: async () => allowed,
    showPrivacyOptions: async () => denied,
    initialize: async () => {},
    ...overrides,
  };
  const coordinator = createConsentCoordinator({
    gather: () => { calls.gather++; return operations.gather(); },
    current: () => { calls.current++; return operations.current(); },
    showPrivacyOptions: () => { calls.form++; return operations.showPrivacyOptions(); },
    initialize: () => { calls.initialize++; return operations.initialize(); },
    changed: (state) => states.push(state),
  });
  return { coordinator, states, calls, latest: () => states.at(-1) };
}

test('opening privacy options suppresses a delayed startup initialization even before the form finishes', async () => {
  const initialization = deferred();
  const form = deferred();
  const h = harness({ initialize: () => initialization.promise, showPrivacyOptions: () => form.promise });
  const startup = h.coordinator.start();
  await settle();
  assert.equal(h.calls.initialize, 1);
  const privacy = h.coordinator.showPrivacyOptions();
  initialization.resolve();
  await startup;
  assert.equal(h.latest().ready, false);
  assert.equal(h.states.some((state) => state.ready), false);
  form.resolve(denied);
  await privacy;
  assert.equal(h.latest().ready, false);
});

test('revoked consent cannot be undone when an older SDK initialization completes later', async () => {
  const initialization = deferred();
  const h = harness({ initialize: () => initialization.promise });
  const startup = h.coordinator.start();
  await settle();
  await h.coordinator.showPrivacyOptions();
  assert.equal(h.latest().ready, false);
  initialization.resolve();
  await startup;
  assert.deepEqual(h.latest(), { ready: false, privacyOptionsRequired: true });
  assert.equal(h.states.some((state) => state.ready), false);
});

test('StrictMode setup-cleanup-setup shares the pending consent form and initializes only the active generation', async () => {
  const consent = deferred();
  const h = harness({ gather: () => consent.promise });
  const first = h.coordinator.start();
  h.coordinator.stop();
  const replay = h.coordinator.start();
  await settle();
  assert.equal(h.calls.gather, 1);
  consent.resolve(allowed);
  await Promise.all([first, replay]);
  assert.equal(h.calls.initialize, 1);
  assert.equal(h.states.filter((state) => state.ready).length, 1);
  assert.equal(h.latest().ready, true);
});

test('unmount during initialization prevents late React state updates', async () => {
  const initialization = deferred();
  const h = harness({ initialize: () => initialization.promise });
  const startup = h.coordinator.start();
  await settle();
  h.coordinator.stop();
  const before = h.states.length;
  initialization.resolve();
  await startup;
  assert.equal(h.states.length, before);
  assert.equal(h.latest().ready, false);
});

test('repeated privacy entry shares one form and reuses initialized SDK when consent is granted', async () => {
  const form = deferred();
  const h = harness({ showPrivacyOptions: () => form.promise });
  await h.coordinator.start();
  assert.equal(h.latest().ready, true);
  const first = h.coordinator.showPrivacyOptions();
  const second = h.coordinator.showPrivacyOptions();
  assert.equal(first, second);
  assert.equal(h.latest().ready, false);
  form.resolve(allowed);
  await Promise.all([first, second]);
  assert.equal(h.calls.form, 1);
  assert.equal(h.calls.initialize, 1);
  assert.equal(h.latest().ready, true);
});

test('privacy form failure surfaces the error and uses the latest consent instead of old startup permission', async () => {
  const initialization = deferred();
  const h = harness({
    initialize: () => initialization.promise,
    showPrivacyOptions: async () => { throw new Error('form unavailable'); },
    current: async () => denied,
  });
  const startup = h.coordinator.start();
  await settle();
  await assert.rejects(h.coordinator.showPrivacyOptions(), /form unavailable/);
  initialization.resolve();
  await startup;
  assert.equal(h.calls.current, 1);
  assert.equal(h.latest().ready, false);
});

test('effect replay while privacy options are open waits for the form and reads its final consent', async () => {
  const form = deferred();
  const h = harness({ showPrivacyOptions: () => form.promise, current: async () => denied });
  await h.coordinator.start();
  const privacy = h.coordinator.showPrivacyOptions();
  h.coordinator.stop();
  const replay = h.coordinator.start();
  await settle();
  assert.equal(h.calls.gather, 1);
  assert.equal(h.calls.current, 0);
  assert.equal(h.latest().ready, false);
  form.resolve(denied);
  await Promise.all([privacy, replay]);
  assert.equal(h.calls.current, 1);
  assert.equal(h.latest().ready, false);
  assert.equal(h.calls.initialize, 1);
});
