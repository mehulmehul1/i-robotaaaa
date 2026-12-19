import * as THREE from 'three';
import type { TextureBundle } from './textures';

export interface MaterialLibrary {
  aaa: {
    chrome: THREE.MeshPhysicalMaterial;
    titanium: THREE.MeshStandardMaterial;
    darkSteel: THREE.MeshStandardMaterial;
    cyanGlow: THREE.MeshStandardMaterial;
    redGlow: THREE.MeshStandardMaterial;
    amberGlow: THREE.MeshStandardMaterial;
    tileRed: THREE.MeshStandardMaterial;
    tileBlue: THREE.MeshStandardMaterial;
    tileGreen: THREE.MeshStandardMaterial;
    tileGold: THREE.MeshStandardMaterial;
    cornea: THREE.MeshPhysicalMaterial;
    hexShield: THREE.ShaderMaterial;
    transporterBeam: THREE.ShaderMaterial;
    contactShadow: THREE.MeshBasicMaterial;
  };
  classic: {
    red: THREE.MeshLambertMaterial;
    blue: THREE.MeshLambertMaterial;
    green: THREE.MeshLambertMaterial;
    yellow: THREE.MeshLambertMaterial;
    cyan: THREE.MeshLambertMaterial;
    magenta: THREE.MeshLambertMaterial;
    orange: THREE.MeshLambertMaterial;
    white: THREE.MeshLambertMaterial;
    dark: THREE.MeshLambertMaterial;
    shield: THREE.MeshBasicMaterial;
  };
  dispose: () => void;
}

export function createMaterialLibrary(
  textures: TextureBundle,
  isSoftwareGl: boolean,
): MaterialLibrary {
  const hexShield = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x06d8f5) },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.2);
        float lat = abs(sin(vPos.y * 5.0 + uTime * 2.2));
        float lon = abs(sin(atan(vPos.z, vPos.x) * 9.0 - uTime * 1.4));
        float grid = smoothstep(0.92, 0.99, max(lat, lon));
        float pulse = 0.72 + 0.28 * sin(uTime * 3.8);
        float alpha = (fresnel * 0.55 + grid * 0.35) * pulse;
        gl_FragColor = vec4(uColor * (1.2 + grid * 0.8), clamp(alpha, 0.0, 0.78));
      }
    `,
  });

  const transporterBeam = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x06d8f5) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float verticalFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
        float scan = 0.58 + 0.42 * sin(vUv.y * 28.0 - uTime * 9.0);
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 1.4);
        float alpha = verticalFade * (0.28 + rim * 0.62) * scan;
        gl_FragColor = vec4(uColor * (1.2 + rim * 0.7), clamp(alpha, 0.0, 0.85));
      }
    `,
  });

  const aaa = {
    chrome: new THREE.MeshPhysicalMaterial({
      color: 0xeaf3ff,
      metalness: 1.0,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.titanium.map,
      roughnessMap: textures.titanium.roughnessMap,
      normalMap: textures.titanium.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      metalness: 0.86,
      roughness: 0.36,
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: 0x263245,
      normalMap: textures.carbon.normalMap,
      roughnessMap: textures.carbon.roughnessMap,
      metalness: 0.78,
      roughness: 0.58,
    }),
    cyanGlow: new THREE.MeshStandardMaterial({
      color: 0x06d8f5,
      emissive: 0x06d8f5,
      emissiveIntensity: 2.2,
      roughness: 0.16,
      metalness: 0.2,
    }),
    redGlow: new THREE.MeshStandardMaterial({
      color: 0xf4283c,
      emissive: 0xf4283c,
      emissiveIntensity: 2.3,
      roughness: 0.16,
      metalness: 0.2,
    }),
    amberGlow: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.0,
      roughness: 0.22,
      metalness: 0.3,
    }),
    tileRed: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.deckRed.map,
      roughnessMap: textures.deckRed.roughnessMap,
      normalMap: textures.deckRed.normalMap,
      emissive: 0xff3b24,
      emissiveMap: textures.deckRed.emissiveMap,
      emissiveIntensity: 2.1,
      metalness: 0.76,
      roughness: 0.34,
    }),
    tileBlue: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.deckBlue.map,
      roughnessMap: textures.deckBlue.roughnessMap,
      normalMap: textures.deckBlue.normalMap,
      emissive: 0x06d8f5,
      emissiveMap: textures.deckBlue.emissiveMap,
      emissiveIntensity: 1.9,
      metalness: 0.8,
      roughness: 0.3,
    }),
    tileGreen: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.deckGreen.map,
      roughnessMap: textures.deckGreen.roughnessMap,
      normalMap: textures.deckGreen.normalMap,
      emissive: 0x10e57a,
      emissiveMap: textures.deckGreen.emissiveMap,
      emissiveIntensity: 1.7,
      metalness: 0.74,
      roughness: 0.36,
    }),
    tileGold: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.deckGold.map,
      roughnessMap: textures.deckGold.roughnessMap,
      normalMap: textures.deckGold.normalMap,
      emissive: 0xf59e0b,
      emissiveMap: textures.deckGold.emissiveMap,
      emissiveIntensity: 1.8,
      metalness: 0.84,
      roughness: 0.28,
    }),
    cornea: new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      metalness: 0.05,
      roughness: 0.04,
      transmission: isSoftwareGl ? 0 : 0.72,
      ior: 1.48,
      clearcoat: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.32 : 0.45,
      depthWrite: false,
    }),
    hexShield,
    transporterBeam,
    contactShadow: new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  };

  const classic = {
    red: new THREE.MeshLambertMaterial({ color: 0xff2222, flatShading: true }),
    blue: new THREE.MeshLambertMaterial({ color: 0x2266ff, flatShading: true }),
    green: new THREE.MeshLambertMaterial({ color: 0x00dd55, flatShading: true }),
    yellow: new THREE.MeshLambertMaterial({ color: 0xfde047, flatShading: true }),
    cyan: new THREE.MeshLambertMaterial({ color: 0x00eeff, flatShading: true }),
    magenta: new THREE.MeshLambertMaterial({ color: 0xff22cc, flatShading: true }),
    orange: new THREE.MeshLambertMaterial({ color: 0xff7700, flatShading: true }),
    white: new THREE.MeshLambertMaterial({ color: 0xf0f4ff, flatShading: true }),
    dark: new THREE.MeshLambertMaterial({ color: 0x111118, flatShading: true }),
    shield: new THREE.MeshBasicMaterial({ color: 0xfde047, wireframe: true }),
  };

  return {
    aaa,
    classic,
    dispose: () => {
      Object.values(aaa).forEach((m) => m.dispose());
      Object.values(classic).forEach((m) => m.dispose());
    },
  };
}

export function createEyeIrisMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x10e57a) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float pupil = smoothstep(0.22, 0.27, r);
        float rays = sin(a * 24.0 + uTime * 3.0) * 0.5 + 0.5;
        float rings = sin(r * 28.0 - uTime * 5.0) * 0.5 + 0.5;
        vec3 col = uColor * (0.68 + 0.62 * rays * rings) * pupil;
        col *= smoothstep(1.0, 0.72, r);
        gl_FragColor = vec4(col * 1.75, 1.0);
      }
    `,
  });
}

export function createEyeConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xf4283c) },
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float axial = pow(smoothstep(0.0, 0.88, vUv.y), 1.35) * smoothstep(1.0, 0.94, vUv.y);
        float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
        float scan = 0.82 + 0.18 * sin(vUv.y * 42.0 + uTime * 8.0);
        float alpha = axial * edge * scan * uOpacity;
        gl_FragColor = vec4(uColor * (1.1 + 0.5 * vUv.y), alpha);
      }
    `,
  });
}

export function createNebulaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm(vec3 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float n1 = fbm(d * 2.8 + vec3(uTime * 0.012, 0.0, 0.0));
        float n2 = fbm(d * 5.2 - vec3(0.0, uTime * 0.015, uTime * 0.01));
        vec3 col = vec3(0.012, 0.02, 0.048);
        col += vec3(0.0, 0.24, 0.42) * smoothstep(0.38, 0.85, n1);
        col += vec3(0.36, 0.05, 0.22) * smoothstep(0.48, 0.9, n2);
        col += vec3(0.28, 0.16, 0.04) * smoothstep(0.62, 0.95, n1 * n2 * 1.5);
        float band = exp(-abs(d.y + 0.08) * 5.5);
        col += vec3(0.05, 0.16, 0.30) * band * 0.72;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createGasGiantMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vNorm; varying vec3 vView; varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNorm = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNorm; varying vec3 vView; varying vec2 vUv;
      void main() {
        float bands = sin(vUv.y * 34.0 + sin(vUv.x * 12.0 + uTime * 0.2) * 1.4) * 0.5 + 0.5;
        float storms = sin(vUv.y * 16.0 - uTime * 0.15) * cos(vUv.x * 20.0) * 0.5 + 0.5;
        vec3 baseCol = mix(vec3(0.08, 0.22, 0.42), vec3(0.75, 0.32, 0.18), bands);
        baseCol = mix(baseCol, vec3(0.95, 0.72, 0.42), storms * 0.32);
        vec3 lightDir = normalize(vec3(0.65, 0.45, 0.6));
        float diff = max(dot(normalize(vNorm), lightDir), 0.08);
        float rim = pow(1.0 - max(dot(normalize(vNorm), normalize(vView)), 0.0), 3.0);
        vec3 col = baseCol * diff + vec3(0.02, 0.85, 1.0) * rim * 0.85;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
