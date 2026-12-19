import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBossHit,
  applyScore,
  calculateScoreAward,
  canTriggerTransporter,
  checkEnemySphereCollision,
  checkRollerCollision,
  clampInitials,
  formatClock,
  formatScore,
  insertLeaderboardScore,
  isEyeViolation,
  parseLeaderboard,
  shortestAngleDelta,
  stepEyeState,
  wrapDoodleIndex,
} from './rules';
import { buildArenaLevel, tileKey } from './levels';
import { BOSS_MAX_HP, DOODLE_ARTIFACTS } from './types';

test('calculateScoreAward applies camera multiplier and combo ramp', () => {
  assert.equal(calculateScoreAward(100, 0, 0), 100);
  assert.equal(calculateScoreAward(100, 1, 0), 200);
  assert.equal(calculateScoreAward(100, 2, 0), 300);
  // Combo >= 6 gives 1.5x bonus on top of camera multiplier
  assert.equal(calculateScoreAward(100, 1, 6), 300);
  // Combo bonus caps at 2.0x (12+ combo)
  assert.equal(calculateScoreAward(100, 0, 25), 200);
});

test('applyScore awards extra lives across 20k thresholds', () => {
  const res = applyScore(19900, 25000, 3, 20000, 200, 0, 0);
  assert.equal(res.score, 20100);
  assert.equal(res.lives, 4);
  assert.equal(res.nextBonusLife, 40000);
  assert.equal(res.earnedExtraLife, true);
  assert.equal(res.bestScore, 25000);

  const high = applyScore(24900, 25000, 4, 40000, 200, 1, 0);
  assert.equal(high.bestScore, 25300);
});

test('stepEyeState cycles closed -> opening -> red -> closed', () => {
  const cfg = { closedDuration: 4, warningDuration: 1.2, redDuration: 2.2 };

  const stay = stepEyeState('closed', 2.0, 0.5, cfg);
  assert.equal(stay.phase, 'closed');
  assert.equal(stay.timer, 1.5);
  assert.equal(stay.enteredWarning, false);

  const warn = stepEyeState('closed', 0.1, 0.2, cfg);
  assert.equal(warn.phase, 'opening');
  assert.equal(warn.enteredWarning, true);
  assert.equal(warn.progress, 1);

  const red = stepEyeState('opening', 0.05, 0.1, cfg);
  assert.equal(red.phase, 'red');
  assert.equal(red.enteredRed, true);

  const closed = stepEyeState('red', 0.1, 0.2, cfg);
  assert.equal(closed.phase, 'closed');
  assert.equal(closed.enteredClosed, true);
});

test('isEyeViolation enforces jumping and airborne grace rules', () => {
  assert.equal(isEyeViolation('closed', true, true, 2.0, 0), false);
  assert.equal(isEyeViolation('opening', true, true, 2.0, 0), false);
  // Attempting a jump while red is instant violation
  assert.equal(isEyeViolation('red', true, false, 0, 0.01), true);
  // Airborne during grace window (< 0.32s) allows landing safely
  assert.equal(isEyeViolation('red', false, true, 1.2, 0.15), false);
  // Staying airborne high after grace window triggers violation
  assert.equal(isEyeViolation('red', false, true, 1.2, 0.5), true);
  // Standing grounded while red is completely safe
  assert.equal(isEyeViolation('red', false, false, 0, 1.5), false);
});

test('checkRollerCollision catches player across full 4-unit drum width', () => {
  assert.equal(checkRollerCollision(0, 0, 0, 0, 1.15, 0), true);
  // Outer edge of drum (x = 1.9) must still collide!
  assert.equal(checkRollerCollision(1.9, 0, 0, 0, 1.15, 0), true);
  assert.equal(checkRollerCollision(-1.9, 0, 0, 0, 1.15, 0), true);
  // Far outside drum width misses
  assert.equal(checkRollerCollision(3.2, 0, 0, 0, 1.15, 0), false);
  // High jump safely over roller misses
  assert.equal(checkRollerCollision(0, 2.5, 0, 0, 1.15, 0), false);
});

test('checkEnemySphereCollision accurately checks proximity', () => {
  assert.equal(checkEnemySphereCollision(0, 0.5, 0, 0.5, 1.0, 0.5), true);
  assert.equal(checkEnemySphereCollision(5, 0.5, 0, 0.5, 1.0, 0.5), false);
});

test('buildArenaLevel produces valid 6 sectors with red tiles and summit', () => {
  for (let lvl = 1; lvl <= 6; lvl++) {
    const def = buildArenaLevel(lvl);
    assert.equal(def.level, lvl);
    const keys = new Set(def.tiles.map((t) => tileKey(t.gx, t.gz)));
    assert.ok(keys.has(tileKey(0, 6)), `Sector ${lvl} launchpad center missing`);
    assert.ok(keys.has(tileKey(0, def.summitGz)), `Sector ${lvl} summit missing`);
    const reds = def.tiles.filter((t) => t.type === 'red').length;
    assert.ok(reds >= 4, `Sector ${lvl} should have at least 4 red tiles`);
    // Ensure Sector 1 has a transporter on a reachable green tile
    if (lvl === 1) {
      assert.equal(def.hasTransporter, true);
      assert.ok(def.transporterPos);
    }
  }
});

test('Space-Face Boss HP decrements cleanly to victory', () => {
  let hp = BOSS_MAX_HP;
  for (let i = 0; i < BOSS_MAX_HP - 1; i++) {
    const hit = applyBossHit(hp);
    assert.equal(hit.defeated, false);
    assert.ok(hit.turnTimer > 0);
    hp = hit.hp;
  }
  const kill = applyBossHit(hp);
  assert.equal(kill.hp, 0);
  assert.equal(kill.defeated, true);
  assert.equal(kill.bonusPoints, 3000);
});

test('parseLeaderboard handles invalid JSON and inserts sorted top 5', () => {
  const fallback = parseLeaderboard('{broken');
  assert.equal(fallback.length, 3);
  const updated = insertLeaderboardScore(fallback, 'abc!!', 99999);
  assert.equal(updated[0].n, 'ABC');
  assert.equal(updated[0].s, 99999);
  assert.ok(updated.length <= 5);
  assert.equal(clampInitials('  '), 'ATR');
});

test('utility helpers format clocks, scores, wrap indices, angles, and transporter cooldown', () => {
  assert.equal(formatClock(180), '3:00');
  assert.equal(formatClock(65), '1:05');
  assert.equal(formatScore(420), '000420');
  assert.equal(wrapDoodleIndex(-1), DOODLE_ARTIFACTS.length - 1);
  assert.equal(wrapDoodleIndex(DOODLE_ARTIFACTS.length), 0);
  assert.ok(Math.abs(shortestAngleDelta(0.1, Math.PI * 2 - 0.1) + 0.2) < 1e-6);
  assert.equal(canTriggerTransporter(0, 0, 0.5, 0.5, 1.0), false);
  assert.equal(canTriggerTransporter(0, 0, 0.5, 0.5, 0), true);
  assert.equal(canTriggerTransporter(5, 5, 0, 0, 0), false);
});
