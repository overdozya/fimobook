const TEST_PUBLISHER = 'ca-app-pub-3940256099942544';
const TEST_ANDROID_APP_ID = `${TEST_PUBLISHER}~3347511713`;
const TEST_IOS_APP_ID = `${TEST_PUBLISHER}~1458002511`;

function validateReleaseEnvironment(env) {
  const failures = [];
  const value = (name) => env[name]?.trim() || '';
  if (value('EXPO_PUBLIC_ADS_ENABLED') !== 'true') failures.push('광고 포함 출시: EXPO_PUBLIC_ADS_ENABLED=true 필요');
  if (value('EXPO_PUBLIC_ADS_TEST_MODE') !== 'false') failures.push('출시 광고: EXPO_PUBLIC_ADS_TEST_MODE=false 필요');
  if (value('EXPO_PUBLIC_LEGACY_LOGIN_ENABLED') !== 'false') failures.push('출시에서 레거시 로그인을 비활성화해야 합니다.');
  try {
    const url = new URL(value('EXPO_PUBLIC_API_URL'));
    if (url.protocol !== 'https:' || /localhost|127\.0\.0\.1/.test(url.hostname)) throw new Error();
  } catch { failures.push('EXPO_PUBLIC_API_URL에 운영 HTTPS 주소가 필요합니다.'); }
  if (!/^\S+\.apps\.googleusercontent\.com$/.test(value('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'))) failures.push('Google Web OAuth 클라이언트 ID가 필요합니다.');
  const ids = [
    ['EXPO_PUBLIC_ADMOB_ANDROID_APP_ID', /^ca-app-pub-\d{16}~\d{10}$/],
    ['EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID', /^ca-app-pub-\d{16}\/\d{10}$/],
    ['EXPO_PUBLIC_ADMOB_ANDROID_RECTANGLE_ID', /^ca-app-pub-\d{16}\/\d{10}$/],
  ];
  if (value('EXPO_PUBLIC_INTERSTITIAL_ADS_ENABLED') === 'true') {
    ids.push(['EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID', /^ca-app-pub-\d{16}\/\d{10}$/]);
  }
  const publishers = new Set();
  for (const [name, pattern] of ids) {
    const id = value(name);
    if (!pattern.test(id) || id.startsWith(TEST_PUBLISHER)) failures.push(`${name}에 실제 AdMob ID가 필요합니다. 테스트 ID는 출시할 수 없습니다.`);
    else publishers.add(id.split(/[~/]/)[0]);
  }
  if (publishers.size > 1) failures.push('AdMob 앱과 광고 단위의 게시자 ID가 다릅니다.');
  return failures;
}
module.exports = { validateReleaseEnvironment, TEST_ANDROID_APP_ID, TEST_IOS_APP_ID };

if (require.main === module) {
  const buildHook = process.argv.includes('--build-hook');
  if (buildHook && process.env.EAS_BUILD_PROFILE !== 'production') process.exit(0);
  if (process.argv.includes('--preview-ota')) {
    if (process.env.EXPO_PUBLIC_ADS_ENABLED !== 'true' || process.env.EXPO_PUBLIC_ADS_TEST_MODE !== 'true') {
      console.error('preview OTA는 EAS preview 환경에 ADS_ENABLED=true, ADS_TEST_MODE=true가 필요합니다.');
      process.exit(1);
    }
    process.exit(0);
  }
  const profile = process.argv.includes('--ota') ? {} : require('../eas.json').build.production.env;
  // EAS build profile variables override remote environment variables.
  const failures = validateReleaseEnvironment({ ...process.env, ...profile });
  if (failures.length) {
    console.error(`출시 설정 검증 실패:\n${failures.map((message) => `- ${message}`).join('\n')}`);
    process.exit(1);
  }
  console.log('Android 출시 환경 검증 통과 (운영 API, Google OAuth, 실제 광고 ID)');
}
