import type { ImageSource } from 'expo-image';

export interface UserLevelTier {
  image: ImageSource;
  name: string;
  numeral: string | null;
}

const IMAGES = {
  amateur: require('../../../assets/ui/levels/amateur.png'),
  champion: require('../../../assets/ui/levels/fc-champion.png'),
  legendary: require('../../../assets/ui/levels/legendary.png'),
  pro: require('../../../assets/ui/levels/pro.png'),
  semiPro: require('../../../assets/ui/levels/semi-pro.png'),
  worldClass: require('../../../assets/ui/levels/world-class.png'),
} as const;

const STAGES = ['V', 'IV', 'III', 'II', 'I'] as const;
const LEVELS_PER_TIER = STAGES.length;
const MAX_BADGE_LEVEL = 30;

const TIERS = [
  { image: IMAGES.amateur, name: '아마추어' },
  { image: IMAGES.semiPro, name: '세미프로' },
  { image: IMAGES.pro, name: '프로' },
  { image: IMAGES.worldClass, name: '월드 클래스' },
  { image: IMAGES.legendary, name: '레전더리' },
  { image: IMAGES.champion, name: 'FC 챔피언' },
] as const;

export function userLevelTier(level: number): UserLevelTier {
  const safeLevel = Math.max(1, Math.trunc(level || 1));
  const badgeLevel = Math.min(safeLevel, MAX_BADGE_LEVEL);
  const zeroBasedLevel = badgeLevel - 1;
  const tier = TIERS[Math.floor(zeroBasedLevel / LEVELS_PER_TIER)];
  const numeral = STAGES[zeroBasedLevel % LEVELS_PER_TIER];
  return { image: tier.image, name: `${tier.name} ${numeral}`, numeral };
}
