import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { DualAudioEngine } from './audio';
import { STUDIO_CAM_PRESETS, STUDIO_CRT_ASPECT, StudioCabinet, type StudioCamPreset, type StudioCabinetState } from './studioCabinet';
import {
  DOODLE_BOUNDS_X,
  DOODLE_BOUNDS_Y_MAX,
  DOODLE_BOUNDS_Y_MIN,
  DOODLE_BOUNDS_Z,
  DoodleTrailPool,
} from './doodleTrails';
import {
  animateRobotPose,
  createSharedEntityGeometries,
  EntityFactory,
  type DualNodeEntry,
  type EyeRig,
  type SharedEntityGeometries,
  type TileMeshes,
} from './entities';
import { PooledFxSystem } from './fx';
import { buildArenaLevel, tileKey } from './levels';
import {
  createGasGiantMaterial,
  createMaterialLibrary,
  createNebulaMaterial,
  type MaterialLibrary,
} from './materials';
import {
  applyBossHit,
  applyScore,
  canTriggerTransporter,
  checkEnemySphereCollision,
  checkRollerCollision,
  insertLeaderboardScore,
  isEyeViolation,
  parseLeaderboard,
  shortestAngleDelta,
  stepEyeState,
  wrapDoodleIndex,
} from './rules';
import { createTextureBundle, type TextureBundle } from './textures';
import {
  BOSS_MAX_HP,
  CAM_PRESETS,
  DOODLE_ARTIFACTS,
  DOODLE_DURATION_SEC,
  SUMMIT_GZ,
  TILE_SIZE,
  type CabinetFraming,
  type CalloutState,
  type CameraViewMode,
  type EnemyKind,
  type EyePhase,
  type GameEra,
  type GameMode,
  type HudSnapshot,
  type LeaderboardEntry,
  type LevelDefinition,
  type RunSnapshot,
  type ShellState,
  type TileKind,
} from './types';

interface ArenaEnemy {
  type: EnemyKind;
  node: THREE.Group;
  shadow: THREE.Mesh;
  baseX: number;
  baseZ: number;
  phase: number;
  dir: number;
  vx: number;
  vz: number;
  hp: number;
  dying: boolean;
  dieTimer: number;
  hitFlash: number;
}

interface ArenaBullet {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface SpaceObj {
  type: 'tetra' | 'spike';
  node: THREE.Group;
  speed: number;
}

interface SpaceBolt {
  mesh: THREE.Mesh;
  life: number;
}

const BEST_STORAGE_KEY = 'irobot_best';
const BOARD_STORAGE_KEY = 'irobot_board';

// Scratch vectors (zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _targetCam = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _doodleHomeCam = new THREE.Vector3(14.5, 9.5, 20.5);
const _doodleHomeTarget = new THREE.Vector3(0, -1.2, 0);
const _doodleFwd = new THREE.Vector3();
const _doodleRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _studioCamPos = new THREE.Vector3();
const _studioCamTarget = new THREE.Vector3();

export type StudioState = StudioCabinetState & {
  orbit: boolean;
  camPreset: StudioCamPreset | null;
};

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class IRobotEngine {
  private readonly mount: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;
  private readonly webGpuAvailable: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly orbitControls: OrbitControls;
  private readonly cabinet: StudioCabinet;
  private readonly cabinetControls: OrbitControls;
  private readonly crtTargetAaa: THREE.WebGLRenderTarget;
  private readonly crtTargetClassic: THREE.WebGLRenderTarget;
  private readonly composer: EffectComposer | null;
  private readonly renderPass: RenderPass | null;
  private readonly bloomPass: UnrealBloomPass | null;
  private readonly cinematicPass: ShaderPass | null;
  private readonly hdrEnvMap: THREE.Texture;

  private cameraView: CameraViewMode = 'cabinet';
  private cabinetFraming: CabinetFraming = 'focus';
  private cabinetTransitioning = false;
  private cabinetDive = 0; // 0 = Arcade Floor, 1 = Fullscreen inside CRT
  private cabinetDiveTarget = 0;
  private cabinetElapsed = 0;
  private cabinetSheetsLoaded: [boolean, boolean, boolean] = [false, false, false];
  private studioCamPreset: StudioCamPreset | null = null;
  private studioOrbit = false;

  private readonly textures: TextureBundle;
  private readonly mats: MaterialLibrary;
  private readonly geos: SharedEntityGeometries;
  private readonly fx: PooledFxSystem;
  private readonly audio = new DualAudioEngine();
  private readonly factory: EntityFactory;

  private readonly worldGroup = new THREE.Group();
  private readonly spaceVista = new THREE.Group();
  private readonly dualNodes: DualNodeEntry[] = [];

  private readonly ambLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.PointLight;
  private readonly eyeLight: THREE.PointLight;

  private readonly nebulaMat: THREE.ShaderMaterial;
  private readonly planetMat: THREE.ShaderMaterial;
  private readonly planetRings: THREE.Mesh;
  private readonly dysonRing1: THREE.Mesh;
  private readonly dysonRing2: THREE.Mesh;
  private readonly cosmicDust: THREE.Points;

  // Game & Shell state
  private era: GameEra = 'aaa';
  private mode: GameMode = 'title';
  private shellState: ShellState = 'title';
  private level = 1;
  private currentLevelDef: LevelDefinition = buildArenaLevel(1);
  private score = 0;
  private bestScore = 25000;
  private nextBonusLife = 20000;
  private lives = 3;
  private maxLives = 3;
  private combo = 0;
  private comboTimer = 0;
  private comboBest = 0;
  private redsClearedTotal = 0;
  private redsLeft = 0;
  private redsTotal = 0;
  private camIdx = 1;
  private eyeState: EyePhase = 'closed';
  private eyeTimer = 4.2;
  private eyeProgress = 1;
  private eyeRedElapsed = 0;
  private shieldBroken = false;
  private levelClearing = false;
  private warpOpen = false;
  private crtEnabled = true;
  private touchEnabled = false;
  private gameoverSnapshot: RunSnapshot | null = null;
  private leaderboard: LeaderboardEntry[] = [];
  private hitstop = 0;
  private trauma = 0;
  private aberrationPulse = 0;
  private transporterCooldown = 0;

  private callout: CalloutState = { visible: false, main: '', sub: '', tone: 'cyan' };
  private calloutTimer = 0;

  // Title refs
  private titleReversedR: THREE.Group | null = null;
  private titleEye: THREE.Group | null = null;
  private titleRobot: THREE.Group | null = null;
  private titleT = 0;

  // Arena state
  private readonly arenaTiles = new Map<string, { gx: number; gz: number; type: TileKind; node: THREE.Group }>();
  private arenaPlayer: THREE.Group | null = null;
  private arenaShadow: THREE.Mesh | null = null;
  private arenaEye: THREE.Group | null = null;
  private arenaShield: THREE.Group | null = null;
  private arenaTransporter: THREE.Group | null = null;
  private readonly eyePos = new THREE.Vector3(0, 5.4, -22);
  private readonly arenaEnemies: ArenaEnemy[] = [];
  private readonly arenaBullets: ArenaBullet[] = [];
  private px = 0;
  private py = 0;
  private pz = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private jumping = false;
  private wasJumping = false;
  private coyote = 0;
  private jumpBuffer = 0;
  private facing = Math.PI;
  private visualYaw = 0;
  private turnLean = 0;
  private walkPhase = 0;
  private walkBlend = 0;
  private lastStepIdx = 0;
  private landSquash = 0;
  private recoil = 0;
  private idleTime = 0;
  private invuln = 0;
  private hurtBlink = false;
  private shootCd = 0;

  // Space / Boss state
  private spaceShip: THREE.Group | null = null;
  private spaceBoss: THREE.Group | null = null;
  private spaceHoops: THREE.Group[] = [];
  private spaceObjs: SpaceObj[] = [];
  private spaceBolts: SpaceBolt[] = [];
  private sx = 0;
  private sy = 0;
  private spaceTimer = 16;
  private spaceBossMode = false;
  private bossHp = BOSS_MAX_HP;
  private bossTurn = 0;
  private spikeCd = 1.0;
  private spaceShootCd = 0;
  private spaceInvuln = 0;

  // Doodle City state
  private doodleIdx = 0;
  private doodleCursor: THREE.Group | null = null;
  private doodleTrails: DoodleTrailPool | null = null;
  private doodlePaint = true;
  private doodleSpin = true;
  private doodlePx = 0;
  private doodlePy = 0;
  private doodlePz = 0;
  private doodleCd = 0;
  private doodleTimer = DOODLE_DURATION_SEC;
  private doodleElapsed = 0;
  private doodleCamResetting = false;

  // Unified input state
  private readonly keys = new Set<string>();
  private fireHeld = false;
  private jumpHeld = false;
  private touchX = 0;
  private touchY = 0;

  // Loop & Telemetry
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private telemetryFps = 60;
  private telemetryMs = 16.6;
  private pendingTimeouts: number[] = [];

  private readonly resizeObserver: ResizeObserver;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundBlur: () => void;
  private readonly boundVisibility: () => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerUp: () => void;
  private readonly boundContextLost: (e: Event) => void;

  constructor(mount: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.mount = mount;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();
    this.webGpuAvailable = typeof navigator !== 'undefined' && 'gpu' in navigator;

    try {
      this.bestScore = Number(localStorage.getItem(BEST_STORAGE_KEY) || 25000) || 25000;
      this.leaderboard = parseLeaderboard(localStorage.getItem(BOARD_STORAGE_KEY));
    } catch {
      this.bestScore = 25000;
      this.leaderboard = parseLeaderboard(null);
    }

    this.touchEnabled =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(Math.max(1, mount.clientWidth), Math.max(1, mount.clientHeight));
    mount.appendChild(this.renderer.domElement);

    // HDR Studio Softbox Environment Map via PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x050a18);
    const stripGeo = new THREE.BoxGeometry(26, 2.2, 6);
    const stripMats: THREE.Material[] = [];
    [
      { p: [0, 18, 0] as [number, number, number], c: 0xffffff, s: 1.4 },
      { p: [-22, 8, -10] as [number, number, number], c: 0x06d8f5, s: 1.2 },
      { p: [22, 6, 8] as [number, number, number], c: 0xff2e93, s: 1.1 },
      { p: [0, -14, -18] as [number, number, number], c: 0xf59e0b, s: 0.9 },
      { p: [0, 8, 22] as [number, number, number], c: 0x33aaff, s: 1.0 },
    ].forEach((l) => {
      const m = new THREE.MeshBasicMaterial({ color: l.c });
      stripMats.push(m);
      const mesh = new THREE.Mesh(stripGeo, m);
      mesh.position.set(l.p[0], l.p[1], l.p[2]);
      mesh.lookAt(0, 0, 0);
      mesh.scale.setScalar(l.s);
      envScene.add(mesh);
    });
    this.hdrEnvMap = pmrem.fromScene(envScene, 0.03).texture;
    stripGeo.dispose();
    stripMats.forEach((m) => m.dispose());
    pmrem.dispose();

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x020510, 0.0042);
    this.camera = new THREE.PerspectiveCamera(
      56,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      600,
    );

    // 3D OrbitControls (enabled exclusively in Doodle City)
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enabled = false;
    this.orbitControls.enableDamping = !this.isSoftwareGl;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enablePan = true;
    this.orbitControls.enableZoom = true;
    this.orbitControls.enableRotate = true;
    this.orbitControls.minDistance = 5.5;
    this.orbitControls.maxDistance = 30;
    this.orbitControls.minPolarAngle = 0.08;
    this.orbitControls.maxPolarAngle = Math.PI * 0.49;
    this.orbitControls.addEventListener('start', () => {
      this.doodleCamResetting = false;
      this.audio.unlockFromGesture();
    });

    // Dual live game-to-CRT render targets (1024x768 AAA / 512x384 NearestFilter 1984)
    const aaaW = this.isSoftwareGl ? 512 : 1024;
    const aaaH = this.isSoftwareGl ? 384 : 768;
    this.crtTargetAaa = new THREE.WebGLRenderTarget(aaaW, aaaH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.crtTargetClassic = new THREE.WebGLRenderTarget(512, 384, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    // Translucent Studio Cabinet — acid-etched polycarbonate shell + live CRT bay
    this.cabinet = new StudioCabinet(
      this.renderer,
      this.crtTargetAaa.texture,
      this.isSoftwareGl,
      this.hdrEnvMap,
      (status) => {
        this.cabinetSheetsLoaded = status;
        this.emitHud();
      },
    );
    this.cabinet.camera.aspect = Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight);
    this.cabinet.camera.updateProjectionMatrix();

    this.cabinetControls = new OrbitControls(this.cabinet.camera, this.renderer.domElement);
    this.cabinetControls.enabled = true;
    this.cabinetControls.enableDamping = !this.isSoftwareGl;
    this.cabinetControls.dampingFactor = 0.08;
    this.cabinetControls.enablePan = false;
    this.cabinetControls.enableZoom = true;
    this.cabinetControls.enableRotate = true;
    this.cabinetControls.minDistance = 0.38;
    this.cabinetControls.maxDistance = 6.0;
    this.cabinetControls.minPolarAngle = 0.12;
    this.cabinetControls.maxPolarAngle = Math.PI * 0.495;
    this.cabinetControls.autoRotateSpeed = 0.55;
    this.cabinetControls.target.copy(this.cabinet.homeTargetPos);
    this.cabinetControls.update();
    this.cabinetControls.addEventListener('start', () => {
      this.cabinetTransitioning = false;
      this.studioCamPreset = null;
    });

    // Post-processing pipeline (GPU only; software WebGL renders direct for speed)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.renderPass);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, mount.clientWidth), Math.max(1, mount.clientHeight)),
        0.20,
        0.30,
        0.88,
      );
      this.cinematicPass = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uAberration: { value: 0.0011 },
          uVignette: { value: 0.24 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uAberration;
          uniform float uVignette;
          varying vec2 vUv;
          void main() {
            vec2 dir = vUv - 0.5;
            float dist = length(dir);
            vec2 off = dir * dist * uAberration * 4.0;
            float r = texture2D(tDiffuse, vUv + off).r;
            float g = texture2D(tDiffuse, vUv).g;
            float b = texture2D(tDiffuse, vUv - off).b;
            vec3 col = vec3(r, g, b);
            col *= smoothstep(0.95, 0.95 - uVignette, dist);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.cinematicPass);
      this.composer.addPass(new OutputPass());
    } else {
      this.composer = null;
      this.renderPass = null;
      this.bloomPass = null;
      this.cinematicPass = null;
    }

    // Balanced warm/cool lighting rig
    this.ambLight = new THREE.AmbientLight(0xd8ecff, 0.22);
    this.hemiLight = new THREE.HemisphereLight(0x88ccff, 0x1a1e30, 0.55);
    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    this.keyLight.position.set(16, 30, 18);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    this.keyLight.shadow.camera.left = -28;
    this.keyLight.shadow.camera.right = 28;
    this.keyLight.shadow.camera.top = 28;
    this.keyLight.shadow.camera.bottom = -28;

    this.rimLight = new THREE.PointLight(0x06d8f5, 14, 70);
    this.rimLight.position.set(-18, 12, 10);
    this.eyeLight = new THREE.PointLight(0xf4283c, 0, 62);

    this.scene.add(this.ambLight, this.hemiLight, this.keyLight, this.rimLight, this.eyeLight);
    this.scene.add(this.spaceVista);
    this.scene.add(this.worldGroup);

    // Deep space AAA backdrop
    this.nebulaMat = createNebulaMaterial();
    this.spaceVista.add(new THREE.Mesh(new THREE.SphereGeometry(280, 32, 24), this.nebulaMat));

    const planetGroup = new THREE.Group();
    planetGroup.position.set(62, 26, -155);
    this.planetMat = createGasGiantMaterial();
    planetGroup.add(new THREE.Mesh(new THREE.SphereGeometry(28, 36, 28), this.planetMat));
    this.planetRings = new THREE.Mesh(
      new THREE.RingGeometry(35, 58, 72),
      new THREE.MeshBasicMaterial({
        color: 0x66ccff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.28,
      }),
    );
    this.planetRings.rotation.x = Math.PI * 0.42;
    this.planetRings.rotation.y = 0.25;
    planetGroup.add(this.planetRings);
    this.spaceVista.add(planetGroup);

    const dysonMat = new THREE.MeshStandardMaterial({
      color: 0x26354d,
      metalness: 0.92,
      roughness: 0.24,
      emissive: 0x003355,
      emissiveIntensity: 0.55,
    });
    this.dysonRing1 = new THREE.Mesh(new THREE.TorusGeometry(92, 1.6, 12, 88), dysonMat);
    this.dysonRing1.position.set(0, -10, -78);
    this.dysonRing1.rotation.x = Math.PI * 0.38;
    this.spaceVista.add(this.dysonRing1);

    this.dysonRing2 = new THREE.Mesh(new THREE.TorusGeometry(118, 1.1, 10, 88), dysonMat);
    this.dysonRing2.position.set(0, 6, -90);
    this.dysonRing2.rotation.x = Math.PI * 0.54;
    this.dysonRing2.rotation.y = 0.35;
    this.spaceVista.add(this.dysonRing2);

    const dustCount = 1400;
    const dustPos = new Float32Array(dustCount * 3);
    const dustCol = new Float32Array(dustCount * 3);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < dustCount; i++) {
      const r = 60 + Math.random() * 190;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      dustPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      dustPos[i * 3 + 1] = r * Math.cos(ph);
      dustPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      tmpCol.setHSL(0.52 + Math.random() * 0.18, 0.78, 0.65 + Math.random() * 0.32);
      dustCol[i * 3] = tmpCol.r;
      dustCol[i * 3 + 1] = tmpCol.g;
      dustCol[i * 3 + 2] = tmpCol.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
    this.cosmicDust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ size: 0.9, vertexColors: true, transparent: true, opacity: 0.85 }),
    );
    this.spaceVista.add(this.cosmicDust);

    // Assets & Factory
    this.textures = createTextureBundle(this.renderer, this.isSoftwareGl);
    this.mats = createMaterialLibrary(this.textures, this.isSoftwareGl);
    this.geos = createSharedEntityGeometries();
    this.fx = new PooledFxSystem();
    this.scene.add(this.fx.group);
    this.factory = new EntityFactory(this.mats, this.geos, this.dualNodes, () => this.era);

    // Initial scene
    this.buildTitleScene();
    this.setEra('aaa', false);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input & Lifecycle bindings
    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);
    this.boundBlur = () => this.clearHeldInputs();
    this.boundVisibility = () => {
      if (document.hidden) this.clearHeldInputs();
    };
    this.boundPointerDown = (e) => {
      if (e.target !== this.renderer.domElement) return;
      this.audio.unlockFromGesture();
      if (this.shellState !== 'playing') return;
      // In Arcade Floor Mode, mouse drag orbits the cabinet freely
      if (this.cameraView === 'cabinet') return;
      if (this.mode === 'arena') {
        this.fireArenaBolt();
        this.fireHeld = true;
      } else if (this.mode === 'space') {
        this.fireHeld = true;
      }
    };
    this.boundPointerUp = () => {
      this.fireHeld = false;
    };
    this.boundContextLost = (e) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    window.addEventListener('pointerup', this.boundPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(mount);

    // Support ?autostart=1 for fast direct entry without triggering autoplay warnings
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startGame('aaa', false);
    } else {
      this.syncBodyAttributes();
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(performance.now()), 65);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  private clearPendingTimeouts(): void {
    for (const id of this.pendingTimeouts) window.clearTimeout(id);
    this.pendingTimeouts = [];
  }

  private scheduleTimeout(cb: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.pendingTimeouts = this.pendingTimeouts.filter((t) => t !== id);
      if (!this.disposed) cb();
    }, ms);
    this.pendingTimeouts.push(id);
  }

  private clearHeldInputs(): void {
    this.keys.clear();
    this.fireHeld = false;
    this.jumpHeld = false;
    this.jumpBuffer = 0;
    this.touchX = 0;
    this.touchY = 0;
  }

  private handleResize(): void {
    const w = Math.max(1, this.mount.clientWidth);
    const h = Math.max(1, this.mount.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.cabinet.camera.aspect = w / h;
    this.cabinet.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  }

  private syncBodyAttributes(): void {
    document.body.dataset.state = this.shellState;
    document.body.classList.toggle('era-aaa', this.era === 'aaa');
    document.body.classList.toggle('era-classic', this.era === 'classic');
    document.body.classList.toggle('crt-on', this.crtEnabled);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

    this.audio.unlockFromGesture();
    this.keys.add(e.code);

    if (this.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startGame(this.era);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (this.mode === 'doodle' && this.shellState === 'playing') {
        this.nextDoodleArtifact();
      } else if (this.shellState === 'playing') {
        this.jumpHeld = true;
        this.jumpBuffer = 0.13;
      }
    }

    if (e.code === 'KeyF' || e.code === 'KeyJ') {
      this.fireHeld = true;
      if (this.mode === 'arena' && this.shellState === 'playing') this.fireArenaBolt();
    }

    if (e.code === 'KeyM') this.toggleEra();
    if (e.code === 'KeyV') {
      this.toggleCameraView();
    }
    if (e.code === 'KeyC') {
      if (this.mode === 'doodle' && this.shellState === 'playing') {
        this.resetDoodleCamera();
      } else {
        this.cycleCamera();
      }
    }
    if (e.code === 'KeyX') this.toggleMute();

    if (e.code === 'KeyP') {
      if (this.mode === 'doodle' && this.shellState === 'playing') {
        this.toggleDoodlePaint();
      } else if (this.shellState === 'playing' || this.shellState === 'paused') {
        this.togglePause();
      }
    }

    if (e.code === 'KeyR' && this.mode === 'doodle' && this.shellState === 'playing') {
      this.toggleDoodleSpin();
    }

    if (e.code === 'Escape') {
      if (this.warpOpen) {
        this.closeWarpModal();
      } else if (this.shellState === 'playing' || this.shellState === 'paused') {
        this.togglePause();
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'Space') {
      this.jumpHeld = false;
      // Variable jump cut when releasing Space early while ascending
      if (this.mode === 'arena' && this.jumping && this.vy > 2.2) {
        this.vy *= 0.45;
      }
    }
    if (e.code === 'KeyF' || e.code === 'KeyJ') {
      this.fireHeld = false;
    }
  }

  private getMoveVector(): { x: number; y: number } {
    let x = this.touchX;
    let y = this.touchY;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) x -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) x += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) y -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  // ==================== Public Controls ====================
  public startGame(era: GameEra = this.era, fromUserGesture = true): void {
    if (fromUserGesture) this.audio.unlockFromGesture();
    this.clearPendingTimeouts();
    this.clearHeldInputs();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.setEra(era, false);
    this.score = 0;
    this.lives = 3;
    this.maxLives = 3;
    this.nextBonusLife = 20000;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboBest = 0;
    this.redsClearedTotal = 0;
    this.gameoverSnapshot = null;
    this.warpOpen = false;
    this.shellState = 'playing';
    this.startArenaLevel(1);
    if (this.cameraView === 'cabinet') this.setCabinetFraming('play');
    this.syncBodyAttributes();
    this.emitHud();
  }

  public startDoodle(): void {
    this.audio.unlockFromGesture();
    this.clearPendingTimeouts();
    this.clearHeldInputs();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.warpOpen = false;
    this.gameoverSnapshot = null;
    this.shellState = 'playing';
    this.startDoodleCity();
    if (this.cameraView === 'cabinet') this.setCabinetFraming('play');
    this.syncBodyAttributes();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.clearPendingTimeouts();
    this.clearHeldInputs();
    this.mode = 'title';
    this.shellState = 'title';
    this.warpOpen = false;
    this.gameoverSnapshot = null;
    this.audio.setPaused(false);
    this.callout = { visible: false, main: '', sub: '', tone: 'cyan' };
    this.buildTitleScene();
    if (this.cameraView === 'cabinet') this.setCabinetFraming('focus');
    this.syncBodyAttributes();
    this.emitHud();
  }

  public setEra(era: GameEra, withWipe = true): void {
    this.era = era;
    const isAAA = era === 'aaa';
    this.scene.background = new THREE.Color(isAAA ? 0x020510 : 0x000000);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(isAAA ? 0x020510 : 0x000000);
      this.scene.fog.density = isAAA ? 0.0042 : 0;
    }
    this.scene.environment = isAAA ? this.hdrEnvMap : null;
    this.spaceVista.visible = isAAA;
    this.ambLight.intensity = isAAA ? 0.22 : 0.92;
    this.hemiLight.intensity = isAAA ? 0.55 : 0.1;
    this.keyLight.intensity = isAAA ? 2.35 : 1.15;
    this.rimLight.intensity = isAAA ? 14 : 0;
    if (!isAAA) this.eyeLight.intensity = 0;
    if (this.mode === 'doodle') {
      this.applyDoodleLighting();
    }

    for (const n of this.dualNodes) {
      n.aaa.visible = isAAA;
      n.classic.visible = !isAAA;
    }
    this.audio.setEra(era);
    this.syncBodyAttributes();

    if (withWipe) {
      this.audio.eraSwap();
      const wipe = document.getElementById('era-wipe');
      if (wipe) {
        wipe.classList.remove('active');
        void wipe.offsetWidth;
        wipe.classList.add('active');
      }
    }
    this.emitHud();
  }

  public toggleEra(): void {
    this.setEra(this.era === 'aaa' ? 'classic' : 'aaa', true);
  }

  public cycleCamera(): void {
    this.camIdx = (this.camIdx + 1) % CAM_PRESETS.length;
    this.audio.tileFlip(this.camIdx * 2);
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud();
  }

  public toggleCrt(): void {
    this.crtEnabled = !this.crtEnabled;
    this.syncBodyAttributes();
    this.emitHud();
  }

  public toggleTouch(): void {
    this.touchEnabled = !this.touchEnabled;
    this.emitHud();
  }

  public togglePause(): void {
    if (this.mode === 'title' || this.shellState === 'gameover') return;
    if (this.shellState === 'paused') {
      this.shellState = 'playing';
      this.warpOpen = false;
      this.clearHeldInputs();
      this.audio.setPaused(false);
    } else {
      this.shellState = 'paused';
      this.clearHeldInputs();
      this.audio.setPaused(true);
    }
    this.syncOrbitControls();
    this.syncBodyAttributes();
    this.emitHud();
  }

  public restartCurrentRun(): void {
    this.startGame(this.era);
  }

  public setTouchMove(x: number, y: number): void {
    this.touchX = x;
    this.touchY = y;
  }

  public triggerTouchJump(): void {
    this.audio.unlockFromGesture();
    if (this.mode === 'doodle' && this.shellState === 'playing') {
      this.nextDoodleArtifact();
      return;
    }
    if (this.shellState === 'playing') {
      this.jumpBuffer = 0.14;
      this.jumpHeld = true;
    }
  }

  public setTouchFire(active: boolean): void {
    this.audio.unlockFromGesture();
    this.fireHeld = active;
    if (active && this.mode === 'arena' && this.shellState === 'playing') {
      this.fireArenaBolt();
    }
  }

  public warpToSector(sector: number): void {
    this.warpOpen = false;
    this.shellState = 'playing';
    this.audio.setPaused(false);
    this.clearHeldInputs();
    this.awardPoints(2000, false);
    this.startArenaLevel(sector);
    this.syncBodyAttributes();
    this.emitHud();
  }

  public closeWarpModal(): void {
    this.warpOpen = false;
    if (this.mode === 'arena' && this.shellState === 'paused') {
      this.shellState = 'playing';
      this.audio.setPaused(false);
    }
    this.transporterCooldown = 2.0;
    this.clearHeldInputs();
    this.syncBodyAttributes();
    this.emitHud();
  }

  public jumpToTarget(target: string): void {
    this.audio.unlockFromGesture();
    this.clearPendingTimeouts();
    this.clearHeldInputs();
    this.warpOpen = false;
    this.gameoverSnapshot = null;
    if (target === 'crt') {
      this.toggleCrt();
      return;
    }
    if (target === 'touch') {
      this.toggleTouch();
      return;
    }
    if (target === 'zap') {
      if (this.mode === 'arena' && this.shellState === 'playing') {
        this.invuln = 0;
        this.triggerEyeZap();
      }
      return;
    }
    this.shellState = 'playing';
    this.audio.setPaused(false);
    if (target.startsWith('lvl')) {
      this.startArenaLevel(Number(target.slice(3)) || 1);
    } else if (target === 'space') {
      this.startSpaceStage(false);
    } else if (target === 'boss') {
      this.startSpaceStage(true);
    } else if (target === 'doodle') {
      this.startDoodleCity();
    }
    this.syncBodyAttributes();
    this.emitHud();
  }

  public saveHighScoreInitials(initials: string): void {
    this.leaderboard = insertLeaderboardScore(this.leaderboard, initials, this.score);
    try {
      localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(this.leaderboard));
    } catch {
      // ignore storage errors
    }
    this.emitHud();
  }

  public nextDoodleArtifact(): void {
    this.setDoodleArtifact(this.doodleIdx + 1);
    this.emitHud();
  }

  public toggleDoodlePaint(): void {
    this.doodlePaint = !this.doodlePaint;
    this.emitHud();
  }

  public toggleDoodleSpin(): void {
    this.doodleSpin = !this.doodleSpin;
    this.emitHud();
  }

  public clearDoodleTrails(): void {
    this.doodleTrails?.clear();
    this.emitHud();
  }

  public resetDoodleCamera(): void {
    if (this.mode !== 'doodle') return;
    if (this.isSoftwareGl) {
      this.camera.position.copy(_doodleHomeCam);
      this.orbitControls.target.copy(_doodleHomeTarget);
      this.orbitControls.update();
      this.doodleCamResetting = false;
    } else {
      this.doodleCamResetting = true;
    }
    this.audio.tileFlip(2);
  }

  private getDesiredCabinetPose(): { cam: THREE.Vector3; target: THREE.Vector3 } {
    if (this.studioCamPreset) {
      const preset = STUDIO_CAM_PRESETS[this.studioCamPreset];
      return {
        cam: _studioCamPos.set(preset.pos[0], preset.pos[1], preset.pos[2]),
        target: _studioCamTarget.set(preset.target[0], preset.target[1], preset.target[2]),
      };
    }
    if (this.cabinetFraming === 'full') {
      return {
        cam: this.cabinet.fullCabinetCameraPos,
        target: this.cabinet.fullCabinetTargetPos,
      };
    }
    if (this.cabinetFraming === 'play') {
      return this.cabinet.getPlayZoomPose(this.cabinet.camera.aspect);
    }
    return {
      cam: this.cabinet.homeCameraPos,
      target: this.cabinet.homeTargetPos,
    };
  }

  private setCabinetFraming(framing: CabinetFraming): void {
    this.cabinetFraming = framing;
    this.studioCamPreset = null;
    this.studioOrbit = false;
    this.cabinetControls.autoRotate = false;
    const { cam, target } = this.getDesiredCabinetPose();
    if (this.isSoftwareGl) {
      this.cabinet.camera.position.copy(cam);
      this.cabinetControls.target.copy(target);
      this.cabinetControls.update();
      this.cabinetTransitioning = false;
    } else {
      this.cabinetTransitioning = true;
    }
  }

  public toggleCameraView(): void {
    this.cameraView = this.cameraView === 'cabinet' ? 'fullscreen' : 'cabinet';
    this.cabinetDiveTarget = this.cameraView === 'fullscreen' ? 1 : 0;
    if (this.cameraView === 'cabinet') {
      this.studioCamPreset = null;
      const { target } = this.getDesiredCabinetPose();
      this.cabinetControls.target.copy(target);
      this.cabinet.camera.position.copy(this.cabinet.crtWorldCenter).setZ(0.45);
      this.cabinetControls.update();
    }
    this.syncOrbitControls();
    this.syncBodyAttributes();
    this.audio.tileFlip(this.cameraView === 'fullscreen' ? 4 : 1);
    this.emitHud();
  }

  public toggleCabinetFraming(): void {
    if (this.cameraView === 'fullscreen') {
      this.cameraView = 'cabinet';
      this.cabinetDiveTarget = 0;
    }
    const nextFraming: CabinetFraming =
      this.cabinetFraming === 'full'
        ? this.mode === 'title'
          ? 'focus'
          : 'play'
        : 'full';
    this.setCabinetFraming(nextFraming);
    this.syncOrbitControls();
    this.syncBodyAttributes();
    this.audio.tileFlip(nextFraming === 'full' ? 2 : 3);
    this.emitHud();
  }

  public async hotSwapCabinetSheet(slot: 1 | 2 | 3, file: File): Promise<void> {
    await this.cabinet.hotSwapSheet(slot, file);
  }

  /* ==================== Translucent Studio Controls ==================== */

  public setStudioCam(preset: StudioCamPreset): void {
    if (this.cameraView === 'fullscreen') {
      this.cameraView = 'cabinet';
      this.cabinetDiveTarget = 0;
      this.syncOrbitControls();
      this.syncBodyAttributes();
    }
    this.studioOrbit = false;
    this.cabinetControls.autoRotate = false;
    this.studioCamPreset = preset;
    this.cabinetTransitioning = true;
    if (this.isSoftwareGl) {
      const { cam, target } = this.getDesiredCabinetPose();
      this.cabinet.camera.position.copy(cam);
      this.cabinetControls.target.copy(target);
      this.cabinetControls.update();
      this.cabinetTransitioning = false;
    }
    this.audio.tileFlip(1);
    this.emitHud();
  }

  public cycleStudioArt(): StudioCabinetState {
    const state = this.cabinet.cycleArtMode();
    this.audio.tileFlip(2);
    return state;
  }

  public cycleStudioFrost(): StudioCabinetState {
    const state = this.cabinet.cycleFrostMode();
    this.audio.tileFlip(2);
    return state;
  }

  public toggleStudioExplode(): boolean {
    const exploded = this.cabinet.toggleExplode();
    this.audio.tileFlip(exploded ? 3 : 1);
    return exploded;
  }

  public toggleStudioDark(): boolean {
    const dark = this.cabinet.toggleDarkStudio();
    this.audio.tileFlip(dark ? 4 : 1);
    return dark;
  }

  public setStudioOrbit(enabled: boolean): void {
    this.studioOrbit = enabled;
    if (enabled) {
      this.studioCamPreset = null;
      this.cabinetTransitioning = false;
    }
    this.cabinetControls.autoRotate = enabled;
    this.cabinetControls.autoRotateSpeed = 0.55;
  }

  public getStudioState(): StudioState {
    return {
      ...this.cabinet.getState(),
      orbit: this.studioOrbit,
      camPreset: this.studioCamPreset,
    };
  }

  private syncOrbitControls(): void {
    const inCabinet = this.cameraView === 'cabinet';
    this.cabinetControls.enabled = inCabinet;
    this.orbitControls.enabled =
      !inCabinet && this.mode === 'doodle' && this.shellState === 'playing';
  }

  // ==================== Helpers ====================
  private clearWorld(): void {
    if (this.doodleTrails) {
      this.doodleTrails.dispose();
      this.doodleTrails = null;
    }
    this.doodleCamResetting = false;
    this.orbitControls.enabled = false;
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.eyeLight.color.setHex(0xf4283c);
    this.eyeLight.intensity = 0;
    if (this.era === 'aaa') {
      this.ambLight.intensity = 0.22;
      this.hemiLight.intensity = 0.55;
      this.rimLight.intensity = 14;
    }

    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.dualNodes.length = 0;
    this.arenaTiles.clear();
    this.arenaEnemies.length = 0;
    this.arenaBullets.length = 0;
    this.spaceHoops.length = 0;
    this.spaceObjs.length = 0;
    this.spaceBolts.length = 0;
    this.arenaPlayer = null;
    this.arenaShadow = null;
    this.arenaEye = null;
    this.arenaShield = null;
    this.arenaTransporter = null;
    this.spaceShip = null;
    this.spaceBoss = null;
    this.doodleCursor = null;
    this.titleReversedR = null;
    this.titleEye = null;
    this.titleRobot = null;
    this.fx.clear();
  }

  private showCallout(
    main: string,
    sub = '',
    dur = 2.6,
    tone: CalloutState['tone'] = 'cyan',
  ): void {
    this.callout = { visible: true, main, sub, tone };
    this.calloutTimer = dur;
    this.emitHud();
  }

  private awardPoints(basePoints: number, useCombo = true): void {
    const res = applyScore(
      this.score,
      this.bestScore,
      this.lives,
      this.nextBonusLife,
      basePoints,
      this.camIdx,
      useCombo ? this.combo : 0,
    );
    this.score = res.score;
    this.bestScore = res.bestScore;
    this.lives = res.lives;
    this.maxLives = Math.max(this.maxLives, this.lives);
    this.nextBonusLife = res.nextBonusLife;
    if (res.earnedExtraLife) {
      this.audio.bonus();
      this.showCallout('Extra life awarded', '+1 Robot unit', 2.0, 'green');
    }
    try {
      localStorage.setItem(BEST_STORAGE_KEY, String(this.bestScore));
    } catch {
      // ignore storage quota errors
    }
  }

  private openGameOver(outcome: 'gameover' | 'victory'): void {
    this.clearPendingTimeouts();
    this.clearHeldInputs();
    this.shellState = 'gameover';
    this.syncOrbitControls();
    this.audio.setPaused(true);
    this.gameoverSnapshot = {
      outcome,
      score: this.score,
      bestScore: this.bestScore,
      sector: this.level,
      redsCleared: this.redsClearedTotal,
      comboBest: this.comboBest,
      modeReached:
        this.mode === 'space'
          ? this.spaceBossMode
            ? 'Space-Face Boss'
            : 'Space Tunnel'
          : `Sector ${this.level}`,
      bossHpRemaining: this.spaceBossMode ? this.bossHp : 0,
    };
    this.syncBodyAttributes();
    this.emitHud();
  }

  // ==================== Title Scene ====================
  private buildTitleScene(): void {
    this.clearWorld();
    const logo = new THREE.Group();
    const L_I = ['###', ' # ', ' # ', ' # ', '###'];
    const L_COMMA = [' ', ' ', ' ', ' #', '# '];
    const L_R = ['###', '# #', '###', '## ', '# #'];
    const L_O = ['###', '# #', '# #', '# #', '###'];
    const L_B = ['### ', '#  #', '### ', '#  #', '### '];
    const L_T = ['###', ' # ', ' # ', ' # ', ' # '];

    logo.add(this.factory.createDualLetter(L_I, 0x06d8f5, -11.4));
    const comma = this.factory.createDualLetter(L_COMMA, 0x06d8f5, -8.8);
    comma.position.y = -0.35;
    logo.add(comma);
    this.titleReversedR = this.factory.createDualLetter(L_R, 0xff2e93, -6.0);
    this.titleReversedR.scale.x = -1;
    logo.add(this.titleReversedR);
    logo.add(this.factory.createDualLetter(L_O, 0xfde047, -1.6));
    logo.add(this.factory.createDualLetter(L_B, 0x10e57a, 3.0));
    logo.add(this.factory.createDualLetter(L_O, 0xf59e0b, 7.6));
    logo.add(this.factory.createDualLetter(L_T, 0x06d8f5, 11.8));
    logo.position.set(0, 4.0, -11);
    this.worldGroup.add(logo);

    this.titleEye = this.factory.createDualBigBrotherEye();
    this.titleEye.position.set(0, -1.1, -16);
    this.titleEye.scale.setScalar(1.32);
    this.worldGroup.add(this.titleEye);

    this.titleRobot = this.factory.createDualRobot();
    this.titleRobot.position.set(-12, 7.9, -10);
    this.worldGroup.add(this.titleRobot);

    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, 4.0, 16.5);
    this.camera.lookAt(0, 2.2, -12);
  }

  private updateTitleScene(dt: number): void {
    this.titleT += dt;
    // Gentle cinematic camera sway
    this.camera.position.x = Math.sin(this.titleT * 0.25) * 1.6;
    this.camera.position.y = 4.0 + Math.cos(this.titleT * 0.3) * 0.35;
    this.camera.lookAt(0, 2.2, -12);

    if (this.titleReversedR) {
      const ph = this.titleT % 6;
      const targetRot = ph > 1.8 && ph < 3.8 ? Math.PI : 0;
      this.titleReversedR.rotation.y = THREE.MathUtils.lerp(
        this.titleReversedR.rotation.y,
        targetRot,
        1 - Math.exp(-5 * dt),
      );
    }
    if (this.titleEye) {
      const e = this.titleEye.userData.eye as EyeRig;
      e.ring1.rotation.z += dt * 0.6;
      e.ring2.rotation.x += dt * 0.5;
      e.ring3.rotation.y += dt * 0.8;
      e.irisMat.uniforms.uTime.value = this.titleT;
      e.coneMat.uniforms.uTime.value = this.titleT;
      e.coneMat.uniforms.uColor.value.setHex(0x06d8f5);
      e.coneMat.uniforms.uOpacity.value = this.era === 'aaa' ? 0.16 : 0;
      e.conePivot.rotation.y = Math.sin(this.titleT * 0.9) * 0.25;
    }
    if (this.titleRobot) {
      const p = (this.titleT % 6) / 6;
      const hop = Math.abs(Math.sin(p * Math.PI * 5));
      this.titleRobot.position.set(-13 + p * 26, 8.0 + hop * 1.2, -10);
      this.titleRobot.rotation.y = -Math.PI / 2;
      animateRobotPose(this.titleRobot, dt, {
        walkPhase: this.titleT * 9.5,
        walkBlend: 1,
        jumping: hop > 0.45,
        vy: Math.cos(p * Math.PI * 5) * 10,
        landSquash: 0,
        recoil: 0,
        turnLean: 0,
        idleTime: this.titleT,
      });
    }
  }

  // ==================== Arena Gameplay ====================
  private addArenaTile(gx: number, gz: number, type: TileKind): void {
    const k = tileKey(gx, gz);
    if (this.arenaTiles.has(k)) return;
    const node = this.factory.createDualTile(gx, gz, type);
    this.worldGroup.add(node);
    this.arenaTiles.set(k, { gx, gz, type, node });
  }

  private startArenaLevel(lvl: number): void {
    this.clearWorld();
    this.mode = 'arena';
    this.level = Math.max(1, Math.min(6, lvl));
    this.currentLevelDef = buildArenaLevel(this.level);
    this.shieldBroken = false;
    this.levelClearing = false;
    this.eyeState = 'closed';
    this.eyeTimer = this.currentLevelDef.eyeClosedDuration;
    this.eyeProgress = 1;
    this.eyeRedElapsed = 0;
    this.transporterCooldown = 0;

    for (const t of this.currentLevelDef.tiles) {
      this.addArenaTile(t.gx, t.gz, t.type);
    }

    // Perimeter orbital pylons framing the floating arena
    [
      [-10.5, 11],
      [10.5, 11],
      [-10.5, -16],
      [10.5, -16],
    ].forEach(([px, pz]) => {
      this.worldGroup.add(this.factory.createArenaPylon(px, pz));
    });

    if (this.currentLevelDef.hasTransporter && this.currentLevelDef.transporterPos) {
      this.arenaTransporter = this.factory.createDualTransporter();
      this.arenaTransporter.position.set(
        this.currentLevelDef.transporterPos.x,
        0,
        this.currentLevelDef.transporterPos.z,
      );
      this.worldGroup.add(this.arenaTransporter);
    }

    for (const spawn of this.currentLevelDef.enemies) {
      this.spawnEnemy(spawn.type, spawn.x, spawn.z);
    }

    this.redsLeft = 0;
    this.arenaTiles.forEach((t) => {
      if (t.type === 'red') this.redsLeft++;
    });
    this.redsTotal = this.redsLeft;

    this.eyePos.set(0, 4.4, (SUMMIT_GZ - 2.3) * TILE_SIZE);
    this.arenaEye = this.factory.createDualBigBrotherEye();
    this.arenaEye.position.copy(this.eyePos);
    this.worldGroup.add(this.arenaEye);

    this.arenaShield = this.factory.createDualShield();
    this.arenaShield.position.copy(this.eyePos);
    this.worldGroup.add(this.arenaShield);
    this.eyeLight.position.copy(this.eyePos).add(_vecA.set(0, 0, 3));

    // Spawn player facing clear path north (-Z)
    this.arenaPlayer = this.factory.createDualRobot();
    this.arenaShadow = this.factory.createContactShadow(1.0);
    this.worldGroup.add(this.arenaShadow);
    this.worldGroup.add(this.arenaPlayer);

    this.px = 0;
    this.py = 0;
    this.pz = 6 * TILE_SIZE;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.facing = Math.PI;
    this.visualYaw = 0;
    this.turnLean = 0;
    this.walkPhase = 0;
    this.walkBlend = 0;
    this.lastStepIdx = 0;
    this.landSquash = 0;
    this.recoil = 0;
    this.wasJumping = false;
    this.jumping = false;
    this.invuln = 1.4;
    this.hurtBlink = false;
    this.shootCd = 0;
    this.arenaPlayer.position.set(this.px, this.py, this.pz);
    this.arenaShadow.position.set(this.px, 0.025, this.pz);

    const preset = CAM_PRESETS[this.camIdx];
    this.camera.fov = preset.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, preset.y + 0.5, this.pz + preset.z + 1.2);
    this.camera.lookAt(0, 1.5, this.pz - 6.8);

    this.showCallout(`Sector ${this.level}: ${this.currentLevelDef.name}`, this.currentLevelDef.subtitle, 2.8, 'cyan');
  }

  private spawnEnemy(type: EnemyKind, x: number, z: number): void {
    const node = this.factory.createDualEnemy(type);
    const y = type === 'roller' ? 1.15 : type === 'geodesic' ? 1.1 : 2.1;
    node.position.set(x, y, z);
    const shadow = this.factory.createContactShadow(type === 'roller' ? 1.85 : 0.9);
    shadow.position.set(x, 0.02, z);
    this.worldGroup.add(shadow, node);
    this.arenaEnemies.push({
      type,
      node,
      shadow,
      baseX: x,
      baseZ: z,
      phase: Math.random() * Math.PI * 2,
      dir: 1,
      vx: (Math.random() < 0.5 ? 1 : -1) * 4.6,
      vz: 3.6,
      hp: type === 'roller' || type === 'geodesic' ? 99 : 1,
      dying: false,
      dieTimer: 0,
      hitFlash: 0,
    });
  }

  private updateEye(dt: number): void {
    const cfg = {
      closedDuration: this.currentLevelDef.eyeClosedDuration,
      warningDuration: this.currentLevelDef.eyeWarningDuration,
      redDuration: this.currentLevelDef.eyeRedDuration,
    };
    const res = stepEyeState(this.eyeState, this.eyeTimer, dt, cfg);
    this.eyeState = res.phase;
    this.eyeTimer = res.timer;
    this.eyeProgress = res.progress;

    if (res.enteredWarning) this.audio.eyeWarn();
    if (res.enteredRed) this.eyeRedElapsed = 0;
    if (this.eyeState === 'red') this.eyeRedElapsed += dt;
    else this.eyeRedElapsed = 0;

    if (this.arenaEye) {
      const e = this.arenaEye.userData.eye as EyeRig;
      e.ring1.rotation.z += dt * (this.eyeState === 'red' ? 2.5 : 0.65);
      e.ring2.rotation.x += dt * (this.eyeState === 'red' ? 1.9 : 0.45);
      e.ring3.rotation.y += dt * 0.95;
      e.irisMat.uniforms.uTime.value += dt;

      const col = this.eyeState === 'red' ? 0xf4283c : this.eyeState === 'opening' ? 0xf59e0b : 0x10e57a;
      e.irisMat.uniforms.uColor.value.setHex(col);
      e.cIris.material =
        this.eyeState === 'red'
          ? this.mats.classic.red
          : this.eyeState === 'opening'
            ? this.mats.classic.orange
            : this.mats.classic.green;

      const targetY = this.eyeState === 'closed' ? 0.55 : this.eyeState === 'opening' ? 1.15 : 1.55;
      const dampK = 1 - Math.exp(-8 * dt);
      e.shutters.forEach((b) => {
        b.position.y = THREE.MathUtils.lerp(b.position.y, targetY, dampK);
      });

      e.coneMat.uniforms.uTime.value += dt;
      e.coneMat.uniforms.uColor.value.setHex(col);
      const targetOpacity =
        this.era === 'aaa' && this.eyeState !== 'closed' ? (this.eyeState === 'red' ? 0.44 : 0.2) : 0;
      e.coneMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
        e.coneMat.uniforms.uOpacity.value,
        targetOpacity,
        1 - Math.exp(-7 * dt),
      );
      const dx = this.px - this.eyePos.x;
      const dz = Math.max(4, this.pz - this.eyePos.z);
      const aimYaw = THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.45, 0.45);
      e.conePivot.rotation.y = THREE.MathUtils.lerp(
        e.conePivot.rotation.y,
        aimYaw,
        1 - Math.exp(-(this.eyeState === 'red' ? 5.5 : 2.0) * dt),
      );

      this.eyeLight.color.setHex(col);
      this.eyeLight.intensity = this.era === 'aaa' ? (this.eyeState === 'red' ? 24 : 8) : 0;
    }

    if (this.arenaShield) {
      this.mats.aaa.hexShield.uniforms.uTime.value += dt;
      this.arenaShield.rotation.y += dt * 0.7;
      this.arenaShield.rotation.x += dt * 0.25;
    }
  }

  private triggerEyeZap(): void {
    if (this.mode !== 'arena' || this.levelClearing) return;
    _vecB.set(this.px, this.py + 1.2, this.pz);
    this.fx.spawnBeam(this.eyePos, _vecB, 0xf4283c, 0.48, 0.26);
    this.fx.spawnBeam(this.eyePos, _vecB, 0xffffff, 0.32, 0.09);
    this.trauma = Math.min(1, this.trauma + 0.9);
    this.aberrationPulse = 0.018;
    this.hitstop = 0.065;
    this.killPlayer('Eye law violated: no jumping while red');
  }

  private killPlayer(reason: string): void {
    if (this.invuln > 0 || this.levelClearing) return;
    this.audio.eyeZap();
    this.fx.spawnExplosion(_vecB.set(this.px, this.py + 1, this.pz), 0x06d8f5, 28, 15);
    this.lives = Math.max(0, this.lives - 1);
    this.combo = 0;
    this.trauma = Math.min(1, this.trauma + 0.75);
    this.hitstop = 0.055;
    this.showCallout(reason, this.lives > 0 ? 'Respawning at launchpad...' : 'No lives remaining', 2.0, 'red');
    if (this.lives <= 0) {
      this.scheduleTimeout(() => this.openGameOver('gameover'), 650);
    } else {
      this.px = 0;
      this.py = 0;
      this.pz = 6 * TILE_SIZE;
      this.vx = 0;
      this.vy = 0;
      this.vz = 0;
      this.jumping = false;
      this.wasJumping = false;
      this.invuln = 2.2;
      this.hurtBlink = true;
      this.jumpBuffer = 0;
    }
    this.emitHud();
  }

  private fireArenaBolt(): void {
    if (this.shootCd > 0 || this.levelClearing || !this.arenaPlayer) return;
    this.shootCd = 0.2;
    this.recoil = 1.0;
    this.audio.fire();

    // Gentle forward aim-assist straight north when shield is broken and player faces generally toward the Eye
    let aimX = Math.sin(this.facing);
    let aimZ = Math.cos(this.facing);
    if (this.shieldBroken && aimZ < -0.5) {
      const toEyeX = this.eyePos.x - this.px;
      const toEyeZ = this.eyePos.z - this.pz;
      const len = Math.hypot(toEyeX, toEyeZ);
      if (len > 0.1) {
        aimX = toEyeX / len;
        aimZ = toEyeZ / len;
      }
    }

    const start = new THREE.Vector3(this.px, this.py + 1.25, this.pz);
    const mesh = new THREE.Mesh(this.geos.boltGeo, this.mats.aaa.cyanGlow);
    mesh.position.copy(start);
    mesh.lookAt(start.x + aimX, start.y, start.z + aimZ);
    this.worldGroup.add(mesh);
    this.arenaBullets.push({
      mesh,
      vel: new THREE.Vector3(aimX * 32, 0, aimZ * 32),
      life: 1.25,
    });
  }

  private obliterateEye(): void {
    if (this.levelClearing) return;
    this.levelClearing = true;
    this.audio.bonus();
    this.audio.explosion();
    this.trauma = 1.0;
    this.aberrationPulse = 0.02;
    this.hitstop = 0.075;
    this.awardPoints(1500, false);
    this.fx.spawnExplosion(this.eyePos, 0xf4283c, 50, 20);
    this.fx.spawnExplosion(this.eyePos, 0x06d8f5, 36, 16);
    if (this.arenaEye) this.arenaEye.visible = false;
    this.showCallout(
      'Big Brother destroyed',
      this.level % 2 === 0 ? 'Entering Space-Face Boss chamber...' : 'Launching into space tunnel...',
      2.1,
      'green',
    );
    this.scheduleTimeout(() => this.startSpaceStage(this.level % 2 === 0), 1950);
  }

  private updateArena(dt: number): void {
    this.updateEye(dt);
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.shootCd > 0) this.shootCd = Math.max(0, this.shootCd - dt);
    if (this.transporterCooldown > 0) this.transporterCooldown = Math.max(0, this.transporterCooldown - dt);
    if (this.jumpBuffer > 0) this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const move = this.getMoveVector();
    if (!this.levelClearing) {
      const hasInput = Math.hypot(move.x, move.y) > 0.05;
      if (hasInput) {
        const accel = 1 - Math.exp(-16 * dt);
        this.vx = THREE.MathUtils.lerp(this.vx, move.x * 10.4, accel);
        this.vz = THREE.MathUtils.lerp(this.vz, move.y * 10.4, accel);
        this.facing = Math.atan2(this.vx, this.vz);
      } else {
        const friction = Math.exp(-14 * dt);
        this.vx *= friction;
        this.vz *= friction;
      }

      if (!this.jumping) this.coyote = 0.12;
      else this.coyote = Math.max(0, this.coyote - dt);

      // Buffered jump trigger
      if (this.jumpBuffer > 0 && this.coyote > 0) {
        this.jumpBuffer = 0;
        if (isEyeViolation(this.eyeState, true, this.jumping, this.py, this.eyeRedElapsed)) {
          this.triggerEyeZap();
          return;
        }
        this.vy = 11.9;
        this.jumping = true;
        this.coyote = 0;
        this.audio.jump();
      } else if (isEyeViolation(this.eyeState, false, this.jumping, this.py, this.eyeRedElapsed)) {
        this.triggerEyeZap();
        return;
      }

      if (this.fireHeld) this.fireArenaBolt();

      this.px += this.vx * dt;
      this.pz += this.vz * dt;
      this.vy -= 27 * dt;
      this.py += this.vy * dt;

      const gx = Math.round(this.px / TILE_SIZE);
      const gz = Math.round(this.pz / TILE_SIZE);
      const tile = this.arenaTiles.get(tileKey(gx, gz));

      // Level 2 Land Builder: jumping over gaps constructs blue bridge tiles
      if (
        this.currentLevelDef.landBuilder &&
        this.jumping &&
        !tile &&
        gz >= -8 &&
        gz <= 4 &&
        Math.abs(gx) <= 4
      ) {
        this.addArenaTile(gx, gz, 'blue');
        this.fx.spawnShockwave(_vecA.set(gx * TILE_SIZE, 0, gz * TILE_SIZE), 0x06d8f5);
        this.audio.tileFlip();
      }

      if (this.py <= 0) {
        if (tile) {
          if (this.wasJumping) {
            this.landSquash = 1.0;
            this.audio.footstep(true);
            this.fx.spawnExplosion(_vecA.set(this.px, 0.08, this.pz), 0x66e8ff, 6, 4.5);
          }
          this.py = 0;
          this.vy = 0;
          this.jumping = false;
          this.wasJumping = false;

          if (tile.type === 'red') {
            tile.type = 'blue';
            const tm = tile.node.userData.tileMeshes as TileMeshes;
            tm.aaaTop.material = this.mats.aaa.tileBlue;
            tm.classicMesh.material = this.mats.classic.blue;
            this.redsLeft = Math.max(0, this.redsLeft - 1);
            this.redsClearedTotal++;
            this.combo++;
            this.comboTimer = 3.2;
            this.comboBest = Math.max(this.comboBest, this.combo);
            this.awardPoints(100, true);
            this.audio.tileFlip(this.combo);
            this.fx.spawnShockwave(_vecA.set(this.px, 0, this.pz), 0x06d8f5);
            this.fx.spawnBeam(_vecA.set(this.px, 1.2, this.pz), this.eyePos, 0x06d8f5, 0.25, 0.09);

            if (this.redsLeft === 0 && !this.shieldBroken) {
              this.shieldBroken = true;
              this.audio.shieldBreak();
              this.fx.spawnExplosion(this.eyePos, 0x06d8f5, 38, 16);
              if (this.arenaShield) {
                this.factory.unregisterDualNodeTree(this.arenaShield);
                this.worldGroup.remove(this.arenaShield);
                this.arenaShield = null;
              }
              this.showCallout('Force field shattered', 'Shoot or leap into Big Brother', 3.0, 'amber');
            }
            this.emitHud();
          }

          if (gz === SUMMIT_GZ && this.shieldBroken && this.eyeState !== 'red') {
            this.obliterateEye();
          }
        } else if (this.py < -7.5) {
          this.killPlayer('Fell into deep space');
        }
      } else {
        this.wasJumping = true;
      }

      if (this.arenaTransporter) {
        this.mats.aaa.transporterBeam.uniforms.uTime.value += dt;
        this.arenaTransporter.rotation.y += dt * 1.8;
        if (
          canTriggerTransporter(
            this.px,
            this.pz,
            this.arenaTransporter.position.x,
            this.arenaTransporter.position.z,
            this.transporterCooldown,
          )
        ) {
          this.warpOpen = true;
          this.shellState = 'paused';
          this.clearHeldInputs();
          this.audio.setPaused(true);
          this.syncBodyAttributes();
          this.emitHud();
          return;
        }
      }
    } else {
      this.py += dt * 10;
      if (this.arenaPlayer) this.arenaPlayer.rotation.x += dt * 7;
    }

    // Animate Player & Contact Shadow
    if (this.arenaPlayer) {
      this.idleTime += dt;
      this.landSquash = Math.max(0, this.landSquash - dt * 5.2);
      this.recoil = Math.max(0, this.recoil - dt * 6.5);
      const spd = Math.hypot(this.vx, this.vz);
      const targetBlend = !this.jumping && spd > 0.35 ? THREE.MathUtils.clamp(spd / 8.5, 0, 1) : 0;
      this.walkBlend = THREE.MathUtils.lerp(this.walkBlend, targetBlend, 1 - Math.exp(-10 * dt));

      if (!this.jumping && spd > 0.35) {
        this.walkPhase += spd * dt * 1.18;
        const stepIdx = Math.floor((this.walkPhase + Math.PI / 2) / Math.PI);
        if (stepIdx !== this.lastStepIdx) {
          this.lastStepIdx = stepIdx;
          this.audio.footstep(false);
          if (this.era === 'aaa') {
            const side = stepIdx % 2 === 0 ? -0.24 : 0.24;
            this.fx.spawnExplosion(
              _vecA.set(
                this.px + Math.cos(this.visualYaw) * side,
                0.05,
                this.pz - Math.sin(this.visualYaw) * side,
              ),
              0x06d8f5,
              3,
              2.4,
            );
          }
        }
      }

      const targetYaw = this.facing + Math.PI;
      const deltaYaw = shortestAngleDelta(this.visualYaw, targetYaw);
      this.visualYaw += deltaYaw * (1 - Math.exp(-14 * dt));
      this.turnLean = THREE.MathUtils.lerp(
        this.turnLean,
        THREE.MathUtils.clamp(deltaYaw, -1, 1) * this.walkBlend,
        1 - Math.exp(-10 * dt),
      );

      this.arenaPlayer.position.set(this.px, this.py, this.pz);
      this.arenaPlayer.rotation.y = this.visualYaw;
      this.arenaPlayer.visible =
        !this.hurtBlink || this.invuln <= 0 || Math.floor(this.invuln * 14) % 2 === 0;

      if (this.arenaShadow) {
        const gx = Math.round(this.px / TILE_SIZE);
        const gz = Math.round(this.pz / TILE_SIZE);
        const hasTile = this.arenaTiles.has(tileKey(gx, gz));
        this.arenaShadow.visible = hasTile && this.py >= -0.2;
        this.arenaShadow.position.set(this.px, 0.025, this.pz);
        const shadowScale = Math.max(0.45, 1.0 - this.py * 0.14);
        this.arenaShadow.scale.setScalar(shadowScale);
      }

      animateRobotPose(this.arenaPlayer, dt, {
        walkPhase: this.walkPhase,
        walkBlend: this.walkBlend,
        jumping: this.jumping,
        vy: this.vy,
        landSquash: this.landSquash,
        recoil: this.recoil,
        turnLean: this.turnLean,
        idleTime: this.idleTime,
      });
    }

    // Update Arena Bullets
    for (let i = this.arenaBullets.length - 1; i >= 0; i--) {
      const b = this.arenaBullets[i];
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;
      let hit = false;

      if (this.shieldBroken && b.mesh.position.distanceTo(this.eyePos) < 3.6) {
        hit = true;
        this.obliterateEye();
      } else if (!this.shieldBroken && b.mesh.position.distanceTo(this.eyePos) < 3.8) {
        hit = true;
        this.audio.ricochet();
        this.fx.spawnExplosion(b.mesh.position, 0x06d8f5, 5, 6);
      }

      for (let j = this.arenaEnemies.length - 1; j >= 0 && !hit; j--) {
        const e = this.arenaEnemies[j];
        if (e.dying) continue;
        const hitDist = e.type === 'roller' ? 2.4 : 1.65;
        if (b.mesh.position.distanceTo(e.node.position) < hitDist) {
          hit = true;
          if (e.hp < 50) {
            e.dying = true;
            e.dieTimer = 0.38;
            this.audio.explosion();
            this.hitstop = 0.035;
            this.trauma = Math.min(1, this.trauma + 0.28);
            this.fx.spawnExplosion(e.node.position, 0xf59e0b, 18, 12);
            this.awardPoints(350, true);
          } else {
            this.audio.ricochet();
            e.hitFlash = 0.1;
            this.fx.spawnExplosion(b.mesh.position, 0xfde047, 5, 7);
          }
        }
      }

      if (hit || b.life <= 0) {
        this.worldGroup.remove(b.mesh);
        this.arenaBullets.splice(i, 1);
      }
    }

    // Update Arena Enemies (with KO topple & wide-drum roller collision)
    for (let i = this.arenaEnemies.length - 1; i >= 0; i--) {
      const e = this.arenaEnemies[i];
      if (e.dying) {
        e.dieTimer -= dt;
        e.node.rotation.x += dt * 11;
        e.node.rotation.z += dt * 8;
        e.node.position.y += dt * 2.5;
        e.node.scale.setScalar(Math.max(0.01, e.dieTimer / 0.38));
        e.shadow.scale.setScalar(Math.max(0.01, e.dieTimer / 0.38));
        if (e.dieTimer <= 0) {
          this.factory.unregisterDualNodeTree(e.node);
          this.worldGroup.remove(e.node, e.shadow);
          this.arenaEnemies.splice(i, 1);
        }
        continue;
      }

      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        e.node.scale.setScalar(1.0 + Math.sin(e.hitFlash * 40) * 0.06);
      } else {
        e.node.scale.setScalar(1);
      }

      if (e.type === 'bird' || e.type === 'interceptor') {
        e.phase += dt * (e.type === 'interceptor' ? 2.75 : 1.95);
        e.node.position.x = e.baseX + Math.sin(e.phase) * 5.6;
        e.node.position.z = e.baseZ + Math.cos(e.phase * 0.75) * 4.6;
        e.node.position.y = 1.6 + Math.sin(e.phase * 3) * 0.6;
        e.node.rotation.y = Math.atan2(Math.cos(e.phase), -Math.sin(e.phase * 0.75));
      } else if (e.type === 'roller') {
        e.node.position.z += e.dir * 7.0 * dt;
        e.node.rotation.x += e.dir * dt * 4.6;
        if (e.node.position.z > 7 || e.node.position.z < -13) e.dir *= -1;
      } else if (e.type === 'geodesic') {
        e.node.position.x += e.vx * dt;
        e.node.position.z += e.vz * dt;
        e.node.rotation.x += dt * 2.5;
        e.node.rotation.y += dt * 2.1;
        if (Math.abs(e.node.position.x) > 6.2) e.vx *= -1;
        if (e.node.position.z > 7 || e.node.position.z < -14) e.vz *= -1;
      }

      e.shadow.position.set(e.node.position.x, 0.02, e.node.position.z);

      const collided =
        e.type === 'roller'
          ? checkRollerCollision(this.px, this.py, this.pz, e.node.position.x, e.node.position.y, e.node.position.z)
          : checkEnemySphereCollision(this.px, this.py, this.pz, e.node.position.x, e.node.position.y, e.node.position.z);
      if (collided) {
        this.killPlayer('Destroyed by patrol unit');
      }
    }

    // Smooth camera follow + trauma² shake
    const preset = CAM_PRESETS[this.camIdx];
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, preset.fov, 1 - Math.exp(-6 * dt));
    this.camera.updateProjectionMatrix();
    _targetCam.set(this.px * 0.52, preset.y + 0.5, this.pz + preset.z + 1.2);
    this.camera.position.lerp(_targetCam, 1 - Math.exp(-5.5 * dt));
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * 0.9;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
    }
    _lookAt.set(this.px * 0.35, 1.5, this.pz - 6.8);
    this.camera.lookAt(_lookAt);
  }

  // ==================== Space Tunnel & Boss ====================
  private startSpaceStage(bossMode: boolean): void {
    this.clearWorld();
    this.mode = 'space';
    this.spaceBossMode = bossMode;
    this.sx = 0;
    this.sy = 0;
    this.spaceTimer = bossMode ? 45 : 15;
    this.bossHp = BOSS_MAX_HP;
    this.bossTurn = 0;
    this.spikeCd = 1.0;
    this.spaceShootCd = 0;
    this.spaceInvuln = 1.2;

    this.spaceShip = this.factory.createDualRobot();
    this.spaceShip.rotation.x = -Math.PI / 2.2;
    this.worldGroup.add(this.spaceShip);

    for (let i = 0; i < 10; i++) {
      const h = this.factory.registerDualNode(
        new THREE.Mesh(this.geos.hoopAaa, this.mats.aaa.chrome),
        new THREE.Mesh(this.geos.hoopClassic, this.mats.classic.blue),
      );
      h.position.z = -i * 10;
      this.worldGroup.add(h);
      this.spaceHoops.push(h);
    }

    if (bossMode) {
      this.spaceBoss = this.factory.createDualSpaceBoss();
      this.spaceBoss.position.set(0, 0, -26);
      this.worldGroup.add(this.spaceBoss);
      this.showCallout('Space-Face Boss', 'Defeat the Cyber-Deity before time runs out', 3.0, 'amber');
    } else {
      this.showCallout('Space tunnel', 'Blast chrome tetras and dodge incoming shards', 2.6, 'cyan');
    }

    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, 2.2, 11);
    this.camera.lookAt(0, 0, -20);
    this.emitHud();
  }

  private updateSpace(dt: number): void {
    this.spaceTimer -= dt;
    if (this.spaceShootCd > 0) this.spaceShootCd -= dt;
    if (this.spaceInvuln > 0) this.spaceInvuln -= dt;

    const move = this.getMoveVector();
    this.sx = THREE.MathUtils.clamp(this.sx + move.x * 14 * dt, -8.5, 8.5);
    this.sy = THREE.MathUtils.clamp(this.sy - move.y * 11 * dt, -5.5, 5.5);

    if (this.spaceShip) {
      this.spaceShip.position.set(this.sx, this.sy, 2);
      this.spaceShip.rotation.z = THREE.MathUtils.lerp(
        this.spaceShip.rotation.z,
        -move.x * 0.45,
        1 - Math.exp(-10 * dt),
      );
      this.spaceShip.visible = this.spaceInvuln <= 0 || Math.floor(this.spaceInvuln * 14) % 2 === 0;
    }

    for (const h of this.spaceHoops) {
      h.position.z += 38 * dt;
      if (h.position.z > 12) h.position.z -= 100;
    }

    if ((this.fireHeld || this.jumpHeld) && this.spaceShootCd <= 0) {
      this.spaceShootCd = 0.16;
      this.audio.fire();
      const m = new THREE.Mesh(this.geos.spaceBoltGeo, this.mats.aaa.cyanGlow);
      m.position.set(this.sx, this.sy, 0.5);
      this.worldGroup.add(m);
      this.spaceBolts.push({ mesh: m, life: 1.4 });
    }

    if (this.spaceBossMode && this.spaceBoss) {
      this.spaceBoss.position.x = Math.sin(performance.now() * 0.0012) * 3.8;
      if (this.bossTurn > 0) {
        this.bossTurn -= dt;
        this.spaceBoss.rotation.y = THREE.MathUtils.lerp(this.spaceBoss.rotation.y, Math.PI, 1 - Math.exp(-7 * dt));
      } else {
        this.spaceBoss.rotation.y = THREE.MathUtils.lerp(this.spaceBoss.rotation.y, 0, 1 - Math.exp(-4 * dt));
        this.spikeCd -= dt;
        if (this.spikeCd <= 0) {
          this.spikeCd = 0.78;
          const sp = this.factory.registerDualNode(
            new THREE.Mesh(this.geos.spikeAaa, this.mats.aaa.redGlow),
            new THREE.Mesh(this.geos.spikeClassic, this.mats.classic.red),
          );
          sp.position.set(
            this.spaceBoss.position.x + (Math.random() - 0.5) * 6,
            (Math.random() - 0.5) * 6.5,
            -24,
          );
          this.worldGroup.add(sp);
          this.spaceObjs.push({ type: 'spike', node: sp, speed: 27 });
        }
      }
    } else if (Math.random() < dt * 2.8 && this.spaceTimer > 2) {
      const t = this.factory.registerDualNode(
        new THREE.Mesh(this.geos.tetraGeo, this.mats.aaa.chrome),
        new THREE.Mesh(this.geos.tetraGeo, this.mats.classic.yellow),
      );
      t.position.set((Math.random() - 0.5) * 15, (Math.random() - 0.5) * 9, -58);
      this.worldGroup.add(t);
      this.spaceObjs.push({ type: 'tetra', node: t, speed: 30 });
    }

    // Bolts
    for (let i = this.spaceBolts.length - 1; i >= 0; i--) {
      const b = this.spaceBolts[i];
      b.mesh.position.z -= 60 * dt;
      b.life -= dt;
      let hit = false;

      if (this.spaceBossMode && this.spaceBoss && b.mesh.position.distanceTo(this.spaceBoss.position) < 4.5) {
        hit = true;
        if (this.bossTurn <= 0.1) {
          const result = applyBossHit(this.bossHp, BOSS_MAX_HP);
          this.bossHp = result.hp;
          this.bossTurn = result.turnTimer;
          this.audio.bossHit();
          this.hitstop = 0.035;
          this.trauma = Math.min(1, this.trauma + 0.35);
          this.awardPoints(result.bonusPoints, false);
          this.fx.spawnExplosion(b.mesh.position, 0xfde047, 16, 14);
          if (result.defeated) {
            this.audio.bonus();
            this.fx.spawnExplosion(this.spaceBoss.position, 0x06d8f5, 55, 22);
            this.spaceBoss.visible = false;
            this.openGameOver('victory');
            return;
          }
          this.emitHud();
        } else {
          this.audio.ricochet();
        }
      }

      for (let j = this.spaceObjs.length - 1; j >= 0 && !hit; j--) {
        const o = this.spaceObjs[j];
        if (b.mesh.position.distanceTo(o.node.position) < 2.1) {
          hit = true;
          this.audio.explosion();
          this.fx.spawnExplosion(o.node.position, 0x06d8f5, 14, 12);
          this.factory.unregisterDualNodeTree(o.node);
          this.worldGroup.remove(o.node);
          this.spaceObjs.splice(j, 1);
          this.awardPoints(250, false);
        }
      }

      if (hit || b.life <= 0) {
        this.worldGroup.remove(b.mesh);
        this.spaceBolts.splice(i, 1);
      }
    }

    // Hazards (now actually damage player with invulnerability window!)
    for (let i = this.spaceObjs.length - 1; i >= 0; i--) {
      const o = this.spaceObjs[i];
      o.node.position.z += o.speed * dt;
      o.node.rotation.x += dt * 3;
      o.node.rotation.y += dt * 2.5;
      if (this.spaceShip && o.node.position.distanceTo(this.spaceShip.position) < 1.8) {
        this.fx.spawnExplosion(this.spaceShip.position, 0xf4283c, 18, 12);
        this.factory.unregisterDualNodeTree(o.node);
        this.worldGroup.remove(o.node);
        this.spaceObjs.splice(i, 1);
        if (this.spaceInvuln <= 0) {
          this.audio.explosion();
          this.trauma = Math.min(1, this.trauma + 0.65);
          this.hitstop = 0.045;
          this.lives = Math.max(0, this.lives - 1);
          this.spaceInvuln = 1.8;
          this.emitHud();
          if (this.lives <= 0) {
            this.openGameOver('gameover');
            return;
          }
        }
      } else if (o.node.position.z > 10) {
        this.factory.unregisterDualNodeTree(o.node);
        this.worldGroup.remove(o.node);
        this.spaceObjs.splice(i, 1);
      }
    }

    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma * 0.7;
      this.camera.position.set((Math.random() - 0.5) * shake, 2.2 + (Math.random() - 0.5) * shake, 11);
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    } else {
      this.camera.position.set(0, 2.2, 11);
    }

    if (this.spaceTimer <= 0) {
      if (this.spaceBossMode) {
        this.showCallout('Boss escaped', 'Advancing to next sector', 2.0, 'amber');
      }
      this.startArenaLevel((this.level % 6) + 1);
    }
  }

  // ==================== Doodle City ====================
  private applyDoodleLighting(): void {
    const isAAA = this.era === 'aaa';
    if (isAAA) {
      this.ambLight.intensity = 0.52;
      this.hemiLight.intensity = 1.05;
      this.keyLight.intensity = 2.1;
      this.rimLight.intensity = 26;
      this.eyeLight.color.setHex(0x60a5fa);
      this.eyeLight.position.set(18, 12, -18);
      this.eyeLight.intensity = 22;
    } else {
      this.ambLight.intensity = 1.0;
      this.hemiLight.intensity = 0.15;
      this.keyLight.intensity = 1.15;
      this.rimLight.intensity = 0;
      this.eyeLight.intensity = 0;
    }
  }

  private startDoodleCity(): void {
    this.clearWorld();
    this.mode = 'doodle';
    this.doodleTimer = DOODLE_DURATION_SEC;
    this.doodlePx = 0;
    this.doodlePy = 0.5;
    this.doodlePz = 0;
    this.doodleCd = 0;
    this.doodleElapsed = 0;
    this.doodleCamResetting = false;

    // Disable dynamic shadow map rendering inside Doodle City for locked 60 FPS
    this.keyLight.castShadow = false;
    this.applyDoodleLighting();

    this.doodleTrails = new DoodleTrailPool(this.mats, this.dualNodes, () => this.era);
    this.doodleTrails.updateCursorGuide(this.doodlePx, this.doodlePy, this.doodlePz, 0);
    this.worldGroup.add(this.doodleTrails.group);

    this.setDoodleArtifact(0);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(_doodleHomeCam);
    this.orbitControls.target.copy(_doodleHomeTarget);
    this.orbitControls.update();
    this.syncOrbitControls();
    this.showCallout(
      'Doodle City 3D',
      'WASD move in 3D · Q/E altitude · Drag to orbit',
      3.0,
      'cyan',
    );
  }

  private setDoodleArtifact(idx: number): void {
    this.doodleIdx = wrapDoodleIndex(idx);
    if (this.doodleCursor) {
      this.factory.unregisterDualNodeTree(this.doodleCursor);
      this.worldGroup.remove(this.doodleCursor);
    }
    this.doodleCursor = this.factory.createDoodleArtifact(this.doodleIdx);
    this.doodleCursor.position.set(this.doodlePx, this.doodlePy, this.doodlePz);
    this.worldGroup.add(this.doodleCursor);
    this.audio.tileFlip(this.doodleIdx);
  }

  private updateDoodle(dt: number): void {
    this.doodleTimer = Math.max(0, this.doodleTimer - dt);
    this.doodleElapsed += dt;

    // Camera-relative horizontal movement across the 3D floor plane (X/Z)
    const mv = this.getMoveVector();
    let my = 0;
    if (this.keys.has('KeyQ')) my -= 1;
    if (this.keys.has('KeyE')) my += 1;

    this.camera.getWorldDirection(_doodleFwd);
    _doodleFwd.y = 0;
    if (_doodleFwd.lengthSq() < 0.0001) {
      _doodleFwd.set(0, 0, -1);
    } else {
      _doodleFwd.normalize();
    }
    _doodleRight.crossVectors(_doodleFwd, _worldUp).normalize();

    const forwardInput = -mv.y; // W / ArrowUp = forward into 3D scene
    const rightInput = mv.x;
    const speedXZ = 11.5;
    const speedY = 8.5;

    this.doodlePx = THREE.MathUtils.clamp(
      this.doodlePx + (_doodleRight.x * rightInput + _doodleFwd.x * forwardInput) * speedXZ * dt,
      -DOODLE_BOUNDS_X,
      DOODLE_BOUNDS_X,
    );
    this.doodlePz = THREE.MathUtils.clamp(
      this.doodlePz + (_doodleRight.z * rightInput + _doodleFwd.z * forwardInput) * speedXZ * dt,
      -DOODLE_BOUNDS_Z,
      DOODLE_BOUNDS_Z,
    );
    this.doodlePy = THREE.MathUtils.clamp(
      this.doodlePy + my * speedY * dt,
      DOODLE_BOUNDS_Y_MIN,
      DOODLE_BOUNDS_Y_MAX,
    );

    if (this.doodleTrails) {
      this.doodleTrails.updateCursorGuide(
        this.doodlePx,
        this.doodlePy,
        this.doodlePz,
        this.doodleElapsed,
      );
    }

    if (this.doodleCursor) {
      this.doodleCursor.position.set(this.doodlePx, this.doodlePy, this.doodlePz);
      if (this.doodleSpin) {
        this.doodleCursor.rotation.x += dt * 1.25;
        this.doodleCursor.rotation.y += dt * 1.75;
      }
      this.doodleCd -= dt;
      const moving = Math.hypot(mv.x, mv.y, my) > 0.05;
      if (this.doodlePaint && this.doodleCd <= 0 && moving && this.doodleTrails) {
        this.doodleCd = 0.075;
        this.doodleTrails.stamp(
          this.doodleIdx,
          this.doodleCursor.position,
          this.doodleCursor.quaternion,
          this.doodleCursor.scale,
        );
      }
    }

    if (this.doodleCamResetting) {
      const k = 1 - Math.exp(-8 * dt);
      this.camera.position.lerp(_doodleHomeCam, k);
      this.orbitControls.target.lerp(_doodleHomeTarget, k);
      if (
        this.camera.position.distanceToSquared(_doodleHomeCam) < 0.02 &&
        this.orbitControls.target.distanceToSquared(_doodleHomeTarget) < 0.02
      ) {
        this.camera.position.copy(_doodleHomeCam);
        this.orbitControls.target.copy(_doodleHomeTarget);
        this.doodleCamResetting = false;
      }
    }

    this.orbitControls.update();

    if (this.doodleTimer <= 0) {
      this.returnToTitle();
    }
  }

  // ==================== Main Loop ====================
  private tick(now: number): void {
    if (this.disposed) return;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    // Callout timer runs in real dt
    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.callout.visible = false;
        this.emitHud();
      }
    }

    // Space vista runs continuously in AAA
    if (this.era === 'aaa') {
      this.nebulaMat.uniforms.uTime.value += dt;
      this.planetMat.uniforms.uTime.value += dt;
      this.planetRings.rotation.z += dt * 0.04;
      this.dysonRing1.rotation.z += dt * 0.03;
      this.dysonRing2.rotation.z -= dt * 0.02;
      this.cosmicDust.rotation.y += dt * 0.014;
    }

    // FX always updates in real dt for crisp hitstop visuals
    this.fx.update(dt);

    if (this.mode === 'title') {
      this.updateTitleScene(dt);
    } else if (this.shellState === 'playing') {
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - dt);
      } else if (this.mode === 'arena') {
        this.updateArena(dt);
      } else if (this.mode === 'space') {
        this.updateSpace(dt);
      } else if (this.mode === 'doodle') {
        this.updateDoodle(dt);
      }
    }

    // ==================== Live Game-to-CRT vs Fullscreen Dive-In Pipeline ====================
    this.cabinetElapsed += dt;
    const diveRate = 2.2;
    if (this.cabinetDive < this.cabinetDiveTarget) {
      this.cabinetDive = Math.min(this.cabinetDiveTarget, this.cabinetDive + dt * diveRate);
    } else if (this.cabinetDive > this.cabinetDiveTarget) {
      this.cabinetDive = Math.max(this.cabinetDiveTarget, this.cabinetDive - dt * diveRate);
    }

    const useFullscreenDirect = this.cameraView === 'fullscreen' && this.cabinetDive >= 0.999;

    if (useFullscreenDirect) {
      // Zero extra render-target pass in Fullscreen Dive-In Mode
      const w = Math.max(1, this.mount.clientWidth);
      const h = Math.max(1, this.mount.clientHeight);
      const targetAspect = w / h;
      if (Math.abs(this.camera.aspect - targetAspect) > 0.001) {
        this.camera.aspect = targetAspect;
        this.camera.updateProjectionMatrix();
      }
      if (this.era === 'aaa' && this.composer && this.renderPass && this.cinematicPass) {
        if (this.bloomPass) this.bloomPass.enabled = true;
        this.renderPass.scene = this.scene;
        this.renderPass.camera = this.camera;
        this.aberrationPulse = Math.max(0, this.aberrationPulse - dt * 0.04);
        this.cinematicPass.uniforms.uAberration.value = 0.0011 + this.aberrationPulse;
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      // 1. Render live I, Robot game scene into CRT WebGLRenderTarget matching physical CRT aspect
      const activeTarget = this.era === 'classic' ? this.crtTargetClassic : this.crtTargetAaa;
      this.cabinet.setCrtTexture(activeTarget.texture);
      this.camera.aspect = STUDIO_CRT_ASPECT;
      this.camera.updateProjectionMatrix();
      this.renderer.setRenderTarget(activeTarget);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);

      // 2. Drive live arcade cabinet controls & CRT bounce light
      const mv = this.getMoveVector();
      this.cabinet.update(dt, this.cabinetElapsed, {
        moveX: mv.x,
        moveY: mv.y,
        fireLeft: this.fireHeld || this.keys.has('KeyF'),
        fireRight: this.fireHeld || this.keys.has('KeyJ'),
        start1: this.jumpHeld || this.keys.has('Space') || this.keys.has('Enter'),
        start2: this.keys.has('KeyM') || this.keys.has('KeyE') || this.keys.has('KeyQ'),
        eyeState: this.eyeState,
        mode: this.mode,
        era: this.era,
      });

      // 3. Smooth [V] dive-in camera ease, Focus/Play/Full framing ease, or interactive orbit
      const { cam: desiredCam, target: desiredTarget } = this.getDesiredCabinetPose();

      if (this.cameraView === 'fullscreen') {
        const t = this.cabinetDive;
        const ease = t * t * (3 - 2 * t);
        _targetCam.set(0, 1.412, 0.485);
        this.cabinet.camera.position.lerp(_targetCam, 0.28 + ease * 0.52);
        this.cabinet.camera.lookAt(this.cabinet.crtWorldCenter);
      } else if (this.cabinetDive > 0.01) {
        this.cabinet.camera.position.lerp(desiredCam, 1 - Math.exp(-6 * dt));
        this.cabinetControls.target.lerp(desiredTarget, 1 - Math.exp(-6 * dt));
        this.cabinetControls.update();
      } else if (this.cabinetTransitioning) {
        const k = 1 - Math.exp(-8 * dt);
        this.cabinet.camera.position.lerp(desiredCam, k);
        this.cabinetControls.target.lerp(desiredTarget, k);
        if (
          this.cabinet.camera.position.distanceToSquared(desiredCam) < 0.0004 &&
          this.cabinetControls.target.distanceToSquared(desiredTarget) < 0.0004
        ) {
          this.cabinet.camera.position.copy(desiredCam);
          this.cabinetControls.target.copy(desiredTarget);
          this.cabinetTransitioning = false;
        }
        this.cabinetControls.update();
      } else {
        this.cabinetControls.update();
      }

      // 4. Render Arcade Cabinet scene (post-processed without bloom on GPU, direct on software WebGL)
      if (!this.isSoftwareGl && this.composer && this.renderPass && this.cinematicPass) {
        if (this.bloomPass) this.bloomPass.enabled = false;
        this.renderPass.scene = this.cabinet.scene;
        this.renderPass.camera = this.cabinet.camera;
        this.cinematicPass.uniforms.uAberration.value = 0.00055;
        this.composer.render();
        if (this.bloomPass) this.bloomPass.enabled = true;
      } else {
        this.renderer.render(this.cabinet.scene, this.cabinet.camera);
      }
    }

    // Telemetry + throttled HUD emit (~8Hz)
    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.5) {
      this.telemetryFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.telemetryMs = 1000 / Math.max(1, this.telemetryFps);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.hudEmitAccum += dt;
    if (this.shellState === 'playing' && this.hudEmitAccum >= 0.12) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private emitHud(): void {
    this.onHudUpdate({
      era: this.era,
      mode: this.mode,
      shellState: this.shellState,
      cameraView: this.cameraView,
      cabinetFraming: this.cabinetFraming,
      cabinetSheetsLoaded: [...this.cabinetSheetsLoaded] as [boolean, boolean, boolean],
      score: this.score,
      bestScore: this.bestScore,
      sector: this.level,
      sectorName: this.currentLevelDef.name,
      redsLeft: this.redsLeft,
      redsTotal: this.redsTotal,
      lives: this.lives,
      maxLives: this.maxLives,
      combo: this.combo,
      camIdx: this.camIdx,
      camLabel: CAM_PRESETS[this.camIdx].label,
      eyeState: this.eyeState,
      eyeProgress: this.eyeProgress,
      shieldBroken: this.shieldBroken,
      muted: this.audio.muted,
      crtEnabled: this.crtEnabled,
      touchEnabled: this.touchEnabled,
      spaceTimer: this.spaceTimer,
      spaceBossMode: this.spaceBossMode,
      bossHp: this.bossHp,
      bossMaxHp: BOSS_MAX_HP,
      warpOpen: this.warpOpen,
      gameover: this.gameoverSnapshot,
      leaderboard: this.leaderboard,
      callout: { ...this.callout },
      doodle: {
        artifactIndex: this.doodleIdx,
        artifactName: DOODLE_ARTIFACTS[this.doodleIdx],
        paint: this.doodlePaint,
        spin: this.doodleSpin,
        timerSec: this.doodleTimer,
        trailCount: this.doodleTrails?.totalCount ?? 0,
      },
      telemetry: {
        fps: this.telemetryFps,
        frameMs: this.telemetryMs,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        isSoftwareGl: this.isSoftwareGl,
        webGpuAvailable: this.webGpuAvailable,
      },
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.clearPendingTimeouts();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    window.removeEventListener('pointerup', this.boundPointerUp);

    this.clearWorld();
    this.cabinetControls.dispose();
    this.cabinet.dispose();
    this.crtTargetAaa.dispose();
    this.crtTargetClassic.dispose();
    this.orbitControls.dispose();
    this.factory.dispose();
    this.fx.dispose();
    this.geos.dispose();
    this.mats.dispose();
    this.textures.dispose();
    this.nebulaMat.dispose();
    this.planetMat.dispose();
    this.hdrEnvMap.dispose();
    this.composer?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
