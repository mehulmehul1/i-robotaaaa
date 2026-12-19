import {
  BOSS_MAX_HP,
  CAM_PRESETS,
  DEFAULT_LEADERBOARD,
  DOODLE_ARTIFACTS,
  EXTRA_LIFE_INTERVAL,
  type EyePhase,
  type LeaderboardEntry,
} from './types';

export interface ScoreResult {
  score: number;
  bestScore: number;
  lives: number;
  nextBonusLife: number;
  earnedExtraLife: boolean;
  pointsAdded: number;
}

export function calculateScoreAward(
  basePoints: number,
  camIdx: number,
  combo: number,
): number {
  const preset = CAM_PRESETS[Math.max(0, Math.min(CAM_PRESETS.length - 1, camIdx))];
  const comboBonus = 1 + Math.min(4, Math.floor(Math.max(0, combo) / 3)) * 0.25;
  return Math.round(Math.max(0, basePoints) * preset.mult * comboBonus);
}

export function applyScore(
  currentScore: number,
  bestScore: number,
  lives: number,
  nextBonusLife: number,
  basePoints: number,
  camIdx: number,
  combo = 0,
): ScoreResult {
  const pointsAdded = calculateScoreAward(basePoints, camIdx, combo);
  const score = currentScore + pointsAdded;
  let updatedLives = lives;
  let updatedNextBonus = nextBonusLife;
  let earnedExtraLife = false;

  while (score >= updatedNextBonus) {
    updatedLives += 1;
    updatedNextBonus += EXTRA_LIFE_INTERVAL;
    earnedExtraLife = true;
  }

  return {
    score,
    bestScore: Math.max(bestScore, score),
    lives: updatedLives,
    nextBonusLife: updatedNextBonus,
    earnedExtraLife,
    pointsAdded,
  };
}

export interface EyeTimingConfig {
  closedDuration: number;
  warningDuration: number;
  redDuration: number;
}

export interface EyeStepResult {
  phase: EyePhase;
  timer: number;
  progress: number;
  enteredWarning: boolean;
  enteredRed: boolean;
  enteredClosed: boolean;
}

export function getEyePhaseDuration(phase: EyePhase, cfg: EyeTimingConfig): number {
  if (phase === 'closed') return cfg.closedDuration;
  if (phase === 'opening') return cfg.warningDuration;
  return cfg.redDuration;
}

export function stepEyeState(
  phase: EyePhase,
  timer: number,
  dt: number,
  cfg: EyeTimingConfig,
): EyeStepResult {
  let nextPhase = phase;
  let nextTimer = timer - Math.max(0, dt);
  let enteredWarning = false;
  let enteredRed = false;
  let enteredClosed = false;

  if (nextTimer <= 0) {
    if (phase === 'closed') {
      nextPhase = 'opening';
      nextTimer = cfg.warningDuration;
      enteredWarning = true;
    } else if (phase === 'opening') {
      nextPhase = 'red';
      nextTimer = cfg.redDuration;
      enteredRed = true;
    } else {
      nextPhase = 'closed';
      nextTimer = cfg.closedDuration;
      enteredClosed = true;
    }
  }

  const total = Math.max(0.01, getEyePhaseDuration(nextPhase, cfg));
  const progress = Math.max(0, Math.min(1, nextTimer / total));

  return { phase: nextPhase, timer: nextTimer, progress, enteredWarning, enteredRed, enteredClosed };
}

/**
 * Red Eye Law: jumping OR remaining airborne high off the deck when the Eye is RED violates the law.
 * A tiny grace window after entering RED lets players finish landing if they're already almost touching down.
 */
export function isEyeViolation(
  eyePhase: EyePhase,
  attemptedJump: boolean,
  isAirborne: boolean,
  playerY: number,
  redElapsedSec: number,
): boolean {
  if (eyePhase !== 'red') return false;
  if (attemptedJump) return true;
  if (isAirborne && playerY > 0.45 && redElapsedSec > 0.32) return true;
  return false;
}

/**
 * Wide-drum collision check for the rolling Plasma Turbine (spans ~4.0 units wide along X, radius ~1.15).
 */
export function checkRollerCollision(
  px: number,
  py: number,
  pz: number,
  rx: number,
  ry: number,
  rz: number,
  halfWidth = 2.05,
  radius = 1.15,
): boolean {
  const dx = Math.abs(px - rx);
  if (dx > halfWidth + 0.4) return false;
  const dy = py + 0.75 - ry;
  const dz = pz - rz;
  return Math.hypot(dy, dz) < radius + 0.45;
}

export function checkEnemySphereCollision(
  px: number,
  py: number,
  pz: number,
  ex: number,
  ey: number,
  ez: number,
  horizRadius = 1.35,
  vertHalf = 1.5,
): boolean {
  return Math.hypot(px - ex, pz - ez) < horizRadius && Math.abs(py + 0.75 - ey) < vertHalf;
}

export function wrapDoodleIndex(index: number): number {
  const n = DOODLE_ARTIFACTS.length;
  return ((index % n) + n) % n;
}

export function clampInitials(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return cleaned.length > 0 ? cleaned : 'ATR';
}

export function parseLeaderboard(raw: string | null): LeaderboardEntry[] {
  if (!raw) return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
    const valid = parsed
      .filter(
        (e): e is LeaderboardEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof e.n === 'string' &&
          typeof e.s === 'number' &&
          Number.isFinite(e.s),
      )
      .map((e) => ({ n: clampInitials(e.n), s: Math.max(0, Math.round(e.s)) }));
    return valid.length > 0 ? valid.slice(0, 5) : DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
  } catch {
    return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
  }
}

export function insertLeaderboardScore(
  board: LeaderboardEntry[],
  initials: string,
  score: number,
): LeaderboardEntry[] {
  const next = [
    ...board.map((e) => ({ ...e })),
    { n: clampInitials(initials), s: Math.max(0, Math.round(score)) },
  ];
  next.sort((a, b) => b.s - a.s);
  return next.slice(0, 5);
}

export interface BossHitResult {
  hp: number;
  defeated: boolean;
  turnTimer: number;
  bonusPoints: number;
}

export function applyBossHit(currentHp: number, maxHp = BOSS_MAX_HP): BossHitResult {
  const nextHp = Math.max(0, currentHp - 1);
  const defeated = nextHp === 0;
  return {
    hp: nextHp,
    defeated,
    turnTimer: defeated ? 0 : 1.05,
    bonusPoints: defeated ? 3000 : 250 + Math.round((maxHp - nextHp) * 25),
  };
}

export function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatScore(score: number): string {
  return String(Math.max(0, Math.floor(score))).padStart(6, '0');
}

export function shortestAngleDelta(current: number, target: number): number {
  const tau = Math.PI * 2;
  return (((target - current + Math.PI) % tau) + tau) % tau - Math.PI;
}

export function canTriggerTransporter(
  px: number,
  pz: number,
  tx: number,
  tz: number,
  cooldownSec: number,
): boolean {
  if (cooldownSec > 0) return false;
  return Math.hypot(px - tx, pz - tz) < 1.75;
}
