const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createPostPagination, COMMUNITY_PAGE_SIZE } = load('src/features/community/post-pagination.ts');

const posts = (start, count = COMMUNITY_PAGE_SIZE) => Array.from({ length: count }, (_, index) => ({ id: start + index, title: `게시글 ${start + index}` }));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('community API sends requested page/size, encodes the keyword and retains old callers defaults', async () => {
  const calls = [];
  const api = load('src/features/community/api.ts', {
    '@/services/api': { requestJson: async (url, options) => { calls.push({ url, options }); return []; } },
    '@/features/squad/api': { toEntry: (entry) => entry },
  });
  const controller = new AbortController();
  await api.getCommunityPosts('QUESTION', 'latest', controller.signal, 'test-token', '  손흥민 & 팀  ', 3, 20);
  const url = new URL(calls[0].url, 'https://example.test');
  assert.equal(url.searchParams.get('page'), '3');
  assert.equal(url.searchParams.get('size'), '20');
  assert.equal(url.searchParams.get('q'), '손흥민 & 팀');
  assert.equal(url.searchParams.get('category'), 'QUESTION');
  assert.equal(calls[0].options.signal, controller.signal);
  assert.equal(calls[0].options.token, 'test-token');
  await api.getCommunityPosts('ALL', 'popular');
  assert.equal(new URL(calls[1].url, 'https://example.test').searchParams.get('size'), '50');
  assert.equal(new URL(calls[1].url, 'https://example.test').searchParams.get('page'), '0');
});

test('loads beyond the old 50-post limit, deduplicates moving page boundaries and stops on a short page', async () => {
  const pages = [];
  const list = createPostPagination(async (page) => {
    pages.push(page);
    return page === 0 ? posts(1) : page === 1 ? posts(20) : page === 2 ? posts(40) : [];
  });
  await list.reload();
  await list.loadMore();
  await list.loadMore();
  assert.equal(list.getSnapshot().posts.length, 59);
  assert.equal(new Set(list.getSnapshot().posts.map((post) => post.id)).size, 59);
  await list.loadMore();
  assert.equal(list.getSnapshot().hasMore, false);
  await list.loadMore();
  assert.deepEqual(pages, [0, 1, 2, 3]);
});

test('a failed next page keeps displayed posts and retries the same page without duplicate in-flight work', async () => {
  const next = deferred();
  const requested = [];
  const list = createPostPagination(async (page) => {
    requested.push(page);
    return page === 0 ? posts(1) : requested.length === 2 ? next.promise : posts(21, 1);
  });
  await list.reload();
  const pending = list.loadMore();
  await list.loadMore();
  assert.deepEqual(requested, [0, 1]);
  next.reject(new Error('네트워크 연결을 확인해주세요.'));
  await pending;
  assert.equal(list.getSnapshot().posts.length, 20);
  assert.equal(list.getSnapshot().error, '네트워크 연결을 확인해주세요.');
  assert.equal(list.getSnapshot().hasMore, true);
  assert.equal(list.getSnapshot().loadingMore, false);
  await list.loadMore();
  assert.deepEqual(requested, [0, 1, 1]);
  assert.equal(list.getSnapshot().posts.length, 21);
  assert.equal(list.getSnapshot().error, null);
  assert.equal(list.getSnapshot().hasMore, false);
});

test('refresh aborts an older response even when its transport ignores cancellation', async () => {
  const first = deferred();
  const second = deferred();
  const signals = [];
  const list = createPostPagination((_, signal) => { signals.push(signal); return signals.length === 1 ? first.promise : second.promise; });
  const oldRequest = list.reload();
  const newRequest = list.reload();
  assert.equal(signals[0].aborted, true);
  first.resolve(posts(1));
  await oldRequest;
  assert.equal(list.getSnapshot().loading, true);
  assert.equal(list.getSnapshot().posts.length, 0);
  second.resolve(posts(101, 2));
  await newRequest;
  assert.deepEqual(list.getSnapshot().posts.map((post) => post.id), [101, 102]);
  assert.equal(list.getSnapshot().hasMore, false);
});

test('leaving a screen cancels work and a late failure cannot replace results from the next focus', async () => {
  const previous = deferred();
  let signal;
  let requests = 0;
  const list = createPostPagination((_, currentSignal) => {
    requests++;
    signal = currentSignal;
    return requests === 1 ? previous.promise : Promise.resolve(posts(201, 1));
  });
  const pending = list.reload();
  list.cancel();
  assert.equal(signal.aborted, true);
  await list.reload();
  previous.reject(new Error('old request failure'));
  await pending;
  assert.equal(list.getSnapshot().error, null);
  assert.equal(list.getSnapshot().posts[0].id, 201);
  assert.equal(list.getSnapshot().loading, false);
});

test('an initial failure can be retried to a genuine empty result', async () => {
  let attempts = 0;
  const list = createPostPagination(async () => {
    if (++attempts === 1) throw new Error('잠시 후 다시 시도해주세요.');
    return [];
  });
  await list.reload();
  assert.equal(list.getSnapshot().loading, false);
  assert.ok(list.getSnapshot().error);
  await list.reload();
  assert.equal(list.getSnapshot().error, null);
  assert.equal(list.getSnapshot().hasMore, false);
  assert.equal(list.getSnapshot().posts.length, 0);
});
