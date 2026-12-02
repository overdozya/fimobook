import type { CommunityPostSummary } from './types';

export const COMMUNITY_PAGE_SIZE = 20;

interface PostListState {
  posts: CommunityPostSummary[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
}

/** Keeps a failed next page retryable and discards responses from a previous screen/query. */
export function createPostPagination(fetchPage: (page: number, signal: AbortSignal) => Promise<CommunityPostSummary[]>) {
  let state: PostListState = { posts: [], loading: true, loadingMore: false, hasMore: false, error: null };
  let nextPage = 0;
  let pending: AbortController | null = null;
  const listeners = new Set<() => void>();

  function publish(patch: Partial<PostListState>) {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  }

  function cancel() {
    const previous = pending;
    pending = null;
    previous?.abort();
  }

  async function request(append: boolean) {
    if (append && (pending || !state.hasMore)) return;
    cancel();
    const controller = new AbortController();
    pending = controller;
    const page = append ? nextPage : 0;
    if (append) publish({ loadingMore: true, error: null });
    else {
      nextPage = 0;
      publish({ posts: [], loading: true, loadingMore: false, hasMore: false, error: null });
    }

    try {
      const batch = await fetchPage(page, controller.signal);
      if (pending !== controller || controller.signal.aborted) return;
      // New posts can shift offset-based page boundaries while the list is open.
      const posts = new Map((append ? state.posts : []).map((post) => [post.id, post]));
      batch.forEach((post) => posts.set(post.id, post));
      nextPage = page + 1;
      publish({ posts: [...posts.values()], hasMore: batch.length === COMMUNITY_PAGE_SIZE });
    } catch (error) {
      if (pending !== controller || controller.signal.aborted) return;
      publish({ error: error instanceof Error ? error.message : '게시글을 불러오지 못했습니다.' });
    } finally {
      if (pending === controller) {
        pending = null;
        publish({ loading: false, loadingMore: false });
      }
    }
  }

  return {
    cancel,
    getSnapshot: () => state,
    loadMore: () => request(true),
    reload: () => request(false),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
