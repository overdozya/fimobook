import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { resolveApiResourceUrl } from '@/services/api';

const EVOLUTION_ASSET_ROOT = '/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/ui/element/playercard/CraftingIcon';

export function EvolutionBadge({ level, size = 38 }: { level: number; size?: number }) {
  const safeLevel = Math.min(15, Math.max(0, Math.round(level)));
  const uri = resolveApiResourceUrl(`${EVOLUTION_ASSET_ROOT}/CRAFTING_ICON_LV_${safeLevel}__KR.png`);
  if (!uri) return null;
  return (
    <View pointerEvents="none" style={[styles.badge, { height: size, width: size }]}>
      <Image contentFit="contain" source={{ uri }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center' },
});
