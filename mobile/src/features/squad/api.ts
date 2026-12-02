import { requestJson } from '@/services/api';

import type { SavedSquad, SquadEntry, SquadNumber, SquadPlayerSnapshot, SquadSlotId } from './types';
import type { EvolutionLevel } from '@/features/players/evolution';

export interface ServerSquadPlayer {
  assets?: SquadPlayerSnapshot['assets'];
  bimage?: string;
  cardTheme?: SquadPlayerSnapshot['cardTheme'];
  cid: number;
  evolutionLevel?: number;
  trainingLevel?: number;
  configuredPlayStyles?: string[];
  n8Price0: number;
  ovr: number;
  pid: number;
  pimage?: string;
  playerKor: string;
  position: string;
  potentialPosition?: string;
  skillBoosts?: SquadPlayerSnapshot['skillBoosts'];
  skillInfo?: SquadPlayerSnapshot['skillInfo'];
  skillLevels?: Record<string, number>;
  playStyleSlotMaxLevels?: number[] | number;
  staticPlayStyles?: string[];
  staticPlayStylesOrg?: string[];
  slotId: SquadSlotId;
}

export function toEntry(player: ServerSquadPlayer): SquadEntry {
  const snapshot: SquadPlayerSnapshot = {
    cid: player.cid,
    assets: player.assets,
    bimage: player.bimage,
    cardTheme: player.cardTheme,
    n8Price0: player.n8Price0,
    ovr: player.ovr,
    pid: player.pid,
    pimage: player.pimage,
    playerKor: player.playerKor,
    position: player.position,
    potentialPosition: player.potentialPosition,
    skillBoosts: player.skillBoosts,
    skillInfo: player.skillInfo,
    playStyleSlotMaxLevels: player.playStyleSlotMaxLevels,
    staticPlayStyles: player.staticPlayStyles,
    staticPlayStyles_org: player.staticPlayStylesOrg,
  };
  const evolutionLevel = Number.isInteger(player.evolutionLevel) && player.evolutionLevel! >= 0 && player.evolutionLevel! <= 15
    ? player.evolutionLevel as EvolutionLevel
    : 0;
  return {
    configuredPlayStyles: Array.isArray(player.configuredPlayStyles) ? player.configuredPlayStyles : [],
    evolutionLevel,
    player: snapshot,
    skillLevels: player.skillLevels ?? {},
    slotId: player.slotId,
    trainingLevel: Number.isInteger(player.trainingLevel) && player.trainingLevel! >= 0 && player.trainingLevel! <= 10 ? player.trainingLevel! : 0,
  };
}

interface ServerSavedSquad {
  revision: number;
  formationId: string;
  name: string;
  players: ServerSquadPlayer[];
  slotNumber: SquadNumber;
  visibility: 'PRIVATE' | 'PUBLIC';
}

function toSavedSquad(squad: ServerSavedSquad): SavedSquad {
  return { revision: squad.revision, formationId: squad.formationId, name: squad.name,
    slotNumber: squad.slotNumber, visibility: squad.visibility, entries: squad.players.map(toEntry) };
}

export async function loadServerSquads(token: string, signal?: AbortSignal) {
  const squads = await requestJson<ServerSavedSquad[]>('/api/squads', { token, signal });
  return squads.map(toSavedSquad);
}

export async function saveServerSquad(squad: SavedSquad, token: string, expectedRevision?: number) {
  const saved = await requestJson<ServerSavedSquad>(`/api/squads/${squad.slotNumber}`, {
    body: {
      expectedRevision,
      formationId: squad.formationId,
      name: squad.name,
      visibility: squad.visibility,
      players: squad.entries.map((entry) => ({
      cid: entry.player.cid,
      configuredPlayStyles: entry.configuredPlayStyles,
      evolutionLevel: entry.evolutionLevel,
      trainingLevel: entry.trainingLevel,
      skillLevels: entry.skillLevels,
      slotId: entry.slotId,
      })),
    },
    method: 'PUT',
    token,
  });
  return toSavedSquad(saved);
}
