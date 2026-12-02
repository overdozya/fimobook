import { requestJson } from '@/services/api';

import type { PrimeExchangeEntry } from './types';

export function getPrimeExchangeEntries(signal?: AbortSignal) {
  return requestJson<PrimeExchangeEntry[]>('/api/tools/prime-exchange', signal);
}
