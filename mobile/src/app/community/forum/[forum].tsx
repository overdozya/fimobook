import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNavigation } from '@/components/bottom-navigation';
import { CommunityPostRow } from '@/components/community-post-row';
import { colors } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCommunityPosts } from '@/features/community/api';
import { getCommunityForum } from '@/features/community/config';
import { COMMUNITY_PAGE_SIZE, createPostPagination } from '@/features/community/post-pagination';

export default function CommunityForumScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ forum?: string }>();
  const forum = getCommunityForum(params.forum);
  const pagination = useMemo(() => createPostPagination((page, signal) =>
    getCommunityPosts(forum.category, forum.sort, signal, token, undefined, page, COMMUNITY_PAGE_SIZE)),
  [forum.category, forum.sort, token]);
  const { posts, loading, loadingMore, hasMore, error } = useSyncExternalStore(
    pagination.subscribe, pagination.getSnapshot, pagination.getSnapshot);

  useFocusEffect(useCallback(() => {
    void pagination.reload();
    return pagination.cancel;
  }, [pagination]));

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="커뮤니티로 돌아가기"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/community')}
          style={styles.headerButton}>
          <Text style={styles.back}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>{forum.title}</Text>
          <Text style={styles.order}>{forum.sort === 'popular' ? '인기순' : '최신순'}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityLabel="게시글 검색"
            onPress={() => router.push({ pathname: '/community/search', params: { forum: forum.id } })}
            style={styles.searchButton}>
            <View accessibilityElementsHidden style={styles.searchGlyph}>
              <View style={styles.searchLens} />
              <View style={styles.searchHandle} />
            </View>
          </Pressable>
          <Pressable
            accessibilityLabel="글쓰기"
            onPress={() => router.push({
              pathname: '/community/write',
              params: { category: forum.category === 'ALL' ? 'FREE' : forum.category },
            })}
            style={styles.writeButton}>
            <Text style={styles.write}>글쓰기</Text>
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View style={styles.state}><ActivityIndicator color={colors.accent} /></View>
      ) : error && posts.length === 0 ? (
        <View style={styles.state}>
          <Text style={styles.stateText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void pagination.reload()} style={styles.loadMoreButton}><Text style={styles.retry}>다시 시도</Text></Pressable>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={posts.length ? styles.list : styles.emptyList}
          data={posts}
          keyExtractor={(post) => String(post.id)}
          ListEmptyComponent={<Text style={styles.stateText}>아직 게시글이 없습니다.</Text>}
          ListFooterComponent={posts.length > 0 ? (
            <View style={styles.footer}>
              {error ? <Text accessibilityRole="alert" style={styles.stateText}>{error}</Text> : null}
              {loadingMore ? <ActivityIndicator color={colors.accent} /> : hasMore ? (
                <Pressable accessibilityRole="button" onPress={() => void pagination.loadMore()} style={styles.loadMoreButton}>
                  <Text style={styles.retry}>{error ? '다시 시도' : '더보기'}</Text>
                </Pressable>
              ) : <Text style={styles.stateText}>마지막 게시글입니다.</Text>}
            </View>
          ) : null}
          renderItem={({ item }) => (
            <CommunityPostRow
              onPress={() => router.push({ pathname: '/community/[id]', params: { id: String(item.id) } })}
              post={item}
              showCategory={forum.category === 'ALL'}
            />
          )}
          showsVerticalScrollIndicator={false}
        />
      )}
      <BottomNavigation active="community" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 58, paddingHorizontal: 8 },
  headerButton: { alignItems: 'center', height: 42, justifyContent: 'center', width: 42 },
  back: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 34, lineHeight: 36 },
  headerCopy: { alignItems: 'center', flex: 1 },
  title: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 19 },
  order: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 10, marginTop: 1 },
  headerActions: { alignItems: 'center', flexDirection: 'row', gap: 5, marginHorizontal: 5 },
  searchButton: { alignItems: 'center', height: 34, justifyContent: 'center', width: 34 },
  searchGlyph: { height: 22, position: 'relative', width: 22 },
  searchLens: { borderColor: colors.text, borderRadius: 7, borderWidth: 2, height: 14, left: 2, position: 'absolute', top: 2, width: 14 },
  searchHandle: { backgroundColor: colors.text, height: 2, left: 13, position: 'absolute', top: 15, transform: [{ rotate: '45deg' }], width: 8 },
  writeButton: { alignItems: 'center', backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderRadius: 5, borderWidth: 1, height: 34, justifyContent: 'center', marginHorizontal: 5, paddingHorizontal: 11 },
  write: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  list: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingBottom: 28 },
  emptyList: { alignItems: 'center', flexGrow: 1, justifyContent: 'center', padding: 24 },
  footer: { alignItems: 'center', gap: 12, paddingVertical: 20 },
  loadMoreButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 6, borderWidth: 1, justifyContent: 'center', minHeight: 44, minWidth: 120, paddingHorizontal: 18 },
  state: { alignItems: 'center', flex: 1, gap: 10, justifyContent: 'center', padding: 24 },
  stateText: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, textAlign: 'center' },
  retry: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
});
