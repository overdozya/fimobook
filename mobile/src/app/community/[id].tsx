import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmationDialog } from '@/components/confirmation-dialog';
import { AdRectangle } from '@/components/ad-rectangle';
import { PlayerCardVisual } from '@/components/player-card-visual';
import { UserLevelBadge } from '@/components/user-level-badge';
import { colors, spacing } from '@/constants/theme';
import { ReportDialog } from '@/features/community/report-dialog';
import { ApiError, resolveApiResourceUrl } from '@/services/api';
import { useWriteCooldown } from '@/hooks/use-write-cooldown';
import { useAuth } from '@/features/auth/auth-context';
import { blockCommunityUser, createCommunityComment, deleteCommunityPost, deleteCommunityComment, getCommunityBookmark, getCommunityComments, getCommunityPost, reportCommunityComment, reportCommunityPost, reportCommunityUser, toggleCommunityBookmark, toggleCommunityLike, voteCommunityPoll } from '@/features/community/api';
import { COMMUNITY_CATEGORY_LABEL } from '@/features/community/config';
import { CommunityPolicyConsent, getCommunityPolicyStatus } from '@/features/community/policy-consent';
import type { CommunityComment, CommunityPostResponse, CommunityReportReason } from '@/features/community/types';
import { EVOLUTION_INCREASES } from '@/features/players/evolution';
import { getFormationById, getPositionAdjustedBaseOvr } from '@/features/squad/formations';
import { useSquad } from '@/features/squad/squad-context';
import type { SquadNumber } from '@/features/squad/types';

const PITCH_BACKGROUND = resolveApiResourceUrl('/api/assets/ssl.nexon.com/s2/game/fc/mobile/fcm_sqMaker/screenshot.jpg');

function dateText(value: string) {
  return new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

function relativeDate(value: string) {
  const date = new Date(value);
  const elapsed = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return dateText(value);
}

function EyeIcon() {
  return <View style={styles.eye}><View style={styles.eyePupil} /></View>;
}

function BookmarkIcon({ active }: { active: boolean }) {
  return (
    <View style={[styles.bookmarkIcon, active && styles.bookmarkIconActive]}>
      <View style={styles.bookmarkNotch} />
    </View>
  );
}

export default function CommunityPostScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return <View style={styles.center}><Text style={styles.error}>게시글을 찾을 수 없습니다.</Text></View>;
  return <CommunityPostContent id={id} key={`${id}:${user?.userId ?? 'anonymous'}`} />;
}

function CommunityPostContent({ id }: { id: number }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { token, user } = useAuth();
  const { replaceSquad, selectSquad, squads } = useSquad();
  const [response, setResponse] = useState<CommunityPostResponse | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<SquadNumber | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [bookmarkPromptVisible, setBookmarkPromptVisible] = useState(false);
  const [moreMenuVisible, setMoreMenuVisible] = useState(false);
  const reportedPostHidden = useRef(false);
  const [reportTarget, setReportTarget] = useState<{ id: number; type: 'comment' | 'post' | 'user' } | null>(null);
  const [blockPromptVisible, setBlockPromptVisible] = useState(false);
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'post' | 'comment'; id: number } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteInFlight = useRef(false);
  const [policyVisible, setPolicyVisible] = useState(false);
  const pitchWidth = Math.min(width - spacing.md * 2, 620);
  const pitchHeight = pitchWidth * 1.02;
  const cardSize = Math.min(58, Math.max(46, pitchWidth * 0.145));
  const formation = useMemo(() => getFormationById(response?.post.formationId), [response?.post.formationId]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getCommunityPost(id, controller.signal, token),
      getCommunityComments(id, controller.signal, token),
      getCommunityBookmark(id, token, controller.signal).catch(() => ({ bookmarked: false })),
    ])
      .then(([post, loadedComments, bookmark]) => {
        if (controller.signal.aborted) return;
        setResponse(post);
        setComments(loadedComments);
        setBookmarked(bookmark.bookmarked);
      })
      .catch((requestError: unknown) => { if (!controller.signal.aborted) setError(requestError instanceof Error ? requestError.message : '게시글을 불러오지 못했습니다.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, token]);

  const commentInFlight = useRef(false);
  const cooldown = useWriteCooldown();

  const submitComment = async (policyChecked = false) => {
    if (commentInFlight.current || cooldown.remaining) return;
    if (!token) { router.push('/auth'); return; }
    if (!comment.trim()) return;
    commentInFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if (!policyChecked && !(await getCommunityPolicyStatus(token)).accepted) {
        setPolicyVisible(true);
        return;
      }
      const created = await createCommunityComment(id, comment.trim(), token);
      setComments((current) => [...current, created]);
      setComment('');
    } catch (requestError) {
      cooldown.handle(requestError);
      setError(requestError instanceof Error ? requestError.message : '댓글을 등록하지 못했습니다. 입력 내용은 유지됩니다.');
    } finally {
      commentInFlight.current = false;
      setSubmitting(false);
    }
  };

  const confirmBookmark = async () => {
    if (!token) {
      setBookmarkPromptVisible(false);
      router.push('/auth');
      return;
    }
    try {
      const result = await toggleCommunityBookmark(id, token);
      setBookmarked(result.bookmarked);
      setBookmarkPromptVisible(false);
      setNotice(result.bookmarked ? '북마크에 저장했습니다.' : '북마크에서 삭제했습니다.');
    } catch (requestError) {
      setBookmarkPromptVisible(false);
      setError(requestError instanceof Error ? requestError.message : '북마크를 변경하지 못했습니다.');
    }
  };

  const submitReport = async (reason: CommunityReportReason, details: string) => {
    if (!token) {
      router.push('/auth');
      throw new ApiError('로그인 후 신고할 수 있습니다.', 401);
    }
    if (!response || !reportTarget) throw new ApiError('신고할 대상을 찾을 수 없습니다.', 404);
    if (reportTarget.type === 'post') {
      const result = await reportCommunityPost(id, reason, token, details);
      reportedPostHidden.current = Boolean(result.hidden);
      return result;
    }
    if (reportTarget.type === 'comment') {
      const result = await reportCommunityComment(reportTarget.id, reason, token, details);
      if (result.hidden) setComments((current) => current.filter((item) => item.id !== reportTarget.id));
      return result;
    }
    return reportCommunityUser(response.post.userId, reason, token, details);
  };

  const confirmBlock = async () => {
    if (!token) {
      setBlockPromptVisible(false);
      router.push('/auth');
      return;
    }
    if (!response) return;
    setActionSubmitting(true);
    try {
      await blockCommunityUser(response.post.userId, token);
      setBlockPromptVisible(false);
      router.replace('/community');
    } catch (requestError) {
      setBlockPromptVisible(false);
      setError(requestError instanceof Error ? requestError.message : '사용자를 차단하지 못했습니다.');
    } finally {
      setActionSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!token || !deleteTarget || deleteInFlight.current) return;
    deleteInFlight.current = true;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if (deleteTarget.type === 'post') {
        await deleteCommunityPost(deleteTarget.id, token);
        router.replace('/community');
      } else {
        await deleteCommunityComment(deleteTarget.id, token);
        setComments((current) => current.filter((item) => item.id !== deleteTarget.id));
      }
      setDeleteTarget(null);
    } catch (requestError) {
      setDeleteError(requestError instanceof Error ? requestError.message : '삭제하지 못했습니다. 다시 시도해주세요.');
    } finally { deleteInFlight.current = false; setDeleteBusy(false); }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>;
  if (!response) return <View style={styles.center}><Text style={styles.error}>{error ?? '게시글을 찾을 수 없습니다.'}</Text></View>;
  const { poll, post, squad } = response;

  const castPollVote = async (optionId: number) => {
    if (!token) {
      router.push('/auth');
      return;
    }
    try {
      const updated = await voteCommunityPoll(id, optionId, token);
      setResponse((current) => current ? { ...current, poll: updated } : current);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '투표하지 못했습니다.');
    }
  };

  const completeImport = async (slotNumber: SquadNumber) => {
    const destination = squads.find((item) => item.slotNumber === slotNumber);
    if (!destination) return;
    const result = replaceSquad(slotNumber, squad, formation.id);
    if (!result.ok) {
      setError(result.message ?? '스쿼드를 불러오지 못했습니다.');
      return;
    }
    selectSquad(slotNumber);
    setImportVisible(false);
    setReplaceTarget(null);
    router.push('/squad');
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{
        headerRight: () => (
          <View style={styles.headerActions}>
            <Pressable accessibilityLabel="게시글 메뉴" hitSlop={10} onPress={() => setMoreMenuVisible(true)} style={styles.headerAction}>
              <Text style={styles.moreIcon}>•••</Text>
            </Pressable>
            <Pressable accessibilityLabel={bookmarked ? '북마크 해제' : '북마크'} hitSlop={10} onPress={() => setBookmarkPromptVisible(true)} style={styles.headerAction}>
              <BookmarkIcon active={bookmarked} />
            </Pressable>
          </View>
        ),
        title: `${COMMUNITY_CATEGORY_LABEL[post.category]}게시판`,
      }} />
      <KeyboardAvoidingView behavior="padding" style={styles.keyboardArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.articleHeader}>
          <Text style={styles.title}>{post.title}</Text>
          <View style={styles.metaRow}>
            <Pressable
              accessibilityLabel={`${post.authorName} 프로필 보기`}
              onPress={() => router.push({ pathname: '/profile/[userId]', params: { userId: String(post.userId) } })}
              style={({ pressed }) => [styles.authorMeta, pressed && styles.pressed]}>
              <UserLevelBadge level={post.authorLevel} />
              <Text style={styles.author}>{post.authorName}</Text>
              <Text style={styles.metaDivider}>·</Text>
              <Text style={styles.meta}>{relativeDate(post.createdAt)}</Text>
            </Pressable>
            <View style={styles.viewMetric}><EyeIcon /><Text style={styles.meta}>{post.viewCount.toLocaleString('ko-KR')}</Text></View>
          </View>
        </View>
        <Text style={styles.body}>{post.content}</Text>

        {poll && (
          <View style={styles.pollSection}>
            <View style={styles.pollHeading}>
              <Text style={styles.pollTitle}>선수 투표</Text>
              <Text style={styles.pollTotal}>{poll.totalVotes.toLocaleString()}명 참여</Text>
            </View>
            <View style={styles.pollOptions}>
              {poll.options.map((option) => {
                const percent = poll.totalVotes > 0 ? Math.round(option.votes / poll.totalVotes * 100) : 0;
                const selected = poll.selectedOptionId === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => void castPollVote(option.id)}
                    style={[styles.pollOption, selected && styles.pollOptionSelected]}>
                    {option.player ? <PlayerCardVisual evolutionLevel={0} player={option.player} size={112} /> : null}
                    <Text numberOfLines={1} style={styles.pollOptionLabel}>{option.label}</Text>
                    <Text style={[styles.pollPercent, selected && styles.pollPercentSelected]}>{percent}%</Text>
                    <View style={styles.pollBar}><View style={[styles.pollBarFill, { width: `${percent}%` }]} /></View>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.pollCount}>{poll.totalVotes.toLocaleString()}표</Text>
          </View>
        )}

        {squad.length > 0 && (
          <View style={styles.squadSection}>
            <View style={styles.squadHeader}>
              <View><Text style={styles.squadTitle}>공유 스쿼드</Text><Text style={styles.squadMeta}>{formation.label} · {squad.length}명</Text></View>
              <Pressable onPress={() => setImportVisible(true)} style={styles.importButton}><Text style={styles.importText}>내 스쿼드로</Text></Pressable>
            </View>
            <View style={[styles.pitch, { height: pitchHeight, width: pitchWidth }]}>
              {PITCH_BACKGROUND && <Image contentFit="cover" source={{ uri: PITCH_BACKGROUND }} style={StyleSheet.absoluteFill} />}
              <View style={styles.pitchShade} />
              {formation.slots.map((slot) => {
                const entry = squad.find((item) => item.slotId === slot.slotId);
                if (!entry) return null;
                return (
                  <Pressable
                    key={slot.slotId}
                    onPress={() => router.push({ pathname: '/player/[cid]', params: { cid: String(entry.player.cid), evolutionLevel: String(entry.evolutionLevel) } })}
                    style={{ left: `${slot.x}%`, position: 'absolute', top: `${slot.y}%`, transform: [{ translateX: -cardSize / 2 }, { translateY: -cardSize / 2 }] }}>
                    <PlayerCardVisual
                      configuredPlayStyles={entry.configuredPlayStyles}
                      evolutionLevel={entry.evolutionLevel}
                      player={{ ...entry.player, ovr: getPositionAdjustedBaseOvr(entry, slot.label) + EVOLUTION_INCREASES[entry.evolutionLevel] }}
                      size={cardSize}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}


        <AdRectangle />

        <View style={styles.likeRow}>
          <Pressable
            onPress={async () => {
              if (!token) return router.push('/auth');
              try {
                const updated = await toggleCommunityLike(id, token);
                setResponse((current) => current ? { ...current, post: updated } : current);
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '공감하지 못했습니다.');
              }
            }}
            style={({ pressed }) => [styles.likeButton, pressed && styles.pressed]}>
            <Text style={styles.likeThumb}>👍</Text>
            <Text style={styles.likeText}>공감</Text>
          </Pressable>
          <Text style={styles.likeCount}>{post.likes.toLocaleString('ko-KR')}</Text>
        </View>

        <View style={styles.commentsSection}>
          <Text style={styles.commentsTitle}>댓글 {comments.length}</Text>
          {comments.map((item) => (
            <View key={item.id} style={styles.comment}>
              <View style={styles.commentHeader}>
                <Pressable
                  accessibilityLabel={`${item.authorName} 프로필 보기`}
                  onPress={() => router.push({ pathname: '/profile/[userId]', params: { userId: String(item.userId) } })}
                  style={({ pressed }) => [styles.commentAuthorLine, pressed && styles.pressed]}>
                  <UserLevelBadge level={item.authorLevel} />
                  <Text style={styles.commentAuthor}>{item.authorName}</Text>
                </Pressable>
                <View style={styles.commentMeta}>
                  <Text style={styles.commentDate}>{dateText(item.createdAt)}</Text>
                  {item.userId === user?.userId && (
                    <Pressable accessibilityLabel="댓글 삭제" hitSlop={8} onPress={() => { setDeleteError(null); setDeleteTarget({ id: item.id, type: 'comment' }); }} style={styles.commentMore}>
                      <Text style={styles.commentMoreText}>삭제</Text>
                    </Pressable>
                  )}
                  {item.userId !== user?.userId && (
                    <Pressable accessibilityLabel="댓글 신고" hitSlop={8} onPress={() => setReportTarget({ id: item.id, type: 'comment' })} style={styles.commentMore}>
                      <Text style={styles.commentMoreText}>⋯</Text>
                    </Pressable>
                  )}
                </View>
              </View>
              <Text style={styles.commentBody}>{item.content}</Text>
            </View>
          ))}
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
      <View style={styles.commentEditor}>
        <TextInput
          maxLength={500}
          multiline
          onChangeText={setComment}
          placeholder={token ? '댓글을 입력하세요' : '로그인 후 댓글 작성'}
          placeholderTextColor={colors.textMuted}
          style={styles.commentInput}
          value={comment}
        />
        <Pressable disabled={submitting || cooldown.remaining > 0 || !comment.trim()} onPress={() => void submitComment()} style={[styles.commentSubmit, (!comment.trim() || submitting) && styles.commentSubmitDisabled]}>
          {submitting ? <ActivityIndicator color={colors.accentForeground} size="small" /> : <Text style={styles.commentSubmitText}>{cooldown.remaining ? `${cooldown.remaining}초` : '등록'}</Text>}
        </Pressable>
      </View>
      </KeyboardAvoidingView>

      <Modal animationType="fade" onRequestClose={() => setBookmarkPromptVisible(false)} transparent visible={bookmarkPromptVisible}>
        <View style={styles.actionBackdrop}>
          <View style={styles.confirmDialog}>
            <Text style={styles.confirmTitle}>{bookmarked ? '북마크 해제' : '북마크'}</Text>
            <Text style={styles.confirmBody}>이 게시글을 {bookmarked ? '북마크에서 삭제' : '북마크에 저장'}하시겠습니까?</Text>
            <View style={styles.confirmActions}>
              <Pressable onPress={() => setBookmarkPromptVisible(false)} style={styles.confirmAction}><Text style={styles.confirmCancelText}>아니요</Text></Pressable>
              <Pressable onPress={() => void confirmBookmark()} style={styles.confirmAction}><Text style={styles.confirmAcceptText}>예</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal animationType="fade" onRequestClose={() => setMoreMenuVisible(false)} transparent visible={moreMenuVisible}>
        <Pressable onPress={() => setMoreMenuVisible(false)} style={styles.actionBackdrop}>
          <Pressable onPress={() => undefined} style={styles.moreDialog}>
            {user?.userId === post.userId && (
              <Pressable onPress={() => { setMoreMenuVisible(false); setDeleteError(null); setDeleteTarget({ id, type: 'post' }); }} style={styles.moreMenuRow}>
                <Text style={styles.moreMenuText}>게시글 삭제</Text>
              </Pressable>
            )}
            {user?.userId !== post.userId && (
              <>
                <Pressable onPress={() => { setMoreMenuVisible(false); setReportTarget({ id, type: 'post' }); }} style={styles.moreMenuRow}>
                  <Text style={styles.moreMenuText}>게시글 신고</Text>
                </Pressable>
                <Pressable onPress={() => { setMoreMenuVisible(false); setReportTarget({ id: post.userId, type: 'user' }); }} style={styles.moreMenuRow}>
                  <Text style={styles.moreMenuText}>작성자 신고</Text>
                </Pressable>
                <Pressable onPress={() => { setMoreMenuVisible(false); setBlockPromptVisible(true); }} style={styles.moreMenuRow}>
                  <Text style={styles.moreMenuText}>작성자 차단</Text>
                </Pressable>
              </>
            )}
            <Pressable onPress={() => setMoreMenuVisible(false)} style={styles.moreMenuRow}>
              <Text style={styles.moreMenuCancel}>취소</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmationDialog busy={deleteBusy} confirmLabel="삭제" error={deleteError}
        message={deleteTarget?.type === 'post' ? '게시글과 댓글을 삭제할까요? 삭제하면 되돌릴 수 없습니다.' : '이 댓글을 삭제할까요?'}
        onCancel={() => setDeleteTarget(null)} onConfirm={() => void confirmDelete()}
        title={deleteTarget?.type === 'post' ? '게시글 삭제' : '댓글 삭제'} visible={deleteTarget !== null} />

      <ReportDialog
        key={reportTarget ? `${reportTarget.type}-${reportTarget.id}` : 'no-report'}
        onClose={() => { setReportTarget(null); if (reportedPostHidden.current) router.replace('/community'); }}
        onSubmit={submitReport}
        title={reportTarget?.type === 'post' ? '게시글 신고' : reportTarget?.type === 'comment' ? '댓글 신고' : '작성자 신고'}
        visible={reportTarget !== null}
      />

      <Modal animationType="fade" onRequestClose={() => setBlockPromptVisible(false)} transparent visible={blockPromptVisible}>
        <View style={styles.actionBackdrop}>
          <View style={styles.confirmDialog}>
            <Text style={styles.confirmTitle}>작성자 차단</Text>
            <Text style={styles.confirmBody}>{post.authorName}님의 게시글과 댓글이 보이지 않게 됩니다.</Text>
            <View style={styles.confirmActions}>
              <Pressable onPress={() => setBlockPromptVisible(false)} style={styles.confirmAction}><Text style={styles.confirmCancelText}>취소</Text></Pressable>
              <Pressable disabled={actionSubmitting} onPress={() => void confirmBlock()} style={styles.confirmAction}><Text style={styles.reportAcceptText}>차단</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal animationType="fade" onRequestClose={() => setNotice(null)} transparent visible={Boolean(notice)}>
        <Pressable onPress={() => setNotice(null)} style={styles.actionBackdrop}>
          <Pressable onPress={() => undefined} style={styles.noticeDialog}>
            <Text style={styles.noticeText}>{notice}</Text>
            <Pressable onPress={() => setNotice(null)} style={styles.noticeButton}><Text style={styles.noticeButtonText}>확인</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal animationType="fade" onRequestClose={() => { setImportVisible(false); setReplaceTarget(null); }} transparent visible={importVisible}>
        <View style={styles.importBackdrop}>
          <View style={styles.importDialog}>
            <View style={styles.importDialogHeader}>
              <Text style={styles.importDialogTitle}>{replaceTarget ? '기존 스쿼드 교체' : '저장할 스쿼드 선택 · 최대 4개'}</Text>
              <Pressable onPress={() => { setImportVisible(false); setReplaceTarget(null); }}><Text style={styles.importClose}>닫기</Text></Pressable>
            </View>
            {replaceTarget ? (
              <>
                <Text style={styles.importConfirmText}>{squads.find((item) => item.slotNumber === replaceTarget)?.name}에 이미 저장된 스쿼드가 있습니다. 교체하시겠습니까?</Text>
                <View style={styles.importConfirmActions}>
                  <Pressable onPress={() => setReplaceTarget(null)} style={styles.importCancel}><Text style={styles.importCancelText}>뒤로</Text></Pressable>
                  <Pressable onPress={() => void completeImport(replaceTarget)} style={styles.importReplace}><Text style={styles.importReplaceText}>교체</Text></Pressable>
                </View>
              </>
            ) : (
              <View style={styles.importSlots}>
                {squads.map((savedSquad) => (
                  <Pressable
                    key={savedSquad.slotNumber}
                    onPress={() => savedSquad.entries.length ? setReplaceTarget(savedSquad.slotNumber) : void completeImport(savedSquad.slotNumber)}
                    style={styles.importSlot}>
                    <Text style={styles.importSlotNumber}>{savedSquad.slotNumber}</Text>
                    <View style={styles.importSlotCopy}>
                      <Text numberOfLines={1} style={styles.importSlotName}>{savedSquad.name}</Text>
                      <Text style={styles.importSlotMeta}>{savedSquad.entries.length ? `${savedSquad.entries.length}명 · 교체 확인 필요` : '비어 있음'}</Text>
                    </View>
                    <Text style={styles.importArrow}>›</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      </Modal>
      {token && <CommunityPolicyConsent onAccepted={() => { setPolicyVisible(false); void submitComment(true); }} onClose={() => setPolicyVisible(false)} token={token} visible={policyVisible} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  center: { alignItems: 'center', backgroundColor: colors.background, flex: 1, justifyContent: 'center' },
  content: { gap: spacing.md, padding: spacing.md, paddingBottom: spacing.md },
  headerActions: { alignItems: 'center', flexDirection: 'row', gap: 18, marginRight: 3 },
  headerAction: { alignItems: 'center', height: 32, justifyContent: 'center', minWidth: 24 },
  moreIcon: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19, letterSpacing: 1, lineHeight: 21, marginTop: -7 },
  bookmarkIcon: { borderColor: colors.textSecondary, borderWidth: 2, height: 22, overflow: 'hidden', position: 'relative', width: 16 },
  bookmarkIconActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  bookmarkNotch: { backgroundColor: colors.background, bottom: -7, height: 12, left: 1, position: 'absolute', transform: [{ rotate: '45deg' }], width: 12 },
  articleHeader: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 12 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 22, lineHeight: 30 },
  metaRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 11 },
  authorMeta: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6, minWidth: 0 },
  author: { color: colors.textSecondary, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  metaDivider: { color: colors.border, fontFamily: 'FCOAllSans-Regular', fontSize: 11, marginHorizontal: 6 },
  meta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  viewMetric: { alignItems: 'center', flexDirection: 'row', gap: 6, marginLeft: 12 },
  eye: { alignItems: 'center', borderColor: colors.textMuted, borderRadius: 7, borderWidth: 1, height: 8, justifyContent: 'center', width: 14 },
  eyePupil: { backgroundColor: colors.textMuted, borderRadius: 2, height: 4, width: 4 },
  body: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 15, lineHeight: 25, minHeight: 120, paddingHorizontal: 6, paddingVertical: 8 },
  pollSection: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 15 },
  pollHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  pollTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  pollTotal: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  pollOptions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  pollOption: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 6, borderWidth: 1, flex: 1, minWidth: 0, overflow: 'hidden', paddingBottom: 10, paddingHorizontal: 5, paddingTop: 8 },
  pollOptionSelected: { borderColor: colors.accent },
  pollOptionLabel: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 4, maxWidth: '92%' },
  pollPercent: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 18, marginTop: 4 },
  pollPercentSelected: { color: colors.accent },
  pollBar: { backgroundColor: colors.surfaceRaised, height: 3, marginTop: 7, overflow: 'hidden', width: '88%' },
  pollBarFill: { backgroundColor: colors.accent, bottom: 0, left: 0, position: 'absolute', top: 0 },
  pollCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 8, textAlign: 'right' },
  squadSection: { gap: 10 },
  squadHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  squadTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  squadMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  importButton: { backgroundColor: colors.accent, borderRadius: 7, paddingHorizontal: 12, paddingVertical: 9 },
  importText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  pitch: { alignSelf: 'center', backgroundColor: '#173727', borderColor: colors.border, borderRadius: 12, borderWidth: 1, overflow: 'hidden', position: 'relative' },
  pitchShade: { backgroundColor: 'rgba(5,12,10,0.16)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  likeRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', minHeight: 52 },
  likeButton: { alignItems: 'center', backgroundColor: colors.surfaceRaised, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 36, paddingHorizontal: 11 },
  likeThumb: { fontSize: 17, lineHeight: 20 },
  likeText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  likeCount: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, marginLeft: 12 },
  pressed: { opacity: 0.58 },
  commentsSection: { borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.md },
  commentsTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17, marginBottom: 8 },
  comment: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  commentHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  commentAuthorLine: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  commentAuthor: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  commentDate: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10 },
  commentMeta: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  commentMore: { alignItems: 'center', justifyContent: 'center', minHeight: 24, minWidth: 24 },
  commentMoreText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 18, lineHeight: 18 },
  commentBody: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 21, marginTop: 6 },
  keyboardArea: { flex: 1, minHeight: 0 },
  commentEditor: { alignItems: 'stretch', backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', minHeight: 51, padding: 6 },
  commentInput: { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13, maxHeight: 96, minHeight: 39, paddingHorizontal: 10, paddingVertical: 8, textAlignVertical: 'top' },
  commentSubmit: { alignItems: 'center', backgroundColor: colors.accent, justifyContent: 'center', marginLeft: 6, minHeight: 39, width: 54 },
  commentSubmitDisabled: { opacity: 0.38 },
  commentSubmitText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 13, textAlign: 'center' },
  actionBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  confirmDialog: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, maxWidth: 360, paddingHorizontal: 22, paddingTop: 21, width: '100%' },
  confirmTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 20 },
  confirmBody: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 15, lineHeight: 22, marginTop: 16 },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 28, minHeight: 52 },
  confirmAction: { alignItems: 'center', justifyContent: 'center', minWidth: 70 },
  confirmCancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  confirmAcceptText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  reportAcceptText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  moreDialog: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, maxWidth: 320, width: '100%' },
  moreMenuRow: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: 52 },
  moreMenuText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  moreMenuCancel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  noticeDialog: { alignItems: 'stretch', backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, maxWidth: 320, paddingTop: 20, width: '100%' },
  noticeText: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 14, paddingHorizontal: 18 },
  noticeButton: { alignItems: 'center', alignSelf: 'flex-end', justifyContent: 'center', marginTop: 16, minHeight: 45, minWidth: 74 },
  noticeButtonText: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  importBackdrop: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center', padding: spacing.lg },
  importDialog: { backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1, maxWidth: 420, padding: spacing.md, width: '100%' },
  importDialogHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  importDialogTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  importClose: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  importSlots: { gap: 6, marginTop: 15 },
  importSlot: { alignItems: 'center', backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, flexDirection: 'row', minHeight: 62, paddingHorizontal: 11 },
  importSlotNumber: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 17, width: 28 },
  importSlotCopy: { flex: 1, minWidth: 0 },
  importSlotName: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  importSlotMeta: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 3 },
  importArrow: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 23 },
  importConfirmText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 15, lineHeight: 22, marginTop: 16 },
  importConfirmActions: { flexDirection: 'row', gap: 7, marginTop: 18 },
  importCancel: { alignItems: 'center', borderColor: colors.border, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  importCancelText: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  importReplace: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 44 },
  importReplaceText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
});
