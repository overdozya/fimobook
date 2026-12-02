import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState, useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { CompactPlayerCard } from '@/components/compact-player-card';
import { useInterstitialBreak } from '@/features/ads/use-interstitial-break';
import { useWriteCooldown } from '@/hooks/use-write-cooldown';
import { useAuth } from '@/features/auth/auth-context';
import { createCommunityPost } from '@/features/community/api';
import { CommunityPolicyConsent, getCommunityPolicyStatus } from '@/features/community/policy-consent';
import type { CommunityCategory } from '@/features/community/types';
import { searchPlayers } from '@/features/players/api';
import type { PlayerSummary } from '@/features/players/types';
import { useSquad } from '@/features/squad/squad-context';

const CATEGORIES: { id: Exclude<CommunityCategory, 'ALL'>; label: string }[] = [
  { id: 'FREE', label: '자유' },
  { id: 'QUESTION', label: '질문' },
];

export default function CommunityWriteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string }>();
  const { token } = useAuth();
  const { showAtNaturalBreak } = useInterstitialBreak();
  const { entries, formationId } = useSquad();
  const initialCategory = CATEGORIES.find((item) => item.id === params.category)?.id ?? 'FREE';
  const [category, setCategory] = useState<Exclude<CommunityCategory, 'ALL'>>(initialCategory);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [attachSquad, setAttachSquad] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollPlayers, setPollPlayers] = useState<[PlayerSummary | null, PlayerSummary | null]>([null, null]);
  const [pickerSlot, setPickerSlot] = useState<0 | 1 | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<PlayerSummary[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [policyVisible, setPolicyVisible] = useState(false);
  const writeInFlight = useRef(false);
  const cooldown = useWriteCooldown();

  const submit = async (policyChecked = false) => {
    if (writeInFlight.current || cooldown.remaining) return;
    if (!token) { router.push('/auth'); return; }
    if (!title.trim() || !content.trim()) { setError('제목과 내용을 입력해주세요.'); return; }
    if (pollEnabled && (!pollPlayers[0] || !pollPlayers[1])) { setError('투표할 선수 두 명을 선택해주세요.'); return; }
    writeInFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if (!policyChecked && !(await getCommunityPolicyStatus(token)).accepted) {
        setPolicyVisible(true);
        return;
      }
      const created = await createCommunityPost({
        category, content: content.trim(), title: title.trim(),
        formationId: attachSquad ? formationId : undefined,
        squad: attachSquad ? entries : undefined,
        poll: pollEnabled && pollPlayers[0] && pollPlayers[1] ? {
          options: pollPlayers.map((player) => ({ cid: player!.cid, label: player!.playerKor })),
        } : undefined,
      }, token);
      await showAtNaturalBreak(() => router.replace({ pathname: '/community/[id]', params: { id: String(created.post.id) } }));
    } catch (requestError) {
      cooldown.handle(requestError);
      setError(requestError instanceof Error ? requestError.message : '게시글을 등록하지 못했습니다. 입력 내용은 유지됩니다.');
    } finally {
      writeInFlight.current = false;
      setSubmitting(false);
    }
  };

  const searchPollPlayers = async () => {
    setPickerLoading(true);
    try {
      const result = await searchPlayers({
        filters: { sort: 'ovrDesc' },
        name: pickerQuery.trim(),
        page: 0,
        size: 12,
      });
      setPickerResults(result.players);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '선수를 불러오지 못했습니다.');
    } finally {
      setPickerLoading(false);
    }
  };

  const openPicker = (slot: 0 | 1) => {
    setPickerSlot(slot);
    setPickerQuery('');
    setPickerResults([]);
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: '글쓰기' }} />
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>게시판</Text>
          <View style={styles.categories}>
            {CATEGORIES.map((item) => (
              <Pressable key={item.id} onPress={() => setCategory(item.id)} style={[styles.category, category === item.id && styles.categoryActive]}>
                <Text style={[styles.categoryText, category === item.id && styles.categoryTextActive]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            maxLength={100}
            onChangeText={setTitle}
            placeholder="제목"
            placeholderTextColor={colors.textMuted}
            style={styles.titleInput}
            value={title}
          />
          <TextInput
            maxLength={5000}
            multiline
            onChangeText={setContent}
            placeholder="내용을 입력하세요"
            placeholderTextColor={colors.textMuted}
            style={styles.contentInput}
            textAlignVertical="top"
            value={content}
          />
          <Text style={styles.communityRule}>비방·욕설·혐오 표현과 도배성 게시글은 등록할 수 없습니다.</Text>

          <Pressable
            disabled={entries.length === 0}
            onPress={() => {
              setAttachSquad((current) => !current);
            }}
            style={[styles.squadAttach, attachSquad && styles.squadAttachActive, entries.length === 0 && styles.disabled]}>
            <View style={styles.squadAttachCopy}>
              <Text style={styles.squadAttachTitle}>내 스쿼드 첨부</Text>
              <Text style={styles.squadAttachMeta}>{entries.length > 0 ? `${entries.length}명 · 게시글에서 스쿼드로 표시` : '스쿼드메이커에서 선수를 먼저 등록하세요'}</Text>
            </View>
            <Text style={[styles.check, attachSquad && styles.checkActive]}>{attachSquad ? '✓' : '+'}</Text>
          </Pressable>

          <Pressable
            onPress={() => setPollEnabled((current) => !current)}
            style={[styles.pollToggle, pollEnabled && styles.pollToggleActive]}>
            <View style={styles.squadAttachCopy}>
              <Text style={styles.squadAttachTitle}>선수 투표</Text>
              <Text style={styles.squadAttachMeta}>비교할 카드 두 장을 선택하세요</Text>
            </View>
            <Text style={[styles.check, pollEnabled && styles.checkActive]}>{pollEnabled ? '✓' : '+'}</Text>
          </Pressable>

          {pollEnabled && (
            <View style={styles.pollPlayers}>
              {([0, 1] as const).map((slot) => {
                const player = pollPlayers[slot];
                return player ? (
                  <View key={slot} style={styles.pollPlayer}>
                    <CompactPlayerCard onPress={() => openPicker(slot)} player={player} size={112} />
                    <Pressable onPress={() => setPollPlayers((current) => slot === 0 ? [null, current[1]] : [current[0], null])}>
                      <Text style={styles.removePlayer}>삭제</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable key={slot} onPress={() => openPicker(slot)} style={styles.pollPlaceholder}>
                    <Text style={styles.pollPlus}>+</Text>
                    <Text style={styles.pollPlaceholderText}>{slot === 0 ? '첫 번째 선수' : '두 번째 선수'}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {error && <Text style={styles.error}>{error}</Text>}
          <Pressable disabled={submitting || cooldown.remaining > 0} onPress={() => void submit()} style={[styles.submit, cooldown.remaining > 0 && { opacity: 0.5 }]}>
            {submitting ? <ActivityIndicator color={colors.accentForeground} /> : <Text style={styles.submitText}>{cooldown.remaining ? `${cooldown.remaining}초 후 등록` : token ? '등록' : '로그인 후 등록'}</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal animationType="slide" onRequestClose={() => setPickerSlot(null)} visible={pickerSlot !== null}>
        <SafeAreaView style={styles.pickerScreen}>
          <KeyboardAvoidingView behavior="padding" style={styles.pickerScreen}>
          <View style={styles.pickerHeader}>
            <Pressable onPress={() => setPickerSlot(null)} style={styles.pickerClose}><Text style={styles.pickerCloseText}>‹</Text></Pressable>
            <Text style={styles.pickerTitle}>투표 선수 선택</Text>
            <View style={styles.pickerClose} />
          </View>
          <View style={styles.pickerSearch}>
            <TextInput
              onChangeText={setPickerQuery}
              onSubmitEditing={() => void searchPollPlayers()}
              placeholder="선수 이름"
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              style={styles.pickerInput}
              value={pickerQuery}
            />
            <Pressable onPress={() => void searchPollPlayers()} style={styles.pickerSearchButton}><Text style={styles.pickerSearchText}>검색</Text></Pressable>
          </View>
          {pickerLoading ? <ActivityIndicator color={colors.accent} style={styles.pickerLoader} /> : (
            <ScrollView contentContainerStyle={styles.pickerGrid} keyboardShouldPersistTaps="handled">
              {pickerResults.map((player) => (
                <View key={player.cid} style={styles.pickerCell}>
                  <CompactPlayerCard
                    onPress={() => {
                      if (pickerSlot === null) return;
                      const other = pollPlayers[pickerSlot === 0 ? 1 : 0];
                      if (other?.cid === player.cid) {
                        setError('서로 다른 카드를 선택해주세요.');
                        return;
                      }
                      setPollPlayers((current) => pickerSlot === 0 ? [player, current[1]] : [current[0], player]);
                      setPickerSlot(null);
                    }}
                    player={player}
                    size={104}
                  />
                </View>
              ))}
              {!pickerResults.length && <Text style={styles.pickerEmpty}>이름을 검색해 카드를 선택하세요.</Text>}
            </ScrollView>
          )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
      {token && <CommunityPolicyConsent onAccepted={() => { setPolicyVisible(false); void submit(true); }} onClose={() => setPolicyVisible(false)} token={token} visible={policyVisible} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 12, padding: spacing.md, paddingBottom: 60 },
  label: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  categories: { flexDirection: 'row', gap: 6 },
  category: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 7, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 42 },
  categoryActive: { borderColor: colors.accent },
  categoryText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  categoryTextActive: { color: colors.accent },
  titleInput: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 8, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16, minHeight: 54, paddingHorizontal: 14 },
  contentInput: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 8, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 15, lineHeight: 23, minHeight: 230, padding: 14 },
  communityRule: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, lineHeight: 18, marginTop: -4 },
  squadAttach: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 9, borderWidth: 1, flexDirection: 'row', minHeight: 70, padding: 12 },
  squadAttachActive: { borderColor: colors.accent },
  squadAttachCopy: { flex: 1, minWidth: 0 },
  squadAttachTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  squadAttachMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 4 },
  check: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 22, marginLeft: 10 },
  checkActive: { color: colors.accent },
  disabled: { opacity: 0.38 },
  pollToggle: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 7, borderWidth: 1, flexDirection: 'row', minHeight: 70, padding: 12 },
  pollToggleActive: { borderColor: colors.accent },
  pollPlayers: { flexDirection: 'row', gap: 8 },
  pollPlayer: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 7, borderWidth: 1, flex: 1, paddingBottom: 9, paddingTop: 5 },
  removePlayer: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 4 },
  pollPlaceholder: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 7, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 158 },
  pollPlus: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 34 },
  pollPlaceholderText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 6 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  submit: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 8, justifyContent: 'center', minHeight: 52 },
  submitText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  pickerScreen: { backgroundColor: colors.background, flex: 1 },
  pickerHeader: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', minHeight: 60 },
  pickerClose: { alignItems: 'center', justifyContent: 'center', minHeight: 48, width: 58 },
  pickerCloseText: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 36, lineHeight: 38 },
  pickerTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 18, textAlign: 'center' },
  pickerSearch: { flexDirection: 'row', padding: 12 },
  pickerInput: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 15, minHeight: 50, paddingHorizontal: 12 },
  pickerSearchButton: { alignItems: 'center', backgroundColor: colors.accent, justifyContent: 'center', width: 72 },
  pickerSearchText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  pickerLoader: { marginTop: 70 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10 },
  pickerCell: { alignItems: 'center', width: '33.333%' },
  pickerEmpty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, paddingTop: 70, textAlign: 'center', width: '100%' },
});
