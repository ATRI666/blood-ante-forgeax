import { ITEM_IDS, LEVELS, MAX_ITEMS, type ItemId } from './original/game/GameEngine.ts';

export const checkpointKey = 'blood-ante.checkpoint.v1';

interface Checkpoint {
  readonly levelIndex: number;
  readonly carryOver: readonly ItemId[];
  readonly bossCarryOver?: readonly ItemId[];
  readonly runRounds: number;
}

export function readCheckpoint(window: Window | null): Checkpoint | null {
  try {
    const raw = window?.localStorage.getItem(checkpointKey);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('v' in value) || value.v !== 1 || !('levelIndex' in value)) return null;
    const { levelIndex } = value;
    if (typeof levelIndex !== 'number' || !Number.isInteger(levelIndex) || levelIndex < 0 || levelIndex >= LEVELS.length) return null;
    const carryOver = 'carryOver' in value && Array.isArray(value.carryOver)
      ? value.carryOver.filter((item): item is ItemId => ITEM_IDS.includes(item)).slice(0, MAX_ITEMS)
      : [];
    const rounds = 'runRounds' in value ? value.runRounds : 0;
    const runRounds = typeof rounds === 'number' && Number.isInteger(rounds) && rounds >= 0 ? rounds : 0;
    const bossCarryOver = 'bossCarryOver' in value && Array.isArray(value.bossCarryOver)
      ? value.bossCarryOver.filter((item): item is ItemId => ITEM_IDS.includes(item)).slice(0, MAX_ITEMS)
      : [];
    return { levelIndex, carryOver, bossCarryOver, runRounds };
  } catch {
    return null;
  }
}

export function writeCheckpoint(window: Window | null, checkpoint: Checkpoint | null) {
  try {
    if (!checkpoint) window?.localStorage.removeItem(checkpointKey);
    else window?.localStorage.setItem(checkpointKey, JSON.stringify({ v: 1, ...checkpoint }));
  } catch {
    // Storage can be disabled while the game remains playable in memory.
  }
}
