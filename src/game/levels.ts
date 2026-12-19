import {
  BOSS_MAX_HP,
  CAM_PRESETS,
  DEFAULT_LEADERBOARD,
  DOODLE_ARTIFACTS,
  EXTRA_LIFE_INTERVAL,
  SUMMIT_GZ,
  TILE_SIZE,
  type EyePhase,
  type LeaderboardEntry,
  type LevelDefinition,
  type TileDef,
  type TileKind,
} from './types';

export function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

export function buildArenaLevel(levelInput: number): LevelDefinition {
  const level = Math.max(1, Math.min(6, Math.floor(levelInput)));
  const tileMap = new Map<string, TileDef>();
  const add = (gx: number, gz: number, type: TileKind) => {
    const k = tileKey(gx, gz);
    if (!tileMap.has(k)) {
      tileMap.set(k, { gx, gz, type });
    }
  };

  // Launchpad (always 3x3 wide safe gold deck facing clear path north)
  for (let gx = -1; gx <= 1; gx++) {
    for (let gz = 5; gz <= 7; gz++) {
      add(gx, gz, 'gold');
    }
  }

  let name = 'Twin Bridges';
  let subtitle = 'Turn every red tile blue. Left beacon warps sectors.';
  const enemies: LevelDefinition['enemies'] = [];
  let landBuilder = false;
  let hasTransporter = false;
  let transporterPos: { x: number; z: number } | undefined;

  if (level === 1) {
    name = 'Twin Bridges';
    subtitle = 'Turn every red tile blue. Left beacon warps sectors.';
    for (let gz = -7; gz <= 4; gz++) {
      add(0, gz, gz % 2 === 0 ? 'red' : 'blue');
      if (gz >= -5 && gz <= 2) {
        add(-3, gz, 'red');
        add(3, gz, 'red');
      }
    }
    // Make launchpad link wide and welcoming for the transporter too
    add(-2, 2, 'green');
    add(-1, 2, 'green');
    add(1, 2, 'green');
    add(2, 2, 'green');
    add(-2, -5, 'green');
    add(-1, -5, 'green');
    add(1, -5, 'green');
    add(2, -5, 'green');
    add(-2, 5, 'green');
    add(-3, 4, 'green');
    add(-3, 3, 'green');
    add(0, -8, 'green');
    enemies.push({ type: 'bird', x: -6, z: -4 });
    enemies.push({ type: 'bird', x: 6, z: -10 });
    hasTransporter = true;
    transporterPos = { x: -3 * TILE_SIZE, z: 4 * TILE_SIZE };
  } else if (level === 2) {
    name = 'Void Pillars';
    subtitle = 'Jump over gaps to forge glowing blue bridge tiles.';
    landBuilder = true;
    for (let gz = 2; gz <= 4; gz++) add(0, gz, 'blue');
    (
      [
        [-3, 1],
        [3, 1],
        [0, -1],
        [-3, -3],
        [3, -3],
        [0, -5],
        [-2, -7],
        [2, -7],
      ] as const
    ).forEach(([x, z]) => add(x, z, 'red'));
    add(0, -8, 'green');
    enemies.push({ type: 'bird', x: 0, z: -6 });
  } else if (level === 3) {
    name = 'Turbine Arena';
    subtitle = 'Dodge the full-width spinning plasma turbine.';
    for (let gz = -7; gz <= 4; gz++) {
      for (let gx = -2; gx <= 2; gx++) {
        add(gx, gz, gx === 0 ? 'blue' : gz % 2 === 0 ? 'red' : 'blue');
      }
    }
    add(0, -8, 'green');
    enemies.push({ type: 'roller', x: 0, z: -12 });
  } else if (level === 4) {
    name = 'Chasm Gates';
    subtitle = 'Flank the stealth interceptors patrolling the gates.';
    for (let gz = -7; gz <= 4; gz++) {
      add(-3, gz, gz % 2 === 0 ? 'red' : 'blue');
      add(3, gz, gz % 2 === 0 ? 'red' : 'blue');
      if (gz % 3 === 0 || gz >= 2) add(0, gz, 'green');
    }
    [-2, -1, 1, 2].forEach((gx) => {
      add(gx, 0, 'blue');
      add(gx, -6, 'blue');
    });
    add(0, -8, 'green');
    enemies.push({ type: 'bird', x: -6, z: -4 });
    enemies.push({ type: 'interceptor', x: 5, z: -10 });
  } else if (level === 5) {
    name = 'Geodesic Boulders';
    subtitle = 'Faster Eye cycle. Navigate the armored rolling mines.';
    for (let gz = -7; gz <= 4; gz++) {
      for (let gx = -3; gx <= 3; gx++) {
        add(gx, gz, (gx + gz) % 2 === 0 ? 'red' : 'blue');
      }
    }
    add(0, -8, 'green');
    enemies.push({ type: 'geodesic', x: -4, z: -2 });
    enemies.push({ type: 'geodesic', x: 4, z: -10 });
  } else {
    name = 'Blue Fortress';
    subtitle = 'Final citadel. Break the shield and destroy Big Brother.';
    for (let gz = -7; gz <= 4; gz++) {
      for (let gx = -3; gx <= 3; gx++) {
        add(gx, gz, Math.abs(gx) >= 2 || gz === -6 ? 'red' : 'blue');
      }
    }
    add(0, -8, 'green');
    enemies.push({ type: 'bird', x: -6, z: -6 });
    enemies.push({ type: 'interceptor', x: 6, z: -4 });
    enemies.push({ type: 'geodesic', x: 0, z: -8 });
  }

  // Summit gold deck (wide enough for dramatic victory leap)
  add(0, SUMMIT_GZ, 'gold');

  const eyeClosedDuration = level >= 6 ? 2.8 : level >= 5 ? 3.2 : 4.2;
  const eyeWarningDuration = level >= 5 ? 1.0 : 1.25;
  const eyeRedDuration = level >= 5 ? 2.5 : 2.15;

  return {
    level,
    name,
    subtitle,
    tiles: Array.from(tileMap.values()),
    enemies,
    summitGz: SUMMIT_GZ,
    eyeClosedDuration,
    eyeWarningDuration,
    eyeRedDuration,
    landBuilder,
    hasTransporter,
    transporterPos,
  };
}
