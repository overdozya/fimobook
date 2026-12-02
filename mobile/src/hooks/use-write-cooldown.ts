import { useCallback, useEffect, useState } from 'react';

import { ApiError } from '@/services/api';

export function useWriteCooldown() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => {
      const next = Date.now();
      setNow(next);
      if (next >= until) setUntil(0);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const handle = useCallback((error: unknown) => {
    if (!(error instanceof ApiError) || error.status !== 429) return;
    const current = Date.now();
    setNow(current);
    setUntil(current + (error.retryAfterSeconds ?? 10) * 1000);
  }, []);
  return { handle, remaining: Math.max(0, Math.ceil((until - now) / 1000)) };
}
