import * as THREE from 'three';

/**
 * TSL (Three.js Shading Language) optical recipe matching our translucent
 * "Atomic Red" smoked polycarbonate shader. Kept declarative so a WebGPU
 * NodeMaterial backend can hydrate the exact same surface properties directly.
 */
export const ATOMIC_RED_TSL_RECIPE = {
  baseTint: '#7a0f22',
  subsurfaceTint: '#e11d48',
  coreAbsorption: '#2c040d',
  pcbCopperTint: '#c98a4b',
  clearcoat: 1.0,
  clearcoatRoughness: 0.08,
  roughness: 0.28,
  metalness: 0.06,
  ior: 1.54,
  sheen: 0.45,
  sheenColor: '#ff4d6d',
  sheenRoughness: 0.36,
  iridescence: 0.10,
  fresnelPower: 3.1,
  envMapIntensity: 1.85,
} as const;

export interface AtomicRedTextures {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  ao: THREE.CanvasTexture;
  pcbEmissive: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates high-resolution (1024×1024) procedural PBR textures for a
 * translucent crimson injection-molded shell with visible internal PCB traces,
 * IC chip pads, cooling louver slots, brass screw bosses, and micro-stippled
 * grip grain (inspired by translucent ruby handheld hardware).
 */
export function createAtomicRedPolycarbonateTextures(maxAniso: number): AtomicRedTextures {
  const size = 1024;

  // Deterministic pseudo-random helper so every build looks identical & crisp
  let seed = 19840401;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // --- 1. Albedo (deep smoked ruby + subtle internal PCB traces & screw bosses) ---
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const baseGrad = aCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#6c0d1f');
  baseGrad.addColorStop(0.5, '#7e1227');
  baseGrad.addColorStop(1, '#4f0816');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, size, size);

  // Subtle internal structural rib shadows visible through the smoked plastic
  aCtx.strokeStyle = 'rgba(28, 2, 8, 0.34)';
  aCtx.lineWidth = 10;
  for (let i = 64; i < size; i += 128) {
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.lineTo(i, size);
    aCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(0, i);
    aCtx.lineTo(size, i);
    aCtx.stroke();
  }

  // Translucent copper-gold PCB traces & vias sitting deep behind the red shell
  const pcbGlowCanvas = document.createElement('canvas');
  pcbGlowCanvas.width = size;
  pcbGlowCanvas.height = size;
  const pCtx = pcbGlowCanvas.getContext('2d')!;
  pCtx.fillStyle = '#000000';
  pCtx.fillRect(0, 0, size, size);

  const drawTrace = (pts: [number, number][], width: number) => {
    aCtx.strokeStyle = 'rgba(218, 148, 86, 0.32)';
    aCtx.lineWidth = width;
    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    aCtx.beginPath();
    aCtx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) aCtx.lineTo(pts[i][0], pts[i][1]);
    aCtx.stroke();

    pCtx.strokeStyle = 'rgba(140, 62, 34, 0.42)';
    pCtx.lineWidth = width;
    pCtx.lineCap = 'round';
    pCtx.lineJoin = 'round';
    pCtx.beginPath();
    pCtx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) pCtx.lineTo(pts[i][0], pts[i][1]);
    pCtx.stroke();

    // Small gold solder vias at ends
    for (const end of [pts[0], pts[pts.length - 1]]) {
      aCtx.fillStyle = 'rgba(240, 184, 112, 0.44)';
      aCtx.beginPath();
      aCtx.arc(end[0], end[1], width * 1.45, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.fillStyle = 'rgba(42, 6, 14, 0.8)';
      aCtx.beginPath();
      aCtx.arc(end[0], end[1], width * 0.65, 0, Math.PI * 2);
      aCtx.fill();
    }
  };

  for (let t = 0; t < 44; t++) {
    const sx = Math.round(rand() * 14) * 64 + 32;
    const sy = Math.round(rand() * 14) * 64 + 32;
    const dirX = rand() > 0.5 ? 1 : -1;
    const dirY = rand() > 0.5 ? 1 : -1;
    const seg1 = (1 + Math.floor(rand() * 3)) * 56;
    const diag = (1 + Math.floor(rand() * 2)) * 34;
    const seg2 = (1 + Math.floor(rand() * 2)) * 48;
    drawTrace(
      [
        [sx, sy],
        [sx + dirX * seg1, sy],
        [sx + dirX * (seg1 + diag), sy + dirY * diag],
        [sx + dirX * (seg1 + diag + seg2), sy + dirY * diag],
      ],
      2.6 + rand() * 1.8,
    );
  }

  // Dark internal IC chip silhouettes & brass pins visible beneath translucent shell
  for (let c = 0; c < 10; c++) {
    const cx = 110 + (c % 5) * 195 + (rand() - 0.5) * 40;
    const cy = 170 + Math.floor(c / 5) * 460 + (rand() - 0.5) * 90;
    const cw = 36 + rand() * 28;
    const ch = 26 + rand() * 30;
    aCtx.fillStyle = 'rgba(26, 4, 10, 0.52)';
    aCtx.fillRect(cx, cy, cw, ch);
    aCtx.strokeStyle = 'rgba(220, 165, 100, 0.36)';
    aCtx.lineWidth = 2;
    for (let px = 4; px < cw - 2; px += 7) {
      aCtx.beginPath();
      aCtx.moveTo(cx + px, cy - 6);
      aCtx.lineTo(cx + px, cy);
      aCtx.moveTo(cx + px, cy + ch);
      aCtx.lineTo(cx + px, cy + ch + 6);
      aCtx.stroke();
    }
  }

  // Subtle internal cooling louver slot bands
  aCtx.fillStyle = 'rgba(20, 2, 7, 0.42)';
  for (const vy of [92, 916]) {
    for (let vx = 320; vx <= 704; vx += 22) {
      aCtx.fillRect(vx, vy, 8, 34);
    }
  }

  // Fine injection-molded ruby speckle micro-grain
  const speckle = aCtx.getImageData(0, 0, size, size);
  const sData = speckle.data;
  for (let i = 0; i < sData.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    sData[i] = Math.min(255, Math.max(0, sData[i] + n));
    sData[i + 1] = Math.min(255, Math.max(0, sData[i + 1] + n * 0.45));
    sData[i + 2] = Math.min(255, Math.max(0, sData[i + 2] + n * 0.5));
  }
  aCtx.putImageData(speckle, 0, 0);

  // Subtle molded screw boss rings along perimeter
  const bosses: [number, number][] = [
    [96, 96],
    [928, 96],
    [96, 512],
    [928, 512],
    [96, 928],
    [928, 928],
    [320, 196],
    [704, 196],
    [320, 828],
    [704, 828],
  ];

  // --- 2. Roughness Map (glossy clear ridges + satin body + micro-matte recesses) ---
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = 'rgb(74, 74, 74)'; // ~0.29 satin-gloss base
  rCtx.fillRect(0, 0, size, size);
  // Slightly rougher micro-stippling for authentic molded tactile light scatter
  const rImg = rCtx.getImageData(0, 0, size, size);
  const rData = rImg.data;
  for (let i = 0; i < rData.length; i += 4) {
    const v = 64 + Math.floor(rand() * 34);
    rData[i] = v;
    rData[i + 1] = v;
    rData[i + 2] = v;
  }
  rCtx.putImageData(rImg, 0, 0);

  // --- 3. AO Map (deep molded cavities, ribs & screw wells) ---
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aoCtx = aoCanvas.getContext('2d')!;
  aoCtx.fillStyle = 'rgb(245, 245, 245)';
  aoCtx.fillRect(0, 0, size, size);

  aoCtx.strokeStyle = 'rgba(130, 130, 130, 0.55)';
  aoCtx.lineWidth = 14;
  for (let i = 64; i < size; i += 128) {
    aoCtx.beginPath();
    aoCtx.moveTo(i, 0);
    aoCtx.lineTo(i, size);
    aoCtx.moveTo(0, i);
    aoCtx.lineTo(size, i);
    aoCtx.stroke();
  }

  // --- 4. Normal Map (fine molded orange-peel grain + crisp molded screw boss rings) ---
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, size, size);
  const nImg = nCtx.getImageData(0, 0, size, size);
  const nData = nImg.data;
  for (let i = 0; i < nData.length; i += 4) {
    nData[i] = 128 + Math.round((rand() - 0.5) * 18);
    nData[i + 1] = 128 + Math.round((rand() - 0.5) * 18);
    nData[i + 2] = 248;
  }
  nCtx.putImageData(nImg, 0, 0);

  for (const [bx, by] of bosses) {
    // Albedo screw boss ring + inner cross-recess
    aCtx.strokeStyle = 'rgba(255, 118, 146, 0.25)';
    aCtx.lineWidth = 4;
    aCtx.beginPath();
    aCtx.arc(bx, by, 22, 0, Math.PI * 2);
    aCtx.stroke();
    aCtx.fillStyle = 'rgba(32, 4, 10, 0.66)';
    aCtx.beginPath();
    aCtx.arc(bx, by, 14, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.strokeStyle = 'rgba(218, 180, 145, 0.45)';
    aCtx.lineWidth = 2.5;
    aCtx.beginPath();
    aCtx.arc(bx, by, 8, 0, Math.PI * 2);
    aCtx.stroke();

    // AO well
    const g = aoCtx.createRadialGradient(bx, by, 6, bx, by, 28);
    g.addColorStop(0, 'rgba(60,60,60,0.9)');
    g.addColorStop(1, 'rgba(245,245,245,0)');
    aoCtx.fillStyle = g;
    aoCtx.beginPath();
    aoCtx.arc(bx, by, 28, 0, Math.PI * 2);
    aoCtx.fill();

    // Normal bevel ring
    nCtx.strokeStyle = 'rgb(162, 162, 240)';
    nCtx.lineWidth = 5;
    nCtx.beginPath();
    nCtx.arc(bx, by, 21, 0, Math.PI * 2);
    nCtx.stroke();
    nCtx.strokeStyle = 'rgb(96, 96, 240)';
    nCtx.lineWidth = 4;
    nCtx.beginPath();
    nCtx.arc(bx, by, 15, 0, Math.PI * 2);
    nCtx.stroke();
  }

  const configure = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const albedo = configure(albedoCanvas, true);
  const normal = configure(normCanvas, false);
  const roughness = configure(roughCanvas, false);
  const ao = configure(aoCanvas, false);
  const pcbEmissive = configure(pcbGlowCanvas, true);

  return {
    albedo,
    normal,
    roughness,
    ao,
    pcbEmissive,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
      ao.dispose();
      pcbEmissive.dispose();
    },
  };
}

/**
 * Creates a physically-based translucent "Atomic Red" polycarbonate material
 * with mirror clearcoat, micro-grain normal relief, iridescent sheen, and
 * custom Beer-Lambert Fresnel subsurface ruby edge scattering via onBeforeCompile.
 */
export function createAtomicRedShellMaterial(
  textures: AtomicRedTextures,
  variant: 'shell' | 'bezel' | 'shroud' = 'shell',
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    map: textures.albedo,
    normalMap: textures.normal,
    normalScale: new THREE.Vector2(variant === 'shroud' ? 0.52 : 0.36, variant === 'shroud' ? 0.52 : 0.36),
    roughnessMap: textures.roughness,
    aoMap: textures.ao,
    aoMapIntensity: variant === 'bezel' ? 0.72 : 0.55,
    emissive: new THREE.Color(variant === 'bezel' ? 0x611022 : 0x7b1428),
    emissiveMap: textures.pcbEmissive,
    emissiveIntensity: variant === 'shroud' ? 0.55 : 0.42,
    color:
      variant === 'bezel'
        ? new THREE.Color(0xc42e48)
        : variant === 'shroud'
          ? new THREE.Color(0xb8243e)
          : new THREE.Color(0xce324d),
    roughness: variant === 'bezel' ? 0.24 : variant === 'shroud' ? 0.30 : 0.26,
    metalness: ATOMIC_RED_TSL_RECIPE.metalness,
    clearcoat: ATOMIC_RED_TSL_RECIPE.clearcoat,
    clearcoatRoughness: variant === 'shroud' ? 0.12 : ATOMIC_RED_TSL_RECIPE.clearcoatRoughness,
    ior: ATOMIC_RED_TSL_RECIPE.ior,
    reflectivity: 0.94,
    sheen: ATOMIC_RED_TSL_RECIPE.sheen,
    sheenColor: new THREE.Color(ATOMIC_RED_TSL_RECIPE.sheenColor),
    sheenRoughness: ATOMIC_RED_TSL_RECIPE.sheenRoughness,
    iridescence: ATOMIC_RED_TSL_RECIPE.iridescence,
    iridescenceIOR: 1.38,
    envMapIntensity: variant === 'bezel' ? 1.85 : 1.72,
  });

  // Enhance with real-time Beer-Lambert translucent ruby Fresnel rim scatter
  // so curved bevels, ribs, and edges glow like thick smoked crimson polycarbonate.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRubyScatter = { value: new THREE.Color(0xff2c58) };
    shader.uniforms.uRubyCore = { value: new THREE.Color(0x28030c) };
    shader.uniforms.uScatterStrength = {
      value: variant === 'bezel' ? 0.52 : variant === 'shroud' ? 0.62 : 0.46,
    };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRubyScatter;
        uniform vec3 uRubyCore;
        uniform float uScatterStrength;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Optical translucent polycarbonate edge glow & core Beer-Lambert tint
        vec3 nView = normalize(normal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
        float fresnelRuby = pow(1.0 - ndv, 2.75);
        float rimBand = smoothstep(0.05, 0.92, fresnelRuby);
        // Subtle specular sheen along grazing curves (translucent ruby jewel rim)
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(1.04, 0.92, 0.95) + uRubyScatter * rimBand * uScatterStrength, 0.85);
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `atomic-red-${variant}-v1`;
  return mat;
}
