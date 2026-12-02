import type { PlayerDetail, PlayerSkillBoost, PlayerStatKey } from './types';

export type SkillLevelSelection = Record<string, number>;

export function initialSkillLevels(player: PlayerDetail): SkillLevelSelection {
  return Object.fromEntries((player.skillInfo ?? []).map((skill) => [String(skill.id), Number(skill.lv) || 0]));
}

export function skillPointsUsed(selection: SkillLevelSelection) {
  return Object.values(selection).reduce((sum, level) => sum + Math.max(0, Number(level) || 0), 0);
}

export function trimSkillLevelsToBudget(
  boosts: PlayerSkillBoost[],
  selection: SkillLevelSelection,
  budget: number,
) {
  const next = { ...selection };
  let excess = skillPointsUsed(next) - budget;
  for (const skill of [...boosts].reverse()) {
    if (excess <= 0) break;
    const removable = Math.min(next[skill.id] ?? 0, excess);
    next[skill.id] = (next[skill.id] ?? 0) - removable;
    excess -= removable;
  }
  return normalizeSkillPrerequisites(boosts, next);
}

export function normalizeSkillPrerequisites(
  boosts: PlayerSkillBoost[],
  selection: SkillLevelSelection,
) {
  const next = { ...selection };
  let changed = true;
  while (changed) {
    changed = false;
    for (const skill of boosts) {
      const prerequisite = skill.prerequisite;
      if (prerequisite && (next[skill.id] ?? 0) > 0 && (next[prerequisite.id] ?? 0) < prerequisite.level) {
        next[skill.id] = 0;
        changed = true;
      }
    }
  }
  return next;
}

export function isSkillUnlocked(skill: PlayerSkillBoost, selection: SkillLevelSelection) {
  return !skill.prerequisite || (selection[skill.prerequisite.id] ?? 0) >= skill.prerequisite.level;
}

export function getSkillStatBoost(
  boosts: PlayerSkillBoost[],
  selection: SkillLevelSelection,
  stat: PlayerStatKey,
) {
  return boosts.reduce((total, skill) => {
    const selectedLevel = selection[skill.id] ?? 0;
    return total + skill.levels
      .filter((level) => level.level <= selectedLevel)
      .reduce((sum, level) => sum + (level.stats[stat] ?? 0), 0);
  }, 0);
}

export function skillMaxLevel(skill: PlayerSkillBoost) {
  return skill.levels.reduce((max, level) => Math.max(max, level.level), 0);
}
