import * as THREE from 'three';

export interface PbrTextureSet {
  map?: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface TextureBundle {
  titanium: PbrTextureSet;
  carbon: PbrTextureSet;
  deckRed: PbrTextureSet;
  deckBlue: PbrTextureSet;
  deckGreen: PbrTextureSet;
  deckGold: PbrTextureSet;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function bakeNormalFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.6): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const outC = document.createElement('canvas');
  outC.width = w;
  outC.height = h;
  const octx = outC.getContext('2d')!;
  const out = octx.createImageData(w, h);

  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);
      const dx = tr + 2 * r + br - (tl + 2 * l + bl);
      const dy = bl + 2 * b + br - (tl + 2 * t + tr);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * w + x) * 4;
      out.data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  octx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(outC);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function configureTex(tex: THREE.CanvasTexture, srgb: boolean, anisotropy: number): THREE.CanvasTexture {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function bakeBrushedTitanium(anisotropy: number, size: number): PbrTextureSet {
  const S = size;
  const alb = document.createElement('canvas');
  alb.width = alb.height = S;
  const rgh = document.createElement('canvas');
  rgh.width = rgh.height = S;
  const hgt = document.createElement('canvas');
  hgt.width = hgt.height = S;
  const ca = alb.getContext('2d')!;
  const cr = rgh.getContext('2d')!;
  const ch = hgt.getContext('2d')!;

  ca.fillStyle = '#a3b0c4';
  ca.fillRect(0, 0, S, S);
  cr.fillStyle = '#484848';
  cr.fillRect(0, 0, S, S);
  ch.fillStyle = '#808080';
  ch.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 2) {
    const v = 148 + Math.floor(Math.random() * 34);
    ca.fillStyle = `rgb(${v},${v + 8},${v + 18})`;
    ca.fillRect(0, y, S, 2);
    const rv = 46 + Math.floor(Math.random() * 38);
    cr.fillStyle = `rgb(${rv},${rv},${rv})`;
    cr.fillRect(0, y, S, 2);
  }

  const m = Math.round(S * 0.024);
  ca.strokeStyle = '#333b48';
  ca.lineWidth = Math.max(2, Math.round(S * 0.012));
  ca.strokeRect(m, m, S - m * 2, S - m * 2);
  ch.strokeStyle = '#202020';
  ch.lineWidth = Math.max(2, Math.round(S * 0.016));
  ch.strokeRect(m, m, S - m * 2, S - m * 2);
  ch.strokeStyle = '#dcdcdc';
  ch.lineWidth = Math.max(1, Math.round(S * 0.006));
  ch.strokeRect(m * 1.7, m * 1.7, S - m * 3.4, S - m * 3.4);

  const boltOff = Math.round(S * 0.075);
  const boltR = Math.max(4, Math.round(S * 0.02));
  [
    [boltOff, boltOff],
    [S - boltOff, boltOff],
    [boltOff, S - boltOff],
    [S - boltOff, S - boltOff],
  ].forEach(([bx, by]) => {
    ca.fillStyle = '#5a6678';
    ca.beginPath();
    ca.arc(bx, by, boltR, 0, Math.PI * 2);
    ca.fill();
    ch.fillStyle = '#ffffff';
    ch.beginPath();
    ch.arc(bx, by, boltR, 0, Math.PI * 2);
    ch.fill();
    cr.fillStyle = '#222222';
    cr.beginPath();
    cr.arc(bx, by, boltR, 0, Math.PI * 2);
    cr.fill();
  });

  const map = configureTex(new THREE.CanvasTexture(alb), true, anisotropy);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rgh), false, anisotropy);
  const normalMap = configureTex(bakeNormalFromHeight(hgt, 2.3), false, anisotropy);
  return { map, roughnessMap, normalMap };
}

function bakeDeckPlate(emissiveHex: string, accentHex: string, anisotropy: number, size: number): PbrTextureSet {
  const S = size;
  const alb = document.createElement('canvas');
  alb.width = alb.height = S;
  const rgh = document.createElement('canvas');
  rgh.width = rgh.height = S;
  const hgt = document.createElement('canvas');
  hgt.width = hgt.height = S;
  const emi = document.createElement('canvas');
  emi.width = emi.height = S;
  const ca = alb.getContext('2d')!;
  const cr = rgh.getContext('2d')!;
  const ch = hgt.getContext('2d')!;
  const ce = emi.getContext('2d')!;

  ca.fillStyle = '#192231';
  ca.fillRect(0, 0, S, S);
  cr.fillStyle = '#6c6c6c';
  cr.fillRect(0, 0, S, S);
  ch.fillStyle = '#888888';
  ch.fillRect(0, 0, S, S);
  ce.fillStyle = '#000000';
  ce.fillRect(0, 0, S, S);

  // Subtle brushed micro-grid for tactile surface clarity
  ca.strokeStyle = 'rgba(255,255,255,0.035)';
  ca.lineWidth = 1;
  const step = Math.max(16, Math.round(S / 16));
  for (let i = step; i < S; i += step) {
    ca.beginPath();
    ca.moveTo(i, 0);
    ca.lineTo(i, S);
    ca.stroke();
    ca.beginPath();
    ca.moveTo(0, i);
    ca.lineTo(S, i);
    ca.stroke();
  }

  const p = S / 512;
  ca.strokeStyle = '#3f506b';
  ca.lineWidth = 22 * p;
  ca.strokeRect(11 * p, 11 * p, S - 22 * p, S - 22 * p);
  cr.strokeStyle = '#1a1a1a';
  cr.lineWidth = 22 * p;
  cr.strokeRect(11 * p, 11 * p, S - 22 * p, S - 22 * p);
  ch.strokeStyle = '#e0e0e0';
  ch.lineWidth = 18 * p;
  ch.strokeRect(14 * p, 14 * p, S - 28 * p, S - 28 * p);

  // Recessed conduit channel
  ch.strokeStyle = '#141414';
  ch.lineWidth = 14 * p;
  ch.strokeRect(54 * p, 54 * p, S - 108 * p, S - 108 * p);
  ch.beginPath();
  ch.moveTo(256 * p, 86 * p);
  ch.lineTo(426 * p, 256 * p);
  ch.lineTo(256 * p, 426 * p);
  ch.lineTo(86 * p, 256 * p);
  ch.closePath();
  ch.stroke();

  // Subtle colored pad wash inside frame so red vs blue tiles are unmistakable even without bloom
  ca.fillStyle = emissiveHex;
  ca.globalAlpha = 0.22;
  ca.fillRect(62 * p, 62 * p, S - 124 * p, S - 124 * p);
  ca.globalAlpha = 1;

  // Emissive circuit conduit map
  ce.strokeStyle = emissiveHex;
  ce.lineWidth = 12 * p;
  ce.strokeRect(54 * p, 54 * p, S - 108 * p, S - 108 * p);
  ce.strokeStyle = accentHex;
  ce.lineWidth = 9 * p;
  ce.beginPath();
  ce.moveTo(256 * p, 86 * p);
  ce.lineTo(426 * p, 256 * p);
  ce.lineTo(256 * p, 426 * p);
  ce.lineTo(86 * p, 256 * p);
  ce.closePath();
  ce.stroke();
  ce.fillStyle = emissiveHex;
  ce.beginPath();
  ce.arc(256 * p, 256 * p, 24 * p, 0, Math.PI * 2);
  ce.fill();

  [
    [32 * p, 32 * p],
    [S - 32 * p, 32 * p],
    [32 * p, S - 32 * p],
    [S - 32 * p, S - 32 * p],
  ].forEach(([bx, by]) => {
    ca.fillStyle = '#7385a1';
    ca.beginPath();
    ca.arc(bx, by, 10 * p, 0, Math.PI * 2);
    ca.fill();
    ch.fillStyle = '#ffffff';
    ch.beginPath();
    ch.arc(bx, by, 10 * p, 0, Math.PI * 2);
    ch.fill();
  });

  const map = configureTex(new THREE.CanvasTexture(alb), true, anisotropy);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rgh), false, anisotropy);
  const normalMap = configureTex(bakeNormalFromHeight(hgt, 2.8), false, anisotropy);
  const emissiveMap = configureTex(new THREE.CanvasTexture(emi), true, anisotropy);
  return { map, roughnessMap, normalMap, emissiveMap };
}

function bakeCarbonWeave(anisotropy: number): PbrTextureSet {
  const S = 256;
  const hgt = document.createElement('canvas');
  hgt.width = hgt.height = S;
  const ch = hgt.getContext('2d')!;
  ch.fillStyle = '#404040';
  ch.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 16) {
    for (let x = 0; x < S; x += 16) {
      const odd = ((x + y) / 16) % 2 === 0;
      ch.fillStyle = odd ? '#b8b8b8' : '#686868';
      ch.fillRect(x + 1, y + 1, 14, 14);
    }
  }
  const normalMap = configureTex(bakeNormalFromHeight(hgt, 1.8), false, anisotropy);
  const roughnessMap = configureTex(new THREE.CanvasTexture(hgt), false, anisotropy);
  normalMap.repeat.set(4, 4);
  roughnessMap.repeat.set(4, 4);
  return { normalMap, roughnessMap };
}

function bakeContactShadow(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureBundle(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean): TextureBundle {
  const anisotropy = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();
  const deckSize = isSoftwareGl ? 256 : 512;

  const titanium = bakeBrushedTitanium(anisotropy, deckSize);
  const carbon = bakeCarbonWeave(anisotropy);
  const deckRed = bakeDeckPlate('#ff2a1a', '#ff7722', anisotropy, deckSize);
  const deckBlue = bakeDeckPlate('#06d8f5', '#0088ff', anisotropy, deckSize);
  const deckGreen = bakeDeckPlate('#10e57a', '#00b85c', anisotropy, deckSize);
  const deckGold = bakeDeckPlate('#f59e0b', '#fde047', anisotropy, deckSize);
  const contactShadow = bakeContactShadow();

  const all: (THREE.Texture | undefined)[] = [
    titanium.map,
    titanium.roughnessMap,
    titanium.normalMap,
    carbon.normalMap,
    carbon.roughnessMap,
    deckRed.map,
    deckRed.roughnessMap,
    deckRed.normalMap,
    deckRed.emissiveMap,
    deckBlue.map,
    deckBlue.roughnessMap,
    deckBlue.normalMap,
    deckBlue.emissiveMap,
    deckGreen.map,
    deckGreen.roughnessMap,
    deckGreen.normalMap,
    deckGreen.emissiveMap,
    deckGold.map,
    deckGold.roughnessMap,
    deckGold.normalMap,
    deckGold.emissiveMap,
    contactShadow,
  ];

  return {
    titanium,
    carbon,
    deckRed,
    deckBlue,
    deckGreen,
    deckGold,
    contactShadow,
    dispose: () => {
      for (const tex of all) tex?.dispose();
    },
  };
}
