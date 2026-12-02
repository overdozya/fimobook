import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { getCoupons } from '@/features/profile/api';
import type { Coupon } from '@/features/profile/types';

export default function CouponsScreen() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getCoupons(50, controller.signal)
      .then(setCoupons)
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setError(requestError instanceof Error ? requestError.message : '쿠폰을 불러오지 못했습니다.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '쿠폰 알림' }} />
      <View style={styles.header}>
        <Image contentFit="contain" source={require('../../assets/ui/tools/coupon.svg')} style={styles.icon} tintColor={colors.accent} />
        <View style={styles.headerCopy}>
          <Text style={styles.title}>사용 가능한 쿠폰</Text>
          <Text style={styles.caption}>관리자가 확인한 쿠폰만 표시됩니다.</Text>
        </View>
      </View>
      {loading ? <View style={styles.center}><ActivityIndicator color={colors.accent} /></View> : error ? (
        <View style={styles.center}><Text style={styles.state}>{error}</Text></View>
      ) : coupons.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>현재 등록된 쿠폰이 없습니다</Text>
          <Text style={styles.state}>새 쿠폰이 등록되면 이 목록에 바로 표시됩니다.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {coupons.map((coupon) => (
            <Fragment key={coupon.id}>
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text numberOfLines={1} style={styles.cardTitle}>{coupon.title}</Text>
                {expiryLabel(coupon.expiresAt) ? <Text style={styles.expiry}>{expiryLabel(coupon.expiresAt)}</Text> : null}
              </View>
              {coupon.description && <Text style={styles.description}>{coupon.description}</Text>}
              <View style={styles.codeRow}>
                <Text style={styles.code}>{coupon.code}</Text>
                <Pressable
                  accessibilityLabel={`${coupon.title} 쿠폰 코드 복사`}
                  onPress={() => {
                    void Clipboard.setStringAsync(coupon.code).then(() => {
                      setCopiedId(coupon.id);
                      setTimeout(() => setCopiedId((current) => current === coupon.id ? null : current), 1400);
                    });
                  }}
                  style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
                >
                  <Text style={styles.copyButtonText}>{copiedId === coupon.id ? '복사됨' : '복사하기'}</Text>
                </Pressable>
              </View>
            </View>
            </Fragment>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function expiryLabel(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}까지`;
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: 'center', backgroundColor: colors.chrome, borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', paddingHorizontal: spacing.md, paddingVertical: 14 },
  icon: { height: 34, width: 34 },
  headerCopy: { marginLeft: 11 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 18 },
  caption: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginTop: 3 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.lg },
  list: { gap: 10, padding: spacing.md },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, padding: 13 },
  pressed: { opacity: 0.62 },
  cardTop: { alignItems: 'center', flexDirection: 'row' },
  cardTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  expiry: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10 },
  description: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: 7 },
  codeRow: { alignItems: 'center', backgroundColor: colors.accentSoft, borderColor: colors.accent, borderWidth: 1, flexDirection: 'row', marginTop: 11, paddingHorizontal: 11, paddingVertical: 10 },
  code: { color: colors.accent, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 16, letterSpacing: 0.5 },
  copyButton: { alignItems: 'center', backgroundColor: colors.accent, justifyContent: 'center', minHeight: 32, paddingHorizontal: 11 },
  copyButtonText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  emptyTitle: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  state: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: 5, textAlign: 'center' },
});
