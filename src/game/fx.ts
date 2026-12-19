import * as THREE from 'three';

const MAX_PARTICLES = 240;
const MAX_SHOCKWAVES = 16;
const MAX_BEAMS = 12;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  scale: number;
  life: number;
  maxLife: number;
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
}

interface BeamSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Zero-GC pooled FX system (InstancedMesh particles + preallocated shockwaves & beams).
 */
export class PooledFxSystem {
  public readonly group = new THREE.Group();
  private readonly particleGeo: THREE.BoxGeometry;
  private readonly particleMat: THREE.MeshBasicMaterial;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particles: ParticleSlot[] = [];
  private cursor = 0;

  private readonly ringGeo: THREE.RingGeometry;
  private readonly shockwaves: ShockwaveSlot[] = [];

  private readonly beamGeo: THREE.CylinderGeometry;
  private readonly beams: BeamSlot[] = [];

  constructor() {
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(
      this.particleGeo,
      this.particleMat,
      MAX_PARTICLES,
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        scale: 0,
        life: 0,
        maxLife: 1,
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.group.add(this.particleMesh);

    this.ringGeo = new THREE.RingGeometry(0.28, 0.52, 28);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x06d8f5,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.shockwaves.push({ mesh, mat, active: false, life: 0, maxLife: 0.42 });
    }

    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
    for (let i = 0; i < MAX_BEAMS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf4283c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.beamGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.beams.push({ mesh, mat, active: false, life: 0, maxLife: 0.35 });
    }
  }

  public spawnExplosion(pos: THREE.Vector3, colorHex: number, count = 20, speed = 12): void {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.x = pos.x;
      slot.y = pos.y;
      slot.z = pos.z;
      slot.vx = (Math.random() - 0.5) * speed;
      slot.vy = Math.random() * speed * 0.78 + 2.2;
      slot.vz = (Math.random() - 0.5) * speed;
      slot.rx = Math.random() * 6;
      slot.ry = Math.random() * 6;
      slot.scale = 0.7 + Math.random() * 0.75;
      slot.maxLife = 0.48 + Math.random() * 0.45;
      slot.life = slot.maxLife;
      this.particleMesh.setColorAt(this.cursor === 0 ? MAX_PARTICLES - 1 : this.cursor - 1, _color);
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnShockwave(pos: THREE.Vector3, colorHex = 0x06d8f5, duration = 0.42): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.life = duration;
    slot.maxLife = duration;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.95;
    slot.mesh.position.set(pos.x, pos.y + 0.06, pos.z);
    slot.mesh.scale.setScalar(1);
    slot.mesh.visible = true;
  }

  public spawnBeam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex = 0xf4283c,
    dur = 0.35,
    radius = 0.16,
  ): void {
    const slot = this.beams.find((b) => !b.active) ?? this.beams[0];
    _dir.subVectors(to, from);
    const len = Math.max(0.05, _dir.length());
    _dir.divideScalar(len);
    _mid.addVectors(from, to).multiplyScalar(0.5);

    slot.active = true;
    slot.life = dur;
    slot.maxLife = dur;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.96;
    slot.mesh.position.copy(_mid);
    slot.mesh.quaternion.setFromUnitVectors(_up, _dir);
    slot.mesh.scale.set(radius, len, radius);
    slot.mesh.visible = true;
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += dt * 6;
      p.ry += dt * 4.5;
      const ratio = p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, 0);
      _dummy.scale.setScalar(p.scale * ratio);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }

    for (const s of this.shockwaves) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const k = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(1 + k * 5.0);
      s.mat.opacity = Math.max(0, 1 - k);
    }

    for (const b of this.beams) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      b.mat.opacity = Math.max(0, b.life / b.maxLife);
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    for (const s of this.shockwaves) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const b of this.beams) {
      b.active = false;
      b.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.ringGeo.dispose();
    for (const s of this.shockwaves) s.mat.dispose();
    this.beamGeo.dispose();
    for (const b of this.beams) b.mat.dispose();
  }
}
