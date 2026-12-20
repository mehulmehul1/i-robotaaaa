import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EyePhase, GameEra, GameMode } from './types';

/**
 * TRANSLUCENT STUDIO CABINET — "Transparent Edition"
 *
 * Native port of the WebGPU/TSL "I, ROBOT (1984) — Translucent Studio Cabinet"
 * artifact into the app's single WebGL engine. Every TSL node material from the
 * artifact maps 1:1 onto a MeshPhysicalMaterial / MeshStandardMaterial pair:
 *   - fresnel emissive rims  -> additive fresnel shader overlays (exact same math)
 *   - TSL uniform color mixes -> JS-lerped material scalars + baked canvas maps
 *   - luma-keyed film opacity -> alpha-keyed canvas slices
 *   - scene studio (light gallery / dark obsidian) -> dual PMREM env maps
 *
 * The live I, Robot game render target is sampled by the CRT screen shader,
 * so the arena plays on the cabinet's curved smoked optical tube.
 */

export const STUDIO_LIGHT_BG = 0xb9c5d4;
export const STUDIO_DARK_BG = 0x06080e;

export const STUDIO_CRT_WIDTH = 0.45;
export const STUDIO_CRT_HEIGHT = 0.34;
export const STUDIO_CRT_ASPECT = STUDIO_CRT_WIDTH / STUDIO_CRT_HEIGHT;

export const STUDIO_CAM_PRESETS = {
  hero: { label: 'Hero', pos: [1.62, 1.36, 2.32] as [number, number, number], target: [0.0, 0.96, 0.0] as [number, number, number] },
  front: { label: 'Front', pos: [0.0, 1.15, 2.55] as [number, number, number], target: [0.0, 0.98, 0.0] as [number, number, number] },
  deck: { label: 'Deck', pos: [0.52, 1.38, 1.12] as [number, number, number], target: [0.0, 1.02, 0.25] as [number, number, number] },
  side: { label: 'Profile', pos: [2.42, 1.02, 0.14] as [number, number, number], target: [0.0, 0.92, 0.0] as [number, number, number] },
  coin: { label: 'Coin Door', pos: [0.32, 0.56, 1.15] as [number, number, number], target: [0.0, 0.48, 0.30] as [number, number, number] },
  rear: { label: 'Internals', pos: [-1.45, 1.16, -2.05] as [number, number, number], target: [0.0, 0.88, -0.05] as [number, number, number] },
} as const;
export type StudioCamPreset = keyof typeof STUDIO_CAM_PRESETS;

export const STUDIO_ART_MODES = [
  { label: 'Pure Concept', mix: 0.0, foil: 0.0, placards: false },
  { label: 'Etched Ghost', mix: 1.0, foil: 0.28, placards: true },
  { label: 'Heritage Foil', mix: 1.0, foil: 1.0, placards: true },
] as const;

export const STUDIO_FROST_MODES = [
  { label: 'Deep Frost', r: 0.56, t: 0.30 },
  { label: 'Satin Frost', r: 0.36, t: 0.20 },
  { label: 'Clear Glass', r: 0.08, t: 0.08 },
] as const;

export interface StudioCabinetState {
  artIndex: number;
  artLabel: string;
  frostIndex: number;
  frostLabel: string;
  exploded: boolean;
  dark: boolean;
}

export interface StudioCabinetInput {
  moveX: number;
  moveY: number;
  fireLeft: boolean;
  fireRight: boolean;
  start1: boolean;
  start2: boolean;
  eyeState: EyePhase;
  mode: GameMode;
  era: GameEra;
}

/* ============================================================================
   SMALL MATH + CANVAS HELPERS
   ============================================================================ */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

interface Slice {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
}

/**
 * Sandblasted / acid-etched glass roughness + Sobel normal maps.
 */
function createSandblastedGlassMaps() {
  const S = 512;
  const rC = document.createElement('canvas');
  rC.width = rC.height = S;
  const rCtx = rC.getContext('2d')!;
  const rImg = rCtx.createImageData(S, S);
  const hBuf = new Float32Array(S * S);

  for (let i = 0; i < S * S; i++) {
    const n1 = Math.random();
    const n2 = Math.random();
    const grain = 0.5 * n1 + 0.5 * n2;
    hBuf[i] = grain;
    const rv = Math.round(138 + grain * 44);
    const p = i * 4;
    rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rv;
    rImg.data[p + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);

  const nC = document.createElement('canvas');
  nC.width = nC.height = S;
  const nCtx = nC.getContext('2d')!;
  const nImg = nCtx.createImageData(S, S);
  const strength = 1.15;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      const dx = (hBuf[y * S + xp] - hBuf[y * S + xm]) * strength;
      const dy = (hBuf[yp * S + x] - hBuf[ym * S + x]) * strength;
      const inv = 1 / Math.hypot(-dx, -dy, 1.0);
      const p = (y * S + x) * 4;
      nImg.data[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(rC);
  const normalMap = new THREE.CanvasTexture(nC);
  [roughnessMap, normalMap].forEach((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 6);
  });
  return { roughnessMap, normalMap };
}

/**
 * Swiss-style technical spec typography printed on the outer frosted shell.
 */
function createSwissSpecTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 768;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.strokeStyle = 'rgba(20, 26, 36, 0.85)';
  ctx.fillStyle = 'rgba(20, 26, 36, 0.90)';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 42, 236, 56);
  ctx.font = '700 28px "Inter", sans-serif';
  ctx.fillText('I, ROBOT', 56, 80);

  ctx.font = '600 18px "Inter", sans-serif';
  ctx.fillText('A T A R I   1 9 8 4', 298, 76);

  const rows = [
    ['Architecture', 'M6809 @ 1.5 MHz'],
    ['3D Processor', '4x Am2901 Mathbox'],
    ['Audio Synth', 'Quad-POKEY 1.25MHz'],
    ['Display CRT', '19" Color Raster'],
    ['Control', 'Hall-Effect Analog'],
    ['', ''],
    ['Polycarbonate', '92.4% Frost'],
    ['Acrylic Block', 'IOR 1.52 Optical'],
    ['Serial Unit', '136029-001984'],
  ];
  ctx.font = '500 17px "Inter", sans-serif';
  rows.forEach(([k, v], i) => {
    const y = 165 + i * 32;
    ctx.fillText(k, 38, y);
    ctx.fillText(v, 290, y);
  });

  ctx.beginPath();
  ctx.moveTo(315, 118);
  ctx.lineTo(315, 455);
  ctx.arc(210, 455, 105, 0, Math.PI * 0.55);
  ctx.strokeStyle = 'rgba(20, 26, 36, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = '700 15px "Inter", sans-serif';
  ctx.fillText('A MOMENT IN 1984 ARCADE HISTORY', 110, 680);
  ctx.fillText('ATARI TRANSPARENT ARCHIVE EDITION', 102, 704);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft studio radial floor contact shadow.
 */
function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
  g.addColorStop(0, 'rgba(10, 16, 28, 0.44)');
  g.addColorStop(0.55, 'rgba(10, 16, 28, 0.16)');
  g.addColorStop(1, 'rgba(10, 16, 28, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/**
 * Radial studio floor pool (baked from the TSL distance smoothstep):
 * light gallery -> white high-key pool, dark obsidian -> satin blue pool.
 */
function createFloorPoolTexture(dark: boolean) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const inner = dark ? [0x13, 0x1c, 0x2e] : [0xdf, 0xe6, 0xef];
  // Outer ring matches the studio backdrop so the floor dissolves seamlessly.
  const outer = dark ? [0x06, 0x08, 0x0e] : [0xb9, 0xc5, 0xd4];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S - 0.5;
      const v = (y + 0.5) / S - 0.5;
      const dist = Math.hypot(u, v) * 28;
      const pool = smoothstep(5.2, 0.5, dist);
      const p = (y * S + x) * 4;
      img.data[p] = Math.round(outer[0] + (inner[0] - outer[0]) * pool);
      img.data[p + 1] = Math.round(outer[1] + (inner[1] - outer[1]) * pool);
      img.data[p + 2] = Math.round(outer[2] + (inner[2] - outer[2]) * pool);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dark satellite floor roughness map: mix(0.42, 0.18, pool). */
function createDarkFloorRoughTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S - 0.5;
      const v = (y + 0.5) / S - 0.5;
      const dist = Math.hypot(u, v) * 28;
      const pool = smoothstep(5.2, 0.5, dist);
      const rough = 0.42 + (0.18 - 0.42) * pool;
      const val = Math.round(rough * 255);
      const p = (y * S + x) * 4;
      img.data[p] = img.data[p + 1] = img.data[p + 2] = val;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Vertical cobalt -> violet -> cyan luminous "sky volume" gradient core.
 */
function createSkyCoreTexture() {
  const W = 8;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const c0 = [0x00, 0x48, 0xff];
  const c1 = [0x88, 0x38, 0xff];
  const c2 = [0x00, 0xd4, 0xff];
  for (let y = 0; y < H; y++) {
    const v = 1 - y / (H - 1);
    const coreH = clamp01((v - 0.5 + 0.5) * 1.0);
    // local y spans [-0.28, 0.28] on the core mesh -> coreH = clamp((y + 0.45)/0.9)
    const localY = (v - 0.5) * 0.56;
    const h = clamp01((localY + 0.45) / 0.9);
    const t2 = smoothstep(0.32, 0.88, h);
    const inner = [
      Math.round(c1[0] + (c2[0] - c1[0]) * t2),
      Math.round(c1[1] + (c2[1] - c1[1]) * t2),
      Math.round(c1[2] + (c2[2] - c1[2]) * t2),
    ];
    const t1 = smoothstep(0.18, 0.56, h);
    const r = Math.round(c0[0] + (inner[0] - c0[0]) * t1);
    const g = Math.round(c0[1] + (inner[1] - c0[1]) * t1);
    const b = Math.round(c0[2] + (inner[2] - c0[2]) * t1);
    void coreH;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      img.data[p] = r;
      img.data[p + 1] = g;
      img.data[p + 2] = b;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Three-sheet PBR atlas slice bank with luma-keyed film slices and derived
 * composite / roughness / emissive maps for the acid-etched side panels.
 */
function createAtlasSliceBank(maxAniso: number) {
  const makeSlice = (w: number, h: number, isSRGB: boolean, fill?: string): Slice => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, w, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAniso;
    return { canvas, ctx, tex };
  };

  const bank = {
    marqueeAlbedo: makeSlice(1024, 256, true),
    marqueeNormal: makeSlice(1024, 256, false, '#8080ff'),

    sideLeftAlbedo: makeSlice(512, 768, true),
    sideLeftNormal: makeSlice(512, 768, false, '#8080ff'),
    sideLeftMask: makeSlice(512, 768, false, '#000000'),
    sideLeftComposite: makeSlice(512, 768, true, '#f7faff'),
    sideLeftRough: makeSlice(512, 768, false, '#8f8f8f'),
    sideLeftEmissive: makeSlice(512, 768, true, '#000000'),

    sideRightAlbedo: makeSlice(512, 768, true),
    sideRightNormal: makeSlice(512, 768, false, '#8080ff'),
    sideRightMask: makeSlice(512, 768, false, '#000000'),
    sideRightComposite: makeSlice(512, 768, true, '#f7faff'),
    sideRightRough: makeSlice(512, 768, false, '#8f8f8f'),
    sideRightEmissive: makeSlice(512, 768, true, '#000000'),

    deckAlbedo: makeSlice(512, 256, true),
    deckNormal: makeSlice(512, 256, false, '#8080ff'),
    deckMask: makeSlice(512, 256, false, '#000000'),

    placardsAlbedo: makeSlice(512, 128, true, '#111111'),
    placardsNormal: makeSlice(512, 128, false, '#8080ff'),
    placardsRough: makeSlice(512, 128, false, '#404040'),

    coinAlbedo: makeSlice(512, 512, true, '#252930'),
    coinNormal: makeSlice(512, 512, false, '#8080ff'),
    coinHeight: makeSlice(512, 512, false, '#808080'),
    coinRough: makeSlice(512, 512, false, '#646464'),
    coinMetal: makeSlice(512, 512, false, '#d8d8d8'),
    coinAO: makeSlice(512, 512, false, '#ffffff'),
    coinEmissive: makeSlice(512, 512, true, '#000000'),
  };

  /* ----------------------------- Procedural defaults ----------------------------- */

  // --- Marquee film (alpha-keyed: transparent background) ---
  {
    const { ctx, canvas, tex } = bank.marqueeAlbedo;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#00e676';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const y = 138 + i * 21;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    for (let x = -300; x <= 1324; x += 72) {
      ctx.beginPath();
      ctx.moveTo(512 + (x - 512) * 0.25, 138);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    const letters: [string, string][] = [
      ['I', '#ff2d38'],
      [',', '#ff5226'],
      ['R', '#ff981a'],
      ['O', '#1e88ff'],
      ['B', '#18d968'],
      ['O', '#66e622'],
      ['T', '#ffda1a'],
    ];
    ctx.font = '900 132px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let cx = 215;
    letters.forEach(([ch, col]) => {
      ctx.fillStyle = '#0a0f18';
      ctx.fillText(ch, cx + 6, 128);
      ctx.fillStyle = col;
      ctx.fillText(ch, cx, 122);
      cx += ch === ',' ? 44 : 92;
    });
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px "Inter", sans-serif';
    ctx.fillText('ATARI', 922, 198);
    tex.needsUpdate = true;
  }

  // --- Floating cubes side art + etch masks ---
  const drawSideProcedural = (albSlice: Slice, maskSlice: Slice, mirror: boolean) => {
    const cubes = [
      { x: 0.34, y: 0.2, s: 32, c: '#ffda1a' },
      { x: 0.16, y: 0.33, s: 46, c: '#ff2d38' },
      { x: 0.34, y: 0.34, s: 38, c: '#1e88ff' },
      { x: 0.17, y: 0.52, s: 40, c: '#18d968' },
      { x: 0.42, y: 0.56, s: 64, c: '#ffda1a' },
      { x: 0.22, y: 0.78, s: 70, c: '#ff2d38' },
      { x: 0.58, y: 0.8, s: 58, c: '#18d968' },
    ];
    const paint = (sl: Slice, isMask: boolean) => {
      const { ctx, canvas, tex } = sl;
      if (isMask) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      // Perspective laser grid along lower half
      ctx.strokeStyle = isMask ? '#6a6a6a' : '#00e676';
      ctx.lineWidth = isMask ? 3 : 2.5;
      for (let i = 0; i < 8; i++) {
        const y = canvas.height * (0.58 + i * 0.055);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      for (let i = -3; i <= 10; i++) {
        const xTop = canvas.width * (i / 7);
        const xBot = canvas.width * (0.5 + (i / 7 - 0.5) * 1.9);
        ctx.beginPath();
        ctx.moveTo(xTop, canvas.height * 0.58);
        ctx.lineTo(xBot, canvas.height);
        ctx.stroke();
      }
      // Isometric 3D cubes
      cubes.forEach((b) => {
        const px = (mirror ? 1 - b.x : b.x) * canvas.width;
        const py = b.y * canvas.height;
        const s = b.s;
        ctx.save();
        ctx.translate(px, py);
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.86, -s * 0.5);
        ctx.lineTo(0, 0);
        ctx.lineTo(-s * 0.86, -s * 0.5);
        ctx.closePath();
        ctx.fillStyle = isMask ? '#ffffff' : b.c;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-s * 0.86, -s * 0.5);
        ctx.lineTo(0, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.86, s * 0.5);
        ctx.closePath();
        ctx.fillStyle = isMask ? '#c8c8c8' : b.c;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * 0.86, -s * 0.5);
        ctx.lineTo(0, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(s * 0.86, s * 0.5);
        ctx.closePath();
        ctx.fillStyle = isMask ? '#969696' : b.c;
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      });
      tex.needsUpdate = true;
    };
    paint(albSlice, false);
    paint(maskSlice, true);
  };
  drawSideProcedural(bank.sideLeftAlbedo, bank.sideLeftMask, false);
  drawSideProcedural(bank.sideRightAlbedo, bank.sideRightMask, true);

  // --- Control deck under-glass silkscreen (alpha-keyed) ---
  {
    const { ctx, canvas, tex } = bank.deckAlbedo;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#00e676';
    ctx.lineWidth = 2;
    for (let y = 110; y <= 240; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(256 + Math.cos(a) * 52, 128 + Math.sin(a) * 52);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-4, -8);
      ctx.lineTo(-4, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.font = '800 18px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FIRE', 94, 126);
    ctx.fillText('START 1', 94, 218);
    ctx.fillText('FIRE', 418, 126);
    ctx.fillText('START 2', 418, 218);
    tex.needsUpdate = true;
  }

  // --- Lower bezel instruction placards ---
  {
    const { ctx, canvas, tex } = bank.placardsAlbedo;
    ctx.fillStyle = '#11151c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const drawBadge = (x: number, title: string, line: string) => {
      ctx.fillStyle = '#f5cb23';
      ctx.fillRect(x, 12, 232, 104);
      ctx.strokeStyle = '#11151c';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 8, 20, 216, 88);
      ctx.fillStyle = '#11151c';
      ctx.font = '800 14px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, x + 116, 56);
      ctx.font = '700 12px "Inter", sans-serif';
      ctx.fillText(line, x + 116, 82);
    };
    drawBadge(14, 'THE LAW:', 'NO JUMPING WHEN EYE IS RED');
    drawBadge(266, 'DOODLE CITY - THE UNGAME:', 'ONE CREDIT = THREE MINUTES');
    tex.needsUpdate = true;
  }

  // --- Stamped steel coin door ---
  {
    const { ctx, canvas, tex } = bank.coinAlbedo;
    ctx.fillStyle = '#252930';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#3c434f';
    ctx.lineWidth = 18;
    ctx.strokeRect(20, 20, 472, 472);
    [138, 324].forEach((x) => {
      ctx.fillStyle = '#14171c';
      ctx.fillRect(x - 10, 74, 72, 92);
      ctx.fillStyle = '#ff6d1f';
      ctx.fillRect(x, 86, 52, 68);
      ctx.fillStyle = '#fff3e0';
      ctx.font = '800 22px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('25¢', x + 26, 128);
    });
    ctx.fillStyle = '#1d2128';
    ctx.fillRect(118, 224, 214, 72);
    ctx.strokeStyle = '#535d6e';
    ctx.lineWidth = 4;
    ctx.strokeRect(118, 224, 214, 72);
    ctx.fillStyle = '#b7c2d4';
    ctx.font = '800 28px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ATARI INC.', 225, 270);
    ctx.beginPath();
    ctx.arc(386, 260, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#9aa6b8';
    ctx.fill();
    ctx.fillStyle = '#14171c';
    ctx.fillRect(383, 246, 6, 28);
    [138, 324].forEach((x) => {
      ctx.fillStyle = '#0e1116';
      ctx.fillRect(x - 6, 356, 66, 74);
      ctx.strokeStyle = '#475060';
      ctx.lineWidth = 6;
      ctx.strokeRect(x - 6, 356, 66, 74);
    });
    tex.needsUpdate = true;
  }

  /* ----------------------------- Atlas region slicer ----------------------------- */

  // Exact normalized sub-rects within each 50% square half of the 16:9 sheets
  const RECTS: Record<string, [number, number, number, number]> = {
    marquee: [0.010, 0.015, 0.980, 0.180],
    sideL: [0.010, 0.215, 0.480, 0.460],
    sideR: [0.510, 0.215, 0.480, 0.460],
    deck: [0.010, 0.695, 0.490, 0.200],
    placards: [0.010, 0.915, 0.490, 0.070],
    coin: [0.555, 0.695, 0.400, 0.293],
  };

  function copyHalfRegion(
    img: HTMLImageElement,
    halfIdx: 0 | 1,
    rect: [number, number, number, number],
    slice: Slice,
    lumaKey = false,
  ) {
    const hw = img.width * 0.5;
    const h = img.height;
    const sx = halfIdx * hw + rect[0] * hw;
    const sy = rect[1] * h;
    const sw = rect[2] * hw;
    const sh = rect[3] * h;
    slice.ctx.clearRect(0, 0, slice.canvas.width, slice.canvas.height);
    slice.ctx.drawImage(img, sx, sy, sw, sh, 0, 0, slice.canvas.width, slice.canvas.height);
    if (lumaKey) {
      const w = slice.canvas.width;
      const hh = slice.canvas.height;
      const id = slice.ctx.getImageData(0, 0, w, hh);
      const d = id.data;
      for (let p = 0; p < d.length; p += 4) {
        const luma = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
        d[p + 3] = Math.round(smoothstep(0.06, 0.24, luma) * 255);
      }
      slice.ctx.putImageData(id, 0, 0);
    }
    slice.tex.needsUpdate = true;
  }

  const applySheet = (sheetNum: 1 | 2 | 3, img: HTMLImageElement) => {
    if (sheetNum === 1) {
      copyHalfRegion(img, 0, RECTS.marquee, bank.marqueeAlbedo, true);
      copyHalfRegion(img, 1, RECTS.marquee, bank.marqueeNormal);
      copyHalfRegion(img, 0, RECTS.sideL, bank.sideLeftAlbedo);
      copyHalfRegion(img, 1, RECTS.sideL, bank.sideLeftNormal);
      copyHalfRegion(img, 0, RECTS.sideR, bank.sideRightAlbedo);
      copyHalfRegion(img, 1, RECTS.sideR, bank.sideRightNormal);
      copyHalfRegion(img, 0, RECTS.deck, bank.deckAlbedo, true);
      copyHalfRegion(img, 1, RECTS.deck, bank.deckNormal);
      copyHalfRegion(img, 0, RECTS.placards, bank.placardsAlbedo);
      copyHalfRegion(img, 1, RECTS.placards, bank.placardsNormal);
      copyHalfRegion(img, 0, RECTS.coin, bank.coinAlbedo);
      copyHalfRegion(img, 1, RECTS.coin, bank.coinNormal);
    } else if (sheetNum === 2) {
      copyHalfRegion(img, 0, RECTS.coin, bank.coinHeight);
      copyHalfRegion(img, 1, RECTS.coin, bank.coinRough);
      copyHalfRegion(img, 1, RECTS.placards, bank.placardsRough);
    } else {
      copyHalfRegion(img, 0, RECTS.sideL, bank.sideLeftMask);
      copyHalfRegion(img, 0, RECTS.sideR, bank.sideRightMask);
      copyHalfRegion(img, 0, RECTS.deck, bank.deckMask);
      copyHalfRegion(img, 0, RECTS.coin, bank.coinMetal);
      copyHalfRegion(img, 1, RECTS.coin, bank.coinAO);
    }
  };

  /* --------------------------- Derived baked map rebuilds --------------------------- */

  let artMixNow = STUDIO_ART_MODES[1].mix as number;
  let artFoilNow = STUDIO_ART_MODES[1].foil as number;
  let frostNow = STUDIO_FROST_MODES[0].r as number;

  const rebuildSide = (
    alb: Slice,
    mask: Slice,
    comp: Slice,
    rough: Slice,
    emis: Slice,
  ) => {
    const w = alb.canvas.width;
    const h = alb.canvas.height;
    const a = alb.ctx.getImageData(0, 0, w, h).data;
    const m = mask.ctx.getImageData(0, 0, w, h).data;
    const cd = comp.ctx.createImageData(w, h);
    const rd = rough.ctx.createImageData(w, h);
    const ed = emis.ctx.createImageData(w, h);
    const foilCoef = artFoilNow * 0.55 + 0.12;
    const emisCoef = artFoilNow * 0.22 + 0.04;
    const base = [0xf7, 0xfa, 0xff];
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      const etch = smoothstep(0.14, 0.65, m[p] / 255) * artMixNow;
      const foilAmt = etch * foilCoef;
      const ar = a[p];
      const ag = a[p + 1];
      const ab = a[p + 2];
      // inner = mix(white, artCol, 0.85)
      const ir = 255 * 0.15 + ar * 0.85;
      const ig = 255 * 0.15 + ag * 0.85;
      const ib = 255 * 0.15 + ab * 0.85;
      cd.data[p] = base[0] + (ir - base[0]) * foilAmt;
      cd.data[p + 1] = base[1] + (ig - base[1]) * foilAmt;
      cd.data[p + 2] = base[2] + (ib - base[2]) * foilAmt;
      cd.data[p + 3] = 255;

      const rv = (frostNow * (1 - etch) + 0.07 * etch) * 255;
      rd.data[p] = rd.data[p + 1] = rd.data[p + 2] = rv;
      rd.data[p + 3] = 255;

      const e = etch * emisCoef;
      ed.data[p] = ar * e;
      ed.data[p + 1] = ag * e;
      ed.data[p + 2] = ab * e;
      ed.data[p + 3] = 255;
    }
    comp.ctx.putImageData(cd, 0, 0);
    rough.ctx.putImageData(rd, 0, 0);
    emis.ctx.putImageData(ed, 0, 0);
    comp.tex.needsUpdate = true;
    rough.tex.needsUpdate = true;
    emis.tex.needsUpdate = true;
  };

  const rebuildCoinEmissive = () => {
    const w = bank.coinAlbedo.canvas.width;
    const h = bank.coinAlbedo.canvas.height;
    const a = bank.coinAlbedo.ctx.getImageData(0, 0, w, h).data;
    const out = bank.coinEmissive.ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      const orange = smoothstep(0.38, 0.65, (a[p] - a[p + 2]) / 255);
      out.data[p] = a[p] * orange;
      out.data[p + 1] = a[p + 1] * orange;
      out.data[p + 2] = a[p + 2] * orange;
      out.data[p + 3] = 255;
    }
    bank.coinEmissive.ctx.putImageData(out, 0, 0);
    bank.coinEmissive.tex.needsUpdate = true;
  };

  const rebuildDerived = () => {
    rebuildSide(bank.sideLeftAlbedo, bank.sideLeftMask, bank.sideLeftComposite, bank.sideLeftRough, bank.sideLeftEmissive);
    rebuildSide(bank.sideRightAlbedo, bank.sideRightMask, bank.sideRightComposite, bank.sideRightRough, bank.sideRightEmissive);
    rebuildCoinEmissive();
  };

  const setBakeParams = (artMix: number, artFoil: number, frost: number) => {
    artMixNow = artMix;
    artFoilNow = artFoil;
    frostNow = frost;
    rebuildDerived();
  };

  rebuildDerived();

  return { bank, applySheet, rebuildDerived, setBakeParams };
}

/**
 * Normalizes ExtrudeGeometry UVs into [0..1] across the cabinet side profile
 * and duplicates them to uv1 for aoMap support.
 */
function normalizeSideUVs(geo: THREE.BufferGeometry, flipX = false) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.attributes.position;
  const uvArr = new Float32Array(pos.count * 2);
  const dx = Math.max(0.001, bb.max.x - bb.min.x);
  const dy = Math.max(0.001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    let u = (pos.getX(i) - bb.min.x) / dx;
    if (flipX) u = 1.0 - u;
    const v = (pos.getY(i) - bb.min.y) / dy;
    uvArr[i * 2] = u;
    uvArr[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute('uv1', new THREE.BufferAttribute(uvArr.slice(), 2));
}

/* ============================================================================
   FRESNEL RIM OVERLAY (port of the TSL `emissiveNode` glassRim term)
   ============================================================================ */

const RIM_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vPosLocal;
  void main() {
    vPosLocal = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RIM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDarkMix;
  uniform float uMode; // 0 = frosted prism shell, 1 = smoked shroud
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vPosLocal;

  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewDir))), 3.4);
    vec3 col;
    if (uMode < 0.5) {
      float prismWave = sin(vPosLocal.y * 3.2 + uTime * 0.55) * 0.5 + 0.5;
      vec3 prismRimCol = mix(vec3(0.28, 0.44, 0.68), vec3(0.58, 0.36, 0.56), prismWave);
      col = mix(vec3(0.32, 0.38, 0.48), prismRimCol, uDarkMix * 0.75 + 0.25);
    } else {
      col = mix(vec3(0.18, 0.24, 0.34), vec3(0.24, 0.52, 0.78), uDarkMix);
    }
    gl_FragColor = vec4(col * rim, rim);
  }
`;

/* ============================================================================
   TRANSLUCENT STUDIO CABINET
   ============================================================================ */

export class StudioCabinet {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly cabinetGroup = new THREE.Group();
  public readonly crtScreenMesh: THREE.Mesh;
  public readonly crtMaterial: THREE.ShaderMaterial;
  public readonly crtWorldCenter = new THREE.Vector3(0, 1.349, 0.141);
  public readonly homeCameraPos = new THREE.Vector3(1.62, 1.36, 2.32);
  public readonly homeTargetPos = new THREE.Vector3(0.0, 0.96, 0.0);
  public readonly fullCabinetCameraPos = new THREE.Vector3(2.05, 1.5, 3.02);
  public readonly fullCabinetTargetPos = new THREE.Vector3(0.0, 0.92, 0.0);

  public sheetsLoaded: [boolean, boolean, boolean] = [false, false, false];

  // Shared runtime uniforms (read by every fresnel overlay)
  private readonly uTime = { value: 0 };
  private readonly uDarkMix = { value: 0 };
  private readonly rimShellMat: THREE.ShaderMaterial;
  private readonly rimSmokedMat: THREE.ShaderMaterial;

  // State
  private darkStudio = false;
  private exploded = false;
  private frostMode = 0;
  private artMode = 1;
  private darkMix = 0;
  private frostBase: number = STUDIO_FROST_MODES[0].r;
  private artMix: number = STUDIO_ART_MODES[1].mix;
  private artFoil: number = STUDIO_ART_MODES[1].foil;
  private disposed = false;

  // Materials
  private readonly atlasBank: ReturnType<typeof createAtlasSliceBank>;
  private readonly matFrostedShell: THREE.MeshPhysicalMaterial;
  private readonly matSideLeft: THREE.MeshPhysicalMaterial;
  private readonly matSideRight: THREE.MeshPhysicalMaterial;
  private readonly matSmokedFrost: THREE.MeshPhysicalMaterial;
  private readonly matOpticalAcrylic: THREE.MeshPhysicalMaterial;
  private readonly matMarqueeFilm: THREE.MeshStandardMaterial;
  private readonly matDeckSilkscreen: THREE.MeshStandardMaterial;
  private readonly matCoinDoorPBR: THREE.MeshStandardMaterial;
  private readonly matPlacards: THREE.MeshPhysicalMaterial;
  private readonly matCRT? : never; // (live CRT uses crtMaterial shader)
  private readonly matSkyCore: THREE.MeshStandardMaterial;
  private readonly matBtnRed: THREE.MeshPhysicalMaterial;
  private readonly matBtnBlue: THREE.MeshPhysicalMaterial;
  private readonly matCoralCore: THREE.MeshStandardMaterial;

  // Studio refs
  private lightEnvMap: THREE.Texture | null = null;
  private darkEnvMap: THREE.Texture | null = null;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly internalLightCyan: THREE.PointLight;
  private readonly internalLightCoral: THREE.PointLight;
  private readonly marqueeBacklight: THREE.PointLight;
  private readonly plinthMat: THREE.MeshStandardMaterial;
  private readonly plinthGlowMat: THREE.MeshBasicMaterial;
  private readonly darkFloorMat: THREE.MeshStandardMaterial;
  private readonly moteMat: THREE.PointsMaterial;
  private readonly studioMotes: THREE.Points;

  // Cabinet runtime refs
  private readonly leftShellGroup = new THREE.Group();
  private readonly rightShellGroup = new THREE.Group();
  private readonly internals = new THREE.Group();
  private readonly rearDoor: THREE.Mesh;
  private readonly stickPivot = new THREE.Group();
  private readonly deckButtons: Record<string, { cap: THREE.Mesh; baseY: number; mat: THREE.MeshPhysicalMaterial }> = {};
  private readonly pcbLed1: THREE.Mesh;
  private readonly pcbLed2: THREE.Mesh;
  private readonly placardsMesh: THREE.Mesh;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly isSoftwareGl: boolean;
  private readonly onAtlasStatus?: (status: [boolean, boolean, boolean]) => void;

  constructor(
    renderer: THREE.WebGLRenderer,
    initialCrtTexture: THREE.Texture,
    isSoftwareGl: boolean,
    _legacyEnvMap: THREE.Texture | null,
    onAtlasStatus?: (status: [boolean, boolean, boolean]) => void,
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.onAtlasStatus = onAtlasStatus;
    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());

    /* ------------------------------------------------------------------
       STUDIO ENVIRONMENT
       ------------------------------------------------------------------ */
    this.scene.background = new THREE.Color(STUDIO_LIGHT_BG);
    // Fog saturates at ~14.5 units: close enough that the reflected studio
    // floor fades into the backdrop well before the horizon (seamless cyclorama),
    // while the cabinet itself (camera 3-4.5 units) stays unfogged.
    this.scene.fog = new THREE.Fog(STUDIO_LIGHT_BG, 5.0, 14.5);

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 60);
    this.camera.position.copy(this.homeCameraPos);
    this.camera.lookAt(this.homeTargetPos);

    // Dual Studio PMREM Environments (Light Architectural Gallery + Dark Obsidian Showcase)
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const makeSoftbox = (
        targetScene: THREE.Scene,
        w: number,
        h: number,
        pos: [number, number, number],
        col: number,
        intensity = 1,
      ) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(col).multiplyScalar(intensity),
            side: THREE.DoubleSide,
          }),
        );
        m.position.set(...pos);
        m.lookAt(0, 1, 0);
        targetScene.add(m);
      };

      const lightEnvScene = new THREE.Scene();
      lightEnvScene.background = new THREE.Color(0x8e9cb0);
      makeSoftbox(lightEnvScene, 14, 14, [0, 9, 0], 0xffffff, 1.25);
      makeSoftbox(lightEnvScene, 3.5, 12, [-7.5, 3.5, 4.5], 0xeaf4ff, 1.45);
      makeSoftbox(lightEnvScene, 3.5, 12, [7.5, 3.5, 4.5], 0xfff3ec, 1.25);
      makeSoftbox(lightEnvScene, 12, 8, [0, 3.2, -8.5], 0xd8ebff, 1.05);
      makeSoftbox(lightEnvScene, 12, 12, [0, -5, 0], 0x7d8a9c, 0.55);
      this.lightEnvMap = pmrem.fromScene(lightEnvScene, 0.032).texture;

      const darkEnvScene = new THREE.Scene();
      darkEnvScene.background = new THREE.Color(0x03050a);
      makeSoftbox(darkEnvScene, 1.4, 14, [-6.5, 4.2, 4.0], 0x70d6ff, 5.2);
      makeSoftbox(darkEnvScene, 1.4, 14, [6.5, 4.2, 3.8], 0xff9b7a, 4.6);
      makeSoftbox(darkEnvScene, 10, 1.4, [0, 8.2, 1.5], 0xffffff, 5.0);
      makeSoftbox(darkEnvScene, 8, 2.2, [0, 3.5, -7.8], 0x3b82f6, 3.4);
      makeSoftbox(darkEnvScene, 10, 10, [0, -5, 0], 0x0b1220, 0.9);
      this.darkEnvMap = pmrem.fromScene(darkEnvScene, 0.024).texture;

      this.scene.environment = this.lightEnvMap;
      this.scene.environmentIntensity = 0.85;
      pmrem.dispose();
    } catch (envErr) {
      console.warn('PMREM fallback:', envErr);
    }

    // Three-Point Studio Softbox Rig
    this.hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0xcbd4e2, 0.32);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
    this.keyLight.position.set(2.8, 4.4, 3.2);
    this.keyLight.castShadow = !isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 12;
    this.keyLight.shadow.camera.left = -2.2;
    this.keyLight.shadow.camera.right = 2.2;
    this.keyLight.shadow.camera.top = 2.6;
    this.keyLight.shadow.camera.bottom = -0.5;
    this.keyLight.shadow.bias = -0.0004;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xd9e9ff, 0.42);
    this.fillLight.position.set(-3.2, 2.2, 2.0);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xffe6dc, 0.48);
    this.rimLight.position.set(0.4, 2.8, -3.5);
    this.scene.add(this.rimLight);

    // Seamless Architectural Studio Floor — light pool + dark obsidian cross-fade.
    // The radial pool gradient covers a 28-unit footprint around the cabinet; the
    // plane itself extends well past the fog far plane with clamped UVs so the
    // floor fades into the studio background with no horizon seam.
    const POOL_SPAN = 28;
    const FLOOR_EXTENT = 240;
    const lightPoolTex = createFloorPoolTexture(false);
    const darkPoolTex = createFloorPoolTexture(true);
    const darkRoughTex = createDarkFloorRoughTexture();
    [lightPoolTex, darkPoolTex, darkRoughTex].forEach((tex) => {
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    });
    this.ownedTextures.push(lightPoolTex, darkPoolTex, darkRoughTex);

    const floorGeo = new THREE.PlaneGeometry(FLOOR_EXTENT, FLOOR_EXTENT);
    {
      const uv = floorGeo.attributes.uv as THREE.BufferAttribute;
      const rep = FLOOR_EXTENT / POOL_SPAN;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (uv.getX(i) - 0.5) * rep + 0.5, (uv.getY(i) - 0.5) * rep + 0.5);
      }
      uv.needsUpdate = true;
    }
    this.ownedGeometries.push(floorGeo);
    const lightFloorMat = new THREE.MeshStandardMaterial({
      map: lightPoolTex,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.ownedMaterials.push(lightFloorMat);
    const lightFloor = new THREE.Mesh(floorGeo, lightFloorMat);
    lightFloor.rotation.x = -Math.PI / 2;
    lightFloor.position.y = 0.0;
    lightFloor.receiveShadow = true;
    this.scene.add(lightFloor);

    this.darkFloorMat = new THREE.MeshStandardMaterial({
      map: darkPoolTex,
      roughnessMap: darkRoughTex,
      roughness: 1.0,
      metalness: 0.45,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.ownedMaterials.push(this.darkFloorMat);
    const darkFloor = new THREE.Mesh(floorGeo, this.darkFloorMat);
    darkFloor.rotation.x = -Math.PI / 2;
    darkFloor.position.y = 0.0006;
    darkFloor.receiveShadow = true;
    this.scene.add(darkFloor);

    // Architectural Stepped Studio Pedestal + Recessed Dark-Studio Underglow
    this.plinthMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ec,
      roughness: 0.56,
      metalness: 0.03,
    });
    this.ownedMaterials.push(this.plinthMat);
    const plinthGeo = new RoundedBoxGeometry(1.48, 0.06, 1.48, 3, 0.008);
    this.ownedGeometries.push(plinthGeo);
    const studioPlinth = new THREE.Mesh(plinthGeo, this.plinthMat);
    studioPlinth.position.set(0, 0.03, 0.02);
    studioPlinth.receiveShadow = true;
    studioPlinth.castShadow = !isSoftwareGl;
    this.scene.add(studioPlinth);

    this.plinthGlowMat = new THREE.MeshBasicMaterial({
      color: 0x4fb8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.ownedMaterials.push(this.plinthGlowMat);
    const haloGeo = new THREE.RingGeometry(0.82, 0.96, 64).rotateX(-Math.PI / 2);
    this.ownedGeometries.push(haloGeo);
    const plinthHalo = new THREE.Mesh(haloGeo, this.plinthGlowMat);
    plinthHalo.position.set(0, 0.063, 0.02);
    this.scene.add(plinthHalo);

    // Subtle Atmospheric Motes
    const moteCount = 220;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const r = 0.7 + Math.random() * 3.8;
      const ang = Math.random() * Math.PI * 2;
      motePos[i * 3] = Math.cos(ang) * r;
      motePos[i * 3 + 1] = 0.15 + Math.random() * 2.6;
      motePos[i * 3 + 2] = Math.sin(ang) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.ownedGeometries.push(moteGeo);
    this.moteMat = new THREE.PointsMaterial({
      color: 0xaad8ff,
      size: 0.014,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.ownedMaterials.push(this.moteMat);
    this.studioMotes = new THREE.Points(moteGeo, this.moteMat);
    this.scene.add(this.studioMotes);

    const contactShadowTex = createContactShadowTexture();
    this.ownedTextures.push(contactShadowTex);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 1.32),
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.0615, 0.02);
    this.scene.add(contactShadow);

    /* ------------------------------------------------------------------
       TEXTURES + MATERIAL LIBRARY
       ------------------------------------------------------------------ */
    const glassMaps = createSandblastedGlassMaps();
    this.ownedTextures.push(glassMaps.roughnessMap, glassMaps.normalMap);
    const swissTex = createSwissSpecTexture();
    this.ownedTextures.push(swissTex);
    const skyCoreTex = createSkyCoreTexture();
    this.ownedTextures.push(skyCoreTex);

    this.atlasBank = createAtlasSliceBank(maxAniso);
    const bank = this.atlasBank.bank;
    Object.values(bank).forEach((s) => this.ownedTextures.push(s.tex));

    // Fresnel rim overlay materials
    this.rimShellMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, uDarkMix: this.uDarkMix, uMode: { value: 0 } },
      vertexShader: RIM_VERT,
      fragmentShader: RIM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
    });
    this.rimSmokedMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uTime, uDarkMix: this.uDarkMix, uMode: { value: 1 } },
      vertexShader: RIM_VERT,
      fragmentShader: RIM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
    });
    this.ownedMaterials.push(this.rimShellMat, this.rimSmokedMat);

    const addRim = (mesh: THREE.Mesh, mat: THREE.ShaderMaterial) => {
      const rim = new THREE.Mesh(mesh.geometry, mat);
      rim.castShadow = false;
      rim.receiveShadow = false;
      rim.renderOrder = 2;
      mesh.add(rim);
    };

    // 3A. Base Acid-Etched Frosted Polycarbonate Shell
    this.matFrostedShell = new THREE.MeshPhysicalMaterial({
      color: 0xf7faff,
      roughness: this.frostBase,
      normalMap: glassMaps.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      metalness: 0.0,
      transmission: 0.96,
      ior: 1.52,
      thickness: 0.3,
      dispersion: 0.48,
      iridescence: 0.28,
      iridescenceIOR: 1.36,
      iridescenceThicknessRange: [180, 440],
      attenuationColor: new THREE.Color(0xeef5ff),
      attenuationDistance: 0.72,
      sheen: 0.42,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color(0xffffff),
      clearcoat: 0.42,
      clearcoatRoughness: 0.14,
      transparent: false,
    });

    // 3A-SIDE. Selective Acid-Etched Frosted Side Panels
    const makeEtchedSideMaterial = (comp: THREE.Texture, norm: THREE.Texture, rough: THREE.Texture, emis: THREE.Texture) =>
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 1.0,
        map: comp,
        roughnessMap: rough,
        normalMap: norm,
        normalScale: new THREE.Vector2(0.22, 0.22),
        emissive: new THREE.Color(0xffffff),
        emissiveMap: emis,
        emissiveIntensity: 1.0,
        metalness: 0.0,
        transmission: 0.96,
        ior: 1.52,
        thickness: 0.3,
        dispersion: 0.52,
        iridescence: 0.36,
        iridescenceIOR: 1.38,
        iridescenceThicknessRange: [180, 520],
        attenuationColor: new THREE.Color(0xeef5ff),
        attenuationDistance: 0.72,
        sheen: 0.38,
        sheenRoughness: 0.35,
        sheenColor: new THREE.Color(0xffffff),
        clearcoat: 0.52,
        clearcoatRoughness: 0.1,
        transparent: false,
      });

    this.matSideLeft = makeEtchedSideMaterial(
      bank.sideLeftComposite.tex,
      bank.sideLeftNormal.tex,
      bank.sideLeftRough.tex,
      bank.sideLeftEmissive.tex,
    );
    this.matSideRight = makeEtchedSideMaterial(
      bank.sideRightComposite.tex,
      bank.sideRightNormal.tex,
      bank.sideRightRough.tex,
      bank.sideRightEmissive.tex,
    );

    // 3B. Smoked Acid-Etched Glass (Ribbed Monitor Shrouds & Control Deck)
    this.matSmokedFrost = new THREE.MeshPhysicalMaterial({
      color: 0x3b485c,
      roughness: 0.46,
      roughnessMap: glassMaps.roughnessMap,
      normalMap: glassMaps.normalMap,
      normalScale: new THREE.Vector2(0.11, 0.11),
      metalness: 0.02,
      transmission: 0.88,
      ior: 1.52,
      thickness: 0.18,
      dispersion: 0.32,
      iridescence: 0.22,
      iridescenceIOR: 1.38,
      iridescenceThicknessRange: [200, 480],
      attenuationColor: new THREE.Color(0x233046),
      attenuationDistance: 0.28,
      clearcoat: 0.72,
      clearcoatRoughness: 0.11,
      transparent: false,
    });

    // 3C. Crystal-Clear Beveled Optical Borosilicate Block (Marquee Monolith)
    this.matOpticalAcrylic = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.035,
      metalness: 0.0,
      transmission: 0.98,
      ior: 1.54,
      thickness: 0.095,
      dispersion: 0.65,
      iridescence: 0.52,
      iridescenceIOR: 1.42,
      iridescenceThicknessRange: [220, 560],
      attenuationColor: new THREE.Color(0xf0f7ff),
      attenuationDistance: 1.4,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: false,
    });

    // 3C-ART. Suspended Luma-Keyed Marquee Film
    this.matMarqueeFilm = new THREE.MeshStandardMaterial({
      map: bank.marqueeAlbedo.tex,
      normalMap: bank.marqueeNormal.tex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.22,
      metalness: 0.1,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: bank.marqueeAlbedo.tex,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });

    // 3D. Under-Glass Silkscreen Control Deck Film
    this.matDeckSilkscreen = new THREE.MeshStandardMaterial({
      map: bank.deckAlbedo.tex,
      normalMap: bank.deckNormal.tex,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.28,
      metalness: 1.0,
      metalnessMap: bank.deckMask.tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: bank.deckAlbedo.tex,
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });

    // 3E. Full 6-Map Hammered Steel Coin Door
    this.matCoinDoorPBR = new THREE.MeshStandardMaterial({
      map: bank.coinAlbedo.tex,
      normalMap: bank.coinNormal.tex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: bank.coinRough.tex,
      metalnessMap: bank.coinMetal.tex,
      aoMap: bank.coinAO.tex,
      aoMapIntensity: 1.0,
      bumpMap: bank.coinHeight.tex,
      bumpScale: 0.012,
      roughness: 0.72,
      metalness: 0.92,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: bank.coinEmissive.tex,
      emissiveIntensity: 0.8,
    });

    // 3F. Glossy Laminated Lower Bezel Placards
    this.matPlacards = new THREE.MeshPhysicalMaterial({
      map: bank.placardsAlbedo.tex,
      normalMap: bank.placardsNormal.tex,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: bank.placardsRough.tex,
      roughness: 0.32,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });

    // 3G. Sculptural Colored Internal Diffuser Materials
    this.matSkyCore = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: skyCoreTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: skyCoreTex,
      emissiveIntensity: 0.95,
      roughness: 0.4,
      metalness: 0.0,
    });
    this.matCoralCore = new THREE.MeshStandardMaterial({
      color: 0xff6e7a,
      emissive: new THREE.Color(0xe84d5e),
      emissiveIntensity: 0.72,
      roughness: 0.42,
      metalness: 0.05,
    });
    const matCobaltDisc = new THREE.MeshStandardMaterial({
      color: 0x0b5cff,
      emissive: new THREE.Color(0x0840d8),
      emissiveIntensity: 0.85,
      roughness: 0.32,
      metalness: 0.15,
    });
    const matCyanBlock = new THREE.MeshStandardMaterial({
      color: 0x00c8ff,
      emissive: new THREE.Color(0x009ce0),
      emissiveIntensity: 0.8,
      roughness: 0.28,
      metalness: 0.1,
    });
    const matVioletPillar = new THREE.MeshStandardMaterial({
      color: 0x7c5cff,
      emissive: new THREE.Color(0x5838d8),
      emissiveIntensity: 0.62,
      roughness: 0.35,
      metalness: 0.1,
    });

    // 3H. Hardware & PCB Materials
    const matMatteRubber = new THREE.MeshStandardMaterial({ color: 0x1e222a, roughness: 0.78, metalness: 0.04 });
    const matChrome = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.18, metalness: 0.96 });
    const matAnodizedDark = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.42, metalness: 0.86 });
    const matCopper = new THREE.MeshStandardMaterial({ color: 0xc97b42, roughness: 0.34, metalness: 0.92 });
    const matPCB = new THREE.MeshStandardMaterial({ color: 0x1e4a3b, roughness: 0.48, metalness: 0.22 });
    const matGold = new THREE.MeshStandardMaterial({ color: 0xf0c24b, roughness: 0.22, metalness: 0.96 });
    const matCeramicIC = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.62, metalness: 0.12 });
    const matAnodeRed = new THREE.MeshStandardMaterial({ color: 0xd9383a, roughness: 0.42, metalness: 0.06 });
    const matRibbonCable = new THREE.MeshStandardMaterial({ color: 0x6f7c91, roughness: 0.58, metalness: 0.1 });

    const makeTranslucentBtnMat = (hex: number) =>
      new THREE.MeshPhysicalMaterial({
        color: hex,
        emissive: new THREE.Color(hex),
        emissiveIntensity: 0.5,
        roughness: 0.24,
        transmission: 0.55,
        ior: 1.48,
        thickness: 0.025,
        clearcoat: 0.85,
      });
    this.matBtnRed = makeTranslucentBtnMat(0xff3b4e);
    this.matBtnBlue = makeTranslucentBtnMat(0x2a85ff);

    this.ownedMaterials.push(
      this.matFrostedShell,
      this.matSideLeft,
      this.matSideRight,
      this.matSmokedFrost,
      this.matOpticalAcrylic,
      this.matMarqueeFilm,
      this.matDeckSilkscreen,
      this.matCoinDoorPBR,
      this.matPlacards,
      this.matSkyCore,
      this.matCoralCore,
      matCobaltDisc,
      matCyanBlock,
      matVioletPillar,
      matMatteRubber,
      matChrome,
      matAnodizedDark,
      matCopper,
      matPCB,
      matGold,
      matCeramicIC,
      matAnodeRed,
      matRibbonCable,
      this.matBtnRed,
      this.matBtnBlue,
    );

    /* ------------------------------------------------------------------
       CABINET GEOMETRY
       ------------------------------------------------------------------ */
    this.cabinetGroup.position.y = 0.06;
    this.scene.add(this.cabinetGroup);
    const cabinet = this.cabinetGroup;

    const W = 0.68;
    const halfW = W / 2;
    const panelT = 0.026;
    const innerW = W - panelT * 2;

    // 4A. Iconic 1984 Atari Side-Panel Silhouette
    const sideShape = new THREE.Shape();
    sideShape.moveTo(-0.4, 0.0);
    sideShape.lineTo(0.32, 0.0);
    sideShape.lineTo(0.32, 0.78);
    sideShape.lineTo(0.44, 0.92);
    sideShape.lineTo(0.44, 1.0);
    sideShape.lineTo(0.16, 1.07);
    sideShape.lineTo(0.16, 1.52);
    sideShape.lineTo(0.34, 1.56);
    sideShape.lineTo(0.3, 1.8);
    sideShape.lineTo(-0.08, 1.82);
    sideShape.lineTo(-0.4, 1.72);
    sideShape.closePath();

    const sideExtrudeOpts: THREE.ExtrudeGeometryOptions = {
      depth: panelT,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 3,
    };
    const leftSideGeo = new THREE.ExtrudeGeometry(sideShape, sideExtrudeOpts);
    normalizeSideUVs(leftSideGeo, false);
    const rightSideGeo = new THREE.ExtrudeGeometry(sideShape, sideExtrudeOpts);
    normalizeSideUVs(rightSideGeo, true);
    this.ownedGeometries.push(leftSideGeo, rightSideGeo);

    cabinet.add(this.leftShellGroup, this.rightShellGroup);

    const leftPanel = new THREE.Mesh(leftSideGeo, this.matSideLeft);
    leftPanel.rotation.y = Math.PI / 2;
    leftPanel.position.set(-halfW, 0, 0);
    leftPanel.castShadow = !isSoftwareGl;
    addRim(leftPanel, this.rimShellMat);
    this.leftShellGroup.add(leftPanel);

    const rightPanel = new THREE.Mesh(rightSideGeo, this.matSideRight);
    rightPanel.rotation.y = Math.PI / 2;
    rightPanel.position.set(halfW - panelT, 0, 0);
    rightPanel.castShadow = !isSoftwareGl;
    addRim(rightPanel, this.rimShellMat);
    this.rightShellGroup.add(rightPanel);

    // Subtle Outer-Etched Swiss Technical Typography on Right Side Panel
    const specPlateMat = new THREE.MeshBasicMaterial({
      map: swissTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.ownedMaterials.push(specPlateMat);
    const rightSpec = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.72), specPlateMat);
    rightSpec.rotation.y = Math.PI / 2;
    rightSpec.position.set(halfW + 0.006, 0.44, -0.02);
    this.rightShellGroup.add(rightSpec);

    // Machined Stainless Hex Bolts Along Both Side Panels
    const boltGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.008, 6).rotateZ(Math.PI / 2);
    this.ownedGeometries.push(boltGeo);
    ([
      [-0.32, 0.16],
      [0.24, 0.16],
      [-0.32, 0.85],
      [0.34, 0.94],
      [-0.32, 1.62],
      [0.22, 1.68],
    ] as [number, number][]).forEach(([bz, by]) => {
      const bL = new THREE.Mesh(boltGeo, matChrome);
      bL.position.set(-halfW - 0.003, by, bz);
      this.leftShellGroup.add(bL);
      const bR = new THREE.Mesh(boltGeo, matChrome);
      bR.position.set(halfW + 0.003, by, bz);
      this.rightShellGroup.add(bR);
    });

    // 4B. Structural Frosted Panels
    const baseDeck = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.04, 0.7, 2, 0.006), matAnodizedDark);
    baseDeck.position.set(0, 0.03, -0.04);
    cabinet.add(baseDeck);

    (
      [
        [-0.27, -0.32],
        [0.27, -0.32],
        [-0.27, 0.24],
        [0.27, 0.24],
      ] as [number, number][]
    ).forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.022, 16), matMatteRubber);
      foot.position.set(fx, 0.011, fz);
      cabinet.add(foot);
    });

    const frontLower = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.76, 0.022, 3, 0.004), this.matFrostedShell);
    frontLower.position.set(0, 0.41, 0.305);
    frontLower.castShadow = !isSoftwareGl;
    addRim(frontLower, this.rimShellMat);
    cabinet.add(frontLower);

    const underDeckApron = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.19, 0.022, 2, 0.004), this.matFrostedShell);
    underDeckApron.position.set(0, 0.84, 0.37);
    underDeckApron.rotation.x = -0.64;
    addRim(underDeckApron, this.rimShellMat);
    cabinet.add(underDeckApron);

    const topPanel = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.024, 0.7, 3, 0.005), this.matFrostedShell);
    topPanel.position.set(0, 1.77, -0.05);
    topPanel.rotation.x = 0.14;
    topPanel.castShadow = !isSoftwareGl;
    addRim(topPanel, this.rimShellMat);
    cabinet.add(topPanel);

    this.rearDoor = new THREE.Mesh(new RoundedBoxGeometry(innerW, 1.66, 0.022, 3, 0.004), this.matFrostedShell);
    this.rearDoor.position.set(0, 0.88, -0.39);
    addRim(this.rearDoor as THREE.Mesh, this.rimShellMat);
    cabinet.add(this.rearDoor);

    // 4C. Exposed Internal Hardware
    cabinet.add(this.internals);

    (
      [
        [-0.28, -0.34],
        [0.28, -0.34],
        [-0.28, 0.24],
        [0.28, 0.24],
      ] as [number, number][]
    ).forEach(([rx, rz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.6, 0.018), matChrome);
      post.position.set(rx, 0.85, rz);
      this.internals.add(post);
    });

    // 19" CRT Vacuum Tube Funnel + Copper Deflection Yoke + Neck Board
    const crtFunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.23, 0.34, 24).rotateX(Math.PI / 2), matAnodizedDark);
    crtFunnel.position.set(0, 1.24, -0.07);
    crtFunnel.rotation.x = -0.18;
    this.internals.add(crtFunnel);

    const copperYoke = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.095, 24).rotateX(Math.PI / 2), matCopper);
    copperYoke.position.set(0, 1.21, -0.22);
    copperYoke.rotation.x = -0.18;
    this.internals.add(copperYoke);

    const neckPCB = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.012), matPCB);
    neckPCB.position.set(0, 1.2, -0.28);
    this.internals.add(neckPCB);

    // Sculptural Stacked Cobalt Cooling / Acoustic Discs
    for (let i = 0; i < 4; i++) {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.155, 0.155, 0.026, 36).rotateZ(Math.PI / 2),
        matCobaltDisc,
      );
      disc.position.set(-0.12 + i * 0.08, 0.56, -0.02);
      this.internals.add(disc);
    }

    // Electric-Cyan Mathbox Block & Violet Capacitor Pillars
    const cyanModule = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.26, 0.24, 3, 0.03), matCyanBlock);
    cyanModule.position.set(0, 0.92, -0.1);
    this.internals.add(cyanModule);

    [-0.18, -0.06, 0.06, 0.18].forEach((vx) => {
      const vp = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.22, 0.14, 2, 0.02), matVioletPillar);
      vp.position.set(vx, 0.19, -0.14);
      this.internals.add(vp);
    });

    const coralCore = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.36, 0.16, 4, 0.05), this.matCoralCore);
    coralCore.position.set(0, 0.36, 0.08);
    this.internals.add(coralCore);

    const skyCoreLower = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.56, 0.26, 4, 0.06), this.matSkyCore);
    skyCoreLower.position.set(0, 0.46, -0.1);
    this.internals.add(skyCoreLower);

    // Atari 1984 6809 + 4x Am2901 "Mondo Condo" Mathbox PCB Stack
    const pcbGroup = new THREE.Group();
    pcbGroup.position.set(0, 0.72, -0.27);
    pcbGroup.add(new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.38, 0.012, 2, 0.002), matPCB));
    const edgeConn = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.022, 0.015), matGold);
    edgeConn.position.set(0, -0.185, 0);
    pcbGroup.add(edgeConn);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const ic = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.026, 0.014, 1, 0.002), matCeramicIC);
        ic.position.set(-0.135 + c * 0.09, 0.11 - r * 0.085, 0.012);
        pcbGroup.add(ic);
      }
    }
    const mathBoard = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.15, 0.01, 2, 0.002), matPCB);
    mathBoard.position.set(0.06, -0.05, 0.048);
    pcbGroup.add(mathBoard);
    for (let i = 0; i < 4; i++) {
      const bitSlice = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.065, 0.016, 1, 0.002), matCeramicIC);
      bitSlice.position.set(-0.025 + i * 0.055, -0.05, 0.06);
      pcbGroup.add(bitSlice);
    }
    for (let i = 0; i < 6; i++) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.036, 12).rotateX(Math.PI / 2), matAnodizedDark);
      cap.position.set(-0.165, 0.13 - i * 0.045, 0.024);
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.004, 12).rotateX(Math.PI / 2), matChrome);
      capTop.position.set(-0.165, 0.13 - i * 0.045, 0.043);
      pcbGroup.add(cap, capTop);
    }
    this.pcbLed1 = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38f2ff }));
    this.pcbLed1.position.set(0.17, 0.15, 0.014);
    this.pcbLed2 = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffaa33 }));
    this.pcbLed2.position.set(0.17, 0.125, 0.014);
    pcbGroup.add(this.pcbLed1, this.pcbLed2);
    this.internals.add(pcbGroup);

    // CRT High-Voltage Anode Cap + Sweeping Cables + Coiled Rear Power Cord
    const anodeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.018, 16), matAnodeRed);
    anodeCap.position.set(0.0, 1.39, -0.05);
    this.internals.add(anodeCap);
    const hvCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 1.39, -0.05),
      new THREE.Vector3(0.18, 1.32, -0.18),
      new THREE.Vector3(0.22, 0.96, -0.25),
      new THREE.Vector3(0.14, 0.68, -0.24),
    ]);
    this.internals.add(new THREE.Mesh(new THREE.TubeGeometry(hvCurve, 32, 0.0065, 8, false), matAnodeRed));

    const ribbonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.12, 0.93, 0.22),
      new THREE.Vector3(-0.18, 0.85, 0.04),
      new THREE.Vector3(-0.14, 0.78, -0.22),
    ]);
    this.internals.add(new THREE.Mesh(new THREE.TubeGeometry(ribbonCurve, 24, 0.008, 6, false), matRibbonCable));

    const cordGrommet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.018, 0.03, 14).rotateX(Math.PI / 2),
      matMatteRubber,
    );
    cordGrommet.position.set(-0.22, 0.14, -0.405);
    cabinet.add(cordGrommet);
    const cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.14, -0.41),
      new THREE.Vector3(-0.28, 0.11, -0.56),
      new THREE.Vector3(-0.44, 0.03, -0.58),
      new THREE.Vector3(-0.56, 0.012, -0.42),
      new THREE.Vector3(-0.66, 0.012, -0.22),
    ]);
    const powerCord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 42, 0.0085, 10, false), matMatteRubber);
    powerCord.castShadow = !isSoftwareGl;
    cabinet.add(powerCord);

    // Internal Subsurface Point Lights
    this.internalLightCyan = new THREE.PointLight(0x2ad8ff, 0.85, 2.2);
    this.internalLightCyan.position.set(0, 0.95, -0.05);
    cabinet.add(this.internalLightCyan);
    this.internalLightCoral = new THREE.PointLight(0xff6b78, 0.75, 2.0);
    this.internalLightCoral.position.set(0, 0.38, 0.1);
    cabinet.add(this.internalLightCoral);
    this.marqueeBacklight = new THREE.PointLight(0xd8f0ff, 0.55, 1.8);
    this.marqueeBacklight.position.set(0, 1.66, 0.18);
    cabinet.add(this.marqueeBacklight);

    // 4D. Optical Acrylic Marquee Monolith + Suspended Film + Fluorescent Tube
    const marqueeGroup = new THREE.Group();
    marqueeGroup.position.set(0, 1.665, 0.295);
    marqueeGroup.rotation.x = -0.18;
    cabinet.add(marqueeGroup);

    const marqueeBlock = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.21, 0.068, 4, 0.008), this.matOpticalAcrylic);
    marqueeGroup.add(marqueeBlock);

    const marqueeArt = new THREE.Mesh(new THREE.PlaneGeometry(innerW - 0.024, 0.175), this.matMarqueeFilm);
    marqueeArt.position.z = 0.006;
    marqueeGroup.add(marqueeArt);

    const fluoTubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xdff4ff),
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    this.ownedMaterials.push(fluoTubeMat);
    const fluoTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.013, 0.013, innerW - 0.09, 16).rotateZ(Math.PI / 2),
      fluoTubeMat,
    );
    fluoTube.position.set(0, 0, -0.052);
    marqueeGroup.add(fluoTube);
    [-(innerW - 0.08) / 2, (innerW - 0.08) / 2].forEach((tx) => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 12).rotateZ(Math.PI / 2), matChrome);
      cap.position.set(tx, 0, -0.052);
      marqueeGroup.add(cap);
    });

    const retainerGeo = new THREE.BoxGeometry(innerW + 0.006, 0.014, 0.074);
    const retTop = new THREE.Mesh(retainerGeo, matAnodizedDark);
    retTop.position.y = 0.106;
    const retBot = new THREE.Mesh(retainerGeo, matAnodizedDark);
    retBot.position.y = -0.106;
    marqueeGroup.add(retTop, retBot);

    // 4E. Vertically-Ribbed Smoked Translucent Monitor Shrouds
    const buildRibbedShroud = (sideSign: number) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new RoundedBoxGeometry(0.052, 0.62, 0.22, 3, 0.008), this.matSmokedFrost);
      base.castShadow = false;
      addRim(base, this.rimSmokedMat);
      g.add(base);
      const ribGeo = new RoundedBoxGeometry(0.014, 0.61, 0.018, 2, 0.003);
      for (let i = 0; i < 9; i++) {
        const rib = new THREE.Mesh(ribGeo, this.matSmokedFrost);
        rib.position.set(sideSign * 0.028, 0, -0.085 + i * 0.021);
        g.add(rib);
      }
      g.position.set(sideSign * (halfW + 0.022), 1.38, 0.22);
      return g;
    };
    this.leftShellGroup.add(buildRibbedShroud(-1));
    this.rightShellGroup.add(buildRibbedShroud(1));

    // 4F. Recessed 19" Curved Smoked Optical CRT + Glossy Laminated Placards
    const crtBay = new THREE.Group();
    crtBay.position.set(0, 1.29, 0.145);
    crtBay.rotation.x = -0.18;
    cabinet.add(crtBay);

    const bezelTop = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.095, 0.06, 2, 0.006), matAnodizedDark);
    bezelTop.position.set(0, 0.225, 0.02);
    const bezelBot = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.11, 0.06, 2, 0.006), matAnodizedDark);
    bezelBot.position.set(0, -0.23, 0.02);
    const bezelL = new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.44, 0.06, 2, 0.006), matAnodizedDark);
    bezelL.position.set(-0.265, 0, 0.02);
    const bezelR = bezelL.clone();
    bezelR.position.x = 0.265;
    crtBay.add(bezelTop, bezelBot, bezelL, bezelR);

    // Lower Bezel Glossy Instruction Placards
    this.placardsMesh = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.062, 0.006, 2, 0.002), this.matPlacards);
    this.placardsMesh.position.set(0, -0.228, 0.052);
    crtBay.add(this.placardsMesh);

    // Curved CRT glass plane
    const crtGeo = new THREE.PlaneGeometry(STUDIO_CRT_WIDTH, STUDIO_CRT_HEIGHT, 28, 22);
    const cPos = crtGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const nx = cPos.getX(i) / (STUDIO_CRT_WIDTH * 0.5);
      const ny = cPos.getY(i) / (STUDIO_CRT_HEIGHT * 0.5);
      const r2 = Math.min(1.0, nx * nx + ny * ny);
      cPos.setZ(i, 0.026 * (1.0 - r2 * 0.85));
    }
    crtGeo.computeVertexNormals();
    this.ownedGeometries.push(crtGeo);

    // Live game CRT shader (scanlines + RGB aperture grille + curved glass reflection)
    this.crtMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: initialCrtTexture },
        uClassic: { value: 0.0 },
        uTime: { value: 0.0 },
        uBloomBoost: { value: 1.05 },
      },
      vertexShader: /* glsl */ `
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
      fragmentShader: /* glsl */ `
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

          float scanFreq = mix(240.0, 175.0, uClassic);
          float scan = 1.0 - mix(0.08, 0.24, uClassic) * (0.5 + 0.5 * sin(uv.y * scanFreq * 6.28318));
          float triad = mod(floor(gl_FragCoord.x), 3.0);
          vec3 grille = vec3(
            triad == 0.0 ? 1.06 : 0.94,
            triad == 1.0 ? 1.06 : 0.94,
            triad == 2.0 ? 1.06 : 0.94
          );
          col *= scan * mix(vec3(1.0), grille, mix(0.28, 0.72, uClassic));

          vec2 d = (vUv - 0.5) * 2.0;
          float vig = smoothstep(1.22, 0.52, length(d));
          col *= mix(0.58, 1.0, vig);

          float ndv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 3.2);
          float lampBand = smoothstep(0.35, 0.02, abs((vUv.x * 0.7 + vUv.y * 0.5) - 0.95));
          vec3 refl = vec3(0.45, 0.68, 0.95) * fresnel * 0.28 + vec3(0.75, 0.85, 1.0) * lampBand * 0.045;

          col = col * uBloomBoost + refl;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      toneMapped: false,
    });
    this.ownedMaterials.push(this.crtMaterial);

    this.crtScreenMesh = new THREE.Mesh(crtGeo, this.crtMaterial);
    this.crtScreenMesh.position.set(0, 0.005, 0.015);
    crtBay.add(this.crtScreenMesh);

    // 4G. Control Panel Deck + Silkscreen + Hall-Effect Stick & Buttons
    const deckGroup = new THREE.Group();
    deckGroup.position.set(0, 0.99, 0.29);
    deckGroup.rotation.x = 0.24;
    cabinet.add(deckGroup);

    const deckPlate = new THREE.Mesh(new RoundedBoxGeometry(innerW, 0.036, 0.32, 3, 0.008), this.matSmokedFrost);
    addRim(deckPlate, this.rimSmokedMat);
    deckGroup.add(deckPlate);

    const deckSilk = new THREE.Mesh(new THREE.PlaneGeometry(innerW - 0.03, 0.285), this.matDeckSilkscreen);
    deckSilk.rotation.x = -Math.PI / 2;
    deckSilk.position.y = 0.0188;
    deckGroup.add(deckSilk);

    const stickHousing = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.028, 0.16, 3, 0.006), matMatteRubber);
    stickHousing.position.set(0, 0.026, 0.01);
    deckGroup.add(stickHousing);

    this.stickPivot.position.set(0, 0.038, 0.01);
    deckGroup.add(this.stickPivot);

    const stickWasher = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.008, 24), matMatteRubber);
    const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.068, 16), matChrome);
    stickShaft.position.y = 0.036;
    const stickGrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.046, 12, 20), matMatteRubber);
    stickGrip.position.y = 0.088;
    this.stickPivot.add(stickWasher, stickShaft, stickGrip);

    const addRoundButton = (key: string, x: number, z: number, mat: THREE.MeshPhysicalMaterial) => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.029, 0.012, 24), matMatteRubber);
      bezel.position.set(x, 0.026, z);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.018, 24), mat);
      cap.position.set(x, 0.033, z);
      deckGroup.add(bezel, cap);
      this.deckButtons[key] = { cap, baseY: 0.033, mat };
    };
    const addTriButton = (key: string, x: number, z: number, mat: THREE.MeshPhysicalMaterial) => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.031, 0.012, 3), matMatteRubber);
      bezel.rotation.y = Math.PI;
      bezel.position.set(x, 0.026, z);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.018, 3), mat);
      cap.rotation.y = Math.PI;
      cap.position.set(x, 0.033, z);
      deckGroup.add(bezel, cap);
      this.deckButtons[key] = { cap, baseY: 0.033, mat };
    };
    addRoundButton('fireL', -0.195, -0.025, this.matBtnRed);
    addTriButton('start1', -0.195, 0.062, this.matBtnRed);
    addRoundButton('fireR', 0.195, -0.025, this.matBtnBlue);
    addTriButton('start2', 0.195, 0.062, this.matBtnBlue);

    // Precision Side-Mounted Knurled Service Dial
    const dialGroup = new THREE.Group();
    dialGroup.position.set(halfW + 0.016, 1.06, 0.24);
    const dialStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 16).rotateZ(Math.PI / 2), matAnodizedDark);
    const dialKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.028, 28).rotateZ(Math.PI / 2), matMatteRubber);
    dialKnob.position.x = 0.022;
    const dialRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0025, 10, 28).rotateY(Math.PI / 2), matChrome);
    dialRing.position.x = 0.034;
    dialGroup.add(dialStem, dialKnob, dialRing);
    this.rightShellGroup.add(dialGroup);

    // 4H. Full 6-Map Hammered Steel Atari Coin Door
    const coinDoorGeo = new RoundedBoxGeometry(0.32, 0.36, 0.022, 3, 0.004);
    coinDoorGeo.setAttribute('uv1', coinDoorGeo.attributes.uv.clone());
    const coinDoor = new THREE.Mesh(coinDoorGeo, this.matCoinDoorPBR);
    coinDoor.position.set(0, 0.44, 0.322);
    coinDoor.castShadow = !isSoftwareGl;
    cabinet.add(coinDoor);

    // Compute live CRT world center
    this.cabinetGroup.updateMatrixWorld(true);
    this.crtScreenMesh.getWorldPosition(this.crtWorldCenter);

    // Apply current art/frost bakes (starts at Etched Ghost + Deep Frost)
    this.atlasBank.setBakeParams(this.artMix, this.artFoil, this.frostBase);
    this.placardsMesh.visible = STUDIO_ART_MODES[this.artMode].placards;
    this.applyFrostScalars();
  }

  /* ==========================================================================
     PUBLIC API — matches the engine's cabinet contract
     ========================================================================== */

  public setCrtTexture(tex: THREE.Texture): void {
    this.crtMaterial.uniforms.uMap.value = tex;
  }

  public getState(): StudioCabinetState {
    return {
      artIndex: this.artMode,
      artLabel: STUDIO_ART_MODES[this.artMode].label,
      frostIndex: this.frostMode,
      frostLabel: STUDIO_FROST_MODES[this.frostMode].label,
      exploded: this.exploded,
      dark: this.darkStudio,
    };
  }

  public setArtMode(index: number): void {
    this.artMode = ((index % STUDIO_ART_MODES.length) + STUDIO_ART_MODES.length) % STUDIO_ART_MODES.length;
    const cfg = STUDIO_ART_MODES[this.artMode];
    this.placardsMesh.visible = cfg.placards;
    this.atlasBank.setBakeParams(cfg.mix, cfg.foil, this.frostBase);
  }

  public cycleArtMode(): StudioCabinetState {
    this.setArtMode(this.artMode + 1);
    return this.getState();
  }

  public setFrostMode(index: number): void {
    this.frostMode = ((index % STUDIO_FROST_MODES.length) + STUDIO_FROST_MODES.length) % STUDIO_FROST_MODES.length;
    this.frostBase = STUDIO_FROST_MODES[this.frostMode].r;
    this.atlasBank.setBakeParams(
      STUDIO_ART_MODES[this.artMode].mix,
      STUDIO_ART_MODES[this.artMode].foil,
      this.frostBase,
    );
    this.applyFrostScalars();
  }

  public cycleFrostMode(): StudioCabinetState {
    this.setFrostMode(this.frostMode + 1);
    return this.getState();
  }

  private applyFrostScalars(): void {
    const cfg = STUDIO_FROST_MODES[this.frostMode];
    this.matFrostedShell.roughness = cfg.r;
    this.matFrostedShell.thickness = cfg.t;
    this.matSideLeft.thickness = cfg.t;
    this.matSideRight.thickness = cfg.t;
    this.matSideLeft.roughness = 1.0;
    this.matSideRight.roughness = 1.0;
  }

  public toggleExplode(): boolean {
    this.exploded = !this.exploded;
    return this.exploded;
  }

  public setDarkStudio(dark: boolean): void {
    if (this.darkStudio === dark) return;
    this.darkStudio = dark;
    const bgCol = dark ? STUDIO_DARK_BG : STUDIO_LIGHT_BG;
    (this.scene.background as THREE.Color).setHex(bgCol);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.setHex(bgCol);
    if (this.lightEnvMap && this.darkEnvMap) {
      this.scene.environment = dark ? this.darkEnvMap : this.lightEnvMap;
    }
    this.scene.environmentIntensity = dark ? 1.15 : 0.85;
    this.hemiLight.intensity = dark ? 0.22 : 0.32;
    this.keyLight.intensity = dark ? 1.3 : 1.05;
    this.fillLight.intensity = dark ? 0.4 : 0.42;
    this.rimLight.intensity = dark ? 2.0 : 0.48;
    this.rimLight.color.setHex(dark ? 0x60c8ff : 0xffe6dc);
  }

  public toggleDarkStudio(): boolean {
    this.setDarkStudio(!this.darkStudio);
    return this.darkStudio;
  }

  public isDarkStudio(): boolean {
    return this.darkStudio;
  }

  /**
   * Computes exact straight-on camera pose along the CRT bay surface normal so the
   * live CRT glass spans >=80% viewport width.
   */
  public getPlayZoomPose(aspect: number): { cam: THREE.Vector3; target: THREE.Vector3 } {
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const safeAspect = Math.max(0.6, aspect);
    // Gameplay framing: CRT glass spans 90% of viewport width so the live game
    // image (inside barrel distortion) always covers >= 85% viewport width.
    const targetWFrac = 0.9;
    const dist = STUDIO_CRT_WIDTH / (targetWFrac * 2 * tanHalfFov * safeAspect);

    const tilt = -0.18; // crtBay.rotation.x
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

  public async hotSwapSheet(slot: 1 | 2 | 3, file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Failed to load sheet ${slot}`));
        img.src = url;
      });
      if (this.disposed) return;
      this.atlasBank.applySheet(slot, img);
      const cfg = STUDIO_ART_MODES[this.artMode];
      this.atlasBank.setBakeParams(cfg.mix, cfg.foil, this.frostBase);
      this.sheetsLoaded[slot - 1] = true;
      this.onAtlasStatus?.([...this.sheetsLoaded] as [boolean, boolean, boolean]);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Per-frame update — studio breathing, explode shell, joystick/buttons,
   * CRT shader uniforms.
   */
  public update(dt: number, elapsedSec: number, input: StudioCabinetInput): void {
    this.uTime.value = elapsedSec;
    this.crtMaterial.uniforms.uTime.value = elapsedSec;
    this.crtMaterial.uniforms.uClassic.value = input.era === 'classic' ? 1.0 : 0.0;
    this.crtMaterial.uniforms.uBloomBoost.value = input.era === 'classic' ? 1.04 : 1.12;

    // Smooth JS interpolation of the TSL uniforms
    this.darkMix = THREE.MathUtils.lerp(this.darkMix, this.darkStudio ? 1.0 : 0.0, Math.min(1, dt * 4.5));
    this.uDarkMix.value = this.darkMix;
    this.artMix = THREE.MathUtils.lerp(this.artMix, STUDIO_ART_MODES[this.artMode].mix, Math.min(1, dt * 5));
    this.artFoil = THREE.MathUtils.lerp(this.artFoil, STUDIO_ART_MODES[this.artMode].foil, Math.min(1, dt * 5));

    // Dark studio surface blends
    const dm = this.darkMix;
    this.plinthMat.color.setRGB(
      THREE.MathUtils.lerp(0xdb / 255, 0x12 / 255, dm),
      THREE.MathUtils.lerp(0xe2 / 255, 0x18 / 255, dm),
      THREE.MathUtils.lerp(0xec / 255, 0x24 / 255, dm),
    );
    this.plinthMat.roughness = THREE.MathUtils.lerp(0.56, 0.24, dm);
    this.plinthMat.metalness = THREE.MathUtils.lerp(0.03, 0.55, dm);
    this.darkFloorMat.opacity = dm * 0.94;

    // Internal light breathing
    const breathe = 0.88 + Math.sin(elapsedSec * 1.4) * 0.14;
    this.internalLightCyan.intensity = THREE.MathUtils.lerp(0.42, 3.0, dm) * breathe;
    this.internalLightCoral.intensity =
      THREE.MathUtils.lerp(0.34, 2.4, dm) * (0.9 + Math.cos(elapsedSec * 1.1) * 0.12);
    this.marqueeBacklight.intensity = THREE.MathUtils.lerp(0.3, 1.9, dm);
    this.plinthGlowMat.opacity = dm * (0.28 + Math.sin(elapsedSec * 1.6) * 0.06);
    this.moteMat.opacity = dm * 0.55;
    this.studioMotes.rotation.y += dt * 0.035;

    // Emissive bindings that followed uDarkMix / uArtMix in TSL
    this.matSkyCore.emissiveIntensity = THREE.MathUtils.lerp(0.55, 1.35, dm);
    this.matMarqueeFilm.emissiveIntensity = THREE.MathUtils.lerp(0.45, 1.2, dm);
    this.matMarqueeFilm.opacity = THREE.MathUtils.lerp(0.75, 1.0, this.artMix);
    this.matDeckSilkscreen.emissiveIntensity = THREE.MathUtils.lerp(0.08, 0.35, dm);
    this.matDeckSilkscreen.opacity = this.artMix * THREE.MathUtils.lerp(0.7, 0.95, this.artFoil);
    this.matCoinDoorPBR.emissiveIntensity = THREE.MathUtils.lerp(0.4, 1.8, dm);

    // Explode shell animation
    const targetSplit = this.exploded ? 0.34 : 0.0;
    this.leftShellGroup.position.x = THREE.MathUtils.lerp(this.leftShellGroup.position.x, -targetSplit, Math.min(1, dt * 6));
    this.rightShellGroup.position.x = THREE.MathUtils.lerp(this.rightShellGroup.position.x, targetSplit, Math.min(1, dt *6));
    this.rearDoor.position.z = THREE.MathUtils.lerp(this.rearDoor.position.z, this.exploded ? -0.68 : -0.39, Math.min(1, dt * 6));

    // Interactive Hall-Effect Joystick (clamped so the stick never clips the deck)
    const targetRotZ = -input.moveX * 0.34;
    const targetRotX = input.moveY * 0.34;
    const kStick = Math.min(1, dt * 14);
    this.stickPivot.rotation.z = THREE.MathUtils.lerp(this.stickPivot.rotation.z, targetRotZ, kStick);
    this.stickPivot.rotation.x = THREE.MathUtils.lerp(this.stickPivot.rotation.x, targetRotX, kStick);

    // Translucent arcade buttons depress + emissive surge
    const states: [string, boolean][] = [
      ['fireL', input.fireLeft],
      ['fireR', input.fireRight],
      ['start1', input.start1],
      ['start2', input.start2],
    ];
    states.forEach(([key, down]) => {
      const b = this.deckButtons[key];
      if (!b) return;
      b.cap.position.y = THREE.MathUtils.lerp(b.cap.position.y, down ? b.baseY - 0.007 : b.baseY, Math.min(1, dt * 20));
      b.mat.emissiveIntensity = THREE.MathUtils.lerp(
        b.mat.emissiveIntensity,
        down ? 1.85 : this.darkStudio ? 0.95 : 0.5,
        Math.min(1, dt * 14),
      );
    });

    // PCB diagnostic LED heartbeat
    this.pcbLed1.visible = Math.sin(elapsedSec * 7.5) > -0.2;
    this.pcbLed2.visible = Math.sin(elapsedSec * 3.1 + 1.2) > 0.1;

    void input.eyeState;
    void input.mode;
  }

  public dispose(): void {
    this.disposed = true;
    this.ownedGeometries.forEach((g) => g.dispose());
    this.ownedMaterials.forEach((m) => m.dispose());
    this.ownedTextures.forEach((t) => t.dispose());
    this.lightEnvMap?.dispose();
    this.darkEnvMap?.dispose();
  }
}
