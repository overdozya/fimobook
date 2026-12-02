import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MpPrice } from '@/components/mp-price';
import { colors, spacing } from '@/constants/theme';
import { getPrimeExchangeEntries } from '@/features/tools/api';
import type { PrimeExchangeEntry } from '@/features/tools/types';
import { resolveApiResourceUrl } from '@/services/api';

const GROUPS = ['전체', ...'ABCDEFGHIJKLM'.split('')];

export default function PrimeExchangeScreen() {
  const [entries, setEntries] = useState<PrimeExchangeEntry[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [level, setLevel] = useState<0 | 7 | 10>(0);
  const [group, setGroup] = useState('전체');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getPrimeExchangeEntries(controller.signal)
      .then(setEntries)
      .catch((reason: Error) => {
        if (reason.name !== 'AbortError') setError(reason.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('ko-KR');
    return entries.filter((entry) =>
      (!level || entry.enhancementLevel === level)
      && (group === '전체' || entry.group === group)
      && (!normalized || entry.playerName.toLocaleLowerCase('ko-KR').includes(normalized)));
  }, [entries, group, level, query]);

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '프라임 교환 효율' }} />
      <FlatList
        contentContainerStyle={styles.content}
        data={filtered}
        initialNumToRender={15}
        keyExtractor={(item) => `${item.cid}-${item.enhancementLevel}`}
        ListEmptyComponent={loading
          ? <ActivityIndicator color={colors.accent} style={styles.empty} />
          : <Text style={styles.empty}>{error || '조건에 맞는 선수가 없습니다.'}</Text>}
        ListHeaderComponent={(
          <View style={styles.header}>
            <TextInput
              onChangeText={setQuery}
              placeholder="선수 이름 검색"
              placeholderTextColor={colors.textMuted}
              style={styles.search}
              value={query}
            />
            <View style={styles.levelRow}>
              {([0, 7, 10] as const).map((value) => (
                <Pressable key={value} onPress={() => setLevel(value)} style={[styles.levelButton, level === value && styles.selected]}>
                  <Text style={[styles.filterText, level === value && styles.selectedText]}>{value ? `${value}진` : '전체'}</Text>
                </Pressable>
              ))}
            </View>
            <FlatList
              contentContainerStyle={styles.groupContent}
              data={GROUPS}
              horizontal
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <Pressable onPress={() => setGroup(item)} style={[styles.groupButton, group === item && styles.selected]}>
                  <Text style={[styles.filterText, group === item && styles.selectedText]}>{item}</Text>
                </Pressable>
              )}
              showsHorizontalScrollIndicator={false}
            />
            <View style={styles.countRow}>
              <Text style={styles.count}>{filtered.length}명</Text>
              <Text style={styles.order}>토큰당 가격 낮은 순</Text>
            </View>
          </View>
        )}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(item.cid), evolutionLevel: String(item.enhancementLevel) } })}
            style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
            <Text style={styles.rank}>{index + 1}</Text>
            <View style={styles.artBox}>
              <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(item.backgroundImage) }} style={styles.cardBackground} />
              <Image contentFit="contain" source={{ uri: resolveApiResourceUrl(item.playerImage) }} style={styles.playerImage} />
            </View>
            <View style={styles.playerCopy}>
              <Text numberOfLines={1} style={styles.playerName}>{item.playerName}</Text>
              <Text style={styles.meta}>{item.playerClass} · {item.position} {item.ovr}</Text>
              <Text style={styles.rule}>{item.group}그룹 · {item.enhancementLevel}진 · 토큰 {item.tokenCount}개</Text>
            </View>
            <View style={styles.priceCopy}>
              <Text style={styles.efficiency}>토큰당</Text>
              <MpPrice compact iconSize={12} price={item.pricePerToken} />
              <MpPrice compact iconSize={11} price={item.price} textStyle={styles.totalPrice} />
            </View>
          </Pressable>
        )}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { paddingBottom: spacing.lg },
  header: { backgroundColor: colors.background, gap: 9, padding: spacing.md, paddingBottom: 10 },
  search: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 15, height: 43, paddingHorizontal: 12 },
  levelRow: { flexDirection: 'row', gap: 7 },
  levelButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 3, borderWidth: 1, flex: 1, height: 36, justifyContent: 'center' },
  selected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  selectedText: { color: colors.accent },
  filterText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  groupContent: { gap: 6 },
  groupButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 3, borderWidth: 1, height: 32, justifyContent: 'center', minWidth: 34, paddingHorizontal: 9 },
  countRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  count: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  order: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  result: { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', minHeight: 84, paddingHorizontal: 12, paddingVertical: 7 },
  pressed: { backgroundColor: colors.surfaceRaised },
  rank: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, textAlign: 'center', width: 28 },
  artBox: { height: 68, position: 'relative', width: 58 },
  cardBackground: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  playerImage: { height: '76%', left: '12%', position: 'absolute', top: '9%', width: '76%' },
  playerCopy: { flex: 1, minWidth: 0, paddingHorizontal: 8 },
  playerName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  meta: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  rule: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 4 },
  priceCopy: { alignItems: 'flex-end', minWidth: 74 },
  efficiency: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginBottom: 2 },
  totalPrice: { color: colors.textMuted, fontSize: 10, marginTop: 5 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, padding: 40, textAlign: 'center' },
});
