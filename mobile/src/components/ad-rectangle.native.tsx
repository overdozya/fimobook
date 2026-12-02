import { useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';

import { colors, spacing } from '@/constants/theme';
import { useAdsReady } from '@/features/ads/ads-context';

export function AdRectangle() {
  const ready = useAdsReady();
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  const configured = process.env.EXPO_PUBLIC_ADMOB_ANDROID_RECTANGLE_ID?.trim();
  const unitId = process.env.EXPO_PUBLIC_ADS_TEST_MODE === 'true' ? TestIds.BANNER : configured;

  if (Platform.OS !== 'android' || process.env.EXPO_PUBLIC_ADS_ENABLED !== 'true' || !ready || !unitId || width < 300 || failed) return null;

  return (
    <View style={styles.container}>
      <Text style={styles.label}>광고</Text>
      <BannerAd
        onAdFailedToLoad={() => setFailed(true)}
        requestOptions={{ keywords: ['football', 'sports', 'mobile game'] }}
        size={BannerAdSize.MEDIUM_RECTANGLE}
        unitId={unitId}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colors.chrome,
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -spacing.md,
    marginVertical: 8,
    paddingBottom: 12,
    paddingTop: 10,
  },
  label: { color: colors.textMuted, fontSize: 11, lineHeight: 15, marginBottom: 8 },
});
