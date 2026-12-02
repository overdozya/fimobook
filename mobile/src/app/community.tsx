import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { BottomNavigation } from '@/components/bottom-navigation';
import { CommunityPostRow } from '@/components/community-post-row';
import { colors } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCommunityPosts } from '@/features/community/api';
import { COMMUNITY_FORUMS } from '@/features/community/config';
import type { CommunityPostSummary, CommunitySort } from '@/features/community/types';

const SORTS: { id: CommunitySort; label: string }[] = [
  { id: 'latest', label: '최신' },
  { id: 'daily', label: '일일 화제' },
  { id: 'weekly', label: '주간 화제' },
];

export default function CommunityScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [sort, setSort] = useState<CommunitySort>('latest');
  const [posts, setPosts] = useState<CommunityPostSummary[]>([]);
  const [freePosts, setFreePosts] = useState<CommunityPostSummary[]>([]);
  const [popularPosts, setPopularPosts] = useState<CommunityPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    getCommunityPosts('ALL', sort, signal, token)
      .then(setPosts)
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setError(requestError instanceof Error ? requestError.message : '게시글을 불러오지 못했습니다.');
      })
      .finally(() => setLoading(false));
  }, [sort, token]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) load(controller.signal);
    });
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      getCommunityPosts('FREE', 'latest', controller.signal, token),
      getCommunityPosts('ALL', 'popular', controller.signal, token),
    ]).then(([latestFreePosts, currentPopularPosts]) => {
      setFreePosts(latestFreePosts.slice(0, 5));
      setPopularPosts(currentPopularPosts.slice(0, 5));
    }).catch((requestError: unknown) => {
      if (requestError instanceof Error && requestError.name === 'AbortError') return;
      setFreePosts([]);
      setPopularPosts([]);
    });
    return () => controller.abort();
  }, [token]);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>커뮤니티</Text>
        <Pressable accessibilityLabel="글쓰기" onPress={() => router.push('/community/write')} style={({ pressed }) => [styles.writeButton, pressed && styles.pressed]}>
          <Text style={styles.writeButtonText}>글쓰기</Text>
        </Pressable>
      </View>

      <View style={styles.sortTabs}>
        {SORTS.map((item) => (
          <Pressable key={item.id} onPress={() => setSort(item.id)} style={styles.sortTab}>
            <Text style={[styles.sortText, sort === item.id && styles.sortTextActive]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.postList}>
          {loading ? (
            <ActivityIndicator color={colors.accent} style={styles.loader} />
          ) : error ? (
            <View style={styles.stateBox}>
              <Text style={styles.state}>{error}</Text>
              <Pressable onPress={() => load()}><Text style={styles.retry}>다시 시도</Text></Pressable>
            </View>
          ) : posts.length === 0 ? (
            <View style={styles.stateBox}>
              <Text style={styles.state}>아직 게시글이 없습니다.</Text>
            </View>
          ) : posts.slice(0, 8).map((post) => (
            <CommunityPostRow
              key={post.id}
              onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(post.id) } })}
              post={post}
            />
          ))}
        </View>

        <View style={styles.forumHeader}>
          <Text style={styles.forumTitle}>주제별 게시판</Text>
        </View>
        <View style={styles.forums}>
          {COMMUNITY_FORUMS.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push({ pathname: '/community/forum/[forum]', params: { forum: item.id } })}
              style={({ pressed }) => [styles.forumButton, pressed && styles.pressed]}>
              <Text style={styles.forumButtonText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>

        {[
          { posts: freePosts, title: '자유게시판' },
          { posts: popularPosts, title: '인기게시판' },
        ].map((board) => (
          <View key={board.title} style={styles.previewSection}>
            <Text style={styles.previewTitle}>{board.title}</Text>
            <View style={styles.previewList}>
              {board.posts.map((post) => (
                <CommunityPostRow
                  key={`${board.title}-${post.id}`}
                  onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(post.id) } })}
                  post={post}
                />
              ))}
              {board.posts.length === 0 && <Text style={styles.previewEmpty}>게시글이 없습니다.</Text>}
            </View>
          </View>
        ))}
      </ScrollView>
      <BottomNavigation active="community" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 58, paddingHorizontal: 19 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 25, letterSpacing: -0.8 },
  writeButton: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 5, borderWidth: 1, height: 34, justifyContent: 'center', paddingHorizontal: 13 },
  writeButtonText: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  sortTabs: { alignItems: 'center', flexDirection: 'row', gap: 30, minHeight: 47, paddingHorizontal: 19 },
  sortTab: { justifyContent: 'center', minHeight: 38 },
  sortText: { color: '#87878C', fontFamily: 'FCOAllSans-Regular', fontSize: 17 },
  sortTextActive: { color: colors.text, fontFamily: 'FCOAllSans-Bold' },
  content: { flexGrow: 1, paddingBottom: 28, paddingHorizontal: 19 },
  postList: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 3 },
  pressed: { opacity: 0.55 },
  loader: { marginTop: 80 },
  stateBox: { alignItems: 'center', gap: 8, paddingVertical: 80 },
  state: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, textAlign: 'center' },
  retry: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  forumHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9, marginTop: 16 },
  forumTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16 },
  forums: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  forumButton: { alignItems: 'center', backgroundColor: '#C0C2C4', borderRadius: 4, justifyContent: 'center', minHeight: 34, width: '32.35%' },
  forumButtonText: { color: '#161719', fontFamily: 'FCOAllSans-Bold', fontSize: 15 },
  previewSection: { marginTop: 22 },
  previewTitle: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 16, marginBottom: 7 },
  previewList: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  previewEmpty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 13, paddingVertical: 12 },
});
