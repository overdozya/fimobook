import { useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';

import { colors, spacing } from '@/constants/theme';
import { ConfirmationDialog } from '@/components/confirmation-dialog';
import { UserLevelBadge } from '@/components/user-level-badge';
import { ReportDialog } from '@/features/community/report-dialog';
import type { CommunityReportReason } from '@/features/community/types';
import { ApiError } from '@/services/api';
import { useWriteCooldown } from '@/hooks/use-write-cooldown';
import { useAuth } from '@/features/auth/auth-context';
import { CommunityPolicyConsent, getCommunityPolicyStatus } from '@/features/community/policy-consent';

import { createReview, deleteReview, getReviews, reactToReview, reportReview, updateReview } from './api';
import type { Review } from './types';

const RATING_LEVELS = [5, 4, 3, 2, 1] as const;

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
  if (date.getFullYear() === new Date().getFullYear()) return `${date.getMonth() + 1}.${date.getDate()}`;
  return `${String(date.getFullYear()).slice(2)}.${date.getMonth() + 1}.${date.getDate()}`;
}

function RatingStars({ rating, style }: { rating: number; style?: object }) {
  return (
    <Text accessibilityLabel={`${rating}점`} style={[styles.ratingStars, style]}>
      {'★'.repeat(Math.round(rating))}<Text style={styles.emptyStars}>{'★'.repeat(5 - Math.round(rating))}</Text>
    </Text>
  );
}

export function ReviewSection({ cid }: { cid: number }) {
  const { user } = useAuth();
  return <ReviewContent cid={cid} key={`${cid}:${user?.userId ?? 'anonymous'}`} />;
}

function ReviewContent({ cid }: { cid: number }) {
  const router = useRouter();
  const { token, user } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<Review | null>(null);
  const ownReview = useMemo(() => reviews.find((review) => review.userId === user?.userId), [reviews, user]);
  const ratingSummary = useMemo(() => {
    const total = reviews.reduce((sum, review) => sum + review.rating, 0);
    const counts = Object.fromEntries(RATING_LEVELS.map((level) => [level, reviews.filter((review) => review.rating === level).length]));
    return { average: reviews.length ? total / reviews.length : 0, counts };
  }, [reviews]);

  useEffect(() => {
    const controller = new AbortController();
    getReviews(cid, controller.signal, token)
      .then((result) => { if (!controller.signal.aborted) setReviews(result); })
      .catch((requestError) => {
        if (controller.signal.aborted) return;
        setError(requestError instanceof Error ? requestError.message : '평가를 불러오지 못했습니다.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [cid, token]);

  const react = async (review: Review, reaction: 'like' | 'dislike') => {
    if (!token) {
      router.push('/auth');
      return;
    }
    try {
      const updated = await reactToReview(review.id, reaction, token);
      setReviews((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '반응을 저장하지 못했습니다.');
    }
  };

  const submitReport = async (reason: CommunityReportReason, details: string) => {
    if (!token) {
      router.push('/auth');
      throw new ApiError('로그인 후 신고할 수 있습니다.', 401);
    }
    if (!reportTarget) throw new ApiError('신고할 대상을 찾을 수 없습니다.', 404);
    const result = await reportReview(reportTarget.id, reason, token, details);
    if (result.hidden) setReviews((current) => current.filter((item) => item.id !== reportTarget.id));
    return result;
  };

  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={styles.title}>선수 카드 평가</Text>
        <Text style={styles.reviewCount}>{reviews.length.toLocaleString('ko-KR')}명 참여</Text>
      </View>

      <View style={styles.ratingSummary}>
        <View style={styles.averageBlock}>
          <View style={styles.averageLine}>
            <Text style={styles.average}>{reviews.length ? ratingSummary.average.toFixed(1) : '—'}</Text>
            <Text style={styles.averageMax}>/ 5</Text>
          </View>
          <RatingStars rating={ratingSummary.average} style={styles.summaryStars} />
        </View>
        <View style={styles.distribution}>
          {RATING_LEVELS.map((level) => {
            const count = ratingSummary.counts[level] ?? 0;
            const ratio = reviews.length ? count / reviews.length : 0;
            return (
              <View key={level} style={styles.distributionRow}>
                <Text style={styles.distributionLevel}>{level}</Text>
                <View style={styles.distributionTrack}>
                  <View style={[styles.distributionFill, { width: `${ratio * 100}%` }]} />
                </View>
                <Text style={styles.distributionCount}>{count}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {user ? (
        <>
          <Pressable
            accessibilityState={{ expanded: editorOpen }}
            onPress={() => setEditorOpen((current) => !current)}
            style={({ pressed }) => [styles.editorToggle, pressed && styles.pressed]}>
            <View style={styles.editorToggleCopy}>
              <Text style={styles.editorToggleTitle}>{ownReview ? '내 평가' : '평가 남기기'}</Text>
              {ownReview && <RatingStars rating={ownReview.rating} style={styles.ownRatingStars} />}
            </View>
            <Text style={styles.editorToggleAction}>{editorOpen ? '닫기' : ownReview ? '수정' : '작성'}</Text>
          </Pressable>
          {editorOpen && (
            <ReviewEditor
              key={ownReview?.id ?? `new-${user.userId}`}
              cid={cid}
              onError={setError}
              onRemove={(id) => {
                setReviews((current) => current.filter((review) => review.id !== id));
                setEditorOpen(false);
              }}
              onSave={(saved) => {
                setReviews((current) => [saved, ...current.filter((review) => review.id !== saved.id)]);
                setEditorOpen(false);
              }}
              review={ownReview}
              token={token!}
            />
          )}
        </>
      ) : (
        <Pressable onPress={() => router.push('/auth')} style={({ pressed }) => [styles.loginButton, pressed && styles.pressed]}>
          <Text style={styles.loginText}>로그인하고 평가 남기기</Text>
          <Text style={styles.loginArrow}>›</Text>
        </Pressable>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.listHeader}>
        <Text style={styles.listTitle}>사용후기</Text>
        <Text style={styles.listOrder}>최신순</Text>
      </View>
      {loading ? (
        <View style={styles.state}><ActivityIndicator color={colors.accent} /></View>
      ) : reviews.length === 0 ? (
        <View style={styles.state}><Text style={styles.empty}>아직 등록된 평가가 없습니다.</Text></View>
      ) : reviews.map((review) => (
        <View key={review.id} style={styles.review}>
          <View style={styles.reviewHeader}>
            <Pressable
              accessibilityLabel={`${review.authorName} 프로필 보기`}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push({ pathname: '/profile/[userId]', params: { userId: String(review.userId) } })}
              style={{ alignItems: 'center', flexDirection: 'row', gap: 5, flexShrink: 1, minHeight: 44 }}>
              <UserLevelBadge level={review.authorLevel} />
              <Text numberOfLines={1} style={styles.author}>{review.authorName}</Text>
            </Pressable>
            <Text style={styles.metaDivider}>·</Text>
            <Text style={styles.time}>{relativeDate(review.createdAt)}</Text>
            <View style={styles.reviewScore}>
              <Text style={styles.reviewScoreNumber}>{review.rating.toFixed(1)}</Text>
              <RatingStars rating={review.rating} style={styles.rowStars} />
            </View>
            {review.userId !== user?.userId && (
              <Pressable accessibilityLabel="후기 신고" hitSlop={8} onPress={() => setReportTarget(review)} style={styles.reviewMore}>
                <Text style={styles.reviewMoreText}>⋯</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.content}>{review.content}</Text>
          <View style={styles.reactions}>
            <Pressable onPress={() => void react(review, 'like')} style={({ pressed }) => [styles.reactionButton, pressed && styles.pressed]}>
              <Text style={styles.reaction}>도움됨 {review.likes.toLocaleString('ko-KR')}</Text>
            </Pressable>
            <Pressable onPress={() => void react(review, 'dislike')} style={({ pressed }) => [styles.reactionButton, pressed && styles.pressed]}>
              <Text style={styles.reaction}>아쉬움 {review.dislikes.toLocaleString('ko-KR')}</Text>
            </Pressable>
          </View>
        </View>
      ))}
      <ReportDialog
        key={reportTarget?.id ?? 'no-report'}
        onClose={() => setReportTarget(null)}
        onSubmit={submitReport}
        title="후기 신고"
        visible={Boolean(reportTarget)}
      />
    </View>
  );
}

function ReviewEditor({ cid, onError, onRemove, onSave, review, token }: {
  cid: number;
  onError(message: string | null): void;
  onRemove(id: number): void;
  onSave(review: Review): void;
  review?: Review;
  token: string;
}) {
  const [rating, setRating] = useState(review?.rating ?? 5);
  const [content, setContent] = useState(review?.content ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [policyVisible, setPolicyVisible] = useState(false);
  const [removeVisible, setRemoveVisible] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const writeInFlight = useRef(false);
  const cooldown = useWriteCooldown();

  const submit = async (policyChecked = false) => {
    if (writeInFlight.current || cooldown.remaining || !content.trim()) return;
    writeInFlight.current = true;
    setSubmitting(true);
    onError(null);
    try {
      if (!policyChecked && !(await getCommunityPolicyStatus(token)).accepted) {
        setPolicyVisible(true);
        return;
      }
      const saved = review
        ? await updateReview(review.id, { content: content.trim(), rating }, token)
        : await createReview(cid, { content: content.trim(), rating }, token);
      onSave(saved);
    } catch (requestError) {
      cooldown.handle(requestError);
      onError(requestError instanceof Error ? requestError.message : '평가를 저장하지 못했습니다. 입력 내용은 유지됩니다.');
    } finally {
      writeInFlight.current = false;
      setSubmitting(false);
    }
  };

  const remove = async () => {
    if (!review || writeInFlight.current) return;
    writeInFlight.current = true;
    setSubmitting(true);
    setRemoveError(null);
    try {
      await deleteReview(review.id, token);
      onRemove(review.id);
    } catch (requestError) {
      setRemoveError(requestError instanceof Error ? requestError.message : '평가를 삭제하지 못했습니다.');
    } finally {
      writeInFlight.current = false;
      setSubmitting(false);
    }
  };

  return (
    <>
    <View style={styles.form}>
      <View style={styles.ratingRow}>
        <Text style={styles.formLabel}>내 평점</Text>
        <View style={styles.starButtons}>
          {[1, 2, 3, 4, 5].map((value) => (
            <Pressable accessibilityLabel={`${value}점`} key={value} onPress={() => setRating(value)}>
              <Text style={[styles.star, value <= rating && styles.activeStar]}>★</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.selectedRating}>{rating}.0</Text>
      </View>
      <TextInput
        maxLength={100}
        multiline
        onChangeText={setContent}
        placeholder="이 카드의 장단점을 100자 이내로 남겨주세요."
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        value={content}
      />
      <View style={styles.formActions}>
        {review && <Pressable disabled={submitting} onPress={() => { setRemoveError(null); setRemoveVisible(true); }} style={styles.deleteButton}><Text style={styles.deleteText}>삭제</Text></Pressable>}
        <Pressable disabled={submitting || cooldown.remaining > 0 || !content.trim()} onPress={() => void submit()} style={[styles.submitButton, (!content.trim() || submitting) && styles.disabledButton]}>
          {submitting ? <ActivityIndicator color={colors.accentForeground} size="small" /> : <Text style={styles.submitText}>{cooldown.remaining ? `${cooldown.remaining}초 후 등록` : review ? '수정' : '등록'}</Text>}
        </Pressable>
      </View>
    </View>
    <ConfirmationDialog busy={submitting} confirmLabel="삭제" error={removeError} message="작성한 후기를 삭제할까요? 삭제한 후기는 복구할 수 없습니다." onCancel={() => setRemoveVisible(false)} onConfirm={() => void remove()} title="후기 삭제" visible={removeVisible} />
    <CommunityPolicyConsent onAccepted={() => { setPolicyVisible(false); void submit(true); }} onClose={() => setPolicyVisible(false)} token={token} visible={policyVisible} />
    </>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.background, paddingHorizontal: spacing.md },
  headingRow: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 43 },
  title: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  reviewCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12 },
  ratingSummary: { alignItems: 'stretch', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingVertical: 9 },
  averageBlock: { alignItems: 'center', borderRightColor: colors.border, borderRightWidth: StyleSheet.hairlineWidth, justifyContent: 'center', width: '40%' },
  averageLine: { alignItems: 'baseline', flexDirection: 'row' },
  average: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 30, letterSpacing: -1 },
  averageMax: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginLeft: 4 },
  ratingStars: { color: colors.warning, fontFamily: 'FCOAllSans-Regular', letterSpacing: 1 },
  emptyStars: { color: colors.border },
  summaryStars: { fontSize: 12, marginTop: 1 },
  distribution: { flex: 1, justifyContent: 'center', paddingLeft: 16 },
  distributionRow: { alignItems: 'center', flexDirection: 'row', height: 14 },
  distributionLevel: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, textAlign: 'right', width: 10 },
  distributionTrack: { backgroundColor: colors.surfaceRaised, height: 4, marginHorizontal: 7, overflow: 'hidden', flex: 1 },
  distributionFill: { backgroundColor: colors.warning, height: '100%' },
  distributionCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, width: 20 },
  editorToggle: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 39 },
  editorToggleCopy: { alignItems: 'center', flex: 1, flexDirection: 'row', minWidth: 0 },
  editorToggleTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 14, marginRight: 10 },
  ownRatingStars: { fontSize: 12 },
  editorToggleAction: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  pressed: { opacity: 0.55 },
  loginButton: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 39 },
  loginText: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  loginArrow: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 22 },
  form: { backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 8 },
  ratingRow: { alignItems: 'center', flexDirection: 'row', minHeight: 26 },
  formLabel: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginRight: 10 },
  starButtons: { flexDirection: 'row', gap: 3 },
  star: { color: colors.border, fontSize: 18 },
  activeStar: { color: colors.warning },
  selectedRating: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginLeft: 8 },
  input: { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 18, marginTop: 6, minHeight: 52, paddingHorizontal: 9, paddingVertical: 6, textAlignVertical: 'top' },
  formActions: { flexDirection: 'row', gap: 5, justifyContent: 'flex-end', marginTop: 6 },
  submitButton: { alignItems: 'center', backgroundColor: colors.accent, justifyContent: 'center', minHeight: 30, minWidth: 56, paddingHorizontal: 9 },
  submitText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  deleteButton: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, justifyContent: 'center', minHeight: 30, paddingHorizontal: 9 },
  deleteText: { color: colors.danger, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  disabledButton: { opacity: 0.4 },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 12, paddingVertical: 8 },
  listHeader: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', minHeight: 39 },
  listTitle: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  listOrder: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  state: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: 76 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  review: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 7 },
  reviewHeader: { alignItems: 'center', flexDirection: 'row', gap: 5, minHeight: 20 },
  author: { color: colors.text, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  metaDivider: { color: colors.border, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginHorizontal: 5 },
  time: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  reviewScore: { alignItems: 'center', flexDirection: 'row', marginLeft: 'auto' },
  reviewScoreNumber: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginRight: 5 },
  rowStars: { fontSize: 11 },
  reviewMore: { alignItems: 'center', justifyContent: 'center', minHeight: 24, minWidth: 25 },
  reviewMoreText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Bold', fontSize: 18, lineHeight: 18 },
  content: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 20, marginTop: 5 },
  reactions: { flexDirection: 'row', gap: 14, marginTop: 7 },
  reactionButton: { minHeight: 20, justifyContent: 'center' },
  reaction: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
});
