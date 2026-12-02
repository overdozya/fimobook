import type { PlayerDetail, PlayerStatKey } from './types';

// 공식 스쿼드메이커 현재 번들의 진화 단계 누적 상승값.
export const EVOLUTION_INCREASES = [0, 2, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34, 39, 48, 60] as const;
export const EVOLUTION_STAGE_INCREASES = [0, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 9, 12] as const;

// FCPLAYER 공개 시뮬레이터가 사용하는 추정 성공률/재료 슬롯 모델. 공식 확률로 취급하지 않는다.
export const EVOLUTION_FULL_GAUGE_SUCCESS_RATES = [0, 100, 100, 100, 100, 100, 100, 60, 50, 40, 30, 24, 18, 12, 4, 2] as const;
export const EVOLUTION_MATERIAL_SLOTS = [0, 1, 2, 3, 4, 5, 6, 6, 6, 6, 6, 6, 9, 9, 9, 9] as const;

export type EvolutionLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;

export function getEvolutionIncrease(level: number) {
  return EVOLUTION_INCREASES[Math.min(15, Math.max(0, Math.trunc(level)))] ?? 0;
}

export function getEvolvedOvr(player: Pick<PlayerDetail, 'ovr'>, level: number) {
  return player.ovr + getEvolutionIncrease(level);
}

export function getEvolvedStat(player: PlayerDetail, key: PlayerStatKey, level: number) {
  const value = player[key];
  return typeof value === 'number' ? value + getEvolutionIncrease(level) : null;
}
