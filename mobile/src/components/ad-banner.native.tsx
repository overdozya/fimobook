import { Platform, StyleSheet, View } from 'react-native';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';

import { colors } from '@/constants/theme';
import { useAdsReady } from '@/features/ads/ads-context';

export function AdBanner({ active = true }: { active?: boolean }) {
  const ready = useAdsReady();

  const configured = Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID?.trim()
    : process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID?.trim();
  const unitId = process.env.EXPO_PUBLIC_ADS_TEST_MODE === 'true' ? TestIds.BANNER : configured;
  if (!unitId) return null;
  return (
    <View style={styles.container}>
      <View style={styles.slot}>
        {ready && active ? <BannerAd
          requestOptions={{ keywords: ['football', 'sports', 'mobile game'] }}
          size={BannerAdSize.BANNER}
          unitId={unitId}
        /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', backgroundColor: colors.chrome, borderTopColor: colors.border, borderTopWidth: 1, paddingTop: 8 },
  slot: { height: 50, width: 320 },
});
