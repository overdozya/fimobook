const base = require('./app.base.json');
const { validateReleaseEnvironment, TEST_ANDROID_APP_ID, TEST_IOS_APP_ID } = require('./scripts/release-config.cjs');

if (process.env.EAS_BUILD === 'true' && process.env.EAS_BUILD_PROFILE === 'production') {
  const failures = validateReleaseEnvironment(process.env);
  if (failures.length) throw new Error(failures.join('\n'));
}
const testAds = process.env.EXPO_PUBLIC_ADS_TEST_MODE === 'true';
const productionBuild = ['production', 'internal-test', 'device-test'].includes(process.env.EAS_BUILD_PROFILE);

const googleIosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim();
const admobAndroidAppId = testAds ? TEST_ANDROID_APP_ID : process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID?.trim() || TEST_ANDROID_APP_ID;
const admobIosAppId = testAds ? TEST_IOS_APP_ID : process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID?.trim() || TEST_IOS_APP_ID;
const excludedPlugins = new Set([
  'expo-build-properties',
  'react-native-nitro-google-signin',
]);
const pluginName = (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin);
const plugins = (base.expo.plugins || []).filter((plugin) => !excludedPlugins.has(pluginName(plugin)));

if (googleIosUrlScheme) {
  plugins.push(['react-native-nitro-google-signin', { iosUrlScheme: googleIosUrlScheme }]);
}
plugins.push([
  'expo-build-properties',
  {
    android: {
      compileSdkVersion: 36,
      targetSdkVersion: 36,
      extraProguardRules: '-keep class com.google.android.gms.internal.consent_sdk.** { *; }',
    },
  },
]);
plugins.push([
  'react-native-google-mobile-ads',
  {
    androidAppId: admobAndroidAppId,
    iosAppId: admobIosAppId,
    delayAppMeasurementInit: true,
    optimizeAdLoading: true,
    optimizeInitialization: true,
  },
]);

module.exports = {
  ...base.expo,
  owner: base.expo.owner || 'overdozyas-team',
  runtimeVersion: {
    policy: 'appVersion',
  },
  updates: {
    url: 'https://u.expo.dev/d586dbf6-ee40-4cb2-97f0-de63186060ea',
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  extra: {
    ...base.expo.extra,
    eas: {
      ...base.expo.extra?.eas,
      projectId: 'd586dbf6-ee40-4cb2-97f0-de63186060ea',
    },
  },
  android: {
    ...base.expo.android,
    blockedPermissions: [
      ...(base.expo.android?.blockedPermissions || []),
      ...(productionBuild ? [
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.FOREGROUND_SERVICE',
        'android.permission.USE_BIOMETRIC',
        'android.permission.USE_FINGERPRINT',
      ] : []),
    ],
  },
  ios: {
    ...base.expo.ios,
    bundleIdentifier: base.expo.ios?.bundleIdentifier || 'com.fimobook.app',
  },
  plugins,
};
