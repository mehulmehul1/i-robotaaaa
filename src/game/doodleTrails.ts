import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DualNodeEntry } from './entities';
import type { MaterialLibrary } from './materials';
import type { GameEra } from './types';

export const DOODLE_POOL_COUNT = 6;
export const DOODLE_MAX_PER_POOL = 180;
export const DOODLE_MAX_TOTAL = 240;
export const DOODLE_FLOOR_Y = -7.2;
export const DOODLE_BOUNDS_X = 12;
export const DOODLE_BOUNDS_Y_MIN = -6.0;
export const DOODLE_BOUNDS_Y_MAX = 6.5;
export const DOODLE_BOUNDS_Z = 10;

interface TrailRecord {
  poolIdx: number;
  slotIdx: number;
}

function prepForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') {
      g.deleteAttribute(key);
    }
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  geo.dispose();
  return g;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    return new THREE.OctahedronGeometry(1.1, 0);
  }
  merged.computeBoundingSphere();
  return merged;
}

function buildRobotSilhouette(): THREE.BufferGeometry {
  const torso = new THREE.BoxGeometry(1.0, 1.05, 0.56);
  torso.translate(0, 1.48, 0);
  const pelvis = new THREE.BoxGeometry(0.76, 0.28, 0.44);
  pelvis.translate(0, 0.85, 0);
  const head = new THREE.BoxGeometry(0.62, 0.46, 0.52);
  head.translate(0, 2.34, 0);
  const legL = new THREE.BoxGeometry(0.28, 0.86, 0.3);
  legL.translate(-0.24, 0.43, 0);
  const legR = new THREE.BoxGeometry(0.28, 0.86, 0.3);
  legR.translate(0.24, 0.43, 0);
  const armL = new THREE.BoxGeometry(0.22, 0.82, 0.24);
  armL.translate(-0.68, 1.42, 0);
  const armR = new THREE.BoxGeometry(0.22, 0.82, 0.24);
  armR.translate(0.68, 1.42, 0);
  const antenna = new THREE.CylinderGeometry(0.03, 0.05, 0.36, 6);
  antenna.translate(0, 2.74, 0);
  return mergeParts([
    prepForMerge(torso),
    prepForMerge(pelvis),
    prepForMerge(head),
    prepForMerge(legL),
    prepForMerge(legR),
    prepForMerge(armL),
    prepForMerge(armR),
    prepForMerge(antenna),
  ]);
}

function buildEyeSilhouette(): THREE.BufferGeometry {
  const ring = new THREE.TorusGeometry(1.32, 0.19, 10, 24);
  const core = new THREE.SphereGeometry(0.82, 14, 10);
  const browTop = new THREE.BoxGeometry(2.1, 0.16, 0.48);
  browTop.translate(0, 1.05, 0.35);
  const browBot = new THREE.BoxGeometry(2.1, 0.16, 0.48);
  browBot.translate(0, -1.05, 0.35);
  return mergeParts([
    prepForMerge(ring),
    prepForMerge(core),
    prepForMerge(browTop),
    prepForMerge(browBot),
  ]);
}

function buildBossSilhouette(): THREE.BufferGeometry {
  const skull = new THREE.OctahedronGeometry(1.25, 0);
  skull.scale(1.15, 1.25, 0.72);
  const jaw = new THREE.BoxGeometry(1.3, 0.46, 0.68);
  jaw.translate(0, -1.12, 0.12);
  const crown = new THREE.TorusGeometry(1.52, 0.12, 8, 22);
  crown.rotateX(Math.PI / 2);
  crown.translate(0, 0.72, 0);
  const hornL = new THREE.ConeGeometry(0.22, 0.85, 5);
  hornL.rotateZ(0.45);
  hornL.translate(-0.98, 1.25, 0);
  const hornR = new THREE.ConeGeometry(0.22, 0.85, 5);
  hornR.rotateZ(-0.45);
  hornR.translate(0.98, 1.25, 0);
  return mergeParts([
    prepForMerge(skull),
    prepForMerge(jaw),
    prepForMerge(crown),
    prepForMerge(hornL),
    prepForMerge(hornR),
  ]);
}

/** Deterministic pseudo-random helper so the 3D city skyline is repeatable. */
function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Ultra-lightweight dual-era 3D Doodle City stage & instanced trail system.
 * Renders a surrounding 3D cyber-skyline, spatial chamber frame, live 3D cursor
 * plumb-line + floor projection reticle, and up to 240 sculpted 3D trail stamps
 * in ~16 draw calls total with zero cloning or shadow-map churn.
 */
export class DoodleTrailPool {
  public readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly aaaMeshes: THREE.InstancedMesh[];
  private readonly classicMeshes: THREE.InstancedMesh[];
  private readonly matrices: Float32Array[];
  private readonly counts = new Int32Array(DOODLE_POOL_COUNT);
  private readonly slotToRecordIndex: Int32Array[];
  private readonly ring: TrailRecord[] = [];
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dualNodes: DualNodeEntry[];
  private readonly dualPairs: DualNodeEntry[] = [];

  // Live 3D spatial cursor guides (plumb line + ground target reticle)
  private readonly plumbLineGeo: THREE.BufferGeometry;
  private readonly plumbLinePos: Float32Array;
  private readonly plumbLine: THREE.Line;
  private readonly floorReticle: THREE.Group;
  private readonly floorReticleRing: THREE.Mesh;

  // Ground stamp marker pool (shows crisp 3D shadow dots directly under each placed stamp)
  private readonly shadowDotAaa: THREE.InstancedMesh;
  private readonly shadowDotClassic: THREE.InstancedMesh;
  private readonly shadowDotMatrices: Float32Array;
  private readonly shadowDotPos = new THREE.Vector3();
  private readonly shadowDotQuat = new THREE.Quaternion();
  private readonly shadowDotScale = new THREE.Vector3(1, 1, 1);

  constructor(mats: MaterialLibrary, dualNodes: DualNodeEntry[], getEra: () => GameEra) {
    this.dualNodes = dualNodes;
    const isAAA = getEra() === 'aaa';

    // Build surrounding 3D city stage (skyline, tiered deck, volume cage)
    this.buildCityStage(isAAA);

    // Live 3D cursor plumb line & floor target reticle
    this.plumbLinePos = new Float32Array([0, 0, 0, 0, DOODLE_FLOOR_Y, 0]);
    this.plumbLineGeo = new THREE.BufferGeometry();
    this.plumbLineGeo.setAttribute('position', new THREE.BufferAttribute(this.plumbLinePos, 3));
    const plumbMat = new THREE.LineBasicMaterial({
      color: 0x06d8f5,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.ownedGeometries.push(this.plumbLineGeo);
    this.ownedMaterials.push(plumbMat);
    this.plumbLine = new THREE.Line(this.plumbLineGeo, plumbMat);
    this.plumbLine.frustumCulled = false;
    this.group.add(this.plumbLine);

    this.floorReticle = new THREE.Group();
    this.floorReticle.position.y = DOODLE_FLOOR_Y + 0.05;
    const retGeo = new THREE.RingGeometry(0.75, 1.02, 24);
    retGeo.rotateX(-Math.PI / 2);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0x06d8f5,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const dotGeo = new THREE.CircleGeometry(0.24, 16);
    dotGeo.rotateX(-Math.PI / 2);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xff2e93,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.ownedGeometries.push(retGeo, dotGeo);
    this.ownedMaterials.push(retMat, dotMat);
    this.floorReticleRing = new THREE.Mesh(retGeo, retMat);
    this.floorReticle.add(this.floorReticleRing, new THREE.Mesh(dotGeo, dotMat));
    this.group.add(this.floorReticle);

    // Instanced subtle ground shadow rings directly beneath placed trail stamps
    const sDotGeo = new THREE.CircleGeometry(0.65, 12);
    sDotGeo.rotateX(-Math.PI / 2);
    const sDotAaaMat = new THREE.MeshBasicMaterial({
      color: 0x06d8f5,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const sDotClassicMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.ownedGeometries.push(sDotGeo);
    this.ownedMaterials.push(sDotAaaMat, sDotClassicMat);
    this.shadowDotAaa = new THREE.InstancedMesh(sDotGeo, sDotAaaMat, DOODLE_MAX_TOTAL);
    this.shadowDotClassic = new THREE.InstancedMesh(sDotGeo, sDotClassicMat, DOODLE_MAX_TOTAL);
    this.shadowDotMatrices = new Float32Array(DOODLE_MAX_TOTAL * 16);
    for (const m of [this.shadowDotAaa, this.shadowDotClassic]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.registerPair(this.shadowDotAaa, this.shadowDotClassic, isAAA);
    this.group.add(this.shadowDotAaa, this.shadowDotClassic);

    // One merged silhouette geometry per artifact archetype
    this.geometries = [
      buildRobotSilhouette(),
      buildEyeSilhouette(),
      new THREE.TorusKnotGeometry(1.22, 0.34, 48, 8),
      buildBossSilhouette(),
      new THREE.OctahedronGeometry(1.65, 0),
      new THREE.IcosahedronGeometry(1.05, 1),
    ];

    // Sculptural 3D-lit materials so every orbit angle has rich form and specular depth
    const robotMat = new THREE.MeshStandardMaterial({
      color: 0xb7d8ff,
      metalness: 0.72,
      roughness: 0.28,
      emissive: 0x0c2d5c,
      emissiveIntensity: 0.42,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xff2e54,
      metalness: 0.55,
      roughness: 0.28,
      emissive: 0x6b001a,
      emissiveIntensity: 0.48,
    });
    const bossMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.78,
      roughness: 0.24,
      emissive: 0x4a1d04,
      emissiveIntensity: 0.32,
    });
    const octaMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      metalness: 0.52,
      roughness: 0.18,
      emissive: 0x064e63,
      emissiveIntensity: 0.45,
    });
    const geoMat = new THREE.MeshStandardMaterial({
      color: 0x818cf8,
      metalness: 0.62,
      roughness: 0.25,
      emissive: 0x221b60,
      emissiveIntensity: 0.42,
    });
    this.ownedMaterials.push(robotMat, eyeMat, bossMat, octaMat, geoMat);

    const aaaMaterials: THREE.Material[] = [
      robotMat,
      eyeMat,
      mats.aaa.chrome,
      bossMat,
      octaMat,
      geoMat,
    ];

    const classicMaterials: THREE.Material[] = [
      mats.classic.cyan,
      mats.classic.red,
      mats.classic.yellow,
      mats.classic.orange,
      mats.classic.magenta,
      mats.classic.green,
    ];

    this.aaaMeshes = [];
    this.classicMeshes = [];
    this.matrices = [];
    this.slotToRecordIndex = [];

    for (let i = 0; i < DOODLE_POOL_COUNT; i++) {
      const geo = this.geometries[i];
      const aaaMesh = new THREE.InstancedMesh(geo, aaaMaterials[i], DOODLE_MAX_PER_POOL);
      const classicMesh = new THREE.InstancedMesh(geo, classicMaterials[i], DOODLE_MAX_PER_POOL);
      for (const m of [aaaMesh, classicMesh]) {
        m.count = 0;
        m.castShadow = false;
        m.receiveShadow = false;
        m.frustumCulled = false;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      this.registerPair(aaaMesh, classicMesh, isAAA);
      this.group.add(aaaMesh, classicMesh);

      this.aaaMeshes.push(aaaMesh);
      this.classicMeshes.push(classicMesh);
      this.matrices.push(new Float32Array(DOODLE_MAX_PER_POOL * 16));
      this.slotToRecordIndex.push(new Int32Array(DOODLE_MAX_PER_POOL).fill(-1));
    }
  }

  private buildCityStage(isAAA: boolean): void {
    const aaaStage = new THREE.Group();
    const classicStage = new THREE.Group();

    // Floor grids
    const gridAaa = new THREE.GridHelper(38, 19, 0x06d8f5, 0x16385a);
    gridAaa.position.y = DOODLE_FLOOR_Y;
    const aaaGridMats = Array.isArray(gridAaa.material) ? gridAaa.material : [gridAaa.material];
    for (const m of aaaGridMats) {
      m.transparent = true;
      m.opacity = 0.42;
      m.depthWrite = false;
      this.ownedMaterials.push(m);
    }
    this.ownedGeometries.push(gridAaa.geometry);
    aaaStage.add(gridAaa);

    const gridClassic = new THREE.GridHelper(38, 12, 0x2266ff, 0x1133aa);
    gridClassic.position.y = DOODLE_FLOOR_Y;
    const classicGridMats = Array.isArray(gridClassic.material)
      ? gridClassic.material
      : [gridClassic.material];
    for (const m of classicGridMats) {
      m.transparent = true;
      m.opacity = 0.55;
      m.depthWrite = false;
      this.ownedMaterials.push(m);
    }
    this.ownedGeometries.push(gridClassic.geometry);
    classicStage.add(gridClassic);

    // Translucent dark studio deck beneath grid for grounded 3D depth
    const deckGeo = new THREE.CircleGeometry(21, 48);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMatAaa = new THREE.MeshStandardMaterial({
      color: 0x071326,
      metalness: 0.65,
      roughness: 0.42,
      transparent: true,
      opacity: 0.72,
    });
    const deckMatClassic = new THREE.MeshBasicMaterial({
      color: 0x050a24,
      transparent: true,
      opacity: 0.85,
    });
    this.ownedGeometries.push(deckGeo);
    this.ownedMaterials.push(deckMatAaa, deckMatClassic);
    const deckAaa = new THREE.Mesh(deckGeo, deckMatAaa);
    deckAaa.position.y = DOODLE_FLOOR_Y - 0.08;
    const deckClassic = new THREE.Mesh(deckGeo, deckMatClassic);
    deckClassic.position.y = DOODLE_FLOOR_Y - 0.08;
    aaaStage.add(deckAaa);
    classicStage.add(deckClassic);

    // Concentric glowing perimeter rings
    const outerRingGeo = new THREE.RingGeometry(18.6, 19.2, 64);
    outerRingGeo.rotateX(-Math.PI / 2);
    const innerRingGeo = new THREE.RingGeometry(11.8, 12.1, 64);
    innerRingGeo.rotateX(-Math.PI / 2);
    const ringMatCyan = new THREE.MeshBasicMaterial({
      color: 0x06d8f5,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const ringMatPink = new THREE.MeshBasicMaterial({
      color: 0xff2e93,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const ringMatClassic = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.ownedGeometries.push(outerRingGeo, innerRingGeo);
    this.ownedMaterials.push(ringMatCyan, ringMatPink, ringMatClassic);

    const oRingAaa = new THREE.Mesh(outerRingGeo, ringMatCyan);
    oRingAaa.position.y = DOODLE_FLOOR_Y + 0.02;
    const iRingAaa = new THREE.Mesh(innerRingGeo, ringMatPink);
    iRingAaa.position.y = DOODLE_FLOOR_Y + 0.02;
    aaaStage.add(oRingAaa, iRingAaa);

    const oRingClassic = new THREE.Mesh(outerRingGeo, ringMatClassic);
    oRingClassic.position.y = DOODLE_FLOOR_Y + 0.02;
    classicStage.add(oRingClassic);

    // Corner altitude boundary pillars + upper rim (defines the 3D sculpture volume!)
    const cageGeo = new THREE.BoxGeometry(
      DOODLE_BOUNDS_X * 2 + 1,
      DOODLE_BOUNDS_Y_MAX - DOODLE_FLOOR_Y,
      DOODLE_BOUNDS_Z * 2 + 1,
    );
    const cageEdges = new THREE.EdgesGeometry(cageGeo);
    cageGeo.dispose();
    const cageMatAaa = new THREE.LineBasicMaterial({
      color: 0x06d8f5,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const cageMatClassic = new THREE.LineBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.ownedGeometries.push(cageEdges);
    this.ownedMaterials.push(cageMatAaa, cageMatClassic);

    const centerY = (DOODLE_BOUNDS_Y_MAX + DOODLE_FLOOR_Y) * 0.5;
    const cageAaa = new THREE.LineSegments(cageEdges, cageMatAaa);
    cageAaa.position.y = centerY;
    const cageClassic = new THREE.LineSegments(cageEdges, cageMatClassic);
    cageClassic.position.y = centerY;
    aaaStage.add(cageAaa);
    classicStage.add(cageClassic);

    // Surrounding 3D cyber-skyline (48 instanced monolith towers + lit roof beacons)
    const towerCount = 48;
    const towerGeo = new THREE.BoxGeometry(1, 1, 1);
    const capGeo = new THREE.BoxGeometry(1.04, 0.28, 1.04);
    const towerMatAaa = new THREE.MeshStandardMaterial({
      color: 0x152744,
      metalness: 0.78,
      roughness: 0.32,
      emissive: 0x081a38,
      emissiveIntensity: 0.65,
    });
    const capMatAaa = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    const towerMatClassic = new THREE.MeshLambertMaterial({
      color: 0x1d4ed8,
      emissive: 0x0a1c5c,
    });
    const capMatClassic = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.ownedGeometries.push(towerGeo, capGeo);
    this.ownedMaterials.push(towerMatAaa, capMatAaa, towerMatClassic, capMatClassic);

    const towersAaa = new THREE.InstancedMesh(towerGeo, towerMatAaa, towerCount);
    const capsAaa = new THREE.InstancedMesh(capGeo, capMatAaa, towerCount);
    const towersClassic = new THREE.InstancedMesh(towerGeo, towerMatClassic, towerCount);
    const capsClassic = new THREE.InstancedMesh(capGeo, capMatClassic, towerCount);

    const dummy = new THREE.Object3D();
    const colorTmp = new THREE.Color();
    for (let i = 0; i < towerCount; i++) {
      const ringLayer = i % 2;
      const angle = (i / towerCount) * Math.PI * 2 + (seededRand(i * 3) - 0.5) * 0.08;
      // Place strictly outside OrbitControls maxDistance (30) so towers never block the lens
      const radius = (ringLayer === 0 ? 37.5 : 46.5) + seededRand(i * 5) * 6.5;
      const width = 2.6 + seededRand(i * 7) * 3.4;
      const depth = 2.6 + seededRand(i * 11) * 3.4;
      const height = (ringLayer === 0 ? 9.5 : 16.5) + seededRand(i * 13) * 18.5;
      const tx = Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius;

      dummy.position.set(tx, DOODLE_FLOOR_Y + height * 0.5 - 5.5, tz);
      dummy.rotation.set(0, -angle, 0);
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      towersAaa.setMatrixAt(i, dummy.matrix);
      towersClassic.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, DOODLE_FLOOR_Y + height - 5.5 + 0.14, tz);
      dummy.scale.set(width * 0.96, 1, depth * 0.96);
      dummy.updateMatrix();
      capsAaa.setMatrixAt(i, dummy.matrix);
      capsClassic.setMatrixAt(i, dummy.matrix);

      // Alternate cyan / magenta / amber neon rooftop accents
      const mod = i % 3;
      colorTmp.setHex(mod === 0 ? 0x06d8f5 : mod === 1 ? 0xff2e93 : 0xfbbf24);
      capsAaa.setColorAt(i, colorTmp);
      capsClassic.setColorAt(i, colorTmp);
    }

    towersAaa.instanceMatrix.needsUpdate = true;
    capsAaa.instanceMatrix.needsUpdate = true;
    towersClassic.instanceMatrix.needsUpdate = true;
    capsClassic.instanceMatrix.needsUpdate = true;
    if (capsAaa.instanceColor) capsAaa.instanceColor.needsUpdate = true;
    if (capsClassic.instanceColor) capsClassic.instanceColor.needsUpdate = true;

    aaaStage.add(towersAaa, capsAaa);
    classicStage.add(towersClassic, capsClassic);

    this.registerPair(aaaStage, classicStage, isAAA);
    this.group.add(aaaStage, classicStage);
  }

  public updateCursorGuide(x: number, y: number, z: number, elapsedSec: number): void {
    this.plumbLinePos[0] = x;
    this.plumbLinePos[1] = y;
    this.plumbLinePos[2] = z;
    this.plumbLinePos[3] = x;
    this.plumbLinePos[4] = DOODLE_FLOOR_Y + 0.05;
    this.plumbLinePos[5] = z;
    (this.plumbLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    this.floorReticle.position.x = x;
    this.floorReticle.position.z = z;
    const pulse = 0.92 + Math.sin(elapsedSec * 4.5) * 0.1;
    this.floorReticleRing.scale.setScalar(pulse);
  }

  public get totalCount(): number {
    return this.ring.length;
  }

  public stamp(
    artifactIdx: number,
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    scale: THREE.Vector3,
  ): void {
    const poolIdx = Math.max(0, Math.min(DOODLE_POOL_COUNT - 1, artifactIdx));
    this.dummyMatrix.compose(position, quaternion, scale);

    if (this.ring.length >= DOODLE_MAX_TOTAL || this.counts[poolIdx] >= DOODLE_MAX_PER_POOL) {
      const evictIdx =
        this.counts[poolIdx] >= DOODLE_MAX_PER_POOL
          ? this.ring.findIndex((r) => r.poolIdx === poolIdx)
          : 0;
      if (evictIdx >= 0) {
        this.removeRecordAt(evictIdx);
      }
    }

    const slotIdx = this.counts[poolIdx];
    if (slotIdx >= DOODLE_MAX_PER_POOL) return;

    this.counts[poolIdx] = slotIdx + 1;
    const matArr = this.matrices[poolIdx];
    this.dummyMatrix.toArray(matArr, slotIdx * 16);

    const aaa = this.aaaMeshes[poolIdx];
    const classic = this.classicMeshes[poolIdx];
    aaa.setMatrixAt(slotIdx, this.dummyMatrix);
    classic.setMatrixAt(slotIdx, this.dummyMatrix);
    aaa.count = this.counts[poolIdx];
    classic.count = this.counts[poolIdx];
    aaa.instanceMatrix.needsUpdate = true;
    classic.instanceMatrix.needsUpdate = true;

    const recordIndex = this.ring.length;
    this.ring.push({ poolIdx, slotIdx });
    this.slotToRecordIndex[poolIdx][slotIdx] = recordIndex;

    // Update subtle floor projection shadow dot for this stamp
    this.writeShadowDot(recordIndex, position.x, position.y, position.z);
  }

  private writeShadowDot(recordIndex: number, x: number, y: number, z: number): void {
    const height = Math.max(0, y - DOODLE_FLOOR_Y);
    const s = THREE.MathUtils.clamp(1.25 - height * 0.045, 0.55, 1.3);
    this.shadowDotPos.set(x, DOODLE_FLOOR_Y + 0.035, z);
    this.shadowDotScale.set(s, s, s);
    this.dummyMatrix.compose(this.shadowDotPos, this.shadowDotQuat, this.shadowDotScale);
    this.dummyMatrix.toArray(this.shadowDotMatrices, recordIndex * 16);
    this.shadowDotAaa.setMatrixAt(recordIndex, this.dummyMatrix);
    this.shadowDotClassic.setMatrixAt(recordIndex, this.dummyMatrix);
    this.shadowDotAaa.count = this.ring.length;
    this.shadowDotClassic.count = this.ring.length;
    this.shadowDotAaa.instanceMatrix.needsUpdate = true;
    this.shadowDotClassic.instanceMatrix.needsUpdate = true;
  }

  private removeRecordAt(ringIdx: number): void {
    const rec = this.ring[ringIdx];
    const { poolIdx, slotIdx } = rec;
    const lastSlot = this.counts[poolIdx] - 1;
    if (lastSlot < 0) return;

    const matArr = this.matrices[poolIdx];
    const aaa = this.aaaMeshes[poolIdx];
    const classic = this.classicMeshes[poolIdx];

    if (slotIdx !== lastSlot) {
      const srcOffset = lastSlot * 16;
      const dstOffset = slotIdx * 16;
      for (let k = 0; k < 16; k++) {
        matArr[dstOffset + k] = matArr[srcOffset + k];
      }
      this.dummyMatrix.fromArray(matArr, dstOffset);
      aaa.setMatrixAt(slotIdx, this.dummyMatrix);
      classic.setMatrixAt(slotIdx, this.dummyMatrix);
      aaa.instanceMatrix.needsUpdate = true;
      classic.instanceMatrix.needsUpdate = true;

      const movedRingIdx = this.slotToRecordIndex[poolIdx][lastSlot];
      if (movedRingIdx >= 0 && movedRingIdx < this.ring.length) {
        this.ring[movedRingIdx].slotIdx = slotIdx;
      }
      this.slotToRecordIndex[poolIdx][slotIdx] = movedRingIdx;
    }
    this.slotToRecordIndex[poolIdx][lastSlot] = -1;
    this.counts[poolIdx] = lastSlot;
    aaa.count = lastSlot;
    classic.count = lastSlot;

    // Shift shadow dot matrix buffer cleanly in sync with ring splice
    const prevLen = this.ring.length;
    for (let i = ringIdx; i < prevLen - 1; i++) {
      const dst = i * 16;
      const src = (i + 1) * 16;
      for (let k = 0; k < 16; k++) {
        this.shadowDotMatrices[dst + k] = this.shadowDotMatrices[src + k];
      }
      this.dummyMatrix.fromArray(this.shadowDotMatrices, dst);
      this.shadowDotAaa.setMatrixAt(i, this.dummyMatrix);
      this.shadowDotClassic.setMatrixAt(i, this.dummyMatrix);
    }

    this.ring.splice(ringIdx, 1);
    this.shadowDotAaa.count = this.ring.length;
    this.shadowDotClassic.count = this.ring.length;
    this.shadowDotAaa.instanceMatrix.needsUpdate = true;
    this.shadowDotClassic.instanceMatrix.needsUpdate = true;

    for (let i = ringIdx; i < this.ring.length; i++) {
      const r = this.ring[i];
      this.slotToRecordIndex[r.poolIdx][r.slotIdx] = i;
    }
  }

  public clear(): void {
    this.ring.length = 0;
    this.counts.fill(0);
    for (let i = 0; i < DOODLE_POOL_COUNT; i++) {
      this.slotToRecordIndex[i].fill(-1);
      this.aaaMeshes[i].count = 0;
      this.classicMeshes[i].count = 0;
    }
    this.shadowDotAaa.count = 0;
    this.shadowDotClassic.count = 0;
  }

  private registerPair(aaa: THREE.Object3D, classic: THREE.Object3D, isAAA: boolean): void {
    aaa.visible = isAAA;
    classic.visible = !isAAA;
    const entry = { aaa, classic };
    this.dualNodes.push(entry);
    this.dualPairs.push(entry);
  }

  public dispose(): void {
    for (const pair of this.dualPairs) {
      const idx = this.dualNodes.indexOf(pair);
      if (idx >= 0) this.dualNodes.splice(idx, 1);
    }
    this.dualPairs.length = 0;

    for (let i = 0; i < DOODLE_POOL_COUNT; i++) {
      this.aaaMeshes[i].dispose();
      this.classicMeshes[i].dispose();
      this.geometries[i].dispose();
    }
    this.shadowDotAaa.dispose();
    this.shadowDotClassic.dispose();

    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
  }
}
