import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { ApiError, toUserMessage } from '@/services/api';

import type { CommunityReportReason, ReportResult } from './types';

export const REPORT_REASONS = [
  ['ABUSE', '욕설·비방'],
  ['HATE', '혐오·차별'],
  ['THREAT_PRIVACY', '위협·개인정보 노출'],
  ['SPAM', '도배·광고'],
  ['ILLEGAL', '불법·사기'],
  ['OTHER', '기타'],
] as const satisfies readonly (readonly [CommunityReportReason, string])[];

interface Props {
  onClose(): void;
  onSubmit(reason: CommunityReportReason, details: string): Promise<ReportResult>;
  title: string;
  visible: boolean;
}

export function ReportDialog(props: Props) {
  return props.visible ? <ReportDialogContent {...props} /> : null;
}

function ReportDialogContent({ onClose, onSubmit, title, visible }: Props) {
  const [reason, setReason] = useState<CommunityReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef(0);

  useEffect(() => {
    attempt.current += 1;
    return () => { attempt.current += 1; };
  }, []);

  const close = () => { if (!inFlight.current) onClose(); };
  const submit = async () => {
    if (!reason || inFlight.current) return;
    inFlight.current = true;
    const currentAttempt = attempt.current;
    setSubmitting(true);
    setError(null);
    try {
      const response = await onSubmit(reason, details.trim());
      if (currentAttempt === attempt.current) setResult(response);
    } catch (requestError) {
      if (currentAttempt === attempt.current) {
        setError(toUserMessage(requestError, '신고하지 못했습니다. 입력 내용을 유지했으니 다시 시도해주세요.'));
        if (requestError instanceof ApiError && requestError.status === 404) {
          setError('이미 삭제되었거나 볼 수 없는 대상입니다.');
        }
      }
    } finally {
      if (currentAttempt === attempt.current) {
        inFlight.current = false;
        setSubmitting(false);
      }
    }
  };

  return (
    <Modal animationType="fade" onRequestClose={close} transparent visible={visible}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text accessibilityRole="header" style={styles.title}>{result ? (result.reported ? '신고 접수 완료' : '이미 신고한 대상') : title}</Text>
            {result ? (
              <Text style={styles.body}>{result.reported
                ? '신고가 접수되었습니다. 운영정책에 따라 확인하겠습니다.'
                : '같은 대상에 중복 신고할 수 없습니다. 기존 신고는 유지됩니다.'}</Text>
            ) : (
              <>
                <Text style={styles.body}>신고 사유를 선택한 뒤 제출해주세요.</Text>
                <View accessibilityRole="radiogroup">
                  {REPORT_REASONS.map(([value, label]) => (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: reason === value, disabled: submitting }}
                      disabled={submitting}
                      key={value}
                      onPress={() => { setReason(value); setError(null); }}
                      style={[styles.reason, reason === value && styles.selectedReason]}>
                      <View style={[styles.radio, reason === value && styles.selectedRadio]}>
                        {reason === value && <View style={styles.radioDot} />}
                      </View>
                      <Text style={styles.reasonText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.label}>추가 설명 (선택)</Text>
                <TextInput
                  accessibilityLabel="신고 추가 설명"
                  editable={!submitting}
                  maxLength={500}
                  multiline
                  onChangeText={setDetails}
                  placeholder="상황을 간단히 설명해주세요."
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  textAlignVertical="top"
                  value={details}
                />
                <Text style={styles.count}>{details.length}/500</Text>
                {error && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.error}>{error}</Text>}
              </>
            )}
          </ScrollView>
          <View style={styles.actions}>
            {result ? (
              <Pressable accessibilityRole="button" onPress={close} style={styles.submit}><Text style={styles.submitText}>확인</Text></Pressable>
            ) : (
              <>
                <Pressable accessibilityRole="button" disabled={submitting} onPress={close} style={styles.cancel}><Text style={styles.cancelText}>취소</Text></Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !reason || submitting, busy: submitting }}
                  disabled={!reason || submitting}
                  onPress={() => void submit()}
                  style={[styles.submit, (!reason || submitting) && styles.disabled]}>
                  {submitting ? <ActivityIndicator color={colors.accentForeground} /> : <Text style={styles.submitText}>신고 제출</Text>}
                </Pressable>
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  dialog: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, width: '100%', maxWidth: 420, maxHeight: '90%' },
  content: { padding: spacing.lg },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 20 },
  body: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 21, marginTop: 10, marginBottom: 16 },
  reason: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 6 },
  selectedReason: { borderColor: colors.accent, backgroundColor: colors.surfaceRaised },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: colors.textMuted, marginRight: 10, alignItems: 'center', justifyContent: 'center' },
  selectedRadio: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  reasonText: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  label: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 12, marginBottom: 8 },
  input: { color: colors.text, backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, minHeight: 80, padding: 12, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  count: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, textAlign: 'right', marginTop: 6 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 20, marginTop: 10 },
  actions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, padding: 12, gap: 10 },
  cancel: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  submit: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  submitText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  disabled: { opacity: 0.45 },
});
