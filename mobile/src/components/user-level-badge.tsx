import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { userLevelTier } from '@/features/profile/level-tiers';

export function UserLevelBadge({ level, size = 'small' }: { level: number; size?: 'small' | 'medium' }) {
  const safeLevel = Math.max(1, Math.trunc(level || 1));
  const tier = userLevelTier(safeLevel);
  const medium = size === 'medium';

  return (
    <View accessibilityLabel={`${tier.name}, 레벨 ${safeLevel}`} style={[styles.badge, medium && styles.badgeMedium]}>
      <Image contentFit="contain" source={tier.image} style={styles.image} />
      {tier.numeral ? <Text style={[styles.numeral, medium && styles.numeralMedium]}>{tier.numeral}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    height: 30,
    justifyContent: 'center',
    position: 'relative',
    width: 30,
  },
  badgeMedium: { height: 58, width: 58 },
  image: { height: '100%', width: '100%' },
  numeral: {
    color: '#FFFFFF',
    fontFamily: 'FCOAllSans-Bold',
    fontSize: 7,
    left: 0,
    position: 'absolute',
    right: 0,
    textAlign: 'center',
    textShadowColor: '#000000',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 2,
    top: 8,
  },
  numeralMedium: { fontSize: 13, top: 15 },
});
