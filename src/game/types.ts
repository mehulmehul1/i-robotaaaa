export type GameEra = 'aaa' | 'classic';
export type GameMode = 'title' | 'arena' | 'space' | 'doodle';
export type ShellState = 'title' | 'playing' | 'paused' | 'gameover';
export type EyePhase = 'closed' | 'opening' | 'red';
export type TileKind = 'red' | 'blue' | 'green' | 'gold';
export type EnemyKind = 'bird' | 'roller' | 'interceptor' | 'geodesic';

export interface CameraPreset {
  label: string;
  mult: number;
  y: number;
  z: number;
  fov: number;
}

export const TILE_SIZE = 2.1;
export const SUMMIT_GZ = -9;
export const MAX_SECTOR = 6;
export const EXTRA_LIFE_INTERVAL = 20000;
export const DOODLE_DURATION_SEC = 180;
export const BOSS_MAX_HP = 12;

export const CAM_PRESETS: readonly CameraPreset[] = [
  { label: '1x', mult: 1, y: 17.5, z: 18.5, fov: 56 },
  { label: '2x', mult: 2, y: 12.2, z: 12.8, fov: 54 },
  { label: '3x', mult: 3, y: 7.4, z: 8.2, fov: 58 },
];

export interface LeaderboardEntry {
  n: string;
  s: number;
}

export interface RunSnapshot {
  outcome: 'gameover' | 'victory';
  score: number;
  bestScore: number;
  sector: number;
  redsCleared: number;
  comboBest: number;
  modeReached: string;
  bossHpRemaining: number;
}

export interface CalloutState {
  visible: boolean;
  main: string;
  sub: string;
  tone: 'cyan' | 'red' | 'amber' | 'green';
}

export interface DoodleState {
  artifactIndex: number;
  artifactName: string;
  paint: boolean;
  spin: boolean;
  timerSec: number;
  trailCount: number;
}

export interface TelemetryStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  isSoftwareGl: boolean;
  webGpuAvailable: boolean;
}

export type CameraViewMode = 'cabinet' | 'fullscreen';
export type CabinetFraming = 'focus' | 'full' | 'play';

export interface HudSnapshot {
  era: GameEra;
  mode: GameMode;
  shellState: ShellState;
  cameraView: CameraViewMode;
  cabinetFraming: CabinetFraming;
  cabinetSheetsLoaded: [boolean, boolean, boolean];
  score: number;
  bestScore: number;
  sector: number;
  sectorName: string;
  redsLeft: number;
  redsTotal: number;
  lives: number;
  maxLives: number;
  combo: number;
  camIdx: number;
  camLabel: string;
  eyeState: EyePhase;
  eyeProgress: number; // 0..1 remaining ratio in current phase
  shieldBroken: boolean;
  muted: boolean;
  crtEnabled: boolean;
  touchEnabled: boolean;
  spaceTimer: number;
  spaceBossMode: boolean;
  bossHp: number;
  bossMaxHp: number;
  warpOpen: boolean;
  gameover: RunSnapshot | null;
  leaderboard: LeaderboardEntry[];
  callout: CalloutState;
  doodle: DoodleState;
  telemetry: TelemetryStats;
}

export interface TileDef {
  gx: number;
  gz: number;
  type: TileKind;
}

export interface EnemySpawn {
  type: EnemyKind;
  x: number;
  z: number;
}

export interface LevelDefinition {
  level: number;
  name: string;
  subtitle: string;
  tiles: TileDef[];
  enemies: EnemySpawn[];
  summitGz: number;
  eyeClosedDuration: number;
  eyeWarningDuration: number;
  eyeRedDuration: number;
  landBuilder: boolean;
  hasTransporter: boolean;
  transporterPos?: { x: number; z: number };
}

export const DOODLE_ARTIFACTS: readonly string[] = [
  'Robot #1984',
  'Dyson Eye',
  'Chrome Torus Reactor',
  'Space Colossus',
  'Star Cluster',
  'Geodesic Core',
];

export const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [
  { n: 'ATR', s: 25000 },
  { n: 'DVT', s: 18400 },
  { n: 'ROB', s: 12000 },
];
