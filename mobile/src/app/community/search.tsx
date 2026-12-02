import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CommunityPostRow } from '@/components/community-post-row';
import { colors } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCommunityPosts } from '@/features/community/api';
import { getCommunityForum } from '@/features/community/config';
import { COMMUNITY_PAGE_SIZE, createPostPagination } from '@/features/community/post-pagination';

export default function CommunitySearchScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ forum?: string }>();
  const forum = getCommunityForum(params.forum);
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const pagination = useMemo(() => createPostPagination((page, signal) =>
    getCommunityPosts(forum.category, forum.sort, signal, token, keyword, page, COMMUNITY_PAGE_SIZE)),
  [forum.category, forum.sort, token, keyword]);
  const { posts, loading, loadingMore, hasMore, error } = useSyncExternalStore(
    pagination.subscribe, pagination.getSnapshot, pagination.getSnapshot);

  useFocusEffect(useCallback(() => {
    if (keyword) void pagination.reload();
    return pagination.cancel;
  }, [keyword, pagination]));

  const search = useCallback(() => {
    const normalized = draft.trim();
    if (!normalized) return;
    if (normalized !== keyword) setKeyword(normalized);
    else if (!loading) void pagination.reload();
  }, [draft, keyword, loading, pagination]);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable accessibilityLabel="게시판으로 돌아가기" onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.back}>‹</Text>
        </Pressable>
        <Text style={styles.title}>{forum.label}게시판 검색</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.searchArea}>
        <View style={styles.searchBox}>
          <View accessibilityElementsHidden style={styles.searchGlyph}>
            <View style={styles.searchLens} />
            <View style={styles.searchHandle} />
          </View>
          <TextInput
            autoFocus
            maxLength={50}
            onChangeText={setDraft}
            onSubmitEditing={() => void search()}
            placeholder="제목 또는 내용 검색"
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            style={styles.input}
            value={draft}
          />
          {draft.length > 0 && <Pressable hitSlop={8} onPress={() => setDraft('')}><Text style={styles.clear}>×</Text></Pressable>}
        </View>
        <Pressable accessibilityRole="button" disabled={!draft.trim() || (loading && draft.trim() === keyword)} onPress={search} style={styles.submit}>
          <Text style={styles.submitText}>검색</Text>
        </Pressable>
      </View>

      {keyword && loading ? (
        <View style={styles.state}><ActivityIndicator color={colors.accent} /></View>
      ) : error && posts.length === 0 ? (
        <View style={styles.state}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void pagination.reload()} style={styles.loadMoreButton}>
            <Text style={styles.retry}>다시 시도</Text>
          </Pressable>
        </View>
      ) : keyword ? (
        <FlatList
          contentContainerStyle={posts.length ? styles.list : styles.state}
          data={posts}
          keyExtractor={(post) => String(post.id)}
          ListEmptyComponent={<Text style={styles.empty}>검색 결과가 없습니다.</Text>}
          ListHeaderComponent={<Text style={styles.resultCount}>‘{keyword}’ 검색 결과 {hasMore ? '현재 ' : ''}{posts.length}건</Text>}
          ListFooterComponent={posts.length > 0 ? (
            <View style={styles.footer}>
              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              {loadingMore ? <ActivityIndicator color={colors.accent} /> : hasMore ? (
                <Pressable accessibilityRole="button" onPress={() => void pagination.loadMore()} style={styles.loadMoreButton}>
                  <Text style={styles.retry}>{error ? '다시 시도' : '더보기'}</Text>
                </Pressable>
              ) : <Text style={styles.empty}>마지막 검색 결과입니다.</Text>}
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
      ) : (
        <View style={styles.state}><Text style={styles.empty}>검색어를 입력해주세요.</Text></View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  back: { color: colors.text, fontFamily: 'FCOAllSans-Regular', fontSize: 34, lineHeight: 36 },
  backButton: { alignItems: 'center', height: 42, justifyContent: 'center', width: 42 },
  clear: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 22, lineHeight: 24 },
  empty: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 14, textAlign: 'center' },
  error: { color: colors.danger, fontFamily: 'FCOAllSans-Regular', fontSize: 14, textAlign: 'center' },
  header: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 58, paddingHorizontal: 8 },
  headerSpacer: { width: 42 },
  input: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 14, height: '100%', padding: 0 },
  list: { paddingBottom: 28, paddingHorizontal: 16 },
  footer: { alignItems: 'center', gap: 12, paddingVertical: 20 },
  loadMoreButton: { alignItems: 'center', borderColor: colors.border, borderRadius: 6, borderWidth: 1, justifyContent: 'center', marginTop: 12, minHeight: 44, minWidth: 120, paddingHorizontal: 18 },
  retry: { color: colors.accent, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  resultCount: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, paddingBottom: 8, paddingTop: 11 },
  screen: { backgroundColor: colors.background, flex: 1 },
  searchArea: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 7, paddingHorizontal: 16, paddingVertical: 10 },
  searchBox: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 5, borderWidth: 1, flex: 1, flexDirection: 'row', height: 41, paddingHorizontal: 10 },
  searchGlyph: { height: 21, marginRight: 8, position: 'relative', width: 21 },
  searchHandle: { backgroundColor: colors.textMuted, height: 2, left: 12, position: 'absolute', top: 14, transform: [{ rotate: '45deg' }], width: 8 },
  searchLens: { borderColor: colors.textMuted, borderRadius: 7, borderWidth: 2, height: 13, left: 2, position: 'absolute', top: 2, width: 13 },
  state: { alignItems: 'center', flexGrow: 1, justifyContent: 'center', padding: 30 },
  submit: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: 5, height: 41, justifyContent: 'center', paddingHorizontal: 13 },
  submitText: { color: colors.accentForeground, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  title: { color: colors.text, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 19, textAlign: 'center' },
});
