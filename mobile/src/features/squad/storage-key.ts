export function squadStorageKey(userId: number | null) {
  return userId === null ? 'fimobook.squads.v3:guest' : `fimobook.squads.v3:user:${userId}`;
}
