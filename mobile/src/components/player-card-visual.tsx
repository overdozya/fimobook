import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { resolveApiResourceUrl } from '@/services/api';
import type { CardVisualTheme, PlayerAssets } from '@/features/players/types';

interface VisualPlayer {
  playerKor: string;
  ovr: number;
  position: string;
  nation?: string | null;
  team?: string | null;
  league?: string | null;
  pimage?: string | null;
  bimage?: string | null;
  assets?: PlayerAssets;
  cardTheme?: CardVisualTheme;
  playStyleSlotMaxLevels?: number[] | number;
  staticPlayStyles?: string[];
  staticPlayStyles_org?: string[];
  staticPlayStylesOrg?: string[];
}

interface PlayerCardVisualProps {
  configuredPlayStyles?: string[];
  evolutionLevel?: number;
  player: VisualPlayer;
  size: number;
}

const fallbackTheme: CardVisualTheme = {
  name: '#FFFFFF',
  ovr: '#FFFFFF',
  position: '#FFFFFF',
};

const EVOLUTION_ASSET_ROOT = '/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/ui/element/playercard/CraftingIcon';
const PLAY_STYLE_ASSET_ROOT = '/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/playstyle/playstyle_64';
const EMPTY_PLAY_STYLE_URL = '/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/playstyle_empty.png';

// The official card data identifiers and CDN filenames differ for these two
// play styles. Keep the exception beside the shared card renderer so every
// card surface (search, favorites, squad and comparison) resolves them alike.
const PLAY_STYLE_ICON_NAMES: Record<string, string> = {
  PLAYSTYLE_AERIAL_DEFENSE: 'PLAYSTYLE_AERIAL_MASTER',
  PLAYSTYLE_FINESSE_SHOT: 'PLAYSTYLE_POWER_FINESSE',
};

export function playStyleIconName(id: string) {
  const suffix = /_[12]$/.test(id) ? id.slice(-2) : '';
  const baseId = suffix ? id.slice(0, -2) : id;
  return `${PLAY_STYLE_ICON_NAMES[baseId] ?? baseId}${suffix}`;
}

function playStyleSlotCount(value: number[] | number | undefined) {
  if (Array.isArray(value)) return value.filter((level) => Number(level) > 0).length;
  return Math.max(0, Math.min(12, Number(value) || 0));
}

export function PlayerCardVisual({ configuredPlayStyles, evolutionLevel = 0, player, size }: PlayerCardVisualProps) {
  const theme = player.cardTheme ?? fallbackTheme;
  const iconSize = size / 12;
  const slotCount = playStyleSlotCount(player.playStyleSlotMaxLevels);
  const innate = Array.isArray(player.staticPlayStyles_org)
    ? player.staticPlayStyles_org
    : Array.isArray(player.staticPlayStylesOrg) ? player.staticPlayStylesOrg : [];
  const current = configuredPlayStyles ?? (Array.isArray(player.staticPlayStyles) ? player.staticPlayStyles : []);
  const visiblePlayStyles = [...innate, ...current.filter((id) => !innate.includes(id))].slice(0, slotCount);
  const evolutionBadgeUri = evolutionLevel > 0
    ? resolveApiResourceUrl(`${EVOLUTION_ASSET_ROOT}/CRAFTING_ICON_LV_${evolutionLevel}__KR.png`)
    : undefined;

  return (
    <View style={{ height: size, position: 'relative', width: size }}>
      {player.bimage && (
        <Image
          cachePolicy="memory-disk"
          contentFit="contain"
          source={{ uri: resolveApiResourceUrl(player.bimage) }}
          style={StyleSheet.absoluteFill}
          transition={150}
        />
      )}
      {player.pimage && (
        <Image
          accessibilityLabel={`${player.playerKor} 선수 이미지`}
          cachePolicy="memory-disk"
          contentFit="contain"
          source={{ uri: resolveApiResourceUrl(player.pimage) }}
          style={{ height: size * 0.93, left: size * 0.035, position: 'absolute', top: size * 0.035, width: size * 0.93 }}
          transition={150}
        />
      )}

      {slotCount > 0 && (
        <View pointerEvents="none" style={[styles.playStyleSlots, { gap: size * 0.01, left: size * 0.04, top: size * 0.06 }]}>
          {Array.from({ length: slotCount }, (_, index) => {
            const playStyleId = visiblePlayStyles[index];
            const uri = playStyleId
              ? resolveApiResourceUrl(`${PLAY_STYLE_ASSET_ROOT}/${playStyleIconName(playStyleId)}.png`)
              : resolveApiResourceUrl(EMPTY_PLAY_STYLE_URL);
            return <Image contentFit="contain" key={`${playStyleId ?? 'empty'}-${index}`} source={{ uri }} style={{ height: size * 0.15, width: size * 0.15 }} />;
          })}
        </View>
      )}

      {evolutionBadgeUri && (
        <Image
          accessibilityLabel={`${evolutionLevel}진화`}
          contentFit="contain"
          pointerEvents="none"
          source={{ uri: evolutionBadgeUri }}
          style={{ height: size * 0.18, left: size * 0.205, position: 'absolute', top: size * 0.365, width: size * 0.18, zIndex: 9 }}
        />
      )}

      <Text
        style={[styles.overlayText, styles.ovr, {
          color: theme.ovr,
          fontSize: size * 0.125,
          left: size * 0.22,
          top: size * 0.1,
        }]}>
        {player.ovr}
      </Text>
      <Text
        style={[styles.overlayText, styles.position, {
          color: theme.position,
          fontSize: size * 0.084,
          left: size * 0.23,
          top: size * 0.24,
        }]}>
        {player.position}
      </Text>
      <Text
        numberOfLines={1}
        style={[styles.overlayText, styles.name, {
          bottom: size * 0.255,
          color: theme.name,
          fontSize: size * 0.0875,
          left: size * 0.225,
          width: size * 0.55,
        }]}>
        {player.playerKor}
      </Text>

      <View style={[styles.icons, { bottom: size * 0.161, gap: size * 0.05 }]}>
        {player.assets?.flag && (
          <Image
            accessibilityLabel={player.nation ?? '국가'}
            cachePolicy="memory-disk"
            contentFit="contain"
            source={{ uri: resolveApiResourceUrl(player.assets.flag) }}
            style={{ height: iconSize, width: iconSize }}
          />
        )}
        {player.assets?.league && (
          <Image
            accessibilityLabel={player.league ?? '리그'}
            cachePolicy="memory-disk"
            contentFit="contain"
            source={{ uri: resolveApiResourceUrl(player.assets.league) }}
            style={{ height: iconSize, width: iconSize }}
          />
        )}
        {player.assets?.team && (
          <Image
            accessibilityLabel={player.team ?? '팀'}
            cachePolicy="memory-disk"
            contentFit="contain"
            source={{ uri: resolveApiResourceUrl(player.assets.team) }}
            style={{ height: iconSize, width: iconSize }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  icons: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', left: 0, position: 'absolute', right: 0 },
  name: { fontFamily: 'FCOAllSans-Regular', textAlign: 'center' },
  overlayText: { lineHeight: undefined, position: 'absolute' },
  ovr: { fontFamily: 'FCOAllSans-Bold' },
  position: { fontFamily: 'FCOAllSans-Regular' },
  playStyleSlots: { flexDirection: 'column', position: 'absolute', zIndex: 8 },
});
