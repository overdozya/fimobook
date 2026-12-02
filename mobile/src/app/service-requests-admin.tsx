import { Link, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmationDialog } from '@/components/confirmation-dialog';
import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getOpenServiceRequests, serviceRequestDecisionError, updateServiceRequest, type ServiceRequest, type ServiceRequestDecision } from '@/features/community/service-requests-api';
import { toUserMessage } from '@/services/api';

const TYPE_LABEL = { ACCOUNT_DELETION: '계정 삭제 요청', PRIVACY_INQUIRY: '개인정보 문의' } as const;

export default function ServiceRequestsAdminScreen() {
  const { token, user } = useAuth();
  if (!token || !user) return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ title: '문의·삭제 요청 관리' }} />
      <View style={styles.state}><Text style={styles.body}>관리자 로그인이 필요합니다.</Text><Link href="/auth" style={styles.link}>로그인</Link></View>
    </SafeAreaView>
  );
  // A different account must never inherit contact details or drafts from this inbox.
  return <RequestInbox key={user.userId} token={token} />;
}

function RequestInbox({ token }: { token: string }) {
  const [items, setItems] = useState<ServiceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ item: ServiceRequest; status: 'COMPLETED' | 'REJECTED' } | null>(null);
  const readController = useRef<AbortController | null>(null);
  const processing = useRef(false);
  const focus = useRef({ active: false, generation: 0 });

  const load = useCallback(async () => {
    readController.current?.abort();
    const controller = new AbortController();
    readController.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const requests = await getOpenServiceRequests(token, controller.signal);
      if (!controller.signal.aborted) setItems(requests);
    } catch (error) {
      if (!controller.signal.aborted) setLoadError(toUserMessage(error, '문의 요청을 불러오지 못했습니다.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    focus.current.active = true;
    focus.current.generation++;
    setConfirmation(null);
    if (!processing.current) setBusyId(null);
    void load();
    return () => {
      focus.current.active = false;
      focus.current.generation++;
      readController.current?.abort();
    };
  }, [load]));

  const decide = async (item: ServiceRequest, status: ServiceRequestDecision) => {
    if (processing.current || !focus.current.active) return;
    const note = drafts[item.requestId] ?? item.resolutionNote ?? '';
    const deletionConfirmed = confirmed[item.requestId] === true;
    const validation = serviceRequestDecisionError(item, status, note, deletionConfirmed);
    if (validation) { setActionError(validation); return; }
    const generation = focus.current.generation;
    processing.current = true;
    setBusyId(item.requestId);
    setActionError(null);
    try {
      const updated = await updateServiceRequest(item, status, note, deletionConfirmed, token);
      if (!focus.current.active || focus.current.generation !== generation) return;
      setItems((current) => updated.status === 'VERIFYING'
        ? current.map((request) => request.requestId === updated.requestId ? updated : request)
        : current.filter((request) => request.requestId !== updated.requestId));
      setConfirmation(null);
      if (updated.status !== 'VERIFYING') setSelectedId(null);
    } catch (error) {
      if (focus.current.active && focus.current.generation === generation) setActionError(toUserMessage(error, '처리를 기록하지 못했습니다. 입력 내용은 유지됩니다.'));
    } finally {
      processing.current = false;
      if (focus.current.active) {
        setBusyId(null);
        // A write can finish after leaving and returning; re-read its actual outcome.
        if (focus.current.generation !== generation) void load();
      }
    }
  };

  const confirmDecision = (item: ServiceRequest, status: 'COMPLETED' | 'REJECTED') => {
    if (processing.current) return;
    const validation = serviceRequestDecisionError(item, status, drafts[item.requestId] ?? item.resolutionNote ?? '', confirmed[item.requestId] === true);
    setActionError(validation);
    if (!validation) setConfirmation({ item, status });
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '문의·삭제 요청 관리' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.notice}>이 화면은 처리 내역만 기록합니다. 계정 삭제와 이메일 발송은 실행하지 않습니다. 요청자의 본인 확인과 실제 처리를 별도로 완료한 뒤 결과를 기록해주세요.</Text>
        <View style={styles.toolbar}>
          <Text style={styles.count}>접수·처리 중 {items.length}건{items.length === 100 ? ' · 오래된 요청 100건 표시' : ''}</Text>
          <Pressable accessibilityRole="button" disabled={loading || busyId !== null} onPress={() => void load()} style={styles.button}><Text style={styles.link}>새로고침</Text></Pressable>
        </View>
        {loading ? <ActivityIndicator color={colors.accent} style={styles.loader} /> : loadError ? (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>
            <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.button}><Text style={styles.link}>다시 시도</Text></Pressable>
          </View>
        ) : items.length === 0 ? <Text style={styles.empty}>처리할 문의·삭제 요청이 없습니다.</Text> : items.map((item) => {
          const selected = item.requestId === selectedId;
          const note = drafts[item.requestId] ?? item.resolutionNote ?? '';
          const deletion = item.requestType === 'ACCOUNT_DELETION';
          const busy = busyId !== null;
          return (
            <View key={item.requestId} style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: selected, disabled: busy }} disabled={busy} onPress={() => { setSelectedId(selected ? null : item.requestId); setActionError(null); }} style={styles.cardHeader}>
                <Text style={styles.title}>{TYPE_LABEL[item.requestType]}</Text>
                <Text style={styles.status}>{item.status === 'PENDING' ? '접수' : '처리 중'} {selected ? '⌃' : '⌄'}</Text>
              </Pressable>
              <Text style={styles.meta}>접수 {item.createdAt.replace('T', ' ').slice(0, 16)}</Text>
              {selected ? <View style={styles.details}>
                <Text selectable style={styles.meta}>접수번호 {item.requestId}</Text>
                <Text selectable style={styles.body}>로그인 방식: {item.provider ?? '미입력'}</Text>
                <Text selectable style={styles.body}>계정 식별 정보: {item.accountIdentifier || '미입력'}</Text>
                <Text selectable style={styles.body}>연락 이메일: {item.contactEmail}</Text>
                <Text selectable style={styles.message}>{item.message || '추가 내용이 없습니다.'}</Text>
                <Text style={styles.label}>처리 기록 {item.status === 'PENDING' ? '(처리 시작 시 선택)' : '(완료·반려 시 필수)'}</Text>
                <TextInput accessibilityLabel="처리 기록" editable={!busy} maxLength={500} multiline onChangeText={(text) => setDrafts((current) => ({ ...current, [item.requestId]: text }))} placeholder="본인 확인 방법, 처리 내용과 결과를 기록해주세요." placeholderTextColor={colors.textMuted} style={styles.input} textAlignVertical="top" value={note} />
                <Text style={styles.meta}>{note.length}/500 · 비밀번호나 인증 코드를 기록하지 마세요.</Text>
                {deletion && item.status === 'VERIFYING' ? (
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmed[item.requestId] === true, disabled: busy }} disabled={busy} onPress={() => setConfirmed((current) => ({ ...current, [item.requestId]: !current[item.requestId] }))} style={styles.checkboxRow}>
                    <Text accessibilityElementsHidden style={styles.checkbox}>{confirmed[item.requestId] ? '☑' : '☐'}</Text>
                    <Text style={styles.checkboxText}>본인 확인과 실제 계정 삭제를 완료했습니다</Text>
                  </Pressable>
                ) : null}
                {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
                <View style={styles.actions}>
                  {item.status === 'PENDING' ? (
                    <Pressable accessibilityRole="button" disabled={busy} onPress={() => void decide(item, 'VERIFYING')} style={[styles.button, styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>처리 시작</Text></Pressable>
                  ) : (
                    <Pressable accessibilityRole="button" disabled={busy || !note.trim() || (deletion && !confirmed[item.requestId])} onPress={() => confirmDecision(item, 'COMPLETED')} style={[styles.button, styles.primary, (busy || !note.trim() || (deletion && !confirmed[item.requestId])) && styles.disabled]}><Text style={styles.primaryText}>완료 기록</Text></Pressable>
                  )}
                  <Pressable accessibilityRole="button" disabled={busy || !note.trim()} onPress={() => confirmDecision(item, 'REJECTED')} style={[styles.button, (busy || !note.trim()) && styles.disabled]}><Text style={styles.error}>반려 기록</Text></Pressable>
                  {busyId === item.requestId ? <ActivityIndicator color={colors.accent} /> : null}
                </View>
              </View> : null}
            </View>
          );
        })}
      </ScrollView>
      <ConfirmationDialog
        busy={busyId !== null}
        confirmLabel={confirmation?.status === 'COMPLETED' ? '완료로 기록' : '반려로 기록'}
        error={actionError}
        message={confirmation ? `${TYPE_LABEL[confirmation.item.requestType]}을 ${confirmation.status === 'COMPLETED' ? '완료' : '반려'}로 기록하고 대기 목록에서 제외합니다. 계정 삭제와 이메일 발송은 실행하지 않습니다.` : ''}
        onCancel={() => { if (!processing.current) { setConfirmation(null); setActionError(null); } }}
        onConfirm={() => { if (confirmation) void decide(confirmation.item, confirmation.status); }}
        title="처리 결과를 기록할까요?"
        visible={confirmation !== null}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 12, padding: spacing.md, paddingBottom: 36 },
  state: { alignItems: 'center', flex: 1, gap: 14, justifyContent: 'center', padding: 24 },
  notice: { backgroundColor: colors.surfaceRaised, borderRadius: 8, color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 21, padding: 12 },
  toolbar: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  count: { color: colors.textSecondary, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  button: { alignItems: 'center', borderColor: colors.border, borderRadius: 6, borderWidth: 1, justifyContent: 'center', minHeight: 44, paddingHorizontal: 14 },
  link: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  loader: { marginVertical: 30 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, paddingVertical: 32, textAlign: 'center' },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 8, borderWidth: 1, padding: 12 },
  cardHeader: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 44 },
  title: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  status: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  meta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 19 },
  details: { gap: 10, paddingTop: 12 },
  body: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 21 },
  message: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 22, paddingVertical: 8 },
  label: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  input: { backgroundColor: colors.background, borderColor: colors.border, borderRadius: 6, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 21, minHeight: 110, padding: 10 },
  checkboxRow: { alignItems: 'center', flexDirection: 'row', gap: 9, minHeight: 48 },
  checkbox: { color: colors.accent, fontSize: 24 },
  checkboxText: { color: colors.textSecondary, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 20 },
  actions: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  primaryText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  disabled: { opacity: 0.45 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 20 },
});
