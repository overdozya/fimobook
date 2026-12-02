import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { requestJson } from '@/services/api';

interface PolicyStatus {
  accepted: boolean;
  version: string;
}

export function getCommunityPolicyStatus(token: string) {
  return requestJson<PolicyStatus>('/api/community/policy', { token });
}

export function CommunityPolicyConsent({ onAccepted, onClose, token, visible }: {
  onAccepted(): void;
  onClose(): void;
  token: string;
  visible: boolean;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await requestJson<PolicyStatus>('/api/community/policy/accept', { method: 'POST', token });
      onAccepted();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '동의를 저장하지 못했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <Text style={styles.title}>커뮤니티 운영정책 동의</Text>
          <Text style={styles.body}>욕설·비방·혐오 표현, 위협, 개인정보 노출, 불법 정보와 도배는 제한됩니다. 신고된 콘텐츠는 운영정책에 따라 숨김 또는 삭제될 수 있습니다.</Text>
          <Pressable onPress={() => { onClose(); router.push({ pathname: '/legal/[document]', params: { document: 'community' } }); }} style={styles.policyLink}>
            <Text style={styles.policyLinkText}>운영정책 전체 보기</Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Pressable disabled={submitting} onPress={onClose} style={styles.action}><Text style={styles.cancel}>취소</Text></Pressable>
            <Pressable disabled={submitting} onPress={() => void accept()} style={[styles.action, styles.acceptAction]}>
              {submitting ? <ActivityIndicator color={colors.accentForeground} size="small" /> : <Text style={styles.accept}>동의하고 계속</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.76)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  dialog: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, maxWidth: 360, padding: 20, width: '100%' },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  body: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 22, marginTop: 13 },
  policyLink: { alignSelf: 'flex-start', marginTop: 13, minHeight: 28 },
  policyLinkText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 13, textDecorationLine: 'underline' },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 9 },
  actions: { flexDirection: 'row', gap: 7, marginTop: 18 },
  action: { alignItems: 'center', borderColor: colors.border, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  acceptAction: { backgroundColor: colors.accent, borderColor: colors.accent },
  cancel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  accept: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
});
