export interface PlayerClass {
  id: string;
  name: string;
  imageUrl: string | null;
}

export interface PlayerSummary {
  cid: number;
  pid: number;
  classes: PlayerClass[];
  playerKor: string;
  playerEng: string | null;
  ovr: number;
  position: string;
  team: string | null;
  league: string | null;
  nation: string | null;
  pimage: string | null;
  bimage: string | null;
  assets: PlayerAssets;
  cardTheme: CardVisualTheme;
  tradeable: boolean;
  n8Price0: number;
  priceLevel: number;
  price: number;
  playStyleSlotMaxLevels?: number[] | number;
  staticPlayStyles?: string[];
  staticPlayStyles_org?: string[];
  staticPlayStylesOrg?: string[];
  height?: number;
  weight?: number;
  mainFoot?: number;
  weakFoot?: number;
  skillMovesName?: string;
  bodyType?: string;
  subPositions?: string[];
}

export interface PlayerSearchPage {
  players: PlayerSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface PlayerPriceHistoryPoint {
  observedAt: string;
  price: number;
}

export interface PlayerPriceRiser {
  changeRate: number;
  currentPrice: number;
  observedAt: string;
  player: PlayerSummary;
  previousPrice: number;
}

export interface FilterOption {
  id: string;
  imageUrl: string | null;
  name: string;
}

export interface PlayerFilterMetadata {
  classes: FilterOption[];
  nations: FilterOption[];
  leagues: FilterOption[];
  traits: FilterOption[];
  playStyles: FilterOption[];
  skillMoves: FilterOption[];
  bodyTypes: FilterOption[];
  skillBoosts: FilterOption[];
}

export interface PlayerSearchFilters {
  classId?: string[];
  foot?: 'right' | 'left' | 'both';
  leagueId?: string[];
  maxHeight?: string;
  maxOvr?: string;
  maxPrice?: string;
  maxWeight?: string;
  minHeight?: string;
  skillMovesGrade?: string[];
  skillMoveName?: string[];
  bodyType?: string[];
  skillBoostId?: string[];
  staminaGrade?: string[];
  minOvr?: string;
  minPrice?: string;
  minWeight?: string;
  nationId?: string[];
  playStyleId?: string[];
  position?: string[];
  priceLevel?: string;
  sort: 'ovrDesc' | 'ovrAsc' | 'priceDesc' | 'priceAsc' | 'nameAsc' | 'diverseDesc';
  teamId?: string[];
  traitId?: string[];
  weakFoot?: string;
  workRate?: string[];
}

export interface PlayerTrait {
  id: string | number;
  name: string;
  iconUrl?: string;
}

export interface PlayerPlayStyle {
  id: string;
  name: string;
  iconUrl?: string;
}

export interface PlayerTrainingLevel {
  iconUrl?: string;
  level: number;
  position: string;
  stats: Partial<Record<PlayerStatKey, number>>;
}

export interface PlayerAssets {
  flag?: string;
  team?: string;
  league?: string;
}

export interface CardVisualTheme {
  ovr: string;
  position: string;
  name: string;
}

export interface PlayerDetail {
  [key: string]: unknown;
  cid: number;
  pid: number;
  classes: PlayerClass[];
  playerKor: string;
  playerEng?: string;
  ovr: number;
  position: string;
  potentialPosition?: string;
  team?: string;
  league?: string;
  nation?: string;
  pimage?: string;
  bimage?: string;
  height?: number;
  weight?: number;
  attWorkRate?: number;
  defWorkRate?: number;
  mainFoot?: number;
  footL?: number;
  footR?: number;
  WFA?: number;
  skillMovesLevel?: number;
  skillMovesName?: string;
  bodyType?: string;
  bodyBuild?: string;
  isUniqueBody?: boolean;
  noTrade?: number;
  Trait?: PlayerTrait[];
  playStyles?: PlayerPlayStyle[];
  staticPlayStyles?: string[];
  staticPlayStyles_org?: string[];
  playStyleSlotMaxLevels?: number[] | number;
  skillStyleId?: string;
  trainingLevels?: PlayerTrainingLevel[];
  skillInfo?: PlayerSkillLevel[];
  skillBoosts?: PlayerSkillBoost[];
  postion2?: string[];
  postionPanalty2?: number;
  postion3?: string[];
  postionPanalty3?: number;
  assets?: PlayerAssets;
  cardTheme?: CardVisualTheme;
}

export interface PlayerSkillLevel {
  id: string;
  lv: number;
}

export interface PlayerSkillBoostLevel {
  level: number;
  stats: Partial<Record<PlayerStatKey, number>>;
  unlocksPotentialPosition?: boolean;
}

export interface PlayerSkillBoost {
  category: 'BASE' | 'ULTIMATE' | 'LEGACY';
  iconUrl?: string;
  id: string;
  levels: PlayerSkillBoostLevel[];
  name: string;
  prerequisite?: { id: string; level: number };
}

export type PlayerStatKey =
  | 'ACC'
  | 'SPD'
  | 'FIN'
  | 'GKD'
  | 'GKK'
  | 'GKP'
  | 'HAN'
  | 'SHO'
  | 'LSA'
  | 'VOL'
  | 'SPA'
  | 'LPA'
  | 'VIS'
  | 'CRO'
  | 'CUR'
  | 'FRK'
  | 'DRI'
  | 'BAC'
  | 'AGI'
  | 'REA'
  | 'REF'
  | 'BAL'
  | 'MRK'
  | 'PEN'
  | 'POS'
  | 'STT'
  | 'SLT'
  | 'AWR'
  | 'HEA'
  | 'STR'
  | 'AGG'
  | 'JMP'
  | 'STA';
