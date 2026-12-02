const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { showsBottomBanner } = load('src/features/ads/banner-placement.ts');
const { validateReleaseEnvironment } = require('../scripts/release-config.cjs');

test('only the detailed player search screen omits the shared footer banner', () => {
  for (const path of ['/search', '/search/']) {
    assert.equal(showsBottomBanner(path), false, path);
  }
});

test('the shared footer covers home, player detail, squad, community and other screens', () => {
  for (const path of ['/', '/player/22901979', '/community', '/community/', '/community/forum/free', '/community/search',
    '/community/123', '/community/write', '/squad', '/public-squad', '/profile/42', '/more', '/evolution',
    '/fee-calculator', '/prime-exchange', '/price-movers', '/coupons', '/auth', '/settings',
    '/legal/privacy', '/blocked-users', '/moderation-admin', '/coupon-admin', '/compare']) {
    assert.equal(showsBottomBanner(path), true, path);
  }
});

test('banner-only release needs no interstitial ID; enabling it validates the ID', () => {
  const env = {
    EXPO_PUBLIC_API_URL: 'https://fimobook.example.com', EXPO_PUBLIC_ADS_ENABLED: 'true',
    EXPO_PUBLIC_ADS_TEST_MODE: 'false', EXPO_PUBLIC_LEGACY_LOGIN_ENABLED: 'false',
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test.apps.googleusercontent.com',
    EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: 'ca-app-pub-1234567890123456~1234567890',
    EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID: 'ca-app-pub-1234567890123456/1234567890',
    EXPO_PUBLIC_ADMOB_ANDROID_RECTANGLE_ID: 'ca-app-pub-1234567890123456/1234567891',
  };
  assert.deepEqual(validateReleaseEnvironment(env), []);
  assert.ok(validateReleaseEnvironment({ ...env, EXPO_PUBLIC_INTERSTITIAL_ADS_ENABLED: 'true' }).length);
});
