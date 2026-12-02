import type { AuthResponse, AuthUser } from './types';
import type { StoredSession } from './token-storage';

interface Dependencies {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  remove(): Promise<void>;
  currentUser(token: string): Promise<AuthUser>;
  refresh(refreshToken: string): Promise<AuthResponse>;
  changed(session: StoredSession | null): void;
}

function unauthorized(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 401;
}

function userFrom(response: AuthUser): AuthUser {
  return { userId: response.userId, email: response.email, displayName: response.displayName,
    nicknameChangeRequired: response.nicknameChangeRequired };
}

export function createSessionManager(deps: Dependencies) {
  let session: StoredSession | null = null;
  let revision = 0;
  let refreshWork: Promise<string | null> | null = null;
  let restoreWork: Promise<void> | null = null;
  let storageWork: Promise<void> = Promise.resolve();
  const issuedTokens = new Set<string>();

  function remember(token: string) {
    issuedTokens.add(token);
    if (issuedTokens.size > 8) issuedTokens.delete(issuedTokens.values().next().value!);
  }

  function write(expected: number, value: StoredSession | null) {
    const work = storageWork.catch(() => undefined).then(async () => {
      if (revision !== expected) return;
      if (value) await deps.save(value);
      else await deps.remove();
    });
    storageWork = work;
    return work;
  }

  function publish(value: StoredSession | null) {
    session = value;
    if (value) remember(value.token);
    deps.changed(value);
  }

  async function clear(expectedRevision?: number) {
    if (expectedRevision !== undefined && revision !== expectedRevision) return;
    revision += 1;
    issuedTokens.clear();
    refreshWork = null;
    publish(null);
    await write(revision, null);
  }

  async function accept(response: AuthResponse) {
    const expected = ++revision;
    const next = { token: response.token, refreshToken: response.refreshToken, user: userFrom(response) };
    issuedTokens.clear();
    await write(expected, next);
    if (revision !== expected) throw new Error('로그인 상태가 변경되었습니다.');
    publish(next);
    return next.user;
  }

  function resolveToken(requested: string) {
    return issuedTokens.has(requested) ? session?.token ?? null : null;
  }

  async function invalidate(requested: string, expectedRevision = revision) {
    // A late response for a previous credential must not log out a new login.
    if (revision === expectedRevision && session?.token === requested && issuedTokens.has(requested)) await clear();
  }

  function refresh(requested: string, expectedRevision = revision): Promise<string | null> {
    if (revision !== expectedRevision) return Promise.resolve(null);
    if (!session || !issuedTokens.has(requested)) return Promise.resolve(null);
    if (session.token !== requested) return Promise.resolve(session.token);
    if (refreshWork) return refreshWork;
    const expected = revision;
    const refreshToken = session.refreshToken;
    const work = (async () => {
      try {
        const response = await deps.refresh(refreshToken);
        if (revision !== expected) return null;
        const next = { token: response.token, refreshToken: response.refreshToken, user: userFrom(response) };
        // Keep the rotated credential in memory even if secure storage is temporarily unavailable.
        publish(next);
        await write(expected, next);
        return revision === expected ? next.token : null;
      } catch (error) {
        if (revision === expected && unauthorized(error)) await clear();
        throw error;
      }
    })().finally(() => { if (refreshWork === work) refreshWork = null; });
    refreshWork = work;
    return work;
  }

  function restore() {
    if (restoreWork) return restoreWork;
    const expected = revision;
    const work = (async () => {
      const stored = session ?? await deps.load();
      if (!stored || revision !== expected) return;
      publish(stored);
      try {
        let user: AuthUser;
        try {
          user = await deps.currentUser(stored.token);
        } catch (error) {
          if (!unauthorized(error)) throw error;
          const renewed = await refresh(stored.token);
          if (!renewed || revision !== expected || !session?.user) return;
          user = session.user;
        }
        if (revision !== expected || !session) return;
        const next = { ...session, user: userFrom(user) };
        publish(next);
        await write(expected, next);
      } catch (error) {
        // Connectivity, timeout and server errors must not destroy a valid login.
        if (revision === expected && unauthorized(error)) await clear();
      }
    })().finally(() => { if (restoreWork === work) restoreWork = null; });
    restoreWork = work;
    return work;
  }

  function updateDisplayName(displayName: string) {
    if (!session?.user) return;
    const next = { ...session, user: { ...session.user, displayName, nicknameChangeRequired: false } };
    publish(next);
    void write(revision, next).catch(() => undefined);
  }

  return { accept, clear, refresh, restore, resolveToken, invalidate, generation: () => revision, updateDisplayName, current: () => session };
}
