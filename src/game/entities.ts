import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  createEyeConeMaterial,
  createEyeIrisMaterial,
  type MaterialLibrary,
} from './materials';
import { TILE_SIZE, type EnemyKind, type GameEra, type TileKind } from './types';

export interface DualNodeEntry {
  aaa: THREE.Object3D;
  classic: THREE.Object3D;
}

export interface RobotParts {
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  elbowL: THREE.Group;
  armR: THREE.Group;
  elbowR: THREE.Group;
  legL: THREE.Group;
  kneeL: THREE.Group;
  ankleL: THREE.Group;
  flameL: THREE.Mesh;
  legR: THREE.Group;
  kneeR: THREE.Group;
  ankleR: THREE.Group;
  flameR: THREE.Mesh;
  cBody: THREE.Group;
  cLegL: THREE.Group;
  cLegR: THREE.Group;
  cArmL: THREE.Group;
  cArmR: THREE.Group;
}

export interface EyeRig {
  ring1: THREE.Mesh;
  ring2: THREE.Mesh;
  ring3: THREE.Mesh;
  shutters: THREE.Mesh[];
  irisMat: THREE.ShaderMaterial;
  coneMat: THREE.ShaderMaterial;
  conePivot: THREE.Group;
  cIris: THREE.Mesh;
}

export interface TileMeshes {
  aaaTop: THREE.Mesh;
  classicMesh: THREE.Mesh;
}

export interface SharedEntityGeometries {
  tileAaa: RoundedBoxGeometry;
  tileClassic: THREE.BoxGeometry;
  tileTruss: THREE.BoxGeometry;
  contactDisc: THREE.CircleGeometry;
  letterAaa: RoundedBoxGeometry;
  letterClassic: THREE.BoxGeometry;
  boltGeo: THREE.CylinderGeometry;
  spaceBoltGeo: THREE.BoxGeometry;
  hoopAaa: THREE.TorusGeometry;
  hoopClassic: THREE.TorusGeometry;
  tetraGeo: THREE.TetrahedronGeometry;
  spikeAaa: THREE.ConeGeometry;
  spikeClassic: THREE.ConeGeometry;
  dispose: () => void;
}

export function createSharedEntityGeometries(): SharedEntityGeometries {
  const tileAaa = new RoundedBoxGeometry(TILE_SIZE - 0.1, 0.42, TILE_SIZE - 0.1, 2, 0.06);
  const tileClassic = new THREE.BoxGeometry(TILE_SIZE - 0.08, 0.44, TILE_SIZE - 0.08);
  const tileTruss = new THREE.BoxGeometry(TILE_SIZE - 0.55, 0.85, TILE_SIZE - 0.55);
  const contactDisc = new THREE.CircleGeometry(0.9, 20);
  const letterAaa = new RoundedBoxGeometry(0.76, 0.76, 0.76, 2, 0.08);
  const letterClassic = new THREE.BoxGeometry(0.76, 0.76, 0.76);
  const boltGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.25, 8);
  boltGeo.rotateX(Math.PI / 2);
  const spaceBoltGeo = new THREE.BoxGeometry(0.32, 0.32, 2.5);
  const hoopAaa = new THREE.TorusGeometry(13, 0.25, 8, 32);
  const hoopClassic = new THREE.TorusGeometry(13, 0.2, 4, 8);
  const tetraGeo = new THREE.TetrahedronGeometry(1.15);
  const spikeAaa = new THREE.ConeGeometry(0.55, 2.8, 8);
  spikeAaa.rotateX(Math.PI / 2);
  const spikeClassic = new THREE.ConeGeometry(0.55, 2.8, 4);
  spikeClassic.rotateX(Math.PI / 2);

  return {
    tileAaa,
    tileClassic,
    tileTruss,
    contactDisc,
    letterAaa,
    letterClassic,
    boltGeo,
    spaceBoltGeo,
    hoopAaa,
    hoopClassic,
    tetraGeo,
    spikeAaa,
    spikeClassic,
    dispose: () => {
      tileAaa.dispose();
      tileClassic.dispose();
      tileTruss.dispose();
      contactDisc.dispose();
      letterAaa.dispose();
      letterClassic.dispose();
      boltGeo.dispose();
      spaceBoltGeo.dispose();
      hoopAaa.dispose();
      hoopClassic.dispose();
      tetraGeo.dispose();
      spikeAaa.dispose();
      spikeClassic.dispose();
    },
  };
}

export class EntityFactory {
  private readonly mats: MaterialLibrary;
  private readonly geos: SharedEntityGeometries;
  private readonly dualNodes: DualNodeEntry[];
  private readonly getEra: () => GameEra;

  constructor(
    mats: MaterialLibrary,
    geos: SharedEntityGeometries,
    dualNodes: DualNodeEntry[],
    getEra: () => GameEra,
  ) {
    this.mats = mats;
    this.geos = geos;
    this.dualNodes = dualNodes;
    this.getEra = getEra;
  }

  public registerDualNode(aaaObj: THREE.Object3D, classicObj: THREE.Object3D): THREE.Group {
    const root = new THREE.Group();
    const era = this.getEra();
    aaaObj.visible = era === 'aaa';
    classicObj.visible = era === 'classic';
    root.add(aaaObj, classicObj);
    this.dualNodes.push({ aaa: aaaObj, classic: classicObj });
    return root;
  }

  public unregisterDualNodeTree(root: THREE.Object3D): void {
    const set = new Set<THREE.Object3D>();
    root.traverse((o) => set.add(o));
    for (let i = this.dualNodes.length - 1; i >= 0; i--) {
      const n = this.dualNodes[i];
      if (set.has(n.aaa) || set.has(n.classic)) {
        this.dualNodes.splice(i, 1);
      }
    }
  }

  public createContactShadow(radiusScale = 1): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geos.contactDisc, this.mats.aaa.contactShadow);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(radiusScale);
    mesh.renderOrder = 2;
    return mesh;
  }

  public createDualRobot(): THREE.Group {
    const aaa = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.88;
    aaa.add(bodyPivot);

    const pelvis = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.28, 0.46, 2, 0.06), this.mats.aaa.darkSteel);
    pelvis.castShadow = true;
    bodyPivot.add(pelvis);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.14;
    bodyPivot.add(torsoGroup);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.2, 10), this.mats.aaa.chrome);
    waist.position.y = 0.08;
    torsoGroup.add(waist);

    const torso = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.82, 0.62, 3, 0.1), this.mats.aaa.titanium);
    torso.position.y = 0.56;
    torso.castShadow = true;
    torsoGroup.add(torso);

    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 10, 24), this.mats.aaa.chrome);
    coreRing.position.set(0, 0.6, -0.32);
    torsoGroup.add(coreRing);

    const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), this.mats.aaa.cyanGlow);
    coreGlow.position.set(0, 0.6, -0.31);
    torsoGroup.add(coreGlow);

    const jetpack = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.54, 0.26, 2, 0.06), this.mats.aaa.darkSteel);
    jetpack.position.set(0, 0.58, 0.38);
    torsoGroup.add(jetpack);

    const headGroup = new THREE.Group();
    headGroup.position.y = 1.02;
    torsoGroup.add(headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.14, 10), this.mats.aaa.darkSteel);
    neck.position.y = 0.04;
    headGroup.add(neck);

    const head = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.5, 0.6, 3, 0.12), this.mats.aaa.chrome);
    head.position.y = 0.32;
    head.castShadow = true;
    headGroup.add(head);

    const visor = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.14, 0.12, 2, 0.03), this.mats.aaa.cyanGlow);
    visor.position.set(0, 0.34, -0.28);
    headGroup.add(visor);

    [-0.22, 0.22].forEach((ax) => {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.32, 6), this.mats.aaa.chrome);
      ant.position.set(ax, 0.7, 0.05);
      headGroup.add(ant);
    });

    const armL = new THREE.Group();
    armL.position.set(-0.62, 0.82, 0);
    armL.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), this.mats.aaa.chrome));
    const upperArmL = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.36, 0.22, 2, 0.05), this.mats.aaa.titanium);
    upperArmL.position.y = -0.2;
    armL.add(upperArmL);
    const elbowL = new THREE.Group();
    elbowL.position.y = -0.38;
    elbowL.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.mats.aaa.chrome));
    const foreArmL = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.36, 0.2, 2, 0.04), this.mats.aaa.darkSteel);
    foreArmL.position.y = -0.2;
    elbowL.add(foreArmL);
    armL.add(elbowL);
    torsoGroup.add(armL);

    const armR = new THREE.Group();
    armR.position.set(0.62, 0.82, 0);
    armR.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), this.mats.aaa.chrome));
    const upperArmR = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.36, 0.22, 2, 0.05), this.mats.aaa.titanium);
    upperArmR.position.y = -0.2;
    armR.add(upperArmR);
    const elbowR = new THREE.Group();
    elbowR.position.y = -0.38;
    elbowR.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.mats.aaa.chrome));
    const foreArmR = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.34, 0.24, 2, 0.04), this.mats.aaa.darkSteel);
    foreArmR.position.y = -0.18;
    elbowR.add(foreArmR);
    const rail1 = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.7, 8), this.mats.aaa.chrome);
    rail1.rotation.x = Math.PI / 2;
    rail1.position.set(-0.055, -0.28, -0.34);
    const rail2 = rail1.clone();
    rail2.position.x = 0.055;
    const railCore = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.58), this.mats.aaa.cyanGlow);
    railCore.position.set(0, -0.28, -0.31);
    elbowR.add(rail1, rail2, railCore);
    armR.add(elbowR);
    torsoGroup.add(armR);

    const makeLeg = (sx: number) => {
      const hip = new THREE.Group();
      hip.position.set(sx, -0.04, 0);
      hip.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), this.mats.aaa.chrome));
      const thigh = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.4, 0.28, 2, 0.05), this.mats.aaa.titanium);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hip.add(thigh);
      const knee = new THREE.Group();
      knee.position.y = -0.4;
      const kneeCap = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.16, 0.22, 2, 0.04), this.mats.aaa.chrome);
      kneeCap.position.set(0, 0, -0.06);
      knee.add(kneeCap);
      const shin = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.38, 0.24, 2, 0.04), this.mats.aaa.darkSteel);
      shin.position.y = -0.2;
      shin.castShadow = true;
      knee.add(shin);
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.34, 8), this.mats.aaa.chrome);
      piston.position.set(0, -0.18, 0.12);
      knee.add(piston);
      const ankle = new THREE.Group();
      ankle.position.y = -0.38;
      const boot = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.14, 0.48, 2, 0.04), this.mats.aaa.titanium);
      boot.position.set(0, -0.04, -0.08);
      boot.castShadow = true;
      ankle.add(boot);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.46), this.mats.aaa.darkSteel);
      sole.position.set(0, -0.11, -0.08);
      ankle.add(sole);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.58, 8), this.mats.aaa.cyanGlow);
      flame.rotation.x = Math.PI;
      flame.position.set(0, -0.38, -0.02);
      flame.visible = false;
      ankle.add(flame);
      knee.add(ankle);
      hip.add(knee);
      return { hip, knee, ankle, flame };
    };

    const legL = makeLeg(-0.24);
    const legR = makeLeg(0.24);
    bodyPivot.add(legL.hip, legR.hip);

    // 1984 Classic Flat-Poly Atari Bot
    const classic = new THREE.Group();
    const cBody = new THREE.Group();
    cBody.position.y = 0.78;
    classic.add(cBody);

    const cTorso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.9, 0.56), this.mats.classic.blue);
    cTorso.position.y = 0.46;
    cBody.add(cTorso);
    const cHead = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.52), this.mats.classic.white);
    cHead.position.y = 1.18;
    cBody.add(cHead);
    const cVisor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.1), this.mats.classic.red);
    cVisor.position.set(0, 1.2, -0.25);
    cBody.add(cVisor);

    const makeClassicLimb = (w: number, h: number, d: number, mat: THREE.Material, px: number, py: number) => {
      const g = new THREE.Group();
      g.position.set(px, py, 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.y = -h * 0.5;
      g.add(m);
      return g;
    };
    const cLegL = makeClassicLimb(0.24, 0.78, 0.28, this.mats.classic.red, -0.24, 0);
    const cLegR = makeClassicLimb(0.24, 0.78, 0.28, this.mats.classic.red, 0.24, 0);
    const cArmL = makeClassicLimb(0.2, 0.62, 0.22, this.mats.classic.white, -0.56, 0.82);
    const cArmR = makeClassicLimb(0.2, 0.62, 0.22, this.mats.classic.white, 0.56, 0.82);
    cBody.add(cLegL, cLegR, cArmL, cArmR);

    const root = this.registerDualNode(aaa, classic);
    const parts: RobotParts = {
      bodyPivot,
      torsoGroup,
      headGroup,
      armL,
      elbowL,
      armR,
      elbowR,
      legL: legL.hip,
      kneeL: legL.knee,
      ankleL: legL.ankle,
      flameL: legL.flame,
      legR: legR.hip,
      kneeR: legR.knee,
      ankleR: legR.ankle,
      flameR: legR.flame,
      cBody,
      cLegL,
      cLegR,
      cArmL,
      cArmR,
    };
    root.userData.parts = parts;
    return root;
  }

  public createDualBigBrotherEye(): THREE.Group {
    const aaa = new THREE.Group();
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.16, 12, 48), this.mats.aaa.chrome);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.14, 10, 48), this.mats.aaa.titanium);
    const ring3 = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.1, 10, 40), this.mats.aaa.darkSteel);
    aaa.add(ring1, ring2, ring3);

    const shutters: THREE.Mesh[] = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.rotation.z = ang;
      const blade = new THREE.Mesh(
        new RoundedBoxGeometry(0.58, 1.25, 0.22, 2, 0.04),
        this.mats.aaa.titanium,
      );
      blade.position.set(0, 1.35, 1.15);
      pivot.add(blade);
      aaa.add(pivot);
      shutters.push(blade);
    }

    const irisMat = createEyeIrisMaterial();
    const irisMesh = new THREE.Mesh(new THREE.CircleGeometry(1.52, 36), irisMat);
    irisMesh.position.z = 0.85;
    aaa.add(irisMesh);

    const cornea = new THREE.Mesh(new THREE.SphereGeometry(1.68, 28, 20), this.mats.aaa.cornea);
    cornea.renderOrder = 3;
    aaa.add(cornea);

    const coneGeo = new THREE.ConeGeometry(8.6, 30, 36, 1, true);
    coneGeo.translate(0, -15, 0);
    const coneMat = createEyeConeMaterial();
    const conePivot = new THREE.Group();
    conePivot.position.set(0, -0.1, 1.35);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.rotation.x = -Math.PI / 2 + 0.18;
    conePivot.add(cone);
    aaa.add(conePivot);

    const classic = new THREE.Group();
    const cBall = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), this.mats.classic.yellow);
    const cIris = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 8), this.mats.classic.green);
    cIris.rotation.x = Math.PI / 2;
    cIris.position.z = 1.62;
    const cPupil = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.35, 8), this.mats.classic.dark);
    cPupil.rotation.x = Math.PI / 2;
    cPupil.position.z = 1.66;
    classic.add(cBall, cIris, cPupil);

    const root = this.registerDualNode(aaa, classic);
    const rig: EyeRig = { ring1, ring2, ring3, shutters, irisMat, coneMat, conePivot, cIris };
    root.userData.eye = rig;
    return root;
  }

  public createDualShield(): THREE.Group {
    const aaa = new THREE.Mesh(new THREE.SphereGeometry(3.45, 28, 20), this.mats.aaa.hexShield);
    const classic = new THREE.Mesh(new THREE.ConeGeometry(3.8, 4.6, 4), this.mats.classic.shield);
    return this.registerDualNode(aaa, classic);
  }

  public createDualTile(gx: number, gz: number, type: TileKind): THREE.Group {
    const aaaMat =
      type === 'red'
        ? this.mats.aaa.tileRed
        : type === 'blue'
          ? this.mats.aaa.tileBlue
          : type === 'green'
            ? this.mats.aaa.tileGreen
            : this.mats.aaa.tileGold;
    const cMat =
      type === 'red'
        ? this.mats.classic.red
        : type === 'blue'
          ? this.mats.classic.blue
          : type === 'green'
            ? this.mats.classic.green
            : this.mats.classic.yellow;

    const aaa = new THREE.Group();
    const top = new THREE.Mesh(this.geos.tileAaa, aaaMat);
    top.receiveShadow = true;
    top.castShadow = true;
    aaa.add(top);

    const sub = new THREE.Mesh(this.geos.tileTruss, this.mats.aaa.darkSteel);
    sub.position.y = -0.62;
    aaa.add(sub);

    const classic = new THREE.Mesh(this.geos.tileClassic, cMat);
    const root = this.registerDualNode(aaa, classic);
    root.position.set(gx * TILE_SIZE, -0.21, gz * TILE_SIZE);
    root.userData.tileMeshes = { aaaTop: top, classicMesh: classic } satisfies TileMeshes;
    return root;
  }

  public createDualTransporter(): THREE.Group {
    const aaa = new THREE.Group();
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.42, 0.22, 24), this.mats.aaa.darkSteel);
    pad.position.y = 0.11;
    const padGlow = new THREE.Mesh(new THREE.RingGeometry(0.68, 1.08, 28), this.mats.aaa.cyanGlow);
    padGlow.rotation.x = -Math.PI / 2;
    padGlow.position.y = 0.23;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.92, 3.1, 24, 1, true),
      this.mats.aaa.transporterBeam,
    );
    beam.position.y = 1.72;
    beam.renderOrder = 4;
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.055, 8, 28), this.mats.aaa.chrome);
    ring1.rotation.x = Math.PI / 2;
    ring1.position.y = 0.78;
    const ring2 = ring1.clone();
    ring2.position.y = 1.85;
    aaa.add(pad, padGlow, beam, ring1, ring2);

    const classic = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.6, 10), this.mats.classic.cyan);
    classic.position.y = 1.3;
    return this.registerDualNode(aaa, classic);
  }

  public createDualEnemy(type: EnemyKind): THREE.Group {
    const aaa = new THREE.Group();
    const classic = new THREE.Group();

    if (type === 'bird') {
      const fuselage = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.75, 6), this.mats.aaa.titanium);
      fuselage.rotation.x = Math.PI / 2;
      const wGeo = new THREE.BoxGeometry(1.82, 0.09, 0.66);
      const wL = new THREE.Mesh(wGeo, this.mats.aaa.chrome);
      wL.position.set(-0.98, 0, 0.1);
      const wR = new THREE.Mesh(wGeo, this.mats.aaa.chrome);
      wR.position.set(0.98, 0, 0.1);
      const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.56), this.mats.aaa.amberGlow);
      tipL.position.set(-1.82, 0, 0.1);
      const tipR = tipL.clone();
      tipR.position.x = 1.82;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), this.mats.aaa.redGlow);
      eye.position.set(0, 0.1, -0.68);
      aaa.add(fuselage, wL, wR, tipL, tipR, eye);
      aaa.userData.wings = [wL, wR];

      const cwL = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.4, 3), this.mats.classic.orange);
      cwL.rotation.z = Math.PI / 2;
      cwL.position.x = -0.6;
      const cwR = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.4, 3), this.mats.classic.orange);
      cwR.rotation.z = -Math.PI / 2;
      cwR.position.x = 0.6;
      classic.add(cwL, cwR);
    } else if (type === 'roller') {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 4.0, 16), this.mats.aaa.titanium);
      drum.rotation.z = Math.PI / 2;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.4, 16), this.mats.aaa.amberGlow);
      core.rotation.z = Math.PI / 2;
      aaa.add(drum, core);
      for (let i = 0; i < 8; i++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 0.24), this.mats.aaa.chrome);
        const a = (i / 8) * Math.PI * 2;
        tooth.position.set(0, Math.sin(a) * 1.18, Math.cos(a) * 1.18);
        aaa.add(tooth);
      }
      const cDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 3.8, 10), this.mats.classic.yellow);
      cDrum.rotation.z = Math.PI / 2;
      classic.add(cDrum);
    } else if (type === 'interceptor') {
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), this.mats.aaa.chrome);
      body.scale.set(1.4, 0.45, 1.8);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 1.2), this.mats.aaa.redGlow);
      fin.position.y = 0.35;
      aaa.add(body, fin);
      const cBody = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.0, 4), this.mats.classic.magenta);
      cBody.rotation.x = Math.PI / 2;
      classic.add(cBody);
    } else {
      aaa.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0), this.mats.aaa.titanium));
      aaa.add(
        new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.1, 0),
          new THREE.MeshBasicMaterial({ color: 0xf4283c, wireframe: true }),
        ),
      );
      classic.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0), this.mats.classic.magenta));
    }

    return this.registerDualNode(aaa, classic);
  }

  public createDualSpaceBoss(): THREE.Group {
    const aaa = new THREE.Group();
    const brow = new THREE.Mesh(new RoundedBoxGeometry(7.2, 2.2, 3.2, 3, 0.25), this.mats.aaa.chrome);
    brow.position.set(0, 2.4, 0);
    const cheekL = new THREE.Mesh(new RoundedBoxGeometry(2.6, 4.0, 2.8, 3, 0.2), this.mats.aaa.titanium);
    cheekL.position.set(-2.3, -0.4, 0.2);
    const cheekR = cheekL.clone();
    cheekR.position.x = 2.3;
    const jaw = new THREE.Mesh(new RoundedBoxGeometry(4.4, 2.1, 2.6, 3, 0.2), this.mats.aaa.chrome);
    jaw.position.set(0, -3.1, 0.3);
    const eyeL = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.65, 0.6, 2, 0.08), this.mats.aaa.redGlow);
    eyeL.position.set(-1.6, 1.0, 1.5);
    const eyeR = eyeL.clone();
    eyeR.position.x = 1.6;
    const mouth = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.48, 0.5, 2, 0.06), this.mats.aaa.cyanGlow);
    mouth.position.set(0, -2.0, 1.6);
    aaa.add(brow, cheekL, cheekR, jaw, eyeL, eyeR, mouth);

    const classic = new THREE.Group();
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(4.2, 1), this.mats.classic.cyan);
    head.scale.set(0.9, 1.25, 0.85);
    const ceL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.6), this.mats.classic.red);
    ceL.position.set(-1.3, 1.0, 3.2);
    const ceR = ceL.clone();
    ceR.position.x = 1.3;
    const cM = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.6), this.mats.classic.yellow);
    cM.position.set(0, -1.4, 3.3);
    classic.add(head, ceL, ceR, cM);

    return this.registerDualNode(aaa, classic);
  }

  public createDualLetter(pattern: string[], colorHex: number, xOff: number): THREE.Group {
    const aaa = new THREE.Group();
    const classic = new THREE.Group();
    const mA = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.42,
      metalness: 0.92,
      roughness: 0.14,
    });
    const mC = new THREE.MeshLambertMaterial({ color: colorHex, flatShading: true });
    pattern.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '#') {
          const px = (c - row.length / 2) * 0.8;
          const py = (4 - r) * 0.8;
          const ma = new THREE.Mesh(this.geos.letterAaa, mA);
          ma.position.set(px, py, 0);
          aaa.add(ma);
          const mc = new THREE.Mesh(this.geos.letterClassic, mC);
          mc.position.set(px, py, 0);
          classic.add(mc);
        }
      }
    });
    const node = this.registerDualNode(aaa, classic);
    node.position.x = xOff;
    return node;
  }

  public createArenaPylon(x: number, z: number): THREE.Group {
    const aaa = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 11, 8), this.mats.aaa.titanium);
    const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8.6, 6), this.mats.aaa.cyanGlow);
    strip.position.y = 0.6;
    const collar1 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 16), this.mats.aaa.chrome);
    collar1.rotation.x = Math.PI / 2;
    collar1.position.y = 2.6;
    const collar2 = collar1.clone();
    collar2.position.y = 4.6;
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), this.mats.aaa.cyanGlow);
    cap.position.y = 5.9;
    aaa.add(mast, strip, collar1, collar2, cap);
    const classic = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 9, 4), this.mats.classic.blue);
    const root = this.registerDualNode(aaa, classic);
    root.position.set(x, -4.5, z);
    return root;
  }

  private doodleKnotAaa: THREE.BufferGeometry | null = null;
  private doodleKnotClassic: THREE.BufferGeometry | null = null;
  private doodleOcta: THREE.BufferGeometry | null = null;

  public createDoodleArtifact(idx: number): THREE.Group {
    let group: THREE.Group;
    if (idx === 0) {
      group = this.createDualRobot();
    } else if (idx === 1) {
      group = this.createDualBigBrotherEye();
      group.scale.setScalar(0.65);
      // Avoid extra full-scene transmission render pass inside Doodle City
      const toRemove: THREE.Object3D[] = [];
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material === this.mats.aaa.cornea) {
          toRemove.push(obj);
        }
      });
      for (const obj of toRemove) {
        obj.parent?.remove(obj);
      }
    } else if (idx === 2) {
      if (!this.doodleKnotAaa) this.doodleKnotAaa = new THREE.TorusKnotGeometry(1.3, 0.38, 64, 12);
      if (!this.doodleKnotClassic) this.doodleKnotClassic = new THREE.TorusKnotGeometry(1.3, 0.38, 24, 5);
      group = this.registerDualNode(
        new THREE.Mesh(this.doodleKnotAaa, this.mats.aaa.chrome),
        new THREE.Mesh(this.doodleKnotClassic, this.mats.classic.yellow),
      );
    } else if (idx === 3) {
      group = this.createDualSpaceBoss();
      group.scale.setScalar(0.45);
    } else if (idx === 4) {
      if (!this.doodleOcta) this.doodleOcta = new THREE.OctahedronGeometry(1.8, 0);
      group = this.registerDualNode(
        new THREE.Mesh(this.doodleOcta, this.mats.aaa.cyanGlow),
        new THREE.Mesh(this.doodleOcta, this.mats.classic.magenta),
      );
    } else {
      group = this.createDualEnemy('geodesic');
    }

    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    return group;
  }

  public dispose(): void {
    this.doodleKnotAaa?.dispose();
    this.doodleKnotClassic?.dispose();
    this.doodleOcta?.dispose();
    this.doodleKnotAaa = null;
    this.doodleKnotClassic = null;
    this.doodleOcta = null;
  }
}

export interface RobotPoseParams {
  walkPhase: number;
  walkBlend: number;
  jumping: boolean;
  vy: number;
  landSquash: number;
  recoil: number;
  turnLean: number;
  idleTime: number;
}

export function animateRobotPose(robot: THREE.Group, dt: number, params: RobotPoseParams): void {
  const p = robot.userData.parts as RobotParts | undefined;
  if (!p) return;

  const { walkPhase, walkBlend: b, jumping, vy, landSquash: squash, recoil, turnLean, idleTime } = params;
  const idleBreath = Math.sin(idleTime * 2.6) * 0.025 * (1 - b);
  const k12 = 1 - Math.exp(-12 * dt);
  const k16 = 1 - Math.exp(-16 * dt);
  const k18 = 1 - Math.exp(-18 * dt);

  if (jumping) {
    const rise = THREE.MathUtils.clamp(vy / 12, -1, 1);
    p.bodyPivot.position.y = 0.94;
    p.bodyPivot.rotation.set(0, 0, turnLean * 0.22);
    p.torsoGroup.rotation.set(-0.22 + rise * 0.08, 0, 0);
    p.headGroup.rotation.set(0.14, 0, 0);

    p.legL.rotation.x = THREE.MathUtils.lerp(p.legL.rotation.x, 0.65, k12);
    p.kneeL.rotation.x = THREE.MathUtils.lerp(p.kneeL.rotation.x, -1.05, k12);
    p.ankleL.rotation.x = THREE.MathUtils.lerp(p.ankleL.rotation.x, -0.25, k12);

    p.legR.rotation.x = THREE.MathUtils.lerp(p.legR.rotation.x, -0.35, k12);
    p.kneeR.rotation.x = THREE.MathUtils.lerp(p.kneeR.rotation.x, -0.45, k12);
    p.ankleR.rotation.x = THREE.MathUtils.lerp(p.ankleR.rotation.x, -0.35, k12);

    p.armL.rotation.x = THREE.MathUtils.lerp(p.armL.rotation.x, -0.55, k12);
    p.armL.rotation.z = THREE.MathUtils.lerp(p.armL.rotation.z, -0.35, k12);
    p.elbowL.rotation.x = 0.55;
    p.armR.rotation.x = THREE.MathUtils.lerp(p.armR.rotation.x, 0.45 + recoil * 0.35, k12);
    p.elbowR.rotation.x = 0.5 - recoil * 0.2;

    const pulse = 0.85 + Math.sin(idleTime * 45) * 0.3;
    p.flameL.visible = p.flameR.visible = true;
    p.flameL.scale.set(1, pulse, 1);
    p.flameR.scale.set(1, pulse, 1);

    p.cBody.position.y = 0.82;
    p.cLegL.rotation.x = 0.5;
    p.cLegR.rotation.x = -0.35;
    p.cArmL.rotation.x = -0.5;
    p.cArmR.rotation.x = 0.4;
    return;
  }

  const strideBob = Math.cos(walkPhase * 2) * 0.068 * b;
  const dropSquash = squash * 0.16;
  p.bodyPivot.position.y = 0.88 + strideBob + idleBreath - dropSquash;
  p.bodyPivot.rotation.set(0, Math.sin(walkPhase) * 0.1 * b, Math.sin(walkPhase) * 0.06 * b + turnLean * 0.18);

  p.torsoGroup.rotation.set(
    -0.16 * b - squash * 0.22 + idleBreath * 0.6,
    -Math.sin(walkPhase) * 0.15 * b,
    -Math.sin(walkPhase) * 0.04 * b,
  );
  p.headGroup.rotation.set(0.1 * b, Math.sin(walkPhase) * 0.05 * b, 0);

  const driveLeg = (hip: THREE.Group, knee: THREE.Group, ankle: THREE.Group, ph: number) => {
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    const hipRot = s * 0.68 * b + squash * 0.38;
    const kneeRot = -(Math.max(0, c) * 0.92 + Math.max(0, -s) * 0.32 + 0.08 * b + squash * 0.72);
    const ankleRot = -(hipRot + kneeRot) * 0.78 + s * 0.14 * b;
    hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, hipRot, k18);
    knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, kneeRot, k18);
    ankle.rotation.x = THREE.MathUtils.lerp(ankle.rotation.x, ankleRot, k18);
  };
  driveLeg(p.legL, p.kneeL, p.ankleL, walkPhase);
  driveLeg(p.legR, p.kneeR, p.ankleR, walkPhase + Math.PI);

  const armSwingL = -Math.sin(walkPhase) * 0.58 * b;
  p.armL.rotation.x = THREE.MathUtils.lerp(p.armL.rotation.x, armSwingL, k16);
  p.armL.rotation.z = THREE.MathUtils.lerp(p.armL.rotation.z, -0.06 - 0.06 * b, k12);
  p.elbowL.rotation.x = THREE.MathUtils.lerp(
    p.elbowL.rotation.x,
    0.22 + (0.28 + Math.max(0, -Math.sin(walkPhase)) * 0.45) * b,
    k16,
  );

  const armSwingR = Math.sin(walkPhase) * 0.24 * b + 0.28 + recoil * 0.42;
  p.armR.rotation.x = THREE.MathUtils.lerp(p.armR.rotation.x, armSwingR, k18);
  p.armR.rotation.z = THREE.MathUtils.lerp(p.armR.rotation.z, 0.06, k12);
  p.elbowR.rotation.x = THREE.MathUtils.lerp(p.elbowR.rotation.x, 0.48 - recoil * 0.24, k18);

  p.flameL.visible = p.flameR.visible = false;

  p.cBody.position.y = 0.78 + Math.abs(Math.cos(walkPhase)) * 0.055 * b - squash * 0.12;
  p.cBody.rotation.x = -0.1 * b;
  p.cLegL.rotation.x = Math.sin(walkPhase) * 0.62 * b;
  p.cLegR.rotation.x = -Math.sin(walkPhase) * 0.62 * b;
  p.cArmL.rotation.x = -Math.sin(walkPhase) * 0.5 * b;
  p.cArmR.rotation.x = Math.sin(walkPhase) * 0.35 * b + recoil * 0.35;
}
