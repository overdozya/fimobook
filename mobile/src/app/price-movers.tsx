import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CompactPlayerCard } from '@/components/compact-player-card';
import { colors } from '@/constants/theme';
import { getPriceFallers, getPriceRisers } from '@/features/players/api';
import type { PlayerPriceRiser } from '@/features/players/types';

type MovementType = 'rise' | 'fall';

export default function PriceMoversScreen() {
  const { type } = useLocalSearchParams<{ type?: string }>();
  const { width } = useWindowDimensions();
  const [activeType, setActiveType] = useState<MovementType>(type === 'fall' ? 'fall' : 'rise');
  const [records, setRecords] = useState<Record<MovementType, PlayerPriceRiser[]>>({ rise: [], fall: [] });
  const [loaded, setLoaded] = useState<Record<MovementType, boolean>>({ rise: false, fall: false });
  const [error, setError] = useState<string | null>(null);
  const cardSize = Math.min(96, Math.max(72, width / 4 - 6));

  useEffect(() => {
    if (loaded[activeType]) return;
    const controller = new AbortController();
    const request = activeType === 'rise' ? getPriceRisers : getPriceFallers;
    request(30, controller.signal)
      .then((result) => {
        setRecords((current) => ({ ...current, [activeType]: result }));
        setLoaded((current) => ({ ...current, [activeType]: true }));
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setError(requestError instanceof Error ? requestError.message : '가격 변동 선수를 불러오지 못했습니다.');
      });
    return () => controller.abort();
  }, [activeType, loaded]);

  const items = records[activeType];
  const loading = !loaded[activeType] && !error;
  const selectType = (nextType: MovementType) => {
    setError(null);
    setActiveType(nextType);
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '가격 변동' }} />
      <View style={styles.tabs}>
        <Pressable onPress={() => selectType('rise')} style={styles.tab}>
          <Text style={[styles.tabText, activeType === 'rise' && styles.tabTextActive]}>급상승 TOP 30</Text>
          {activeType === 'rise' ? <View style={styles.tabIndicator} /> : null}
        </Pressable>
        <Pressable onPress={() => selectType('fall')} style={styles.tab}>
          <Text style={[styles.tabText, activeType === 'fall' && styles.tabTextActive]}>급하락 TOP 30</Text>
          {activeType === 'fall' ? <View style={styles.tabIndicator} /> : null}
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.accent} size="large" /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.stateText}>{error}</Text>
          <Pressable
            onPress={() => {
              setError(null);
              setLoaded((current) => ({ ...current, [activeType]: false }));
            }}
            style={styles.retry}
          >
            <Text style={styles.retryText}>다시 시도</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.list}
          data={items}
          keyExtractor={(item) => String(item.player.cid)}
          numColumns={4}
          renderItem={({ index, item }) => (
            <View style={styles.cell}>
              <Text style={[styles.rank, index < 3 && styles.rankTop]}>{index + 1}</Text>
              <CompactPlayerCard player={item.player} showPrice size={cardSize} />
              <Text style={[styles.change, activeType === 'rise' ? styles.rise : styles.fall]}>
                {activeType === 'rise' ? '+' : ''}{item.changeRate.toFixed(1)}%
              </Text>
            </View>
          )}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  tabs: { backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', height: 48 },
  tab: { alignItems: 'center', flex: 1, justifyContent: 'center', position: 'relative' },
  tabText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  tabTextActive: { color: colors.text },
  tabIndicator: { backgroundColor: colors.accent, bottom: -1, height: 3, left: 0, position: 'absolute', right: 0 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  stateText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  retry: { borderColor: colors.border, borderWidth: 1, marginTop: 12, paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  list: { paddingBottom: 30 },
  row: { justifyContent: 'flex-start' },
  cell: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    borderRightWidth: StyleSheet.hairlineWidth,
    minHeight: 155,
    paddingBottom: 7,
    paddingTop: 4,
    width: '25%',
  },
  rank: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 11, height: 16 },
  rankTop: { color: colors.warning },
  change: { fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginTop: 3 },
  rise: { color: colors.accent },
  fall: { color: colors.danger },
});
