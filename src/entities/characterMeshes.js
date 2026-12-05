import * as THREE from 'three';
import { markShared, markSharedMap } from '../utils/dispose.js';

/**
 * Stilize Düşük Poligonlu (Low-Poly) Karakter Geometri Kitaplığı
 *
 * Kübik / Minecraft benzeri kutu vücutlar yerine konik gövdeler, yuvarlatılmış kafatasları,
 * eklemli omuz-kalça uzuvları, çizmeler, şapka siperlikleri ve sınıf bazlı organik
 * siluetler oluşturur.
 */

// Yumuşak çok yüzeyli organik kafa geometrisi oluşturur (kutu değil, hafif çene ve alın hatlı)
function createSculptedHeadGeo(radius = 0.24, stretchY = 1.1, stretchZ = 1.0, deformSeed = 0) {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Alt çeneyi hafifçe daralt, yanakları hafif belirginleştir
    if (y < 0) {
      const jawTaper = 1.0 + y * 0.45;
      x *= Math.max(0.72, jawTaper);
      z *= Math.max(0.78, jawTaper);
    }
    if (deformSeed > 0) {
      const n = 1 + Math.sin(x * 11 + y * 7 + deformSeed) * 0.055;
      x *= n;
      z *= n;
    }
    pos.setXYZ(i, x * 0.94, y * stretchY, z * stretchZ);
  }
  geo.computeVertexNormals();
  return geo;
}

const SHARED_GEO = markSharedMap({
  humanHead: createSculptedHeadGeo(0.245, 1.12, 1.02, 0),
  zombieHead: createSculptedHeadGeo(0.26, 1.14, 1.04, 1.7),
  eyeBall: new THREE.IcosahedronGeometry(0.052, 1),
  pupil: new THREE.IcosahedronGeometry(0.028, 0),
  nose: new THREE.ConeGeometry(0.042, 0.1, 4),
  shoulderJoint: new THREE.IcosahedronGeometry(0.095, 0),
  hand: new THREE.DodecahedronGeometry(0.078, 0),
  // Gövdeler (küp yerine omuzdan bele daralan konik düşük poligon)
  torsoJacket: new THREE.CylinderGeometry(0.29, 0.22, 0.56, 8),
  torsoBelt: new THREE.CylinderGeometry(0.235, 0.245, 0.1, 8),
  collar: new THREE.TorusGeometry(0.17, 0.055, 5, 10),
  // Eklemli uzuvlar (orijin üst eklemde: y = 0'dan aşağı uzanır)
  upperArm: (() => {
    const g = new THREE.CylinderGeometry(0.088, 0.072, 0.46, 7);
    g.translate(0, -0.23, 0);
    return g;
  })(),
  legThigh: (() => {
    const g = new THREE.CylinderGeometry(0.112, 0.086, 0.44, 7);
    g.translate(0, -0.22, 0);
    return g;
  })(),
  bootShaft: (() => {
    const g = new THREE.CylinderGeometry(0.09, 0.105, 0.22, 7);
    g.translate(0, -0.53, 0);
    return g;
  })(),
  bootToe: new THREE.CylinderGeometry(0.085, 0.1, 0.18, 6),
  // Zombi uzuvları (biraz daha kemikli ve pençeli)
  zombieArm: (() => {
    const g = new THREE.CylinderGeometry(0.085, 0.062, 0.5, 6);
    g.translate(0, -0.25, 0);
    return g;
  })(),
  zombieLeg: (() => {
    const g = new THREE.CylinderGeometry(0.108, 0.078, 0.48, 7);
    g.translate(0, -0.24, 0);
    return g;
  })(),
  zombieFoot: (() => {
    const g = new THREE.CylinderGeometry(0.085, 0.105, 0.16, 6);
    g.translate(0, -0.54, 0);
    return g;
  })(),
  zombieBrow: new THREE.CylinderGeometry(0.22, 0.22, 0.06, 6),
  zombieJaw: new THREE.CylinderGeometry(0.15, 0.11, 0.14, 6),
  zombieMouth: new THREE.CylinderGeometry(0.08, 0.06, 0.11, 6),
  crawlerHump: new THREE.IcosahedronGeometry(0.3, 1),
  howlerSac: new THREE.IcosahedronGeometry(0.22, 1),
  dogTorso: new THREE.CylinderGeometry(0.21, 0.17, 0.84, 8),
  dogSpine: new THREE.ConeGeometry(0.065, 0.22, 5),
  dogLeg: new THREE.CylinderGeometry(0.065, 0.05, 0.44, 6),
  dogSkull: new THREE.IcosahedronGeometry(0.2, 1),
  dogSnout: new THREE.ConeGeometry(0.11, 0.28, 6),
  dogEar: new THREE.ConeGeometry(0.06, 0.2, 5),
  dogTail: new THREE.ConeGeometry(0.05, 0.34, 5),
  stunStar: new THREE.OctahedronGeometry(0.12, 0),
});

const MAT_EYE_DARK = markShared(new THREE.MeshBasicMaterial({ color: 0x111827 }));
const MAT_EYE_WHITE = markShared(new THREE.MeshBasicMaterial({ color: 0xffffff }));
const MAT_PUPIL = markShared(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
const MAT_MOUTH = markShared(new THREE.MeshBasicMaterial({ color: 0x1e293b }));
const MAT_STUN_STAR = markShared(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
const MAT_BOOT = markShared(new THREE.MeshStandardMaterial({ color: 0x26211d, roughness: 0.9, flatShading: true }));
const MAT_BELT = markShared(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, flatShading: true }));
const MAT_BUCKLE = markShared(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.45, flatShading: true }));
const MAT_METAL = markShared(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.38, metalness: 0.62, flatShading: true }));
const MAT_PACK = markShared(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.68, flatShading: true }));
const MAT_CYAN_GLOW = markShared(new THREE.MeshStandardMaterial({
  color: 0x38f2ff,
  emissive: 0x22d3ee,
  emissiveIntensity: 1.35,
  flatShading: true,
}));
const MAT_GREEN_GLOW = markShared(new THREE.MeshStandardMaterial({
  color: 0x4ade80,
  emissive: 0x22c55e,
  emissiveIntensity: 1.3,
  flatShading: true,
}));
const MAT_AMBER_GLOW = markShared(new THREE.MeshStandardMaterial({
  color: 0xfde047,
  emissive: 0xf59e0b,
  emissiveIntensity: 1.35,
  flatShading: true,
}));

const _SHARED_STD_MAT_CACHE = new Map();
const _SHARED_BASIC_MAT_CACHE = new Map();

function getSharedFlatMat(hex, roughness = 0.82, metalness = 0) {
  const key = `${hex}_${roughness}_${metalness}`;
  let m = _SHARED_STD_MAT_CACHE.get(key);
  if (!m) {
    m = markShared(new THREE.MeshStandardMaterial({ color: hex, roughness, metalness, flatShading: true }));
    _SHARED_STD_MAT_CACHE.set(key, m);
  }
  return m;
}

function getSharedBasicMat(hex) {
  let m = _SHARED_BASIC_MAT_CACHE.get(hex);
  if (!m) {
    m = markShared(new THREE.MeshBasicMaterial({ color: hex }));
    _SHARED_BASIC_MAT_CACHE.set(hex, m);
  }
  return m;
}

function matFlat(hex, roughness = 0.76, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color: hex, roughness, metalness, flatShading: true });
}

function blendColorHex(baseHex, tintHex, factor) {
  const c1 = new THREE.Color(baseHex);
  const c2 = new THREE.Color(tintHex);
  return c1.lerp(c2, factor).getHex();
}

// Sculpted expressive face + phenotype hair/facial-hair/details + role-specific headgear
function decorateRoleHead(headGroup, roleKey, hatColor, forwardSign = 1, phenotype = null, infectedCue = false) {
  const hatMat = matFlat(hatColor, 0.74);
  const hairHex = phenotype && phenotype.hairColor ? phenotype.hairColor : 0x2b1d12;
  const hairMat = matFlat(hairHex, 0.89);
  const hairDark = matFlat(0x2b1d12, 0.9);
  const hairGray = matFlat(0x6b7280, 0.88);
  const f = forwardSign;

  // Expressive sculpted eyes — subtle yellowish/bloodshot sclera tell on infected NPCs in 1st-person close-up!
  const scleraMat = infectedCue
    ? new THREE.MeshStandardMaterial({ color: 0xefe0a6, roughness: 0.55, flatShading: true })
    : MAT_EYE_WHITE;
  const eyeL = new THREE.Mesh(SHARED_GEO.eyeBall, scleraMat);
  eyeL.scale.setScalar(0.92);
  eyeL.position.set(-0.09, 0.04, f * 0.2);
  const pupL = new THREE.Mesh(SHARED_GEO.pupil, MAT_PUPIL);
  pupL.position.set(-0.09, 0.04, f * 0.236);

  const eyeR = eyeL.clone();
  eyeR.position.x = 0.09;
  const pupR = pupL.clone();
  pupR.position.x = 0.09;

  if (infectedCue) {
    // Subtle dark tired eye-bags / reddish rim visible closely in 1st-person inspection
    const bagMat = matFlat(0x7c3a3a, 0.88);
    const bagGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.075, 5);
    bagGeo.rotateZ(Math.PI / 2);
    const bagL = new THREE.Mesh(bagGeo, bagMat);
    bagL.position.set(-0.09, -0.008, f * 0.222);
    const bagR = bagL.clone();
    bagR.position.x = 0.09;
    headGroup.add(bagL, bagR);
  }

  const browTilt = phenotype ? phenotype.browTilt || 0 : 0;
  const browGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.092, 5);
  browGeo.rotateZ(Math.PI / 2);
  const browL = new THREE.Mesh(browGeo, hairMat);
  browL.position.set(-0.09, 0.105, f * 0.22);
  browL.rotation.z = browTilt;
  const browR = new THREE.Mesh(browGeo, hairMat);
  browR.position.set(0.09, 0.105, f * 0.22);
  browR.rotation.z = -browTilt;

  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.095, 5), matFlat(infectedCue ? 0x6b3f44 : 0x7c3f2c, 0.9));
  mouth.rotation.z = Math.PI / 2;
  mouth.position.set(0, -0.115, f * 0.21);

  headGroup.add(eyeL, pupL, eyeR, pupR, browL, browR, mouth);

  // Phenotype hair back/sides (positioned cleanly below hat line so zero clipping!)
  if (phenotype && roleKey !== 'trader') {
    const hs = phenotype.hairStyle || 'short_crop';
    if (hs === 'ponytail') {
      const capHair = new THREE.Mesh(new THREE.SphereGeometry(0.248, 9, 5, 0, Math.PI * 2, 0.18, Math.PI * 0.48), hairMat);
      capHair.position.set(0, 0.03, -f * 0.02);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 6), hairMat);
      tail.position.set(0, -0.04, -f * 0.28);
      tail.rotation.x = f * 0.42;
      headGroup.add(capHair, tail);
    } else if (hs === 'bob') {
      const sideGeo = new THREE.CylinderGeometry(0.065, 0.08, 0.28, 6);
      const hL = new THREE.Mesh(sideGeo, hairMat);
      hL.position.set(-0.21, -0.02, -f * 0.02);
      const hR = hL.clone();
      hR.position.x = 0.21;
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.24, 7, 1, false, Math.PI * 0.6, Math.PI * 0.8), hairMat);
      back.position.set(0, -0.02, -f * 0.06);
      back.rotation.y = f > 0 ? 0 : Math.PI;
      headGroup.add(hL, hR, back);
    } else if (hs === 'twin_braids') {
      const braidGeo = new THREE.CylinderGeometry(0.048, 0.035, 0.34, 6);
      const bL = new THREE.Mesh(braidGeo, hairMat);
      bL.position.set(-0.21, -0.08, -f * 0.03);
      const bR = bL.clone();
      bR.position.x = 0.21;
      headGroup.add(bL, bR);
    } else if (hs === 'curly_puff') {
      const puffGeo = new THREE.IcosahedronGeometry(0.11, 0);
      [
        [-0.2, 0.04, -f * 0.06],
        [0.2, 0.04, -f * 0.06],
        [0, 0.06, -f * 0.22],
        [-0.14, -0.04, -f * 0.18],
        [0.14, -0.04, -f * 0.18],
      ].forEach(([px, py, pz]) => {
        const p = new THREE.Mesh(puffGeo, hairMat);
        p.position.set(px, py, pz);
        headGroup.add(p);
      });
    } else if (hs === 'bun') {
      const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.115, 1), hairMat);
      bun.position.set(0, 0.08, -f * 0.27);
      headGroup.add(bun);
    } else if (hs === 'side_sweep' || hs === 'curly_top') {
      const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.244, 8, 4, 0, Math.PI * 2, 0.35, 0.95), hairMat);
      backHair.position.set(0, 0.01, -f * 0.025);
      headGroup.add(backHair);
    } else if (hs === 'short_crop') {
      const crop = new THREE.Mesh(new THREE.SphereGeometry(0.242, 8, 4, 0, Math.PI * 2, 0.45, 0.85), hairMat);
      crop.position.set(0, 0.0, -f * 0.02);
      headGroup.add(crop);
    }

    // Male facial hair variations
    const fh = phenotype.facialHair || 'none';
    if (fh === 'stubble') {
      const stubble = new THREE.Mesh(new THREE.SphereGeometry(0.205, 8, 4, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.36), hairMat);
      stubble.position.set(0, -0.05, f * 0.028);
      headGroup.add(stubble);
    } else if (fh === 'moustache') {
      const stache = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.18, 6), hairMat);
      stache.rotation.z = Math.PI / 2;
      stache.position.set(0, -0.078, f * 0.228);
      headGroup.add(stache);
    } else if (fh === 'goatee') {
      const goa = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.14, 6), hairMat);
      goa.rotation.x = Math.PI;
      goa.position.set(0, -0.18, f * 0.16);
      headGroup.add(goa);
    } else if (fh === 'full_beard') {
      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.22, 7), hairMat);
      beard.rotation.x = Math.PI;
      beard.scale.set(1.0, 1.0, 0.68);
      beard.position.set(0, -0.185, f * 0.115);
      const stache = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.17, 6), hairMat);
      stache.rotation.z = Math.PI / 2;
      stache.position.set(0, -0.08, f * 0.225);
      headGroup.add(beard, stache);
    }

    // Optional stylish thin eyeglasses
    if (phenotype.hasGlasses) {
      const frameMat = matFlat(0x1e293b, 0.45, 0.35);
      const rimGeo = new THREE.TorusGeometry(0.056, 0.011, 4, 8);
      const glL = new THREE.Mesh(rimGeo, frameMat);
      glL.position.set(-0.09, 0.04, f * 0.245);
      const glR = glL.clone();
      glR.position.x = 0.09;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.014, 0.014), frameMat);
      bridge.position.set(0, 0.048, f * 0.245);
      headGroup.add(glL, glR, bridge);
    }

    // Optional subtle cheek scar
    if (phenotype.hasScar) {
      const scar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.095, 0.014), matFlat(0x9f4a3f, 0.85));
      scar.position.set(0.125, -0.04, f * 0.215);
      scar.rotation.z = 0.35;
      headGroup.add(scar);
    }
  }

  if (roleKey === 'mechanic') {
    const cap = createStylizedCap(hatMat, f, 'cap');
    // Pushed-up brass welding goggles
    const gBand = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.028, 5, 12), MAT_BELT);
    gBand.rotation.x = Math.PI / 2;
    gBand.position.y = 0.16;
    const rimGeo = new THREE.TorusGeometry(0.064, 0.022, 5, 8);
    const lensGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.04, 7);
    lensGeo.rotateX(Math.PI / 2);
    const gL = new THREE.Mesh(rimGeo, MAT_BUCKLE);
    gL.position.set(-0.095, 0.165, f * 0.235);
    const gR = gL.clone();
    gR.position.x = 0.095;
    const lL = new THREE.Mesh(lensGeo, MAT_AMBER_GLOW);
    lL.position.set(-0.095, 0.165, f * 0.235);
    const lR = lL.clone();
    lR.position.x = 0.095;
    headGroup.add(cap, gBand, gL, gR, lL, lR);
  } else if (roleKey === 'medic') {
    if (!phenotype) {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.255, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.62), hairDark);
      hair.position.set(0, 0.05, -f * 0.02);
      headGroup.add(hair);
    } else if (phenotype.hairStyle !== 'bald') {
      const topHair = new THREE.Mesh(new THREE.SphereGeometry(0.252, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat);
      topHair.position.set(0, 0.06, -f * 0.015);
      headGroup.add(topHair);
    }
    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.244, 0.036, 5, 12), hatMat);
    headband.rotation.x = Math.PI / 2;
    headband.position.y = 0.135;
    const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), MAT_GREEN_GLOW);
    pip.position.set(0, 0.145, f * 0.252);
    headGroup.add(headband, pip);
  } else if (roleKey === 'twins' || roleKey === 'twins_ece') {
    const beanie = createStylizedCap(hatMat, f, 'beanie');
    headGroup.add(beanie);
  } else if (roleKey === 'twins_can') {
    const cap = createStylizedCap(hatMat, -f, 'cap');
    headGroup.add(cap);
  } else if (roleKey === 'scout') {
    const hat = createStylizedCap(hatMat, f, 'ranger');
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.248, 0.055, 8), MAT_BELT);
    band.position.y = 0.19;
    headGroup.add(hat, band);
  } else if (roleKey === 'engineer') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.265, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), hatMat);
    dome.position.y = 0.1;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.31, 0.04, 9), hatMat);
    brim.position.y = 0.11;
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.075, 6), MAT_CYAN_GLOW);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.22, f * 0.255);
    headGroup.add(dome, brim, lamp);
  } else if (roleKey === 'ranger') {
    const cap = createStylizedCap(hatMat, f, 'cap');
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), MAT_BUCKLE);
    badge.position.set(0, 0.18, f * 0.24);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.28, 7), hairGray);
    beard.rotation.x = Math.PI;
    beard.scale.set(1.05, 1.0, 0.72);
    beard.position.set(0, -0.2, f * 0.12);
    headGroup.add(cap, badge, beard);
  } else if (roleKey === 'trader') {
    const cap = createStylizedCap(hatMat, f, 'cap');
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.252, 0.03, 5, 12), MAT_BELT);
    strap.rotation.x = Math.PI / 2;
    strap.position.y = 0.165;
    const rimGeo = new THREE.TorusGeometry(0.072, 0.024, 5, 8);
    const lensGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.05, 7);
    lensGeo.rotateX(Math.PI / 2);
    const gL = new THREE.Mesh(rimGeo, MAT_BUCKLE);
    gL.position.set(-0.1, 0.17, f * 0.245);
    const gR = gL.clone();
    gR.position.x = 0.1;
    const lL = new THREE.Mesh(lensGeo, MAT_CYAN_GLOW);
    lL.position.set(-0.1, 0.17, f * 0.248);
    const lR = lL.clone();
    lR.position.x = 0.1;
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.22, 7), hairDark);
    beard.rotation.x = Math.PI;
    beard.scale.set(1.0, 1.0, 0.7);
    beard.position.set(0, -0.19, f * 0.11);
    const grin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 5), MAT_EYE_WHITE);
    grin.rotation.z = Math.PI / 2;
    grin.position.set(0, -0.115, f * 0.225);
    headGroup.add(cap, strap, gL, gR, lL, lR, beard, grin);
  } else if (roleKey === 'chef') {
    const whiteMat = matFlat(0xf8fafc, 0.72);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.242, 0.14, 9), whiteMat);
    band.position.y = 0.2;
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 1), whiteMat);
    puff.scale.set(1.06, 0.78, 1.06);
    puff.position.y = 0.36;
    headGroup.add(band, puff);
  } else if (roleKey === 'firefighter') {
    const helmMat = matFlat(0xdc2626, 0.55);
    const shieldMat = matFlat(0xfacc15, 0.5);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.275, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.58), helmMat);
    dome.position.y = 0.1;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.37, 0.05, 9), helmMat);
    brim.position.set(0, 0.11, -f * 0.04);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.36), shieldMat);
    crest.position.set(0, 0.28, 0);
    const frontShield = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.04, 6), shieldMat);
    frontShield.rotation.x = Math.PI / 2;
    frontShield.position.set(0, 0.22, f * 0.255);
    headGroup.add(dome, brim, crest, frontShield);
  } else if (roleKey === 'helper') {
    if (!phenotype || phenotype.hairStyle !== 'bald') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.255, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
      hair.position.y = 0.08;
      headGroup.add(hair);
    }
    const bandana = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.036, 5, 12), MAT_GREEN_GLOW);
    bandana.rotation.x = Math.PI / 2;
    bandana.position.y = 0.14;
    headGroup.add(bandana);
  } else {
    headGroup.add(createStylizedCap(hatMat, f, 'cap'));
  }
}

// Role torso gear (vests, medical cross, binoculars, trader apron) in sculpted low-poly style
function decorateRoleTorso(torsoGroup, roleKey, forwardSign = 1) {
  const f = forwardSign;

  const belt = new THREE.Mesh(SHARED_GEO.torsoBelt, MAT_BELT);
  belt.scale.set(1.08, 1.0, 0.76);
  belt.position.y = -0.23;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.04), MAT_BUCKLE);
  buckle.position.set(0, -0.23, f * 0.19);
  torsoGroup.add(belt, buckle);

  if (roleKey === 'mechanic') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.265, 0.075, 8), matFlat(0xfacc15, 0.55));
    band.scale.set(1.09, 1.0, 0.75);
    band.position.y = 0.04;
    torsoGroup.add(band);
  } else if (roleKey === 'medic') {
    const cH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.04), matFlat(0x10b981, 0.55));
    cH.position.set(0.1, 0.1, f * 0.2);
    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.04), matFlat(0x10b981, 0.55));
    cV.position.set(0.1, 0.1, f * 0.2);
    torsoGroup.add(cH, cV);
  } else if (roleKey === 'twins' || roleKey === 'twins_ece' || roleKey === 'twins_can') {
    const scarfMat = matFlat(roleKey === 'twins_can' ? 0x38bdf8 : 0xfacc15, 0.85);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.058, 5, 10), scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.26;
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.06, 0.22, 6), scarfMat);
    tail.position.set(0.11, 0.12, f * 0.19);
    torsoGroup.add(scarf, tail);
  } else if (roleKey === 'scout') {
    const binMat = matFlat(0x1e293b, 0.65);
    const bL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.14, 6), binMat);
    bL.rotation.x = Math.PI / 2;
    bL.position.set(-0.065, 0.08, f * 0.21);
    const bR = bL.clone();
    bR.position.x = 0.065;
    torsoGroup.add(bL, bR);
  } else if (roleKey === 'engineer') {
    const harness = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.255, 0.24, 8), MAT_BELT);
    harness.scale.set(1.08, 1.0, 0.76);
    harness.position.y = 0.07;
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 6), MAT_CYAN_GLOW);
    cell.rotation.z = Math.PI / 2;
    cell.position.set(0, 0.09, f * 0.21);
    torsoGroup.add(harness, cell);
  } else if (roleKey === 'ranger') {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), MAT_BUCKLE);
    star.position.set(0.12, 0.12, f * 0.2);
    torsoGroup.add(star);
  } else if (roleKey === 'trader') {
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.5, 8, 1, false, -Math.PI * 0.45, Math.PI * 0.9), matFlat(0x5c341d, 0.85));
    apron.scale.set(1.12, 1.0, 0.78);
    apron.rotation.y = f > 0 ? 0 : Math.PI;
    const pouchL = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 0), matFlat(0xca8a04, 0.75));
    pouchL.position.set(-0.14, -0.14, f * 0.21);
    const pouchR = pouchL.clone();
    pouchR.position.x = 0.14;
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), MAT_AMBER_GLOW);
    badge.position.set(0, 0.14, f * 0.22);
    torsoGroup.add(apron, pouchL, pouchR, badge);
  } else if (roleKey === 'chef') {
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.52, 8, 1, false, -Math.PI * 0.45, Math.PI * 0.9), matFlat(0xf8fafc, 0.78));
    apron.scale.set(1.12, 1.0, 0.78);
    apron.rotation.y = f > 0 ? 0 : Math.PI;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.048, 5, 10), matFlat(0xdc2626, 0.78));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.26;
    torsoGroup.add(apron, scarf);
  } else if (roleKey === 'firefighter') {
    // High-visibility yellow/lime reflective stripes on firefighter turnout coat
    const hiVis = matFlat(0xfacc15, 0.45);
    const bandTop = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.27, 0.075, 8), hiVis);
    bandTop.scale.set(1.1, 1.0, 0.76);
    bandTop.position.y = 0.08;
    const bandBot = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.24, 0.075, 8), hiVis);
    bandBot.scale.set(1.1, 1.0, 0.76);
    bandBot.position.y = -0.14;
    torsoGroup.add(bandTop, bandBot);
  } else if (roleKey === 'helper') {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.42), MAT_BELT);
    strap.rotation.z = 0.42;
    const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 6), MAT_GREEN_GLOW);
    flare.position.set(0.15, 0.08, f * 0.21);
    torsoGroup.add(strap, flare);
  }
}

// Sculpted cylindrical 2035 backpacks matching PlayerCharacter's iconic pack!
function buildRoleBackpack(roleKey, forwardSign = 1) {
  const b = -forwardSign; // Back direction is opposite to face direction
  const packGroup = new THREE.Group();
  packGroup.position.set(0, 0.04, b * 0.24);

  if (roleKey === 'trader') {
    // Hurdacı Kaya's unmistakable overloaded scavenger pack!
    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.54, 7), matFlat(0x4b3b2e, 0.86));
    bag.scale.set(1.22, 1.0, 0.86);
    bag.castShadow = true;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.54, 7), matFlat(0xd97706, 0.84));
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 0.33, 0);
    const miniTire = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.058, 6, 10), MAT_BOOT);
    miniTire.position.set(0, -0.02, b * 0.21);
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 6), MAT_CYAN_GLOW);
    cell.position.set(0.22, 0.08, b * 0.1);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.65, 5), MAT_METAL);
    ant.position.set(-0.2, 0.54, b * 0.06);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), MAT_AMBER_GLOW);
    tip.position.set(-0.2, 0.88, b * 0.06);
    packGroup.add(bag, roll, miniTire, cell, ant, tip);
  } else if (roleKey === 'engineer') {
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.44, 7), MAT_PACK);
    pack.scale.set(1.2, 1.0, 0.78);
    pack.castShadow = true;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 6), MAT_CYAN_GLOW);
    core.rotation.z = Math.PI / 2;
    core.position.set(0, 0.08, b * 0.14);
    packGroup.add(pack, core);
  } else if (roleKey === 'medic') {
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.42, 7), matFlat(0xe2e8f0, 0.75));
    pack.scale.set(1.18, 1.0, 0.76);
    pack.castShadow = true;
    const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), MAT_GREEN_GLOW);
    pip.position.set(0, 0.08, b * 0.16);
    packGroup.add(pack, pip);
  } else if (roleKey === 'scout') {
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.44, 7), matFlat(0x3f6212, 0.85));
    pack.scale.set(1.15, 1.0, 0.76);
    pack.castShadow = true;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.42, 7), matFlat(0x92400e, 0.88));
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 0.27, 0);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.5, 5), MAT_METAL);
    ant.position.set(0.16, 0.45, b * 0.04);
    packGroup.add(pack, roll, ant);
  } else if (roleKey === 'firefighter') {
    // Compact red SCBA / fire extinguisher air cylinder backpack!
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.48, 8), matFlat(0xdc2626, 0.45));
    tank.castShadow = true;
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 6), MAT_BUCKLE);
    valve.position.y = 0.27;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.07, 8), MAT_AMBER_GLOW);
    stripe.position.y = 0.04;
    packGroup.add(tank, valve, stripe);
  } else if (roleKey === 'chef') {
    // Field spice/ration pack with small cooking pot strapped on top
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.4, 7), matFlat(0x92400e, 0.85));
    pack.scale.set(1.16, 1.0, 0.76);
    pack.castShadow = true;
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.15, 8), MAT_METAL);
    pot.position.set(0, 0.27, 0);
    packGroup.add(pack, pot);
  } else {
    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.38, 7), MAT_PACK);
    pack.scale.set(1.15, 1.0, 0.74);
    pack.castShadow = true;
    const strip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.2, 6),
      roleKey === 'mechanic' ? MAT_AMBER_GLOW : MAT_CYAN_GLOW
    );
    strip.rotation.z = Math.PI / 2;
    strip.position.set(0, 0.07, b * 0.13);
    packGroup.add(pack, strip);
  }

  return packGroup;
}

// Şapka / Kasket / Bere / Kask oluşturucu (yüzün yönü `forwardSign`: -1 = -Z, +1 = +Z)
function createStylizedCap(capMat, forwardSign = -1, style = 'cap') {
  const capGroup = new THREE.Group();
  if (style === 'beanie') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.255, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.58), capMat);
    dome.position.y = 0.08;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.048, 5, 10), capMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.1;
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), capMat);
    pom.position.y = 0.34;
    capGroup.add(dome, rim, pom);
  } else if (style === 'ranger') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.2, 8), capMat);
    crown.position.y = 0.24;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.04, 10), capMat);
    brim.position.y = 0.15;
    capGroup.add(crown, brim);
  } else {
    // Spor keşif şapkası (kavisli siperlik)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.255, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
    dome.position.y = 0.1;
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.04, 8, 1, false, -Math.PI * 0.42, Math.PI * 0.84), capMat);
    visor.position.set(0, 0.11, forwardSign * 0.14);
    visor.rotation.y = forwardSign < 0 ? Math.PI : 0;
    visor.rotation.x = forwardSign * -0.14;
    capGroup.add(dome, visor);
  }
  return capGroup;
}

/**
 * Stilize düşük poligonlu Oyuncu Karakteri (yerel -Z ileri bakar)
 */
export function createPlayerMeshParts() {
  const group = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0xe84a43, roughness: 0.72, flatShading: true });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7c59f, roughness: 0.78, flatShading: true });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.88, flatShading: true });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.75, flatShading: true });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, flatShading: true });
  const packLightMat = new THREE.MeshStandardMaterial({
    color: 0x38f2ff,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.4,
    flatShading: true,
  });

  // Kalçadan eklemli bacaklar ve botlar
  const makeLeg = (x) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.62, 0);
    const thigh = new THREE.Mesh(SHARED_GEO.legThigh, pantsMat);
    thigh.castShadow = true;
    const boot = new THREE.Mesh(SHARED_GEO.bootShaft, MAT_BOOT);
    boot.castShadow = true;
    const toe = new THREE.Mesh(SHARED_GEO.bootToe, MAT_BOOT);
    toe.rotation.x = Math.PI / 2;
    toe.scale.set(0.9, 1.0, 0.65);
    toe.position.set(0, -0.57, -0.07);
    leg.add(thigh, boot, toe);
    return leg;
  };
  const legL = makeLeg(-0.14);
  const legR = makeLeg(0.14);
  group.add(legL, legR);

  // Konik ceket gövdesi + kemer + yaka + yuvarlatılmış keşif sırt çantası
  const torso = new THREE.Group();
  torso.position.y = 0.94;

  const chest = new THREE.Mesh(SHARED_GEO.torsoJacket, jacketMat);
  chest.scale.set(1.12, 1.0, 0.74);
  chest.castShadow = true;

  const belt = new THREE.Mesh(SHARED_GEO.torsoBelt, MAT_BELT);
  belt.scale.set(1.12, 1.0, 0.78);
  belt.position.y = -0.24;

  const collar = new THREE.Mesh(SHARED_GEO.collar, capMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.28;

  // Sırt çantası (silindirik gövde + üst uyku tulumu rulosu + parlayan enerji çekirdeği)
  const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.44, 7), packMat);
  pack.scale.set(1.25, 1.0, 0.78);
  pack.position.set(0, 0.04, 0.25);
  pack.castShadow = true;

  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.4, 7), capMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.28, 0.25);

  const packLight = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 6), packLightMat);
  packLight.rotation.z = Math.PI / 2;
  packLight.position.set(0, 0.08, 0.38);

  torso.add(chest, belt, collar, pack, bedroll, packLight);
  group.add(torso);

  // Omuz eklemli kollar ve eller
  const makeArm = (x) => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.18, 0);
    const shoulder = new THREE.Mesh(SHARED_GEO.shoulderJoint, jacketMat);
    const sleeve = new THREE.Mesh(SHARED_GEO.upperArm, jacketMat);
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(SHARED_GEO.hand, skinMat);
    hand.position.y = -0.49;
    arm.add(shoulder, sleeve, hand);
    return arm;
  };
  const armL = makeArm(-0.37);
  const armR = makeArm(0.37);
  group.add(armL, armR);

  // Organik düşük poligonlu kafa, burun, gözler ve keşif şapkası
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.48;

  const skull = new THREE.Mesh(SHARED_GEO.humanHead, skinMat);
  skull.castShadow = true;

  const nose = new THREE.Mesh(SHARED_GEO.nose, skinMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0.0, -0.25);

  const eyeL = new THREE.Mesh(SHARED_GEO.eyeBall, MAT_EYE_WHITE);
  eyeL.position.set(-0.095, 0.04, -0.21);
  const pupL = new THREE.Mesh(SHARED_GEO.pupil, MAT_PUPIL);
  pupL.position.set(-0.095, 0.04, -0.245);

  const eyeR = new THREE.Mesh(SHARED_GEO.eyeBall, MAT_EYE_WHITE);
  eyeR.position.set(0.095, 0.04, -0.21);
  const pupR = new THREE.Mesh(SHARED_GEO.pupil, MAT_PUPIL);
  pupR.position.set(0.095, 0.04, -0.245);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.248, 8, 4, 0, Math.PI * 2, 0.4, 1.2), hairMat);
  hairBack.position.set(0, 0.02, 0.02);

  const cap = createStylizedCap(capMat, -1, 'cap');
  headGroup.add(skull, nose, eyeL, pupL, eyeR, pupR, hairBack, cap);
  group.add(headGroup);

  return { group, legL, legR, armL, armR, torso, headGroup, jacketMat, packLightMat, pupL, pupR };
}

/**
 * Stilize düşük poligonlu Kurtulan & Tüccar NPC modeli (yerel +Z ileri bakar)
 * Oyuncu (createPlayerMeshParts) ve Zombi (createZombieMeshParts) ile birebir aynı
 * organik düşük poligonlu oran, çizme, göz, sırt çantası ve rol aksesuarı dilindedir.
 */
export function createSurvivorMeshParts(
  coatColor,
  hatColor,
  scale = 1,
  pose = 'peek',
  roleKey = null,
  infectedCue = false,
  phenotype = null
) {
  const group = new THREE.Group();
  const resolvedRole = roleKey || (pose === 'crouch' ? 'twins' : 'ranger');
  const build = phenotype && phenotype.build ? phenotype.build : { scaleY: 1, scaleXZ: 1, torsoW: 1 };
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.72, flatShading: true });
  const pantsHex =
    phenotype && phenotype.pantsHex
      ? phenotype.pantsHex
      : resolvedRole === 'trader'
        ? 0x292524
        : resolvedRole === 'firefighter'
          ? 0x1e293b
          : 0x334155;
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsHex,
    roughness: 0.85,
    flatShading: true,
  });
  const baseSkin =
    phenotype && phenotype.skinHex
      ? phenotype.skinHex
      : resolvedRole === 'trader' || resolvedRole === 'ranger'
        ? 0xebba92
        : 0xf7c59f;
  // Subtle sickly desaturation on infected NPCs while preserving their natural skin phenotype!
  const skinHex = infectedCue ? blendColorHex(baseSkin, 0x9aa87a, 0.28) : baseSkin;
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.78,
    flatShading: true,
  });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.75, flatShading: true });

  const makeLeg = (x) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.62, 0);
    const thigh = new THREE.Mesh(SHARED_GEO.legThigh, pantsMat);
    thigh.castShadow = true;
    const boot = new THREE.Mesh(SHARED_GEO.bootShaft, MAT_BOOT);
    boot.castShadow = true;
    const toe = new THREE.Mesh(SHARED_GEO.bootToe, MAT_BOOT);
    toe.rotation.x = Math.PI / 2;
    toe.scale.set(0.9, 1.0, 0.65);
    toe.position.set(0, -0.57, 0.07);
    leg.add(thigh, boot, toe);
    return leg;
  };
  const legL = makeLeg(-0.14);
  const legR = makeLeg(0.14);

  if (pose === 'tree_sit') {
    legL.rotation.x = -1.35;
    legL.position.set(-0.14, 0.56, 0.08);
    legR.rotation.x = -1.35;
    legR.position.set(0.14, 0.56, 0.08);
  } else if (pose === 'crouch') {
    legL.scale.y = 0.7;
    legL.position.y = 0.45;
    legR.scale.y = 0.7;
    legR.position.y = 0.45;
  }

  const torsoY = pose === 'crouch' ? 0.76 : 0.94;
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = torsoY;

  const torso = new THREE.Mesh(SHARED_GEO.torsoJacket, coatMat);
  torso.scale.set(1.08 * build.torsoW, 1.0, 0.74 * Math.min(1.08, build.torsoW));
  torso.castShadow = true;

  const collar = new THREE.Mesh(SHARED_GEO.collar, hatMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.27;

  torsoGroup.add(torso, collar);
  decorateRoleTorso(torsoGroup, resolvedRole, 1);
  torsoGroup.add(buildRoleBackpack(resolvedRole, 1));

  const armOffset = 0.36 * Math.max(0.95, build.torsoW);
  const armL = new THREE.Group();
  armL.position.set(-armOffset, torsoY + 0.22, 0);
  const sleeveL = new THREE.Mesh(SHARED_GEO.upperArm, coatMat);
  sleeveL.castShadow = true;
  armL.add(new THREE.Mesh(SHARED_GEO.shoulderJoint, coatMat), sleeveL);
  const handL = new THREE.Mesh(SHARED_GEO.hand, skinMat);
  handL.position.y = -0.49;
  armL.add(handL);

  // Mekanik Kerem & Hurdacı Kaya carry a stylized low-poly wrench in left hand!
  if (resolvedRole === 'mechanic' || resolvedRole === 'trader') {
    const wrench = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.4, 6), MAT_METAL);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.16;
    const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.022, 5, 6, Math.PI * 1.45), MAT_METAL);
    jaw.position.z = 0.36;
    jaw.rotation.x = Math.PI / 2;
    wrench.add(shaft, jaw);
    wrench.position.set(0, -0.49, 0.04);
    armL.add(wrench);
  }

  const armR = new THREE.Group();
  armR.position.set(armOffset, torsoY + 0.22, 0);
  const sleeveR = new THREE.Mesh(SHARED_GEO.upperArm, coatMat);
  sleeveR.castShadow = true;
  armR.add(new THREE.Mesh(SHARED_GEO.shoulderJoint, coatMat), sleeveR);
  const handR = new THREE.Mesh(SHARED_GEO.hand, skinMat);
  handR.position.y = -0.49;
  armR.add(handR);

  if (pose === 'trader_idle') {
    armL.rotation.x = -0.42;
    armL.rotation.z = -0.14;
    armR.rotation.x = -0.32;
    armR.rotation.z = 0.22;
  } else {
    armL.rotation.z = pose === 'tree_sit' ? -0.35 : -0.24;
    // Yardım çağıran el sallayan sağ kol (+2.55 rad omuzdan yukarı kalkar)
    armR.rotation.z = 2.55;
  }

  const headGroup = new THREE.Group();
  headGroup.position.y = torsoY + 0.54;
  const skull = new THREE.Mesh(SHARED_GEO.humanHead, skinMat);
  skull.scale.setScalar(0.98);
  skull.castShadow = true;

  const nose = new THREE.Mesh(SHARED_GEO.nose, skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0, 0.245);

  headGroup.add(skull, nose);
  decorateRoleHead(headGroup, resolvedRole, hatColor, 1, phenotype, infectedCue);

  if (infectedCue) {
    // Subtle 1st-person close-up tells: nervous sweat bead on temple + small gauze bandage & bruise near neck/jaw!
    const sweat = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), MAT_CYAN_GLOW);
    sweat.scale.set(0.7, 1.3, 0.7);
    sweat.position.set(0.18, 0.08, 0.16);
    const bandage = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.04), matFlat(0xe2e8f0, 0.85));
    bandage.position.set(-0.14, -0.22, 0.12);
    bandage.rotation.y = -0.5;
    bandage.rotation.z = 0.15;
    const bruise = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.032, 0.044), matFlat(0x6d3b5c, 0.9));
    bruise.position.set(-0.14, -0.22, 0.125);
    bruise.rotation.y = -0.5;
    headGroup.add(sweat, bandage, bruise);
  }

  // Keep head naturally round even on slim/broad builds
  headGroup.scale.set(1 / Math.sqrt(build.scaleXZ), 1 / Math.sqrt(build.scaleY), 1 / Math.sqrt(build.scaleXZ));

  group.add(legL, legR, torsoGroup, armL, armR, headGroup);
  group.scale.set(scale * build.scaleXZ, scale * build.scaleY, scale * build.scaleXZ);
  return { group, torsoGroup, headGroup, armL, armR, legL, legR };
}

/**
 * Kulübe Bilim İnsanı (Dr. Selin Demir) NPC modeli (yerel +Z ileri bakar)
 */
export function createScientistMeshParts() {
  const group = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.78, flatShading: true });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7c59f, roughness: 0.78, flatShading: true });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.88, flatShading: true });
  const glassesFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.4, flatShading: true });
  const glassesLensMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    flatShading: true,
  });

  const makeLeg = (x) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.6, 0);
    const thigh = new THREE.Mesh(SHARED_GEO.legThigh, pantsMat);
    thigh.castShadow = true;
    const boot = new THREE.Mesh(SHARED_GEO.bootShaft, MAT_BOOT);
    boot.castShadow = true;
    leg.add(thigh, boot);
    return leg;
  };
  const legL = makeLeg(-0.13);
  const legR = makeLeg(0.13);
  group.add(legL, legR);

  const torso = new THREE.Group();
  torso.position.y = 0.94;
  // White lab coat torso + inner teal sweater + lower lab coat skirt
  const chest = new THREE.Mesh(SHARED_GEO.torsoJacket, coatMat);
  chest.scale.set(1.06, 1.0, 0.74);
  chest.castShadow = true;
  const sweater = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.08), shirtMat);
  sweater.position.set(0, 0.04, 0.16);
  const coatSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.34, 8), coatMat);
  coatSkirt.scale.set(1.06, 1.0, 0.74);
  coatSkirt.position.y = -0.34;
  coatSkirt.castShadow = true;
  const belt = new THREE.Mesh(SHARED_GEO.torsoBelt, MAT_BELT);
  belt.scale.set(1.08, 0.9, 0.76);
  belt.position.y = -0.2;
  const collar = new THREE.Mesh(SHARED_GEO.collar, coatMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.27;
  // ID card badge on lapel
  const idCard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.03), glassesLensMat);
  idCard.position.set(0.14, 0.1, 0.2);

  torso.add(chest, sweater, coatSkirt, belt, collar, idCard);
  group.add(torso);

  const makeArm = (x) => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.18, 0);
    const shoulder = new THREE.Mesh(SHARED_GEO.shoulderJoint, coatMat);
    const sleeve = new THREE.Mesh(SHARED_GEO.upperArm, coatMat);
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(SHARED_GEO.hand, skinMat);
    hand.position.y = -0.49;
    arm.add(shoulder, sleeve, hand);
    return arm;
  };
  const armL = makeArm(-0.34);
  const armR = makeArm(0.34);
  armL.rotation.x = -0.65;
  armL.rotation.z = -0.14;
  armR.rotation.x = -0.35;
  armR.rotation.z = 0.18;

  // Clipboard / research tablet in left hand
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.34), glassesFrameMat);
  tablet.position.set(0.05, -0.51, 0.12);
  const tabletScreen = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.26), glassesLensMat);
  tabletScreen.position.set(0.05, -0.505, 0.12);
  armL.add(tablet, tabletScreen);
  group.add(armL, armR);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.48;
  const skull = new THREE.Mesh(SHARED_GEO.humanHead, skinMat);
  skull.scale.setScalar(0.95);
  skull.castShadow = true;
  const nose = new THREE.Mesh(SHARED_GEO.nose, skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0, 0.24);
  const eyeL = new THREE.Mesh(SHARED_GEO.eyeBall, MAT_EYE_DARK);
  eyeL.scale.setScalar(0.8);
  eyeL.position.set(-0.085, 0.04, 0.205);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.085;

  // Stylized scientific eyeglasses + swept hair bun
  const lensGeo = new THREE.BoxGeometry(0.11, 0.075, 0.03);
  const glassL = new THREE.Mesh(lensGeo, glassesLensMat);
  glassL.position.set(-0.088, 0.045, 0.242);
  const glassR = new THREE.Mesh(lensGeo, glassesLensMat);
  glassR.position.set(0.088, 0.045, 0.242);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.025), glassesFrameMat);
  bridge.position.set(0, 0.05, 0.245);

  const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.245, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCrown.position.set(0, 0.04, -0.02);
  const hairBun = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), hairMat);
  hairBun.position.set(0, 0.11, -0.25);

  headGroup.add(skull, nose, eyeL, eyeR, glassL, glassR, bridge, hairCrown, hairBun);
  group.add(headGroup);

  return { group, torso, armL, armR, headGroup };
}

/**
 * Hurdacı Kaya (Gezgin Parça Tüccarı) özel karakter oluşturucu
 */
export function createTraderMeshParts(coatColor = 0x9a3412, hatColor = 0xca8a04, scale = 1.04) {
  return createSurvivorMeshParts(coatColor, hatColor, scale, 'trader_idle', 'trader');
}

/**
 * Stilize düşük poligonlu köpek (Pamuk) — yuvarlatılmış gövde, gözler, tasma, konik burun ve sarkık kulaklar
 */
export function createStylizedDogMesh() {
  const dog = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0xf8f1e5, roughness: 0.85, flatShading: true });
  const earMat = new THREE.MeshStandardMaterial({ color: 0xc59467, roughness: 0.85, flatShading: true });
  const noseMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  const collarMat = matFlat(0xd64c3b, 0.72);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.66, 8), furMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.42;
  body.castShadow = true;

  const chest = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 1), furMat);
  chest.position.set(0, 0.43, 0.24);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.036, 5, 10), collarMat);
  collar.position.set(0, 0.51, 0.31);
  const tag = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), MAT_BUCKLE);
  tag.position.set(0, 0.39, 0.46);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0.38);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), furMat);
  skull.castShadow = true;
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 6), furMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.04, 0.18);
  const noseTip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), noseMat);
  noseTip.position.set(0, -0.03, 0.29);

  const eyeL = new THREE.Mesh(SHARED_GEO.pupil, MAT_EYE_DARK);
  eyeL.scale.setScalar(1.25);
  eyeL.position.set(-0.085, 0.04, 0.165);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.085;

  const earGeo = new THREE.ConeGeometry(0.075, 0.22, 5);
  const earL = new THREE.Mesh(earGeo, earMat);
  earL.position.set(-0.16, 0.02, 0.0);
  earL.rotation.z = 0.45;
  const earR = earL.clone();
  earR.position.x = 0.16;
  earR.rotation.z = -0.45;
  headGroup.add(skull, snout, noseTip, eyeL, eyeR, earL, earR);

  const pawGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.34, 6);
  [
    [-0.12, 0.17, 0.22],
    [0.12, 0.17, 0.22],
    [-0.12, 0.17, -0.22],
    [0.12, 0.17, -0.22],
  ].forEach(([px, py, pz]) => {
    const paw = new THREE.Mesh(pawGeo, furMat);
    paw.position.set(px, py, pz);
    dog.add(paw);
  });

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 5), earMat);
  tail.position.set(0, 0.58, -0.36);
  tail.rotation.x = -0.65;

  dog.add(body, chest, collar, tag, headGroup, tail);
  return { dog, head: headGroup, tail };
}

/**
 * Araç kabinindeki sürücü ve kasadaki yolcular için stilize düşük poligonlu figürler
 */
export function createVehicleDriverHead() {
  const driverHead = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6c59f, flatShading: true });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, flatShading: true });
  const skull = new THREE.Mesh(SHARED_GEO.humanHead, skinMat);
  skull.scale.setScalar(0.84);
  skull.position.y = 0.2;
  const cap = createStylizedCap(capMat, -1, 'cap');
  cap.scale.setScalar(0.85);
  cap.position.y = 0.2;
  driverHead.add(skull, cap);
  return driverHead;
}

export function createVehiclePassengerFigure(
  coatColor,
  hatColor,
  roleKey = 'mechanic',
  phenotype = null,
  infectedCue = false
) {
  const pGroup = new THREE.Group();
  const build = phenotype && phenotype.build ? phenotype.build : { scaleY: 1, scaleXZ: 1, torsoW: 1 };
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.74, flatShading: true });
  const baseSkin =
    phenotype && phenotype.skinHex
      ? phenotype.skinHex
      : roleKey === 'ranger' || roleKey === 'trader'
        ? 0xebba92
        : 0xf4c49c;
  const skinMat = new THREE.MeshStandardMaterial({
    color: infectedCue ? blendColorHex(baseSkin, 0x9aa87a, 0.25) : baseSkin,
    roughness: 0.78,
    flatShading: true,
  });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.75, flatShading: true });

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.23;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.44, 8), coatMat);
  torso.scale.set(1.1 * build.torsoW, 1.0, 0.78);
  torso.castShadow = true;
  const collar = new THREE.Mesh(SHARED_GEO.collar, hatMat);
  collar.rotation.x = Math.PI / 2;
  collar.scale.setScalar(0.86);
  collar.position.y = 0.21;
  torsoGroup.add(torso, collar);

  // Scaled role chest details facing -Z (vehicle forward)
  const chestDetail = new THREE.Group();
  chestDetail.scale.set(0.82, 0.8, 0.85);
  decorateRoleTorso(chestDetail, roleKey, -1);
  torsoGroup.add(chestDetail);

  // Seated arms resting naturally forward
  const armL = new THREE.Group();
  armL.position.set(-0.27 * Math.max(0.95, build.torsoW), 0.36, -0.02);
  armL.rotation.x = 0.65;
  const sL = new THREE.Mesh(SHARED_GEO.upperArm, coatMat);
  sL.scale.setScalar(0.76);
  armL.add(new THREE.Mesh(SHARED_GEO.shoulderJoint, coatMat), sL);
  const armR = armL.clone();
  armR.position.x = 0.27 * Math.max(0.95, build.torsoW);

  // Sculpted head group (animated to turn toward driver & nod when speaking!)
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.64;
  headGroup.scale.setScalar(0.82);
  const skull = new THREE.Mesh(SHARED_GEO.humanHead, skinMat);
  skull.castShadow = true;
  const nose = new THREE.Mesh(SHARED_GEO.nose, skinMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -0.245);
  headGroup.add(skull, nose);
  decorateRoleHead(headGroup, roleKey, hatColor, -1, phenotype, infectedCue);

  pGroup.add(torsoGroup, armL, armR, headGroup);
  pGroup.userData.headGroup = headGroup;
  return pGroup;
}

const ZOMBIE_SKIN_PALETTE = [0x4c9a45, 0x6b8e4e, 0x7b8876, 0x5d7a64, 0x869e5c, 0x6f687a];
const ZOMBIE_SHIRT_PALETTE = [0x3b6e8c, 0x7f4f3c, 0x4f6342, 0x6d5d7a, 0x9c6b30, 0x475569, 0x9b3b3b, 0x5c6b73];
const ZOMBIE_PANTS_PALETTE = [0x2f3a45, 0x3f372f, 0x2a332b, 0x3b3544, 0x474139];
const ZOMBIE_HAIR_COLORS = [0x1c1917, 0x423023, 0x6b5c4d, 0x78716c];
const ZOMBIE_BUILDS = [
  { sx: 0.9, sy: 1.07, torsoW: 0.92 },
  { sx: 1.0, sy: 1.0, torsoW: 1.0 },
  { sx: 1.12, sy: 0.95, torsoW: 1.15 },
  { sx: 0.95, sy: 0.92, torsoW: 1.02 },
];

/**
 * Stilize Düşük Poligonlu Zombi Modelleri (Crawler, Howler, Behemoth, Pyro, ZombieDog ve Vadi Varyantları)
 * Her zombi örneklenirken ten çürüme tonu, kıyafet paleti, vücut oranı ve saç/aksesuar fenotipi çeşitlenir!
 */
export function createZombieMeshParts(variant, standPivotY = 0.9) {
  if (variant.accessory === 'zombie_dog') {
    return createZombieDogMeshParts(variant, 0.46);
  }

  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = standPivotY;
  group.add(pivot);

  const isSpecial =
    variant.accessory === 'howler_throat' ||
    variant.accessory === 'behemoth_armor' ||
    variant.accessory === 'pyro_flame' ||
    variant.accessory === 'leaper' ||
    variant.accessory === 'riot';

  const zBuild = isSpecial
    ? { sx: 1.0, sy: 1.0, torsoW: 1.0 }
    : ZOMBIE_BUILDS[Math.floor(Math.random() * ZOMBIE_BUILDS.length)];

  // Keep tactical class palette recognizable while giving every zombie a distinct phenotype!
  const skinHex = isSpecial
    ? blendColorHex(variant.skin, ZOMBIE_SKIN_PALETTE[Math.floor(Math.random() * ZOMBIE_SKIN_PALETTE.length)], 0.18)
    : blendColorHex(variant.skin, ZOMBIE_SKIN_PALETTE[Math.floor(Math.random() * ZOMBIE_SKIN_PALETTE.length)], 0.55);
  const shirtHex = isSpecial
    ? blendColorHex(variant.shirt, ZOMBIE_SHIRT_PALETTE[Math.floor(Math.random() * ZOMBIE_SHIRT_PALETTE.length)], 0.16)
    : ZOMBIE_SHIRT_PALETTE[Math.floor(Math.random() * ZOMBIE_SHIRT_PALETTE.length)];
  const pantsHex = ZOMBIE_PANTS_PALETTE[Math.floor(Math.random() * ZOMBIE_PANTS_PALETTE.length)];

  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.76, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.82, flatShading: true });
  const pantsMat = getSharedFlatMat(pantsHex, 0.86, 0);
  const eyeMat = getSharedBasicMat(variant.eye);

  const makeZombieLeg = (x) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.62 - standPivotY, 0);
    const thigh = new THREE.Mesh(SHARED_GEO.zombieLeg, pantsMat);
    const foot = new THREE.Mesh(SHARED_GEO.zombieFoot, MAT_BOOT);
    leg.add(thigh, foot);
    return leg;
  };
  const legL = makeZombieLeg(-0.14);
  const legR = makeZombieLeg(0.14);

  const torso = new THREE.Mesh(SHARED_GEO.torsoJacket, shirtMat);
  torso.scale.set(1.08, 1.04, 0.74);
  torso.position.y = 0.94 - standPivotY;
  torso.castShadow = true;

  const makeZombieArm = (x) => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.2 - standPivotY, -0.02);
    arm.rotation.x = Math.PI * 0.44;
    const shoulder = new THREE.Mesh(SHARED_GEO.shoulderJoint, shirtMat);
    const limb = new THREE.Mesh(SHARED_GEO.zombieArm, skinMat);
    const claw = new THREE.Mesh(SHARED_GEO.hand, skinMat);
    claw.position.y = -0.52;
    claw.scale.set(0.95, 1.25, 0.95);
    arm.add(shoulder, limb, claw);
    return arm;
  };
  const armL = makeZombieArm(-0.36);
  const armR = makeZombieArm(0.36);

  const head = new THREE.Group();
  head.position.set(0, 1.54 - standPivotY, -0.04);
  const skull = new THREE.Mesh(SHARED_GEO.zombieHead, skinMat);
  skull.castShadow = true;

  // Belirgin kaş çıkıntısı ve açık çene
  const brow = new THREE.Mesh(SHARED_GEO.zombieBrow, skinMat);
  brow.scale.set(1.0, 1.0, 0.6);
  brow.position.set(0, 0.11, -0.17);

  const jaw = new THREE.Mesh(SHARED_GEO.zombieJaw, skinMat);
  jaw.position.set(0, -0.2, -0.06);

  const eyeL = new THREE.Mesh(SHARED_GEO.eyeBall, eyeMat);
  eyeL.position.set(-0.1, 0.05, -0.22);
  const eyeR = new THREE.Mesh(SHARED_GEO.eyeBall, eyeMat);
  eyeR.position.set(0.11, 0.04, -0.22);
  eyeR.scale.setScalar(1.15);

  const pupL = new THREE.Mesh(SHARED_GEO.pupil, MAT_PUPIL);
  pupL.position.set(-0.1, 0.05, -0.258);
  const pupR = new THREE.Mesh(SHARED_GEO.pupil, MAT_PUPIL);
  pupR.position.set(0.11, 0.04, -0.262);

  const mouth = new THREE.Mesh(SHARED_GEO.zombieMouth, MAT_MOUTH);
  mouth.rotation.x = Math.PI / 2;
  mouth.position.set(0, -0.14, -0.21);

  head.add(skull, brow, jaw, eyeL, eyeR, pupL, pupR, mouth);

  const stunStars = new THREE.Group();
  stunStars.position.set(0, 0.56, 0);
  for (let s = 0; s < 3; s++) {
    const a = (s / 3) * Math.PI * 2;
    const star = new THREE.Mesh(SHARED_GEO.stunStar, MAT_STUN_STAR);
    star.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
    stunStars.add(star);
  }
  stunStars.visible = false;
  head.add(stunStars);

  let throatMat = null;

  if (variant.accessory === 'hunch') {
    // Crawler: Belirgin kambur sırt tümseği & pençeli uzun kollar
    const hump = new THREE.Mesh(
      SHARED_GEO.crawlerHump,
      getSharedFlatMat(0x3f6212, 0.85, 0)
    );
    hump.position.set(0, 1.15 - standPivotY, 0.16);
    hump.scale.set(1.08, 0.88, 1.12);
    pivot.add(hump);
  } else if (variant.accessory === 'howler_throat') {
    // Howler: Uzun zayıf gövde, parlayan organik ses kesesi ve geniş çığlık ağzı
    throatMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.1,
      flatShading: true,
    });
    const sac = new THREE.Mesh(SHARED_GEO.howlerSac, throatMat);
    sac.position.set(0, 1.24 - standPivotY, -0.16);
    sac.scale.set(1.08, 0.86, 0.96);
    pivot.add(sac);

    torso.scale.set(0.84, 1.18, 0.68);
    head.position.y = 1.7 - standPivotY;
    mouth.scale.set(1.45, 1.0, 1.75);
  } else if (variant.accessory === 'behemoth_armor') {
    // Behemoth: Geniş kaslı mutant gövde, kubbe omuzluk zırhları ve boynuzlu kafatası
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.6, flatShading: true });
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, flatShading: true });

    torso.scale.set(1.45, 1.15, 1.1);
    armL.position.x = -0.49;
    armL.scale.set(1.32, 1.12, 1.32);
    armR.position.x = 0.49;
    armR.scale.set(1.32, 1.12, 1.32);

    const pauldronGeo = new THREE.SphereGeometry(0.24, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const padL = new THREE.Mesh(pauldronGeo, armorMat);
    padL.position.set(-0.49, 1.26 - standPivotY, 0);
    padL.rotation.z = 0.35;
    const padR = new THREE.Mesh(pauldronGeo, armorMat);
    padR.position.set(0.49, 1.26 - standPivotY, 0);
    padR.rotation.z = -0.35;

    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.29, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), armorMat);
    crest.position.y = 0.14;
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.36, 5), spikeMat);
    hornL.position.set(-0.22, 0.36, -0.05);
    hornL.rotation.z = 0.32;
    const hornR = hornL.clone();
    hornR.position.x = 0.22;
    hornR.rotation.z = -0.32;

    pivot.add(padL, padR);
    head.add(crest, hornL, hornR);
  } else if (variant.accessory === 'pyro_flame') {
    // Alev Püskürten Pyro Zombi: yanık zırhlı gövde, parlayan magma yakıt tüpleri ve alevli çene!
    const charMat = matFlat(0x27201e, 0.85);
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff7b1a,
      emissive: 0xff4500,
      emissiveIntensity: 1.55,
      flatShading: true,
    });
    throatMat = emberMat;

    torso.scale.set(1.22, 1.08, 0.88);
    // Twin shoulder fuel canisters glowing orange
    const canGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.42, 7);
    const canL = new THREE.Mesh(canGeo, charMat);
    canL.position.set(-0.22, 1.04 - standPivotY, 0.24);
    const canR = canL.clone();
    canR.position.x = 0.22;
    const capL = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), emberMat);
    capL.position.set(-0.22, 1.3 - standPivotY, 0.24);
    const capR = capL.clone();
    capR.position.x = 0.22;
    const chestCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), emberMat);
    chestCore.position.set(0, 1.02 - standPivotY, -0.18);
    const flameCrown = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 6), emberMat);
    flameCrown.position.set(0, 0.34, 0);
    const jawGlow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), emberMat);
    jawGlow.position.set(0, -0.14, -0.22);

    pivot.add(canL, canR, capL, capR, chestCore);
    head.add(flameCrown, jawGlow);
  } else if (variant.accessory === 'hardhat') {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xf97316, flatShading: true });
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
    hat.position.y = 0.12;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.33, 0.04, 8), hatMat);
    brim.position.y = 0.12;
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.07, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.24, -0.26);
    head.add(hat, brim, lamp);
  } else if (variant.accessory === 'glasses_tie') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, flatShading: true });
    const ringGeo = new THREE.TorusGeometry(0.075, 0.018, 4, 8);
    const gL = new THREE.Mesh(ringGeo, frameMat);
    gL.position.set(-0.1, 0.05, -0.26);
    const gR = gL.clone();
    gR.position.x = 0.11;
    head.add(gL, gR);
    const tie = new THREE.Mesh(
      new THREE.ConeGeometry(0.075, 0.42, 4),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, flatShading: true })
    );
    tie.rotation.z = Math.PI;
    tie.position.set(0, 0.94 - standPivotY, -0.22);
    pivot.add(tie);
  } else if (variant.accessory === 'helmet') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.65),
      new THREE.MeshStandardMaterial({ color: 0xfb7185, flatShading: true })
    );
    helm.position.y = 0.1;
    head.add(helm);
  } else if (variant.accessory === 'leaper') {
    // Sıçrayan: yırtık kapüşon, uzun pençeli kollar, sırtta kemik çıkıntıları
    const hoodMat = matFlat(0x1f2328, 0.9);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.62), hoodMat);
    hood.position.set(0, 0.06, 0.04);
    hood.scale.set(1.0, 1.08, 1.12);
    head.add(hood);
    const boneMat = matFlat(0xd9d2bf, 0.8);
    for (let k = 0; k < 3; k++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 4), boneMat);
      spike.position.set(0, 0.2 - k * 0.17, 0.2);
      spike.rotation.x = Math.PI * 0.62;
      torso.add(spike);
    }
    [armL, armR].forEach((arm) => {
      arm.children.forEach((c) => {
        c.scale.y *= 1.32;
        c.position.y *= 1.32;
      });
    });
  } else if (variant.accessory === 'riot') {
    // Zırhlı: çevik kuvvet kaskı + vizör, yelek ve önde taşınan kalkan (önden darbeye dayanıklı)
    const navy = matFlat(0x1b2433, 0.6);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.31, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.62), navy);
    helm.position.y = 0.08;
    head.add(helm);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.2, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x3a5a7a, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.7, flatShading: true })
    );
    visor.position.set(0, 0.02, -0.29);
    visor.rotation.x = -0.15;
    head.add(visor);
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.36), navy);
    vest.position.y = 0.02;
    torso.add(vest);
    const shield = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 1.08, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x8aa0b4, roughness: 0.3, metalness: 0.5, transparent: true, opacity: 0.82, flatShading: true })
    );
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 0.08), navy);
    rim.position.y = 0.52;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.07), matFlat(0xf5c542, 0.6));
    stripe.position.y = -0.3;
    shield.add(plate, rim, stripe);
    shield.position.set(-0.08, 0.02, -0.46);
    shield.rotation.y = 0.12;
    pivot.add(shield);
  } else if (variant.accessory === 'cap') {
    const capColors = [0x334155, 0x7f1d1d, 0x1e3a5f, 0x3f6212];
    const cap = createStylizedCap(
      new THREE.MeshStandardMaterial({ color: capColors[Math.floor(Math.random() * capColors.length)], flatShading: true }),
      -1,
      Math.random() < 0.4 ? 'beanie' : 'cap'
    );
    head.add(cap);
  } else {
    // Diverse zombie hair/head phenotypes: messy hair, tufts, bald, ragged beard, tattered bandana!
    const zHairCol = ZOMBIE_HAIR_COLORS[Math.floor(Math.random() * ZOMBIE_HAIR_COLORS.length)];
    const zHairMat = new THREE.MeshStandardMaterial({ color: zHairCol, roughness: 0.9, flatShading: true });
    const styleRoll = Math.random();
    if (styleRoll < 0.34) {
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.265, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.52),
        zHairMat
      );
      hair.position.y = 0.12;
      head.add(hair);
    } else if (styleRoll < 0.62) {
      // Spiky disheveled tufts
      for (let t = 0; t < 3; t++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 5), zHairMat);
        tuft.position.set((t - 1) * 0.11, 0.28, (t % 2) * 0.05);
        tuft.rotation.z = (t - 1) * -0.25;
        head.add(tuft);
      }
    } else if (styleRoll < 0.82) {
      // Tattered survivor bandana
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.248, 0.035, 5, 10),
        matFlat([0x991b1b, 0x854d0e, 0x1e3a5f][Math.floor(Math.random() * 3)], 0.85)
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.14;
      head.add(band);
    }
    // else bald zombie!
    if (Math.random() < 0.3) {
      const zBeard = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 6), zHairMat);
      zBeard.rotation.x = Math.PI;
      zBeard.position.set(0, -0.22, -0.1);
      head.add(zBeard);
    }
  }

  // Yırtık ayrıntılar (yalnızca sıradan zombiler): kan lekesi, açıkta kaburgalar, yırtık kol, paçavralar.
  // Oyunda bu parçalar gövdeyle tek çizim çağrısına birleştirilir (zombieMerge.js).
  let heightJitter = 1;
  if (!isSpecial) {
    const torsoY = 0.94 - standPivotY;
    if (Math.random() < 0.55) {
      const stain = new THREE.Mesh(new THREE.BoxGeometry(0.16 + Math.random() * 0.1, 0.12 + Math.random() * 0.1, 0.03), getSharedFlatMat(0x5c1616, 0.9, 0));
      stain.position.set((Math.random() - 0.5) * 0.2, torsoY + (Math.random() - 0.3) * 0.2, -0.215);
      stain.rotation.z = (Math.random() - 0.5) * 0.8;
      pivot.add(stain);
    }
    if (Math.random() < 0.16) {
      const boneMat = getSharedFlatMat(0xd8cfb8, 0.8, 0);
      for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.2 - r * 0.02, 0.026, 0.03), boneMat);
        rib.position.set(0.06, torsoY + 0.1 - r * 0.07, -0.222);
        pivot.add(rib);
      }
    }
    if (Math.random() < 0.3) {
      // Yırtık kol: omuz kumaşı yok, çıplak omuz
      const arm = Math.random() < 0.5 ? armL : armR;
      arm.children[0].material = skinMat;
    }
    if (Math.random() < 0.45) {
      const ragMat = getSharedFlatMat(blendColorHex(shirtHex, 0x1a1a1a, 0.35), 0.9, 0);
      const n = 2 + Math.floor(Math.random() * 3);
      for (let r = 0; r < n; r++) {
        const a = Math.random() * Math.PI * 2;
        const rag = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16 + Math.random() * 0.08, 3), ragMat);
        rag.rotation.x = Math.PI;
        rag.position.set(Math.cos(a) * 0.2, torsoY - 0.33, Math.sin(a) * 0.14);
        pivot.add(rag);
      }
    }
    heightJitter = 0.93 + Math.random() * 0.14;
  }

  // Apply subtle zombie body build variation without breaking special class proportions
  if (!isSpecial) {
    torso.scale.x *= zBuild.torsoW;
    armL.position.x = -0.36 * Math.max(0.95, zBuild.torsoW);
    armR.position.x = 0.36 * Math.max(0.95, zBuild.torsoW);
  }

  pivot.add(legL, legR, torso, armL, armR, head);
  group.scale.set(variant.scale * zBuild.sx, variant.scale * zBuild.sy * heightJitter, variant.scale * zBuild.sx);

  return {
    group,
    pivot,
    legL,
    legR,
    armL,
    armR,
    head,
    jaw,
    mouth,
    stunStars,
    skinMat,
    shirtMat,
    throatMat,
    buildScale: { x: zBuild.sx, y: zBuild.sy * heightJitter, z: zBuild.sx },
  };
}

/**
 * Enfekte Köpek Zombi (Mutant Hound — yerel -Z ileri bakar)
 * Farklı kürk/çürüme tonları ve hafif boyut varyasyonlarıyla çeşitlenir.
 */
export function createZombieDogMeshParts(variant, standPivotY = 0.46) {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = standPivotY;
  group.add(pivot);

  const dogSkinPool = [0x4d7c3f, 0x4b5548, 0x5c4738, 0x627355, 0x3b3c46];
  const dogDarkPool = [0x2f3e28, 0x262925, 0x3b281d, 0x1f2937];
  const skinMat = new THREE.MeshStandardMaterial({
    color: dogSkinPool[Math.floor(Math.random() * dogSkinPool.length)],
    roughness: 0.78,
    flatShading: true,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: dogDarkPool[Math.floor(Math.random() * dogDarkPool.length)],
    roughness: 0.85,
    flatShading: true,
  });
  const eyeMat = getSharedBasicMat(variant.eye || 0xfacc15);
  const spikeMat = getSharedFlatMat(0x991b1b, 0.7, 0);

  // Low-slung mutated hound torso
  const torso = new THREE.Mesh(SHARED_GEO.dogTorso, skinMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.04, 0);
  torso.castShadow = true;

  // Jagged dorsal infection spines along back
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(SHARED_GEO.dogSpine, spikeMat);
    sp.position.set(0, 0.24, -0.22 + i * 0.22);
    sp.rotation.x = 0.25;
    pivot.add(sp);
  }

  // Front legs mapped to armL/armR, back legs mapped to legL/legR
  const makeHoundLeg = (x, z) => {
    const leg = new THREE.Group();
    leg.position.set(x, -0.02, z);
    const limb = new THREE.Mesh(SHARED_GEO.dogLeg, shirtMat);
    limb.position.y = -0.22;
    leg.add(limb);
    return leg;
  };
  const armL = makeHoundLeg(-0.15, -0.28);
  const armR = makeHoundLeg(0.15, -0.28);
  const legL = makeHoundLeg(-0.14, 0.28);
  const legR = makeHoundLeg(0.14, 0.28);

  // Snarling infected hound head facing -Z
  const head = new THREE.Group();
  head.position.set(0, 0.18, -0.48);
  const skull = new THREE.Mesh(SHARED_GEO.dogSkull, skinMat);
  skull.castShadow = true;
  const snout = new THREE.Mesh(SHARED_GEO.dogSnout, skinMat);
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, -0.04, -0.2);
  const eyeL = new THREE.Mesh(SHARED_GEO.eyeBall, eyeMat);
  eyeL.scale.setScalar(0.85);
  eyeL.position.set(-0.09, 0.05, -0.16);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.09;
  const earL = new THREE.Mesh(SHARED_GEO.dogEar, shirtMat);
  earL.position.set(-0.14, 0.16, 0.02);
  earL.rotation.z = 0.35;
  const earR = earL.clone();
  earR.position.x = 0.14;
  earR.rotation.z = -0.35;

  const stunStars = new THREE.Group();
  stunStars.position.set(0, 0.36, 0);
  for (let s = 0; s < 3; s++) {
    const a = (s / 3) * Math.PI * 2;
    const star = new THREE.Mesh(SHARED_GEO.stunStar, MAT_STUN_STAR);
    star.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
    stunStars.add(star);
  }
  stunStars.visible = false;
  head.add(skull, snout, eyeL, eyeR, earL, earR, stunStars);

  const tail = new THREE.Mesh(SHARED_GEO.dogTail, shirtMat);
  tail.position.set(0, 0.12, 0.48);
  tail.rotation.x = 0.72;

  const dogScaleVar = 0.92 + Math.random() * 0.16;
  pivot.add(torso, legL, legR, armL, armR, head, tail);
  group.scale.setScalar((variant.scale || 1.0) * dogScaleVar);
  return {
    group,
    pivot,
    legL,
    legR,
    armL,
    armR,
    head,
    stunStars,
    skinMat,
    shirtMat,
    throatMat: null,
    isQuadruped: true,
    buildScale: { x: dogScaleVar, y: dogScaleVar, z: dogScaleVar },
  };
}

/**
 * 3D Çivili Sopa (Spiked Bat) — 10 saniyelik şanslı yardımcı bonusu için
 */
export function createSpikedBatMesh() {
  const bat = new THREE.Group();
  const woodMat = matFlat(0x9a5b2c, 0.82);
  const gripMat = matFlat(0x1f2937, 0.9);
  const nailMat = MAT_METAL;

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.28, 7), gripMat);
  handle.rotation.x = Math.PI / 2;
  handle.position.z = -0.12;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.034, 0.62, 8), woodMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -0.54;
  barrel.castShadow = true;

  bat.add(handle, barrel);

  // Stylized metallic spikes ringing the bat tip
  const spikeGeo = new THREE.ConeGeometry(0.02, 0.11, 5);
  for (let row = 0; row < 2; row++) {
    const zPos = -0.56 - row * 0.16;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + row * 0.5;
      const spike = new THREE.Mesh(spikeGeo, nailMat);
      spike.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, zPos);
      spike.rotation.z = a - Math.PI / 2;
      bat.add(spike);
    }
  }
  return bat;
}

/**
 * 3D Yangın Söndürme Tüpü (Fire Extinguisher) — yanan aracı söndürmek için
 */
export function createFireExtinguisherMesh() {
  const ext = new THREE.Group();
  const redMat = matFlat(0xdc2626, 0.42);
  const darkMat = matFlat(0x1e293b, 0.75);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.42, 8), redMat);
  tank.position.set(0, -0.05, -0.18);
  tank.castShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.075, 0.09, 7), darkMat);
  cap.position.set(0, 0.19, -0.18);
  const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 6), darkMat);
  nozzle.rotation.x = -Math.PI / 2;
  nozzle.position.set(0, 0.16, -0.34);
  ext.add(tank, cap, nozzle);
  return ext;
}
