import type { PlayerDetail, PlayerStatKey } from './types';

export type TrainingLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export function normalizeTrainingLevel(level: unknown): TrainingLevel {
  const numericLevel = Number(level);
  return Math.min(10, Math.max(0, Math.trunc(Number.isFinite(numericLevel) ? numericLevel : 0))) as TrainingLevel;
}

export function getTrainingStatBoost(player: Pick<PlayerDetail, 'trainingLevels'>, key: PlayerStatKey, level: number) {
  const normalizedLevel = normalizeTrainingLevel(level);
  return (player.trainingLevels ?? [])
    .filter((training) => training.level <= normalizedLevel)
    .reduce((total, training) => total + (training.stats[key] ?? 0), 0);
}

export function trainingIconUrl(player: Pick<PlayerDetail, 'trainingLevels'>, level: number) {
  const normalizedLevel = normalizeTrainingLevel(level);
  if (normalizedLevel === 0) {
    return '/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/ui/element/playercard/TrainingIcon/0.png';
  }
  return player.trainingLevels?.find((training) => training.level === normalizedLevel)?.iconUrl;
}
