import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { UserLevelBadge } from '@/components/user-level-badge';
import { COMMUNITY_CATEGORY_COLOR, COMMUNITY_CATEGORY_LABEL } from '@/features/community/config';
import type { CommunityPostSummary } from '@/features/community/types';

interface CommunityPostRowProps {
  onPress(): void;
  post: CommunityPostSummary;
  showCategory?: boolean;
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
  if (date.getFullYear() === new Date().getFullYear()) return `${date.getMonth() + 1}.${date.getDate()}`;
  return `${String(date.getFullYear()).slice(2)}.${date.getMonth() + 1}.${date.getDate()}`;
}

function EyeIcon() {
  return (
    <View accessibilityElementsHidden style={styles.eye}>
      <View style={styles.eyePupil} />
    </View>
  );
}

function CommentIcon() {
  return (
    <View accessibilityElementsHidden style={styles.commentIcon}>
      <View style={styles.commentTail} />
    </View>
  );
}

export function CommunityPostRow({ onPress, post, showCategory = true }: CommunityPostRowProps) {
  return (
    <Pressable
      accessibilityLabel={`${post.title}, 조회 ${post.viewCount}, 댓글 ${post.commentCount}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.copy}>
        <View style={styles.titleLine}>
          {showCategory && (
            <Text style={[styles.category, { color: COMMUNITY_CATEGORY_COLOR[post.category] }]}>
              [{COMMUNITY_CATEGORY_LABEL[post.category]}]
            </Text>
          )}
          <Text numberOfLines={1} style={styles.title}>{post.title}</Text>
          {post.hasSquad && <Text style={styles.squadMark}>◆</Text>}
          {post.hasPoll && <Text style={styles.pollMark}>투표</Text>}
        </View>
        <View style={styles.postMeta}>
          <UserLevelBadge level={post.authorLevel} />
          <Text numberOfLines={1} style={styles.author}>{post.authorName}</Text>
          <Text style={styles.metaDivider}>·</Text>
          <Text style={styles.time}>{relativeDate(post.createdAt)}</Text>
          <Text style={styles.metaDivider}>·</Text>
          <Text style={styles.likes}>좋아요 {post.likes.toLocaleString('ko-KR')}</Text>
        </View>
      </View>
      <View style={styles.counts}>
        <View style={styles.metric}>
          <EyeIcon />
          <Text style={styles.metricText}>{post.viewCount.toLocaleString('ko-KR')}</Text>
        </View>
        <View style={styles.metric}>
          <CommentIcon />
          <Text style={styles.metricText}>{post.commentCount.toLocaleString('ko-KR')}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 51, paddingVertical: 5 },
  pressed: { opacity: 0.55 },
  copy: { flex: 1, minWidth: 0, paddingRight: 8 },
  titleLine: { alignItems: 'center', flexDirection: 'row', minWidth: 0 },
  category: { fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginRight: 4 },
  title: { color: colors.text, flexShrink: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 14 },
  squadMark: { color: colors.accent, fontSize: 8, marginLeft: 4 },
  pollMark: { color: colors.warning, fontFamily: 'FCOAllSans-Bold', fontSize: 10, marginLeft: 4 },
  postMeta: { alignItems: 'center', flexDirection: 'row', marginTop: 4 },
  author: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Bold', fontSize: 11, marginLeft: 5, maxWidth: 92 },
  time: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  metaDivider: { color: colors.border, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginHorizontal: 5 },
  likes: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  counts: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  metric: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  metricText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 11 },
  eye: { alignItems: 'center', borderColor: colors.textMuted, borderRadius: 7, borderWidth: 1, height: 8, justifyContent: 'center', width: 14 },
  eyePupil: { backgroundColor: colors.textMuted, borderRadius: 2, height: 4, width: 4 },
  commentIcon: { borderColor: colors.textMuted, borderRadius: 2, borderWidth: 1, height: 10, position: 'relative', width: 13 },
  commentTail: { backgroundColor: colors.background, borderBottomColor: colors.textMuted, borderBottomWidth: 1, borderRightColor: colors.textMuted, borderRightWidth: 1, bottom: -3, height: 4, left: 2, position: 'absolute', transform: [{ rotate: '45deg' }], width: 4 },
});
