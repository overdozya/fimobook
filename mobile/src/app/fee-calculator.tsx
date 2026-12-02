import { Stack } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MpIcon, MpPrice } from '@/components/mp-price';
import { colors, spacing } from '@/constants/theme';

const BASE_FEE_RATE = 30;
const REFUND_RATE_STORAGE_KEY = 'fimobook.fee-calculator.refund-rate.v1';

function digits(value: string) {
  return value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
}

function formattedInput(value: string) {
  const amount = Number(digits(value));
  return amount ? amount.toLocaleString('ko-KR') : '';
}

export default function FeeCalculatorScreen() {
  const [salePrice, setSalePrice] = useState('');
  const [refundRate, setRefundRate] = useState('15');
  const [rateSaved, setRateSaved] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(REFUND_RATE_STORAGE_KEY).then((savedRate) => {
      const normalized = Math.min(100, Math.max(0, Number(digits(savedRate ?? '')) || 0));
      if (savedRate !== null) setRefundRate(String(normalized));
    }).catch(() => undefined);
  }, []);

  const changeRefundRate = (value: string) => {
    setRefundRate(String(Math.min(100, Number(digits(value)) || 0)));
    setRateSaved(false);
  };

  const saveRefundRate = async () => {
    try {
      await AsyncStorage.setItem(REFUND_RATE_STORAGE_KEY, String(result.rate));
      setRateSaved(true);
    } catch {
      setRateSaved(false);
    }
  };
  const price = Number(digits(salePrice)) || 0;
  const rate = Math.min(100, Math.max(0, Number(digits(refundRate)) || 0));
  const fee = Math.floor(price * BASE_FEE_RATE / 100);
  const refund = Math.floor(fee * rate / 100);
  const result = { fee, net: price - fee + refund, price, rate, refund };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '수수료 계산기' }} />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={[styles.inputSection, styles.inputSectionTop]}>
            <Text style={styles.label}>판매 가격</Text>
            <View style={styles.inputRow}>
              <TextInput
                inputMode="numeric"
                onChangeText={(value) => setSalePrice(digits(value))}
                placeholder="판매 가격 입력"
                placeholderTextColor={colors.textMuted}
                style={styles.priceInput}
                value={formattedInput(salePrice)}
              />
              <View style={styles.currencyIcon}><MpIcon size={18} /></View>
            </View>
          </View>

          <View style={styles.inputSection}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, styles.labelInline]}>멤버십 환급률</Text>
              <Pressable onPress={() => void saveRefundRate()} style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}>
                <Text style={styles.saveButtonText}>{rateSaved ? '저장됨' : '저장'}</Text>
              </Pressable>
            </View>
            <View style={styles.refundRow}>
              <TextInput
                inputMode="numeric"
                maxLength={3}
                onChangeText={changeRefundRate}
                selectTextOnFocus
                style={styles.refundInput}
                value={refundRate}
              />
              <Text style={styles.inputUnit}>%</Text>
              {[15, 25, 30, 40].map((rate) => (
                <Pressable key={rate} onPress={() => changeRefundRate(String(rate))} style={[styles.rateButton, result.rate === rate && styles.rateButtonActive]}>
                  <Text style={[styles.rateButtonText, result.rate === rate && styles.rateButtonTextActive]}>{rate}%</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.resultCard}>
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>판매 금액</Text>
              <MpPrice price={result.price} />
            </View>
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>기본 수수료 30%</Text>
              <Text style={styles.feeValue}>− {result.fee.toLocaleString('ko-KR')}</Text>
            </View>
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>멤버십 환급 {result.rate}%</Text>
              <Text style={styles.refundValue}>+ {result.refund.toLocaleString('ko-KR')}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.netRow}>
              <Text style={styles.netLabel}>최종 수령액</Text>
              <MpPrice iconSize={19} price={result.net} textStyle={styles.netValue} />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  flex: { flex: 1 },
  content: { gap: 12, padding: spacing.md },
  inputSection: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, padding: 13 },
  inputSectionTop: { borderRadius: 14 },
  labelRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9 },
  label: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15, marginBottom: 9 },
  labelInline: { marginBottom: 0 },
  saveButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 5, borderWidth: 1, justifyContent: 'center', minHeight: 28, minWidth: 48, paddingHorizontal: 9 },
  saveButtonText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 11 },
  pressed: { opacity: 0.58 },
  currencyIcon: { alignItems: 'center', flexShrink: 0, justifyContent: 'center', marginLeft: 8, width: 20 },
  inputRow: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', minHeight: 48, paddingHorizontal: 12 },
  priceInput: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 18, minWidth: 0, paddingVertical: 8, textAlign: 'right' },
  inputUnit: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginLeft: 7 },
  refundRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  refundInput: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17, minHeight: 42, paddingHorizontal: 10, textAlign: 'right', width: 62 },
  rateButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 5, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 42 },
  rateButtonActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  rateButtonText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  rateButtonTextActive: { color: colors.accent },
  resultCard: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, marginTop: 4, padding: 14 },
  resultRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 38 },
  resultLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  feeValue: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  refundValue: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  divider: { backgroundColor: colors.border, height: 1, marginVertical: 8 },
  netRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  netLabel: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  netValue: { color: colors.warning, fontSize: 20 },
});
