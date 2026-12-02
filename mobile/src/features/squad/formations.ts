import type { SquadEntry, SquadSlotId } from './types';
import { getEvolutionIncrease } from '@/features/players/evolution';

export interface FormationSlot {
  label: string;
  slotId: SquadSlotId;
  x: number;
  y: number;
}

export interface FormationDefinition {
  id: string;
  label: string;
  slots: FormationSlot[];
}

const OUTFIELD_SLOT_IDS: SquadSlotId[] = [
  'lw', 'st', 'rw', 'cm1', 'cdm', 'cm2', 'lb', 'cb1', 'cb2', 'rb',
];

type FormationMarker = readonly [label: string, x: number, y: number];

function formation(id: string, label: string, markers: FormationMarker[]): FormationDefinition {
  const slots = markers.map(([position, x, y], slotIndex) => ({
    label: position,
    slotId: OUTFIELD_SLOT_IDS[slotIndex],
    x,
    y: defensiveLineY(position, y),
  }));
  slots.push({ label: 'GK', slotId: 'gk', x: 50, y: 88 });
  return { id, label, slots };
}

function defensiveLineY(position: string, y: number) {
  if (!['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(position)) return y;
  if (y >= 76) return y - 7;
  if (y >= 70) return y - 3;
  return y;
}

// 공식 포메이션 이미지의 마커를 세로 피치 안전 영역에 옮긴 좌표다.
// 포메이션마다 좌표를 따로 유지해, 같은 줄 수만 보고 다른 전형처럼 보이게 만들지 않는다.
export const FORMATIONS: FormationDefinition[] = [
  formation('433_attack', '4-3-3 어택', [['LW', 24, 20], ['ST', 50, 20], ['RW', 76, 20], ['CAM', 50, 42], ['CM', 28, 46], ['CM', 72, 46], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('442_flat', '4-4-2 플랫', [['ST', 34, 18], ['ST', 66, 18], ['LM', 12, 45], ['CM', 37, 45], ['CM', 63, 45], ['RM', 88, 45], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('343_flat', '3-4-3 플랫', [['LW', 16, 20], ['ST', 50, 18], ['RW', 84, 20], ['LM', 10, 45], ['CM', 37, 45], ['CM', 63, 45], ['RM', 90, 45], ['CB', 24, 76], ['CB', 50, 76], ['CB', 76, 76]]),
  formation('4231_narrow', '4-2-3-1 내로우', [['ST', 50, 18], ['CAM', 31, 40], ['CAM', 50, 40], ['CAM', 69, 40], ['CDM', 12, 47], ['CDM', 88, 47], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('4141_', '4-1-4-1', [['ST', 50, 18], ['LM', 14, 39], ['CM', 35, 40], ['CM', 65, 40], ['RM', 86, 39], ['CDM', 50, 55], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('5221_', '5-2-2-1', [['ST', 50, 18], ['LW', 24, 24], ['RW', 76, 24], ['CM', 37, 48], ['CM', 63, 48], ['LWB', 14, 70], ['CB', 31, 78], ['CB', 50, 70], ['CB', 69, 78], ['RWB', 86, 70]]),
  formation('41212_narrow', '4-1-2-1-2 내로우', [['ST', 35, 22], ['ST', 65, 22], ['CAM', 50, 40], ['CM', 18, 42], ['CM', 82, 42], ['CDM', 50, 60], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('451_', '4-5-1', [['ST', 50, 18], ['CAM', 30, 33], ['CAM', 70, 33], ['LM', 10, 45], ['CM', 50, 45], ['RM', 90, 45], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('4222_', '4-2-2-2', [['ST', 37, 18], ['ST', 63, 18], ['CAM', 18, 37], ['CAM', 82, 37], ['CDM', 39, 45], ['CDM', 61, 45], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('433_', '4-3-3', [['LW', 24, 20], ['ST', 50, 20], ['RW', 76, 20], ['CM', 28, 46], ['CM', 50, 46], ['CM', 72, 46], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('541_holding', '5-4-1 홀딩', [['ST', 50, 18], ['LM', 14, 39], ['CM', 37, 41], ['CM', 63, 41], ['RM', 86, 39], ['LWB', 10, 63], ['CB', 30, 67], ['CB', 50, 67], ['CB', 70, 67], ['RWB', 90, 63]]),
  formation('5212_', '5-2-1-2', [['ST', 35, 18], ['ST', 65, 18], ['CAM', 50, 38], ['CM', 30, 43], ['CM', 70, 43], ['LWB', 10, 65], ['CB', 30, 76], ['CB', 50, 76], ['CB', 70, 76], ['RWB', 90, 65]]),
  formation('451_flat', '4-5-1 플랫', [['ST', 50, 18], ['LM', 10, 41], ['CM', 30, 41], ['CM', 50, 41], ['CM', 70, 41], ['RM', 90, 41], ['LB', 14, 70], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 70]]),
  formation('3511_', '3-5-1-1', [['ST', 35, 19], ['CF', 62, 25], ['LM', 10, 45], ['CM', 30, 45], ['CDM', 50, 47], ['CM', 70, 45], ['RM', 90, 45], ['CB', 28, 78], ['CB', 50, 72], ['CB', 72, 78]]),
  formation('41212_wide', '4-1-2-1-2 와이드', [['ST', 32, 19], ['ST', 68, 19], ['CAM', 50, 35], ['LM', 16, 43], ['RM', 84, 43], ['CDM', 50, 54], ['LB', 14, 70], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 70]]),
  formation('433_holding', '4-3-3 홀딩', [['LW', 24, 23], ['ST', 50, 18], ['RW', 76, 23], ['CM', 28, 46], ['CM', 72, 46], ['CDM', 50, 50], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('352_', '3-5-2', [['ST', 32, 19], ['ST', 65, 19], ['LM', 10, 45], ['CAM', 50, 40], ['CDM', 30, 47], ['CM', 70, 45], ['RM', 90, 45], ['CB', 28, 78], ['CB', 50, 72], ['CB', 72, 78]]),
  formation('433_defend', '4-3-3 디펜드', [['LW', 24, 23], ['ST', 50, 18], ['RW', 76, 23], ['CM', 50, 44], ['CDM', 26, 46], ['CDM', 74, 46], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('532_', '5-3-2', [['ST', 35, 19], ['ST', 65, 19], ['CM', 25, 43], ['CM', 50, 43], ['CM', 75, 43], ['LWB', 10, 65], ['CB', 30, 76], ['CB', 50, 76], ['CB', 70, 76], ['RWB', 90, 65]]),
  formation('4231_wide', '4-2-3-1 와이드', [['ST', 50, 18], ['LM', 10, 42], ['CAM', 50, 39], ['RM', 90, 42], ['CDM', 30, 49], ['CDM', 70, 49], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('442_holding', '4-4-2 홀딩', [['ST', 37, 18], ['ST', 63, 18], ['LM', 14, 40], ['RM', 86, 40], ['CDM', 38, 44], ['CDM', 62, 44], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('4312_', '4-3-1-2', [['ST', 34, 18], ['ST', 66, 18], ['CAM', 50, 33], ['CM', 25, 51], ['CM', 50, 51], ['CM', 75, 51], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('4411_flat', '4-4-1-1 플랫', [['ST', 50, 18], ['CF', 50, 37], ['LM', 10, 45], ['CM', 30, 45], ['CM', 70, 45], ['RM', 90, 45], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('3412_', '3-4-1-2', [['ST', 32, 22], ['ST', 68, 22], ['CAM', 50, 40], ['LM', 10, 45], ['CM', 30, 45], ['CM', 70, 45], ['RM', 90, 45], ['CB', 28, 78], ['CB', 50, 72], ['CB', 72, 78]]),
  formation('343_diamond', '3-4-3 다이아몬드', [['LW', 22, 22], ['ST', 50, 19], ['RW', 80, 22], ['CAM', 63, 43], ['LM', 14, 46], ['RM', 86, 46], ['CDM', 37, 50], ['CB', 28, 78], ['CB', 50, 72], ['CB', 72, 78]]),
  formation('433_false9', '4-3-3 폴스 9', [['LW', 24, 23], ['CF', 50, 29], ['RW', 76, 23], ['CM', 26, 49], ['CDM', 50, 52], ['CM', 74, 49], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('424_', '4-2-4', [['LW', 14, 24], ['ST', 35, 18], ['ST', 65, 18], ['RW', 86, 24], ['CM', 35, 45], ['CM', 65, 45], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('4213_', '4-2-1-3', [['LW', 14, 22], ['ST', 50, 20], ['RW', 86, 22], ['CAM', 50, 40], ['CDM', 30, 48], ['CDM', 70, 48], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('4132_', '4-1-3-2', [['ST', 34, 20], ['ST', 66, 20], ['LM', 14, 43], ['CM', 50, 37], ['RM', 86, 43], ['CDM', 50, 55], ['LB', 14, 78], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 78]]),
  formation('4321_', '4-3-2-1', [['ST', 50, 16], ['LF', 28, 28], ['RF', 72, 28], ['CM', 14, 47], ['CM', 50, 47], ['CM', 86, 47], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('4411_attack', '4-4-1-1 어택', [['ST', 50, 18], ['CAM', 50, 38], ['LM', 14, 46], ['CM', 34, 49], ['CM', 66, 49], ['RM', 86, 46], ['LB', 14, 71], ['CB', 35, 78], ['CB', 65, 78], ['RB', 86, 71]]),
  formation('3142_', '3-1-4-2', [['ST', 32, 19], ['ST', 63, 19], ['LM', 10, 45], ['CM', 30, 45], ['CM', 70, 45], ['RM', 90, 45], ['CDM', 50, 47], ['CB', 28, 78], ['CB', 50, 72], ['CB', 72, 78]]),
  formation('3421_', '3-4-2-1', [['ST', 50, 18], ['LF', 24, 25], ['RF', 76, 25], ['LM', 10, 45], ['CM', 37, 45], ['CM', 63, 45], ['RM', 90, 45], ['CB', 28, 78], ['CB', 50, 72], ['CB', 72, 78]]),
  formation('541_defend', '5-4-1 디펜드', [['ST', 50, 18], ['LM', 11, 41], ['CDM', 37, 45], ['CDM', 63, 45], ['RM', 89, 41], ['LWB', 10, 65], ['CB', 30, 76], ['CB', 50, 76], ['CB', 70, 76], ['RWB', 90, 65]]),
];

export const DEFAULT_FORMATION_ID = '433_holding';

export function getFormationById(id: string | undefined) {
  return FORMATIONS.find((item) => item.id === id) ?? FORMATIONS.find((item) => item.id === DEFAULT_FORMATION_ID)!;
}

export function calculateSquadOvr(entries: SquadEntry[], formationSlots: FormationSlot[]) {
  if (entries.length === 0) return null;
  const slotById = new Map(formationSlots.map((slot) => [slot.slotId, slot]));
  const totalOvr = entries.reduce((sum, entry) => {
    const targetPosition = slotById.get(entry.slotId)?.label ?? entry.player.position;
    return sum + getPositionAdjustedBaseOvr(entry, targetPosition) + getEvolutionIncrease(entry.evolutionLevel);
  }, 0);
  return Math.round(totalOvr / entries.length);
}

const POSITION_PERCENTAGES: Record<string, Record<string, number>> = {
  GK: { GK: 100, RWB: 40, RB: 40, CB: 40, LB: 40, LWB: 40, CDM: 40, RM: 40, CM: 40, LM: 40, CAM: 40, RF: 40, CF: 40, LF: 40, RW: 40, ST: 40, LW: 40 },
  RWB: { GK: 40, RWB: 100, RB: 100, CB: 93, LB: 97, LWB: 97, CDM: 95, RM: 97, CM: 93, LM: 93, CAM: 85, RF: 85, CF: 85, LF: 85, RW: 95, ST: 85, LW: 85 },
  RB: { GK: 40, RWB: 100, RB: 100, CB: 97, LB: 97, LWB: 97, CDM: 95, RM: 95, CM: 93, LM: 93, CAM: 85, RF: 85, CF: 85, LF: 85, RW: 93, ST: 85, LW: 85 },
  CB: { GK: 40, RWB: 93, RB: 97, CB: 100, LB: 97, LWB: 93, CDM: 97, RM: 93, CM: 93, LM: 93, CAM: 85, RF: 85, CF: 85, LF: 85, RW: 85, ST: 85, LW: 85 },
  LB: { GK: 40, RWB: 97, RB: 97, CB: 97, LB: 100, LWB: 100, CDM: 95, RM: 93, CM: 93, LM: 95, CAM: 85, RF: 85, CF: 85, LF: 85, RW: 85, ST: 85, LW: 93 },
  LWB: { GK: 40, RWB: 97, RB: 97, CB: 93, LB: 100, LWB: 100, CDM: 95, RM: 93, CM: 93, LM: 97, CAM: 85, RF: 85, CF: 85, LF: 85, RW: 85, ST: 85, LW: 95 },
  CDM: { GK: 40, RWB: 95, RB: 95, CB: 97, LB: 95, LWB: 95, CDM: 100, RM: 95, CM: 97, LM: 95, CAM: 93, RF: 85, CF: 85, LF: 85, RW: 85, ST: 85, LW: 85 },
  RM: { GK: 40, RWB: 97, RB: 95, CB: 93, LB: 93, LWB: 93, CDM: 95, RM: 100, CM: 95, LM: 97, CAM: 95, RF: 93, CF: 93, LF: 93, RW: 97, ST: 85, LW: 85 },
  CM: { GK: 40, RWB: 93, RB: 93, CB: 93, LB: 93, LWB: 93, CDM: 97, RM: 95, CM: 100, LM: 95, CAM: 97, RF: 93, CF: 93, LF: 93, RW: 85, ST: 85, LW: 85 },
  LM: { GK: 40, RWB: 93, RB: 93, CB: 93, LB: 95, LWB: 97, CDM: 95, RM: 97, CM: 95, LM: 100, CAM: 95, RF: 93, CF: 93, LF: 93, RW: 85, ST: 85, LW: 97 },
  CAM: { GK: 40, RWB: 85, RB: 85, CB: 85, LB: 85, LWB: 85, CDM: 93, RM: 95, CM: 97, LM: 95, CAM: 100, RF: 97, CF: 97, LF: 97, RW: 85, ST: 93, LW: 85 },
  RF: { GK: 40, RWB: 85, RB: 85, CB: 85, LB: 85, LWB: 85, CDM: 85, RM: 93, CM: 93, LM: 93, CAM: 97, RF: 100, CF: 100, LF: 100, RW: 95, ST: 97, LW: 95 },
  CF: { GK: 40, RWB: 85, RB: 85, CB: 85, LB: 85, LWB: 85, CDM: 85, RM: 93, CM: 93, LM: 93, CAM: 97, RF: 100, CF: 100, LF: 100, RW: 95, ST: 97, LW: 95 },
  LF: { GK: 40, RWB: 85, RB: 85, CB: 85, LB: 85, LWB: 85, CDM: 85, RM: 93, CM: 93, LM: 93, CAM: 97, RF: 100, CF: 100, LF: 100, RW: 95, ST: 97, LW: 95 },
  RW: { GK: 40, RWB: 95, RB: 93, CB: 85, LB: 85, LWB: 85, CDM: 85, RM: 97, CM: 85, LM: 85, CAM: 85, RF: 95, CF: 95, LF: 95, RW: 100, ST: 95, LW: 97 },
  ST: { GK: 40, RWB: 85, RB: 85, CB: 85, LB: 85, LWB: 85, CDM: 85, RM: 85, CM: 85, LM: 85, CAM: 93, RF: 97, CF: 97, LF: 97, RW: 95, ST: 100, LW: 95 },
  LW: { GK: 40, RWB: 85, RB: 85, CB: 85, LB: 93, LWB: 95, CDM: 85, RM: 85, CM: 85, LM: 97, CAM: 85, RF: 95, CF: 95, LF: 95, RW: 97, ST: 95, LW: 100 },
};

function potentialPositionPercentage(entry: SquadEntry) {
  const skills = entry.player.skillBoosts ?? [];
  const isLegacy = skills.some((skill) => skill.category === 'LEGACY');
  if (isLegacy) {
    const points = Object.values(entry.skillLevels).reduce((sum, level) => sum + (Number(level) || 0), 0);
    return points >= 9 ? 100 : points >= 6 ? 99 : points >= 3 ? 98 : 0;
  }
  const ultimateCount = skills.filter((skill) => skill.category === 'ULTIMATE' && (entry.skillLevels[skill.id] ?? 0) >= 1).length;
  return ultimateCount >= 3 ? 100 : ultimateCount === 2 ? 99 : ultimateCount === 1 ? 98 : 0;
}

export function getPositionAdjustedBaseOvr(entry: SquadEntry, targetPosition: string) {
  const primary = entry.player.position.replace(/[0-9]/g, '');
  const target = targetPosition.replace(/[0-9]/g, '');
  let percentage = POSITION_PERCENTAGES[primary]?.[target] ?? 100;
  const potentialPositions = (entry.player.potentialPosition ?? '').split(/\s+/).filter(Boolean);
  if (potentialPositions.some((position) => position.replace(/[0-9]/g, '') === target)) {
    percentage = Math.max(percentage, potentialPositionPercentage(entry));
  }
  return percentage >= 100 ? entry.player.ovr : Math.floor(entry.player.ovr * percentage / 100);
}
