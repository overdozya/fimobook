const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createInterstitialGate } = load('src/features/ads/interstitial-gate.ts');
const { validateReleaseEnvironment } = require('../scripts/release-config.cjs');

test('concurrent screens cannot reserve two full-screen ads during storage read', async () => {
  let finish;
  const reading = new Promise((resolve) => { finish = resolve; });
  const gate = createInterstitialGate({ getItem: () => reading, setItem: async () => {} }, () => 1_000_000);
  const first = gate.claim();
  assert.equal(await gate.claim(), null);
  finish(null);
  const release = await first;
  assert.equal(typeof release, 'function');
  release(); release();
  assert.equal(await gate.claim(), null);
});

test('persisted cooldown survives screen changes and storage failure cannot block flow', async () => {
  const gate = createInterstitialGate({ getItem: async () => '999999', setItem: async () => {} }, () => 1_000_000);
  assert.equal(await gate.claim(), null);
  const unavailable = createInterstitialGate({ getItem: () => { throw new Error('storage unavailable'); }, setItem: async () => { throw new Error('storage unavailable'); } }, () => 1_000_000);
  const release = await unavailable.claim();
  assert.equal(typeof release, 'function'); release();
});

test('production configuration rejects test or missing advertising IDs', () => {
  const env = { EXPO_PUBLIC_API_URL: 'https://fimobook.example.com', EXPO_PUBLIC_ADS_ENABLED: 'true',
    EXPO_PUBLIC_ADS_TEST_MODE: 'false', EXPO_PUBLIC_LEGACY_LOGIN_ENABLED: 'false',
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test.apps.googleusercontent.com',
    EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: 'ca-app-pub-1234567890123456~1234567890',
    EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID: 'ca-app-pub-1234567890123456/1234567890',
    EXPO_PUBLIC_ADMOB_ANDROID_RECTANGLE_ID: 'ca-app-pub-1234567890123456/1234567891',
    EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID: 'ca-app-pub-1234567890123456/0987654321' };
  assert.deepEqual(validateReleaseEnvironment(env), []);
  assert.ok(validateReleaseEnvironment({ ...env, EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: 'ca-app-pub-3940256099942544~3347511713' }).length);
  assert.ok(validateReleaseEnvironment({ ...env, EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID: '' }).length);
  assert.ok(validateReleaseEnvironment({ ...env, EXPO_PUBLIC_ADMOB_ANDROID_RECTANGLE_ID: '' }).length);
  assert.ok(validateReleaseEnvironment({ ...env, EXPO_PUBLIC_ADS_TEST_MODE: 'true' }).length);
  assert.ok(validateReleaseEnvironment({ ...env, EXPO_PUBLIC_LEGACY_LOGIN_ENABLED: 'true' }).length);
});
