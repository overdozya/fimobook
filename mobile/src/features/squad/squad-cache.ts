interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** Serialize cache writes with account deletion, including writes already inside native storage. */
export function createSquadCache(storage: Storage) {
  const queues = new Map<string, Promise<void>>();
  const deleted = new Set<string>();

  const enqueue = (key: string, action: () => Promise<void>) => {
    const work = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(action);
    queues.set(key, work);
    void work.finally(() => { if (queues.get(key) === work) queues.delete(key); }).catch(() => undefined);
    return work;
  };

  return {
    async read(key: string) {
      if (deleted.has(key)) return null;
      await queues.get(key)?.catch(() => undefined);
      if (deleted.has(key)) return null;
      const value = await storage.getItem(key);
      return deleted.has(key) ? null : value;
    },
    write(key: string, value: string) {
      if (deleted.has(key)) return Promise.resolve();
      return enqueue(key, async () => {
        if (!deleted.has(key)) await storage.setItem(key, value);
      });
    },
    purge(key: string) {
      // Revocation happens before waiting, so delayed responses from the old account cannot rewrite it.
      deleted.add(key);
      return enqueue(key, () => storage.removeItem(key));
    },
  };
}
