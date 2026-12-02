import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { createCoupon, deleteCoupon, getCoupons, getMyProfile } from '@/features/profile/api';
import type { Coupon } from '@/features/profile/types';

export default function CouponAdminScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!token) {
      router.replace('/auth');
      return;
    }
    const profile = await getMyProfile(token, signal);
    if (!profile.admin) {
      Alert.alert('접근 불가', '관리자만 쿠폰을 등록할 수 있습니다.', [{ text: '확인', onPress: () => router.back() }]);
      return;
    }
    setCoupons(await getCoupons(50, signal));
  }, [router, token]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    load(controller.signal).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'AbortError') return;
      Alert.alert('불러오기 실패', error instanceof Error ? error.message : '쿠폰을 불러오지 못했습니다.');
    });
    return () => controller.abort();
  }, [load]));

  const submit = async () => {
    if (!token || submitting) return;
    if (!title.trim() || !code.trim()) {
      Alert.alert('입력 확인', '쿠폰 제목과 코드를 입력하세요.');
      return;
    }
    let expiresAt: string | undefined;
    if (expiresOn.trim()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn.trim())) {
        Alert.alert('입력 확인', '만료일은 YYYY-MM-DD 형식으로 입력하세요.');
        return;
      }
      expiresAt = `${expiresOn.trim()}T23:59:59`;
    }
    setSubmitting(true);
    try {
      await createCoupon({
        code: code.trim(),
        description: description.trim() || undefined,
        expiresAt,
        title: title.trim(),
      }, token);
      setTitle('');
      setCode('');
      setDescription('');
      setExpiresOn('');
      await load();
      Alert.alert('등록 완료', '쿠폰 알림에 바로 반영되었습니다.');
    } catch (error) {
      Alert.alert('등록 실패', error instanceof Error ? error.message : '쿠폰을 등록하지 못했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const remove = (coupon: Coupon) => {
    if (!token) return;
    Alert.alert('쿠폰 내리기', `${coupon.title} 쿠폰을 목록에서 내릴까요?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '내리기', style: 'destructive', onPress: () => void (async () => {
          try {
            await deleteCoupon(coupon.id, token);
            setCoupons((current) => current.filter((item) => item.id !== coupon.id));
          } catch (error) {
            Alert.alert('처리 실패', error instanceof Error ? error.message : '쿠폰을 내리지 못했습니다.');
          }
        })(),
      },
    ]);
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '쿠폰 관리' }} />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.form}>
            <Text style={styles.sectionTitle}>새 쿠폰 등록</Text>
            <Field label="제목" onChangeText={setTitle} placeholder="예: 8월 스페셜 쿠폰" value={title} />
            <Field autoCapitalize="characters" label="쿠폰 코드" onChangeText={setCode} placeholder="쿠폰 코드" value={code} />
            <Field label="설명" onChangeText={setDescription} placeholder="선택 입력" value={description} />
            <Field label="만료일" onChangeText={setExpiresOn} placeholder="YYYY-MM-DD · 선택 입력" value={expiresOn} />
            <Pressable disabled={submitting} onPress={() => void submit()} style={({ pressed }) => [styles.submit, (pressed || submitting) && styles.pressed]}>
              <Text style={styles.submitText}>{submitting ? '등록 중' : '쿠폰 등록'}</Text>
            </Pressable>
          </View>

          <View>
            <Text style={styles.sectionTitle}>노출 중인 쿠폰</Text>
            <View style={styles.list}>
              {coupons.map((coupon) => (
                <View key={coupon.id} style={styles.row}>
                  <View style={styles.rowCopy}>
                    <Text numberOfLines={1} style={styles.rowTitle}>{coupon.title}</Text>
                    <Text numberOfLines={1} style={styles.rowCode}>{coupon.code}</Text>
                  </View>
                  <Pressable hitSlop={8} onPress={() => remove(coupon)} style={styles.remove}><Text style={styles.removeText}>내리기</Text></Pressable>
                </View>
              ))}
              {coupons.length === 0 && <Text style={styles.empty}>노출 중인 쿠폰이 없습니다.</Text>}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ autoCapitalize = 'sentences', label, onChangeText, placeholder, value }: {
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  label: string;
  onChangeText(value: string): void;
  placeholder: string;
  value: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        autoCapitalize={autoCapitalize}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        value={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  flex: { flex: 1 },
  content: { gap: 24, padding: spacing.md, paddingBottom: 36 },
  form: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, padding: 14 },
  sectionTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17, marginBottom: 11 },
  field: { marginBottom: 10 },
  label: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginBottom: 5 },
  input: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, height: 44, paddingHorizontal: 11 },
  submit: { alignItems: 'center', backgroundColor: colors.accent, height: 44, justifyContent: 'center', marginTop: 4 },
  submitText: { color: colors.background, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  pressed: { opacity: 0.62 },
  list: { borderColor: colors.border, borderWidth: 1 },
  row: { alignItems: 'center', backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 60, paddingHorizontal: 12 },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  rowCode: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginTop: 3 },
  remove: { borderColor: colors.danger, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 6 },
  removeText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 10 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, padding: 15, textAlign: 'center' },
});
