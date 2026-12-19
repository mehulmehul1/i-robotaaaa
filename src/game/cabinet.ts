import * as THREE from 'three';
import {
  createAtomicRedPolycarbonateTextures,
  createAtomicRedShellMaterial,
  type AtomicRedTextures,
} from './atomicRed';
import type { EyePhase, GameEra, GameMode } from './types';

export const CRT_WIDTH = 0.50;
export const CRT_HEIGHT = 0.34;
export const CRT_ASPECT = CRT_WIDTH / CRT_HEIGHT;

export const CABINET_SHEET_URLS: readonly [string, string, string] = [
  '/assets/aistudio/atarisheet1_24b93d9e.png',
  '/assets/aistudio/atarisheet2_1d4b1d73.png',
  '/assets/aistudio/atarisheet3_3f2ab92c.jpg',
];

export interface UvRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * UV sub-rects inside each 50%-width half of the 3 aligned 16:9 atlas sheets.
 * Matches the attached Atari I, Robot 3-sheet layout cleanly.
 */
export const CABINET_UV_RECTS: Record<string, UvRect> = {
  marquee: { u0: 0.01, v0: 0.805, u1: 0.99, v1: 0.985 },
  leftSide: { u0: 0.00, v0: 0.30, u1: 0.50, v1: 0.80 },
  rightSide: { u0: 0.50, v0: 0.30, u1: 1.00, v1: 0.80 },
  controlDeck: { u0: 0.015, v0: 0.105, u1: 0.495, v1: 0.295 },
  placards: { u0: 0.015, v0: 0.012, u1: 0.495, v1: 0.088 },
  coinDoor: { u0: 0.555, v0: 0.015, u1: 0.945, v1: 0.292 },
};

/**
 * Slices a borderless 50/50 horizontal-split PBR atlas texture.
 * halfIndex 0 = left half [0.0..0.5], halfIndex 1 = right half [0.5..1.0].
 */
export function sliceAtlasTexture(tex: THREE.Texture, halfIndex: 0 | 1): THREE.Texture {
  const sliced = tex.clone();
  sliced.wrapS = THREE.ClampToEdgeWrapping;
  sliced.wrapT = THREE.ClampToEdgeWrapping;
  sliced.repeat.set(0.5, 1);
  sliced.offset.set(halfIndex * 0.5, 0);
  sliced.needsUpdate = true;
  return sliced;
}

function remapUvRect(geo: THREE.BufferGeometry, rect: UvRect): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(
      i,
      rect.u0 + u * (rect.u1 - rect.u0),
      rect.v0 + v * (rect.v1 - rect.v0),
    );
  }
  uv.needsUpdate = true;
  geo.setAttribute('uv1', uv.clone());
}

function duplicateUvToUv1(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) {
    geo.setAttribute('uv1', geo.attributes.uv.clone());
  }
}

/**
 * Builds the extruded side profile shape in (Z, Y) meters (origin Y=0 at floor, +Z forward).
 */
const SIDE_PROFILE_PTS: readonly [number, number][] = [
  [-0.40, 0.0],
  [0.30, 0.0],
  [0.26, 0.14],
  [0.26, 0.72],
  [0.44, 0.79],
  [0.44, 0.855],
  [0.16, 0.93],
  [-0.01, 0.99],
  [-0.06, 1.49],
  [0.29, 1.61],
  [0.22, 1.82],
  [-0.34, 1.82],
  [-0.40, 1.74],
];

const CAB_HALF_W = 0.34;
const SIDE_T = 0.024;
const INNER_W = (CAB_HALF_W - SIDE_T) * 2; // 0.632m

function createSideShape(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(SIDE_PROFILE_PTS[0][0], SIDE_PROFILE_PTS[0][1]);
  for (let i = 1; i < SIDE_PROFILE_PTS.length; i++) {
    shape.lineTo(SIDE_PROFILE_PTS[i][0], SIDE_PROFILE_PTS[i][1]);
  }
  shape.closePath();
  return shape;
}

/**
 * Maps side profile geometry vertices cleanly into the atlas side-art sub-rect.
 */
function mapSideArtUv(geo: THREE.BufferGeometry, rect: UvRect, flipX: boolean): void {
  const pos = geo.attributes.position;
  const minZ = -0.40;
  const maxZ = 0.44;
  const minY = 0.0;
  const maxY = 1.82;
  const uvArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getX(i); // in local shape coords: x = Z, y = Y
    const y = pos.getY(i);
    let nu = (z - minZ) / (maxZ - minZ);
    if (flipX) nu = 1 - nu;
    const nv = (y - minY) / (maxY - minY);
    uvArr[i * 2] = rect.u0 + nu * (rect.u1 - rect.u0);
    uvArr[i * 2 + 1] = rect.v0 + nv * (rect.v1 - rect.v0);
  }
  const uvAttr = new THREE.BufferAttribute(uvArr, 2);
  geo.setAttribute('uv', uvAttr);
  geo.setAttribute('uv1', uvAttr.clone());
}

/**
 * Creates a procedural fallback 50/50 horizontal split texture canvas so the cabinet
 * renders crisp artwork immediately before the 3 external PNG/JPG sheets load.
 */
function createProceduralFallbackSheet(sheetIndex: 1 | 2 | 3): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 576;
  const ctx = canvas.getContext('2d')!;
  const half = 512;

  if (sheetIndex === 1) {
    // Left = Albedo, Right = Flat OpenGL Normal
    ctx.fillStyle = '#080b12';
    ctx.fillRect(0, 0, half, 576);

    // Marquee band [v: 0.80..1.00] -> canvas y: 0..115
    ctx.fillStyle = '#05080d';
    ctx.fillRect(0, 0, half, 115);
    ctx.strokeStyle = '#18b848';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= half; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x + (x - half / 2) * 0.4, 114);
      ctx.stroke();
    }
    for (let y = 62; y < 115; y += 13) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(half, y);
      ctx.stroke();
    }
    ctx.font = '900 54px sans-serif';
    ctx.textAlign = 'center';
    const letters = [
      ['I', '#ef4444', -142],
      [',', '#f97316', -112],
      ['R', '#f59e0b', -72],
      ['O', '#3b82f6', -22],
      ['B', '#22c55e', 28],
      ['O', '#16a34a', 78],
      ['T', '#eab308', 128],
    ] as const;
    for (const [ch, col, ox] of letters) {
      ctx.fillStyle = col;
      ctx.fillText(ch, half / 2 + ox, 76);
    }

    // Side art [v: 0.30..0.80] -> y: 115..403
    ctx.fillStyle = '#0b1019';
    ctx.fillRect(0, 115, half, 288);
    ctx.strokeStyle = '#16a34a';
    for (let y = 315; y < 403; y += 18) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(half, y);
      ctx.stroke();
    }
    const cubeColors = ['#ef4444', '#3b82f6', '#eab308', '#22c55e'];
    for (let s = 0; s < 2; s++) {
      const ox = s * 256;
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = cubeColors[c];
        ctx.fillRect(ox + 45 + c * 42, 200 + (c % 2) * 58, 36, 36);
      }
    }

    // Control deck [u: 0..0.5, v: 0.10..0.30] -> x: 0..256, y: 403..518
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 403, 256, 115);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(46, 444, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.arc(210, 444, 16, 0, Math.PI * 2);
    ctx.fill();

    // Placards [u: 0..0.5, v: 0..0.10] -> x: 0..256, y: 518..576
    ctx.fillStyle = '#facc15';
    ctx.fillRect(10, 526, 112, 38);
    ctx.fillRect(134, 526, 112, 38);
    ctx.fillStyle = '#000';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText('THE LAW: NO JUMPING', 66, 542);
    ctx.fillText('WHEN EYE IS RED', 66, 554);
    ctx.fillText('DOODLE CITY', 190, 542);
    ctx.fillText('1 CREDIT = 3 MIN', 190, 554);

    // Coin door [u: 0.55..0.95, v: 0..0.30] -> x: 280..486, y: 403..576
    ctx.fillStyle = '#1f242e';
    ctx.fillRect(280, 403, 206, 173);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(286, 409, 194, 161);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(326, 434, 28, 32);
    ctx.fillRect(410, 434, 28, 32);

    // Right = OpenGL flat normal (#8080ff)
    ctx.fillStyle = 'rgb(128, 128, 255)';
    ctx.fillRect(half, 0, half, 576);
  } else if (sheetIndex === 2) {
    // Left = Depth (neutral mid-gray), Right = Roughness
    ctx.fillStyle = 'rgb(128, 128, 128)';
    ctx.fillRect(0, 0, half, 576);
    ctx.fillStyle = 'rgb(155, 155, 155)';
    ctx.fillRect(half, 0, half, 576);
    // Marquee glossier
    ctx.fillStyle = 'rgb(42, 42, 42)';
    ctx.fillRect(half, 0, half, 115);
  } else {
    // Left = Metallic, Right = AO
    ctx.fillStyle = 'rgb(20, 20, 20)';
    ctx.fillRect(0, 0, half, 576);
    // Coin door metallic
    ctx.fillStyle = 'rgb(185, 185, 185)';
    ctx.fillRect(275, 400, 220, 176);
    ctx.fillStyle = 'rgb(235, 235, 235)';
    ctx.fillRect(half, 0, half, 576);
  }
  return canvas;
}

export interface CabinetInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (positive = down/back)
  fireLeft: boolean;
  fireRight: boolean;
  start1: boolean;
  start2: boolean;
  eyeState: EyePhase;
  mode: GameMode;
  era: GameEra;
}

export interface CabinetAtlasStatus {
  sheet1: boolean;
  sheet2: boolean;
  sheet3: boolean;
}

export class IRobotCabinet {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly cabinetGroup = new THREE.Group();
  public readonly crtScreenMesh: THREE.Mesh;
  public readonly crtMaterial: THREE.ShaderMaterial;
  public readonly crtWorldCenter = new THREE.Vector3(0, 1.274, 0.020);
  public readonly homeCameraPos = new THREE.Vector3(0.0, 1.41, 1.92);
  public readonly homeTargetPos = new THREE.Vector3(0.0, 1.29, 0.04);
  public readonly fullCabinetCameraPos = new THREE.Vector3(0.62, 1.14, 3.16);
  public readonly fullCabinetTargetPos = new THREE.Vector3(0.0, 0.92, 0.02);

  private readonly crtBounceLight: THREE.PointLight;
  private readonly marqueeLight: THREE.PointLight;
  private readonly statusLedMat: THREE.MeshStandardMaterial;
  private readonly statusLedLight: THREE.PointLight;
  private readonly atomicRedTextures: AtomicRedTextures;
  private readonly joystickPivot = new THREE.Group();
  private readonly btnFireLeft: THREE.Mesh;
  private readonly btnFireRight: THREE.Mesh;
  private readonly btnStart1: THREE.Mesh;
  private readonly btnStart2: THREE.Mesh;
  private readonly btnFireLeftMat: THREE.MeshStandardMaterial;
  private readonly btnFireRightMat: THREE.MeshStandardMaterial;
  private readonly btnStart1Mat: THREE.MeshStandardMaterial;
  private readonly btnStart2Mat: THREE.MeshStandardMaterial;
  private readonly coinBtnMats: THREE.MeshStandardMaterial[] = [];

  private readonly atlasMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly marqueeMat: THREE.MeshStandardMaterial;
  private readonly sideArtMat: THREE.MeshStandardMaterial;
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly placardMat: THREE.MeshStandardMaterial;
  private readonly coinDoorMat: THREE.MeshStandardMaterial;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly sheetBaseTex: (THREE.Texture | null)[] = [null, null, null];
  private readonly slicedMaps: Record<
    'albedo' | 'normal' | 'depth' | 'roughness' | 'metallic' | 'ao',
    THREE.Texture | null
  > = {
    albedo: null,
    normal: null,
    depth: null,
    roughness: null,
    metallic: null,
    ao: null,
  };

  private readonly isSoftwareGl: boolean;
  private readonly maxAniso: number;
  private readonly bounceColor = new THREE.Color(0x06d8f5);
  private readonly onAtlasStatus?: (status: [boolean, boolean, boolean]) => void;
  public sheetsLoaded: [boolean, boolean, boolean] = [false, false, false];
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    initialCrtTexture: THREE.Texture,
    isSoftwareGl: boolean,
    envMap: THREE.Texture | null,
    onAtlasStatus?: (status: [boolean, boolean, boolean]) => void,
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.onAtlasStatus = onAtlasStatus;

    this.scene.background = new THREE.Color(0x0b0d12);
    this.scene.fog = new THREE.FogExp2(0x0b0d12, 0.14);
    // Dedicated high-contrast obsidian studio softbox PMREM so clearcoat
    // Atomic Red polycarbonate catches razor-sharp white studio streaks & ruby edge glow.
    const studioEnv = this.buildStudioEnvMap(renderer);
    this.ownedTextures.push(studioEnv);
    this.scene.environment = studioEnv ?? envMap;
    this.scene.environmentIntensity = 1.38;

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 30);
    this.camera.position.copy(this.homeCameraPos);
    this.camera.lookAt(this.homeTargetPos);

    // Create initial procedural atlas textures so the cabinet looks finished immediately
    const fb1 = new THREE.CanvasTexture(createProceduralFallbackSheet(1));
    fb1.colorSpace = THREE.SRGBColorSpace;
    const fb2 = new THREE.CanvasTexture(createProceduralFallbackSheet(2));
    fb2.colorSpace = THREE.NoColorSpace;
    const fb3 = new THREE.CanvasTexture(createProceduralFallbackSheet(3));
    fb3.colorSpace = THREE.NoColorSpace;
    this.sheetBaseTex[0] = fb1;
    this.sheetBaseTex[1] = fb2;
    this.sheetBaseTex[2] = fb3;

    // Shared atlas PBR materials
    this.marqueeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.02,
      emissive: 0xfff5e4,
      emissiveIntensity: 0.88,
      bumpScale: 0.002,
      aoMapIntensity: 0.35,
    });
    this.sideArtMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.08,
      normalScale: new THREE.Vector2(0.85, 0.85),
      aoMapIntensity: 0.75,
    });
    this.deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.14,
      normalScale: new THREE.Vector2(0.75, 0.75),
      aoMapIntensity: 0.85,
    });
    this.placardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.05,
      aoMapIntensity: 0.55,
    });
    this.coinDoorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.72,
      normalScale: new THREE.Vector2(1.0, 1.0),
      aoMapIntensity: 0.9,
    });
    this.atlasMaterials.push(
      this.marqueeMat,
      this.sideArtMat,
      this.deckMat,
      this.placardMat,
      this.coinDoorMat,
    );
    this.ownedMaterials.push(...this.atlasMaterials);

    this.applySlicedMaps();

    // Translucent "Atomic Red" smoked polycarbonate shell materials (TSL-ready PBR + Fresnel ruby rim)
    this.atomicRedTextures = createAtomicRedPolycarbonateTextures(this.maxAniso);
    const blackWoodMat = createAtomicRedShellMaterial(this.atomicRedTextures, 'shell');
    const bezelMat = createAtomicRedShellMaterial(this.atomicRedTextures, 'bezel');
    const shroudMat = createAtomicRedShellMaterial(this.atomicRedTextures, 'shroud');
    const tMoldMat = new THREE.MeshPhysicalMaterial({
      color: 0x15171d,
      roughness: 0.48,
      metalness: 0.08,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42,
    });
    const innerGasketMat = new THREE.MeshStandardMaterial({
      color: 0x090b0f,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.22,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xf2f6fb,
      roughness: 0.10,
      metalness: 0.96,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x262b35,
      roughness: 0.34,
      metalness: 0.86,
    });
    this.statusLedMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.0,
    });
    this.ownedMaterials.push(
      blackWoodMat,
      tMoldMat,
      shroudMat,
      bezelMat,
      innerGasketMat,
      chromeMat,
      darkSteelMat,
      this.statusLedMat,
    );

    // ==================== 1. Extruded Side Panels & T-Molding ====================
    const sideShape = createSideShape();
    const sideExtrudeGeo = new THREE.ExtrudeGeometry(sideShape, {
      depth: SIDE_T,
      bevelEnabled: false,
      curveSegments: 8,
    });
    duplicateUvToUv1(sideExtrudeGeo);
    this.ownedGeometries.push(sideExtrudeGeo);

    const rightSideWood = new THREE.Mesh(sideExtrudeGeo, blackWoodMat);
    rightSideWood.position.x = CAB_HALF_W;
    rightSideWood.rotation.y = -Math.PI / 2;
    rightSideWood.castShadow = !isSoftwareGl;
    rightSideWood.receiveShadow = !isSoftwareGl;

    const leftSideWood = new THREE.Mesh(sideExtrudeGeo, blackWoodMat);
    leftSideWood.position.x = -CAB_HALF_W + SIDE_T;
    leftSideWood.rotation.y = -Math.PI / 2;
    leftSideWood.castShadow = !isSoftwareGl;
    leftSideWood.receiveShadow = !isSoftwareGl;

    this.cabinetGroup.add(leftSideWood, rightSideWood);

    // Side art planar decals sitting 0.0018m proud of outer faces
    // In sheet1: leftSide has front hood on RIGHT (flipX=false); rightSide has front hood on LEFT (flipX=true)
    const leftArtGeo = new THREE.ShapeGeometry(sideShape, 8);
    mapSideArtUv(leftArtGeo, CABINET_UV_RECTS.leftSide, false);
    const rightArtGeo = new THREE.ShapeGeometry(sideShape, 8);
    mapSideArtUv(rightArtGeo, CABINET_UV_RECTS.rightSide, true);
    this.ownedGeometries.push(leftArtGeo, rightArtGeo);

    const rightArtMesh = new THREE.Mesh(rightArtGeo, this.sideArtMat);
    rightArtMesh.position.x = CAB_HALF_W + 0.0018;
    rightArtMesh.rotation.y = -Math.PI / 2;

    const leftArtMesh = new THREE.Mesh(leftArtGeo, this.sideArtMat);
    leftArtMesh.position.x = -CAB_HALF_W - 0.0018;
    leftArtMesh.rotation.y = Math.PI / 2;
    // Flip left art Z coordinate alignment by scaling Z? No, rotateY(+PI/2) mirrors X->-Z, so let's keep -PI/2 with double side or invert face winding!
    // Even cleaner: rotateY(-Math.PI/2) and flip normals via BackSide material or simply build mirrored face with side: DoubleSide on sideArtMat!
    this.sideArtMat.side = THREE.DoubleSide;
    leftArtMesh.rotation.y = -Math.PI / 2;

    this.cabinetGroup.add(leftArtMesh, rightArtMesh);

    // Rubber T-molding trim around both side panel perimeters
    for (const sideSign of [-1, 1]) {
      const tx = sideSign * (CAB_HALF_W - SIDE_T * 0.5);
      const pts = SIDE_PROFILE_PTS.map(([z, y]) => new THREE.Vector3(tx, y, z));
      // Build sharp-cornered polyline segments using CurvePath of LineCurve3 so T-molding hugs angles cleanly
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        path.add(new THREE.LineCurve3(a, b));
      }
      const tubeGeo = new THREE.TubeGeometry(path, 96, 0.0132, 6, true);
      this.ownedGeometries.push(tubeGeo);
      const tube = new THREE.Mesh(tubeGeo, tMoldMat);
      this.cabinetGroup.add(tube);
    }

    // ==================== 2. Watertight Cabinet Carcass ====================
    const addBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rx = 0,
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      duplicateUvToUv1(g);
      this.ownedGeometries.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = !isSoftwareGl;
      this.cabinetGroup.add(m);
      return m;
    };

    // Main rear spine, floor base, top lid, kickplate, coin door wall, marquee underside
    addBox(INNER_W, 1.74, 0.03, 0, 0.87, -0.385, blackWoodMat); // back wall
    addBox(INNER_W, 0.08, 0.70, 0, 0.04, -0.05, blackWoodMat); // base plate
    addBox(INNER_W, 0.03, 0.56, 0, 1.805, -0.06, blackWoodMat); // top roof
    addBox(INNER_W, 0.145, 0.04, 0, 0.072, 0.255, tMoldMat, 0.28); // recessed lower kickplate
    addBox(INNER_W, 0.585, 0.03, 0, 0.43, 0.245, blackWoodMat); // front lower coin wall
    addBox(INNER_W, 0.04, 0.36, 0, 0.76, 0.26, blackWoodMat); // under-control-panel soffit
    addBox(INNER_W, 0.04, 0.28, 0, 0.825, 0.30, blackWoodMat); // control deck solid core
    addBox(INNER_W, 0.03, 0.36, 0, 1.545, 0.115, blackWoodMat, -0.33); // marquee hood underside
    addBox(INNER_W, 0.52, 0.03, 0, 1.24, -0.095, blackWoodMat); // CRT cavity backing wall
    addBox(INNER_W, 0.03, 0.28, 0, 0.96, 0.05, blackWoodMat); // CRT cavity floor shelf
    addBox(INNER_W, 0.20, 0.03, 0, 1.71, 0.10, blackWoodMat); // marquee rear lightbox baffle

    // Front lip of control panel shelf
    addBox(INNER_W, 0.068, 0.024, 0, 0.822, 0.432, tMoldMat);

    // ==================== 3. Backlit Marquee Box (0.62m x 0.18m) ====================
    const marqueeGeo = new THREE.PlaneGeometry(0.62, 0.185);
    remapUvRect(marqueeGeo, CABINET_UV_RECTS.marquee);
    this.ownedGeometries.push(marqueeGeo);
    const marqueeMesh = new THREE.Mesh(marqueeGeo, this.marqueeMat);
    marqueeMesh.position.set(0, 1.715, 0.256);
    marqueeMesh.rotation.x = -0.322;
    this.cabinetGroup.add(marqueeMesh);

    // Brushed aluminum top & bottom marquee retainer brackets
    addBox(0.632, 0.018, 0.022, 0, 1.812, 0.225, darkSteelMat, -0.322);
    addBox(0.632, 0.018, 0.022, 0, 1.622, 0.290, darkSteelMat, -0.322);

    // ==================== 4. Recessed 19" CRT Bezel, Placards & Curved Screen ====================
    const crtBayGroup = new THREE.Group();
    crtBayGroup.position.set(0, 1.245, 0.005);
    crtBayGroup.rotation.x = -0.10;
    this.cabinetGroup.add(crtBayGroup);

    // Translucent Atomic Red molded outer bezel surrounding 0.50m × 0.34m CRT opening
    const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.080, 0.062), bezelMat);
    bezelTop.position.set(0, 0.212, 0.01);
    const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.098, 0.066), bezelMat);
    bezelBot.position.set(0, -0.220, 0.015);
    const bezelL = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.352, 0.062), bezelMat);
    bezelL.position.set(-0.276, 0.004, 0.01);
    const bezelR = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.352, 0.062), bezelMat);
    bezelR.position.set(0.276, 0.004, 0.01);
    for (const bm of [bezelTop, bezelBot, bezelL, bezelR]) {
      duplicateUvToUv1(bm.geometry);
      this.ownedGeometries.push(bm.geometry);
      crtBayGroup.add(bm);
    }

    // Crisp matte obsidian inner screen gasket (mirrors dark glass border of red GBA reference)
    const gTop = new THREE.Mesh(new THREE.BoxGeometry(0.518, 0.014, 0.048), innerGasketMat);
    gTop.position.set(0, 0.175, 0.022);
    const gBot = new THREE.Mesh(new THREE.BoxGeometry(0.518, 0.014, 0.048), innerGasketMat);
    gBot.position.set(0, -0.167, 0.022);
    const gL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.356, 0.048), innerGasketMat);
    gL.position.set(-0.255, 0.004, 0.022);
    const gR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.356, 0.048), innerGasketMat);
    gR.position.set(0.255, 0.004, 0.022);
    for (const gm of [gTop, gBot, gL, gR]) {
      this.ownedGeometries.push(gm.geometry);
      crtBayGroup.add(gm);
    }

    // Glowing status LED jewel inset on upper-right bezel corner (echoing reference GBA LED)
    const ledRingGeo = new THREE.CylinderGeometry(0.0072, 0.0085, 0.006, 16);
    ledRingGeo.rotateX(Math.PI / 2);
    const ledRing = new THREE.Mesh(ledRingGeo, darkSteelMat);
    ledRing.position.set(0.232, 0.206, 0.043);
    const ledGeo = new THREE.SphereGeometry(0.0048, 12, 10);
    const ledMesh = new THREE.Mesh(ledGeo, this.statusLedMat);
    ledMesh.position.set(0.232, 0.206, 0.046);
    // Soft jewel glow (low intensity & short radius so it never streaks across marquee hood clearcoat)
    this.statusLedLight = new THREE.PointLight(0x10b981, 0.08, 0.09, 2);
    this.statusLedLight.position.set(0.232, 0.206, 0.062);
    this.ownedGeometries.push(ledRingGeo, ledGeo);
    crtBayGroup.add(ledRing, ledMesh, this.statusLedLight);

    // Two instruction placard decals mounted on lower bezel lip
    const placardGeo = new THREE.PlaneGeometry(0.43, 0.062);
    remapUvRect(placardGeo, CABINET_UV_RECTS.placards);
    this.ownedGeometries.push(placardGeo);
    const placardMesh = new THREE.Mesh(placardGeo, this.placardMat);
    placardMesh.position.set(0, -0.222, 0.050);
    crtBayGroup.add(placardMesh);

    // Convex pillow-curved CRT glass: 0.50m × 0.34m (fills >=80% viewport width on play zoom cleanly!)
    const crtGeo = new THREE.PlaneGeometry(CRT_WIDTH, CRT_HEIGHT, 24, 20);
    const cPos = crtGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const px = cPos.getX(i);
      const py = cPos.getY(i);
      const nx = px / (CRT_WIDTH * 0.5);
      const ny = py / (CRT_HEIGHT * 0.5);
      const r2 = Math.min(1, nx * nx * 0.55 + ny * ny * 0.55);
      const bulge = 0.020 * (1 - r2);
      cPos.setZ(i, bulge);
    }
    crtGeo.computeVertexNormals();
    this.ownedGeometries.push(crtGeo);

    this.crtMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: initialCrtTexture },
        uClassic: { value: 0.0 },
        uTime: { value: 0.0 },
        uBloomBoost: { value: 1.05 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uClassic;
        uniform float uTime;
        uniform float uBloomBoost;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        vec2 barrel(vec2 uv, float amt) {
          vec2 c = uv * 2.0 - 1.0;
          float r2 = dot(c, c);
          c *= 1.0 + amt * r2;
          return c * 0.5 + 0.5;
        }

        void main() {
          float k = mix(0.055, 0.095, uClassic);
          vec2 uv = barrel(vUv, k);

          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            gl_FragColor = vec4(0.015, 0.018, 0.024, 1.0);
            return;
          }

          vec3 col = texture2D(uMap, uv).rgb;

          // Subtle horizontal scanlines + RGB aperture grille phosphor triads
          float scanFreq = mix(240.0, 175.0, uClassic);
          float scan = 1.0 - mix(0.08, 0.24, uClassic) * (0.5 + 0.5 * sin(uv.y * scanFreq * 6.28318));
          float triad = mod(floor(gl_FragCoord.x), 3.0);
          vec3 grille = vec3(
            triad == 0.0 ? 1.06 : 0.94,
            triad == 1.0 ? 1.06 : 0.94,
            triad == 2.0 ? 1.06 : 0.94
          );
          col *= scan * mix(vec3(1.0), grille, mix(0.28, 0.72, uClassic));

          // Soft corner bezel vignette
          vec2 d = (vUv - 0.5) * 2.0;
          float vig = smoothstep(1.22, 0.52, length(d));
          col *= mix(0.58, 1.0, vig);

          // Physical glass Fresnel reflection + subtle diagonal arcade tube reflection
          float ndv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 3.2);
          float lampBand = smoothstep(0.35, 0.02, abs((vUv.x * 0.7 + vUv.y * 0.5) - 0.95));
          vec3 refl = vec3(0.45, 0.68, 0.95) * fresnel * 0.28 + vec3(0.75, 0.85, 1.0) * lampBand * 0.045;

          // Faint curved phosphor glow lift
          col = col * uBloomBoost + refl;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      toneMapped: false,
    });
    this.ownedMaterials.push(this.crtMaterial);

    this.crtScreenMesh = new THREE.Mesh(crtGeo, this.crtMaterial);
    this.crtScreenMesh.position.set(0, 0.005, 0.015);
    crtBayGroup.add(this.crtScreenMesh);

    // ==================== 5. Signature Ribbed Monitor Wing Shrouds (11 deep ribs/side) ====================
    const ribCount = 11;
    const ribGeo = new THREE.BoxGeometry(0.012, 0.50, 0.21);
    const wingPlateGeo = new THREE.BoxGeometry(0.02, 0.51, 0.215);
    this.ownedGeometries.push(ribGeo, wingPlateGeo);

    for (const sideSign of [-1, 1]) {
      const wingGroup = new THREE.Group();
      wingGroup.position.set(sideSign * 0.296, 1.255, 0.088);
      wingGroup.rotation.x = -0.10;
      wingGroup.rotation.y = sideSign * 0.03;

      const backing = new THREE.Mesh(wingPlateGeo, shroudMat);
      backing.position.x = sideSign * 0.01;
      wingGroup.add(backing);

      // 11 deep vertical ribs stacked from inner face outward/forward
      for (let r = 0; r < ribCount; r++) {
        const t = r / (ribCount - 1);
        const rib = new THREE.Mesh(ribGeo, shroudMat);
        rib.scale.set(1, 0.96, 0.06);
        rib.position.set(
          -sideSign * (0.008 + (r % 2) * 0.003),
          0,
          -0.085 + t * 0.17,
        );
        rib.rotation.y = sideSign * 0.12;
        wingGroup.add(rib);
      }

      // Outer chunky side flange curving smoothly to hide CRT gap
      const flange = new THREE.Mesh(
        new THREE.BoxGeometry(0.034, 0.52, 0.026),
        tMoldMat,
      );
      flange.position.set(sideSign * -0.002, 0, 0.105);
      this.ownedGeometries.push(flange.geometry);
      wingGroup.add(flange);

      this.cabinetGroup.add(wingGroup);
    }

    // ==================== 6. Control Panel Deck (~15° tilt), Joystick & Buttons ====================
    const deckGroup = new THREE.Group();
    deckGroup.position.set(0, 0.896, 0.30);
    deckGroup.rotation.x = 0.2618; // exact 15° slope facing player
    this.cabinetGroup.add(deckGroup);

    const deckPlaneGeo = new THREE.PlaneGeometry(INNER_W, 0.29);
    deckPlaneGeo.rotateX(-Math.PI / 2);
    remapUvRect(deckPlaneGeo, CABINET_UV_RECTS.controlDeck);
    this.ownedGeometries.push(deckPlaneGeo);
    const deckMesh = new THREE.Mesh(deckPlaneGeo, this.deckMat);
    deckMesh.position.y = 0.002;
    deckGroup.add(deckMesh);

    // Centered trapezoidal black molded Hall-Effect joystick housing
    const trapShape = new THREE.Shape();
    trapShape.moveTo(-0.088, -0.072);
    trapShape.lineTo(0.088, -0.072);
    trapShape.lineTo(0.068, 0.072);
    trapShape.lineTo(-0.068, 0.072);
    trapShape.closePath();
    const trapGeo = new THREE.ExtrudeGeometry(trapShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    trapGeo.rotateX(-Math.PI / 2);
    this.ownedGeometries.push(trapGeo);
    const trapMesh = new THREE.Mesh(trapGeo, shroudMat);
    trapMesh.position.set(0, 0.001, -0.005);
    deckGroup.add(trapMesh);

    // 4 brushed corner hex bolts on housing
    const boltGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.006, 6);
    this.ownedGeometries.push(boltGeo);
    for (const [bx, bz] of [
      [-0.072, 0.056],
      [0.072, 0.056],
      [-0.055, -0.058],
      [0.055, -0.058],
    ]) {
      const bolt = new THREE.Mesh(boltGeo, chromeMat);
      bolt.position.set(bx, 0.022, bz);
      deckGroup.add(bolt);
    }

    // Rubber dust washer disc
    const washerGeo = new THREE.CylinderGeometry(0.029, 0.031, 0.005, 20);
    this.ownedGeometries.push(washerGeo);
    const washer = new THREE.Mesh(washerGeo, tMoldMat);
    washer.position.set(0, 0.023, -0.005);
    deckGroup.add(washer);

    // Hall-Effect analog joystick pivot (tilts live with WASD/Arrows/Touch!)
    this.joystickPivot.position.set(0, 0.020, -0.005);
    const shaftGeo = new THREE.CylinderGeometry(0.0065, 0.0072, 0.068, 14);
    const gripGeo = new THREE.CapsuleGeometry(0.017, 0.044, 8, 14);
    const gripCapGeo = new THREE.CylinderGeometry(0.013, 0.017, 0.012, 14);
    this.ownedGeometries.push(shaftGeo, gripGeo, gripCapGeo);

    const shaft = new THREE.Mesh(shaftGeo, chromeMat);
    shaft.position.y = 0.034;
    const grip = new THREE.Mesh(gripGeo, tMoldMat);
    grip.position.y = 0.082;
    grip.scale.set(0.95, 1, 1.08);
    const gripRing = new THREE.Mesh(gripCapGeo, darkSteelMat);
    gripRing.position.y = 0.058;
    this.joystickPivot.add(shaft, gripRing, grip);
    deckGroup.add(this.joystickPivot);

    // Flanking translucent backlit arcade buttons
    const roundBtnGeo = new THREE.CylinderGeometry(0.023, 0.025, 0.016, 20);
    const btnBezelGeo = new THREE.CylinderGeometry(0.028, 0.030, 0.007, 20);
    const triShape = new THREE.Shape();
    triShape.moveTo(0, 0.026);
    triShape.lineTo(-0.024, -0.018);
    triShape.lineTo(0.024, -0.018);
    triShape.closePath();
    const triBtnGeo = new THREE.ExtrudeGeometry(triShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      bevelSegments: 2,
    });
    triBtnGeo.rotateX(-Math.PI / 2);
    this.ownedGeometries.push(roundBtnGeo, btnBezelGeo, triBtnGeo);

    this.btnFireLeftMat = new THREE.MeshStandardMaterial({
      color: 0xff2238,
      emissive: 0xff1128,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.05,
    });
    this.btnFireRightMat = new THREE.MeshStandardMaterial({
      color: 0x2578ff,
      emissive: 0x155dff,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.05,
    });
    this.btnStart1Mat = new THREE.MeshStandardMaterial({
      color: 0xff2b38,
      emissive: 0xff1828,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.05,
    });
    this.btnStart2Mat = new THREE.MeshStandardMaterial({
      color: 0x3894ff,
      emissive: 0x1a72ff,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.05,
    });
    this.ownedMaterials.push(
      this.btnFireLeftMat,
      this.btnFireRightMat,
      this.btnStart1Mat,
      this.btnStart2Mat,
    );

    const mountRound = (x: number, z: number, mat: THREE.Material) => {
      const bz = new THREE.Mesh(btnBezelGeo, tMoldMat);
      bz.position.set(x, 0.005, z);
      const cap = new THREE.Mesh(roundBtnGeo, mat);
      cap.position.set(x, 0.014, z);
      deckGroup.add(bz, cap);
      return cap;
    };
    const mountTri = (x: number, z: number, mat: THREE.Material) => {
      const cap = new THREE.Mesh(triBtnGeo, mat);
      cap.position.set(x, 0.006, z);
      deckGroup.add(cap);
      return cap;
    };

    this.btnFireLeft = mountRound(-0.20, -0.042, this.btnFireLeftMat);
    this.btnFireRight = mountRound(0.20, -0.042, this.btnFireRightMat);
    this.btnStart1 = mountTri(-0.20, 0.046, this.btnStart1Mat);
    this.btnStart2 = mountTri(0.20, 0.046, this.btnStart2Mat);

    // ==================== 7. Steel Coin Door (0.30m × 0.34m) ====================
    const doorGroup = new THREE.Group();
    doorGroup.position.set(0, 0.43, 0.264);
    this.cabinetGroup.add(doorGroup);

    const doorFrameGeo = new THREE.BoxGeometry(0.324, 0.364, 0.022);
    const doorFaceGeo = new THREE.PlaneGeometry(0.30, 0.34);
    remapUvRect(doorFaceGeo, CABINET_UV_RECTS.coinDoor);
    this.ownedGeometries.push(doorFrameGeo, doorFaceGeo);

    const doorFrame = new THREE.Mesh(doorFrameGeo, darkSteelMat);
    const doorFace = new THREE.Mesh(doorFaceGeo, this.coinDoorMat);
    doorFace.position.z = 0.012;
    doorGroup.add(doorFrame, doorFace);

    // Two subtly recessed glowing orange 25¢ reject buttons
    const rejectGeo = new THREE.BoxGeometry(0.026, 0.032, 0.008);
    this.ownedGeometries.push(rejectGeo);
    for (const rx of [-0.068, 0.068]) {
      const rm = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.15,
        roughness: 0.28,
        metalness: 0.08,
      });
      this.coinBtnMats.push(rm);
      this.ownedMaterials.push(rm);
      const rBtn = new THREE.Mesh(rejectGeo, rm);
      rBtn.position.set(rx, 0.068, 0.015);
      doorGroup.add(rBtn);
    }

    // Two recessed lower coin return chutes + chrome lock cylinder + raised Atari bar
    const chuteGeo = new THREE.BoxGeometry(0.046, 0.046, 0.014);
    const lockGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16);
    lockGeo.rotateX(Math.PI / 2);
    const atariBarGeo = new THREE.BoxGeometry(0.11, 0.038, 0.008);
    this.ownedGeometries.push(chuteGeo, lockGeo, atariBarGeo);

    for (const cx of [-0.068, 0.068]) {
      const ch = new THREE.Mesh(chuteGeo, tMoldMat);
      ch.position.set(cx, -0.095, 0.014);
      doorGroup.add(ch);
    }
    const lockCyl = new THREE.Mesh(lockGeo, chromeMat);
    lockCyl.position.set(0.112, -0.005, 0.016);
    const atariBar = new THREE.Mesh(atariBarGeo, darkSteelMat);
    atariBar.position.set(-0.008, -0.005, 0.015);
    doorGroup.add(lockCyl, atariBar);

    // Rest cabinet cleanly atop the raised gallery plinth (y = 0.024m) to prevent z-fighting
    this.cabinetGroup.position.y = 0.024;
    this.scene.add(this.cabinetGroup);

    // ==================== 8. Product-Photography Studio Cyclorama & Softbox Lighting ====================
    this.buildArcadeEnvironment(isSoftwareGl);

    // Dynamic lights catching the ribbed wing shrouds & control deck!
    this.crtBounceLight = new THREE.PointLight(0x22c8ff, 0.85, 2.8, 2);
    this.crtBounceLight.position.set(0, 1.24, 0.34);
    this.scene.add(this.crtBounceLight);

    this.marqueeLight = new THREE.PointLight(0xfff4df, 0.52, 2.4, 2);
    this.marqueeLight.position.set(0, 1.72, 0.54);
    this.scene.add(this.marqueeLight);

    // Start loading the 3 real PBR sheets asynchronously from /assets/aistudio/
    this.loadDefaultSheets();
  }

  private buildStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0c0e14);

    const panelGeo = new THREE.PlaneGeometry(1, 1);
    const panelMats: THREE.Material[] = [];
    const addPanel = (
      pos: [number, number, number],
      scale: [number, number],
      color: number,
      intensity: number,
    ) => {
      const col = new THREE.Color(color).multiplyScalar(intensity);
      const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
      panelMats.push(m);
      const mesh = new THREE.Mesh(panelGeo, m);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.scale.set(scale[0], scale[1], 1);
      mesh.lookAt(0, 0, 0);
      envScene.add(mesh);
    };

    // High-contrast darkroom softboxes for razor-sharp glossy clearcoat ribbons on Atomic Red plastic
    addPanel([0, 12, 3], [22, 6], 0xffffff, 2.8);
    addPanel([12, 5, 10], [8, 16], 0xfff0ea, 2.3);
    addPanel([-12, 4, 9], [8, 16], 0xdde8ff, 1.85);
    addPanel([0, 6, -13], [24, 4], 0xffd0dc, 2.1);
    addPanel([0, -10, 2], [28, 28], 0x240912, 1.0);

    const envTex = pmrem.fromScene(envScene, 0.035).texture;
    panelGeo.dispose();
    panelMats.forEach((m) => m.dispose());
    pmrem.dispose();
    return envTex;
  }

  private buildArcadeEnvironment(isSoftwareGl: boolean): void {
    // Deep velvety obsidian floor seamlessly melting into the #0b0d12 void (zero bright mauve bounce)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d')!;
    const fGrad = fCtx.createRadialGradient(256, 256, 8, 256, 256, 250);
    fGrad.addColorStop(0, '#161116');
    fGrad.addColorStop(0.25, '#0e0f14');
    fGrad.addColorStop(0.6, '#0b0d12');
    fGrad.addColorStop(1, '#0b0d12');
    fCtx.fillStyle = fGrad;
    fCtx.fillRect(0, 0, 512, 512);
    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.anisotropy = this.maxAniso;
    this.ownedTextures.push(floorTex);

    const floorGeo = new THREE.PlaneGeometry(14, 14);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.08,
    });
    this.ownedGeometries.push(floorGeo);
    this.ownedMaterials.push(floorMat);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = !isSoftwareGl;
    this.scene.add(floor);

    // Subtle grounded contact shadow beneath cabinet
    const aoCanvas = document.createElement('canvas');
    aoCanvas.width = 256;
    aoCanvas.height = 256;
    const aCtx = aoCanvas.getContext('2d')!;
    const aGrad = aCtx.createRadialGradient(128, 128, 18, 128, 128, 124);
    aGrad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
    aGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.5)');
    aGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    aCtx.fillStyle = aGrad;
    aCtx.fillRect(0, 0, 256, 256);
    const aoTex = new THREE.CanvasTexture(aoCanvas);
    this.ownedTextures.push(aoTex);

    const shadowDiscGeo = new THREE.PlaneGeometry(1.5, 1.7);
    shadowDiscGeo.rotateX(-Math.PI / 2);
    const shadowDiscMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      depthWrite: false,
    });
    this.ownedGeometries.push(shadowDiscGeo);
    this.ownedMaterials.push(shadowDiscMat);
    const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    shadowDisc.position.set(0, 0.026, 0.02);
    this.scene.add(shadowDisc);

    // Seamless obsidian backdrop with whisper-subtle crimson halo directly behind the cabinet
    const cycCanvas = document.createElement('canvas');
    cycCanvas.width = 1024;
    cycCanvas.height = 512;
    const cCtx = cycCanvas.getContext('2d')!;
    cCtx.fillStyle = '#0b0d12';
    cCtx.fillRect(0, 0, 1024, 512);
    const spotGrad = cCtx.createRadialGradient(512, 260, 16, 512, 260, 320);
    spotGrad.addColorStop(0, 'rgba(54, 16, 26, 0.34)');
    spotGrad.addColorStop(0.5, 'rgba(18, 16, 24, 0.14)');
    spotGrad.addColorStop(1, 'rgba(11, 13, 18, 0)');
    cCtx.fillStyle = spotGrad;
    cCtx.fillRect(0, 0, 1024, 512);
    const cycTex = new THREE.CanvasTexture(cycCanvas);
    cycTex.colorSpace = THREE.SRGBColorSpace;
    this.ownedTextures.push(cycTex);

    const cycGeo = new THREE.CylinderGeometry(6.8, 6.8, 5.8, 48, 1, true, Math.PI * 0.5, Math.PI);
    const cycMat = new THREE.MeshBasicMaterial({
      map: cycTex,
      side: THREE.BackSide,
      fog: false,
    });
    this.ownedGeometries.push(cycGeo);
    this.ownedMaterials.push(cycMat);
    const cyclorama = new THREE.Mesh(cycGeo, cycMat);
    cyclorama.position.set(0, 2.8, 0.5);
    this.scene.add(cyclorama);

    // Ultra-low dark anodized plinth beneath cabinet (matte so it never washes out)
    const plinthGeo = new THREE.CylinderGeometry(0.68, 0.72, 0.024, 64);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x0e1016,
      roughness: 0.82,
      metalness: 0.12,
      envMapIntensity: 0.14,
    });
    this.ownedGeometries.push(plinthGeo);
    this.ownedMaterials.push(plinthMat);
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, 0.012, 0.02);
    this.scene.add(plinth);

    // High-contrast darkroom product photography rig tailored for translucent Atomic Red polycarbonate
    const amb = new THREE.AmbientLight(0xd4dce8, 0.36);
    const hemi = new THREE.HemisphereLight(0xf1f5ff, 0x200810, 0.48);

    // Warm crisp key spot pulling specular clearcoat ribbons across front bevels & ribs
    const keySpot = new THREE.SpotLight(0xfff5ec, 10.2, 12, Math.PI * 0.36, 0.82, 1.35);
    keySpot.position.set(1.85, 2.9, 2.5);
    keySpot.target.position.set(0, 1.24, 0);
    keySpot.castShadow = !isSoftwareGl;
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.bias = -0.0004;

    // Cool-white left rim tracing every vertical wing shroud rib
    const fillLight = new THREE.DirectionalLight(0xdceaff, 1.25);
    fillLight.position.set(-2.3, 1.9, 2.1);

    // Subtle front specular sheen light so internal PCB traces & screw bosses gleam inside clearcoat
    const frontFill = new THREE.DirectionalLight(0xfff8f6, 0.56);
    frontFill.position.set(0.15, 1.45, 3.2);

    // Translucent ruby rim kicker tightly scoped around cabinet so floor stays deep obsidian
    const rubyRim = new THREE.PointLight(0xff2c58, 5.2, 4.2, 2.0);
    rubyRim.position.set(0.0, 1.45, -1.25);

    const topRim = new THREE.PointLight(0xeef4ff, 3.6, 5.2, 1.8);
    topRim.position.set(-0.5, 2.65, -1.1);

    this.scene.add(
      amb,
      hemi,
      keySpot,
      keySpot.target,
      fillLight,
      frontFill,
      rubyRim,
      topRim,
    );
  }

  private applySlicedMaps(): void {
    // Dispose previously sliced clones
    for (const k of Object.keys(this.slicedMaps) as (keyof typeof this.slicedMaps)[]) {
      this.slicedMaps[k]?.dispose();
      this.slicedMaps[k] = null;
    }

    const t1 = this.sheetBaseTex[0];
    const t2 = this.sheetBaseTex[1];
    const t3 = this.sheetBaseTex[2];

    if (t1) {
      t1.colorSpace = THREE.SRGBColorSpace;
      t1.anisotropy = this.maxAniso;
      const albedo = sliceAtlasTexture(t1, 0);
      albedo.colorSpace = THREE.SRGBColorSpace;
      albedo.anisotropy = this.maxAniso;
      const normal = sliceAtlasTexture(t1, 1);
      normal.colorSpace = THREE.NoColorSpace;
      normal.anisotropy = this.maxAniso;
      this.slicedMaps.albedo = albedo;
      this.slicedMaps.normal = normal;
    }
    if (t2) {
      t2.colorSpace = THREE.NoColorSpace;
      const depth = sliceAtlasTexture(t2, 0);
      depth.colorSpace = THREE.NoColorSpace;
      const rough = sliceAtlasTexture(t2, 1);
      rough.colorSpace = THREE.NoColorSpace;
      this.slicedMaps.depth = depth;
      this.slicedMaps.roughness = rough;
    }
    if (t3) {
      t3.colorSpace = THREE.NoColorSpace;
      const metal = sliceAtlasTexture(t3, 0);
      metal.colorSpace = THREE.NoColorSpace;
      const ao = sliceAtlasTexture(t3, 1);
      ao.colorSpace = THREE.NoColorSpace;
      this.slicedMaps.metallic = metal;
      this.slicedMaps.ao = ao;
    }

    for (const mat of this.atlasMaterials) {
      mat.map = this.slicedMaps.albedo;
      mat.normalMap = this.slicedMaps.normal;
      mat.bumpMap = this.slicedMaps.depth;
      mat.roughnessMap = this.slicedMaps.roughness;
      mat.metalnessMap = this.slicedMaps.metallic;
      mat.aoMap = this.slicedMaps.ao;
      mat.needsUpdate = true;
    }
    // Marquee is backlit by albedo emissiveMap
    this.marqueeMat.emissiveMap = this.slicedMaps.albedo;
    this.marqueeMat.needsUpdate = true;
  }

  private loadDefaultSheets(): void {
    const loader = new THREE.TextureLoader();
    CABINET_SHEET_URLS.forEach((url, idx) => {
      loader.load(
        url,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          const prev = this.sheetBaseTex[idx];
          this.sheetBaseTex[idx] = tex;
          prev?.dispose();
          this.sheetsLoaded[idx] = true;
          this.applySlicedMaps();
          this.onAtlasStatus?.([...this.sheetsLoaded] as [boolean, boolean, boolean]);
        },
        undefined,
        () => {
          // Keep procedural canvas fallback silently if image fails to load
        },
      );
    });
  }

  public async hotSwapSheet(slot: 1 | 2 | 3, file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    try {
      const loader = new THREE.TextureLoader();
      const tex = await loader.loadAsync(url);
      if (this.disposed) {
        tex.dispose();
        return;
      }
      const idx = slot - 1;
      const prev = this.sheetBaseTex[idx];
      this.sheetBaseTex[idx] = tex;
      prev?.dispose();
      this.sheetsLoaded[idx] = true;
      this.applySlicedMaps();
      this.onAtlasStatus?.([...this.sheetsLoaded] as [boolean, boolean, boolean]);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Computes exact straight-on camera pose along the CRT bay surface normal so the
   * live CRT glass spans >=80% viewport width (targeting 82% width while staying
   * inside the vertical frame on both 16:10 and 16:9 screens).
   */
  public getPlayZoomPose(aspect: number): { cam: THREE.Vector3; target: THREE.Vector3 } {
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const safeAspect = Math.max(0.6, aspect);
    const targetWFrac = 0.805;
    const distForWidth = CRT_WIDTH / (targetWFrac * 2 * tanHalfFov * safeAspect);
    const distForHeight = CRT_HEIGHT / (0.94 * 2 * tanHalfFov);
    const dist =
      safeAspect >= 1.48 ? Math.max(distForWidth, distForHeight * 0.96) : distForWidth;

    const tilt = -0.10; // exact crtBayGroup rotation.x
    const ny = -Math.sin(tilt);
    const nz = Math.cos(tilt);
    const target = this.crtWorldCenter.clone();
    const cam = new THREE.Vector3(
      target.x,
      target.y + ny * (dist + 0.015),
      target.z + nz * (dist + 0.015),
    );
    return { cam, target };
  }

  public setCrtTexture(tex: THREE.Texture): void {
    this.crtMaterial.uniforms.uMap.value = tex;
  }

  public update(dt: number, elapsedSec: number, input: CabinetInputState): void {
    this.crtMaterial.uniforms.uTime.value = elapsedSec;
    this.crtMaterial.uniforms.uClassic.value = input.era === 'classic' ? 1.0 : 0.0;
    this.crtMaterial.uniforms.uBloomBoost.value = input.era === 'classic' ? 1.04 : 1.12;

    // Live bezel status LED (mirrors GBA power jewel: emerald safe / amber warning / crimson red eye)
    const ledHex =
      input.mode === 'arena' && input.eyeState === 'red'
        ? 0xf43f5e
        : input.mode === 'arena' && input.eyeState === 'opening'
          ? 0xf59e0b
          : input.mode === 'doodle'
            ? 0xf472b6
            : 0x34d399;
    this.statusLedMat.color.setHex(ledHex);
    this.statusLedMat.emissive.setHex(ledHex);
    this.statusLedMat.emissiveIntensity =
      input.mode === 'arena' && input.eyeState === 'red'
        ? 2.8 + Math.sin(elapsedSec * 16) * 0.6
        : 2.0;
    this.statusLedLight.color.setHex(ledHex);

    // Live Hall-Effect analog joystick tilt
    const targetRotZ = -input.moveX * 0.28;
    const targetRotX = input.moveY * 0.28;
    const k = 1 - Math.exp(-18 * dt);
    this.joystickPivot.rotation.z = THREE.MathUtils.lerp(
      this.joystickPivot.rotation.z,
      targetRotZ,
      k,
    );
    this.joystickPivot.rotation.x = THREE.MathUtils.lerp(
      this.joystickPivot.rotation.x,
      targetRotX,
      k,
    );

    // Physical arcade button depression (-0.006m on local Y) + emissive surge
    const depressRound = (btn: THREE.Mesh, mat: THREE.MeshStandardMaterial, active: boolean) => {
      const targetY = active ? 0.008 : 0.014;
      btn.position.y = THREE.MathUtils.lerp(btn.position.y, targetY, k);
      const targetE = active ? 2.4 : 0.65;
      mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, targetE, k);
    };
    const depressTri = (btn: THREE.Mesh, mat: THREE.MeshStandardMaterial, active: boolean) => {
      const targetY = active ? 0.000 : 0.006;
      btn.position.y = THREE.MathUtils.lerp(btn.position.y, targetY, k);
      const targetE = active ? 2.4 : 0.72;
      mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, targetE, k);
    };

    depressRound(this.btnFireLeft, this.btnFireLeftMat, input.fireLeft);
    depressRound(this.btnFireRight, this.btnFireRightMat, input.fireRight);
    depressTri(this.btnStart1, this.btnStart1Mat, input.start1);
    depressTri(this.btnStart2, this.btnStart2Mat, input.start2);

    // Gentle fluorescent coin-door 25¢ flicker
    const coinGlow = 1.38 + Math.sin(elapsedSec * 2.1) * 0.08;
    for (const cm of this.coinBtnMats) {
      cm.emissiveIntensity = coinGlow;
    }

    // Dynamic real-time CRT bounce PointLight illuminating control deck & ribbed shrouds
    let targetHex = 0x22c8ff;
    let targetIntensity = 0.78;
    if (input.mode === 'arena') {
      if (input.eyeState === 'red') {
        targetHex = 0xff1a36;
        targetIntensity = 2.0 + Math.sin(elapsedSec * 14) * 0.3;
      } else if (input.eyeState === 'opening') {
        targetHex = 0xffa818;
        targetIntensity = 1.3;
      } else {
        targetHex = 0x28b8ff;
        targetIntensity = 0.85;
      }
    } else if (input.mode === 'doodle') {
      targetHex = 0xff4ea6;
      targetIntensity = 1.05;
    } else if (input.mode === 'space') {
      targetHex = 0x4aa8ff;
      targetIntensity = 1.05;
    }
    this.bounceColor.lerp(new THREE.Color(targetHex), 1 - Math.exp(-10 * dt));
    this.crtBounceLight.color.copy(this.bounceColor);
    this.crtBounceLight.intensity = THREE.MathUtils.lerp(
      this.crtBounceLight.intensity,
      targetIntensity,
      1 - Math.exp(-10 * dt),
    );
    this.marqueeLight.intensity = input.era === 'classic' ? 0.38 : 0.55;
  }

  public dispose(): void {
    this.disposed = true;
    for (const k of Object.keys(this.slicedMaps) as (keyof typeof this.slicedMaps)[]) {
      this.slicedMaps[k]?.dispose();
      this.slicedMaps[k] = null;
    }
    this.atomicRedTextures.dispose();
    for (const t of this.sheetBaseTex) t?.dispose();
    for (const t of this.ownedTextures) t.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
  }
}
