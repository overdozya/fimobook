import { Image } from 'expo-image';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';

import { colors } from '@/constants/theme';
import { formatPrice } from '@/features/players/format';
import { resolveApiResourceUrl } from '@/services/api';

const MP_ICON = resolveApiResourceUrl('/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/ui/element/playercard/MP/FCM26_MP_s.png');

export function MpIcon({ size = 16 }: { size?: number }) {
  return MP_ICON ? <Image contentFit="contain" source={{ uri: MP_ICON }} style={{ height: size, width: size }} /> : null;
}

export function MpPrice({
  compact = false,
  iconSize = 15,
  price,
  style,
  textStyle,
}: {
  compact?: boolean;
  iconSize?: number;
  price: number | null | undefined;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  if (!price) return <Text numberOfLines={1} style={[styles.fallback, textStyle]}>가격 정보 없음</Text>;
  return (
    <View style={[styles.row, style]}>
      <MpIcon size={iconSize} />
      <Text numberOfLines={1} style={[styles.text, textStyle]}>
        {compact ? compactPrice(price) : formatPrice(price).replace(/\s*MP$/, '')}
      </Text>
    </View>
  );
}

function compactPrice(price: number) {
  const value = price / 100_000_000;
  const fractionDigits = value >= 100 ? 0 : value >= 1 ? 1 : 2;
  return `${Number.isInteger(value) ? value : value.toFixed(fractionDigits)}억`;
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 4, minWidth: 0 },
  text: { color: colors.warning, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  fallback: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
});
