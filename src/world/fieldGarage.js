import * as THREE from 'three';
import { CHECKPOINT_GATES } from '../config.js';
import { MeshBuilder, makeGradientTexture } from './roadside.js';
import { markShared } from '../utils/dispose.js';

// Kontrol noktalarının hemen önünde, yol kenarında "Saha Garajı": aracı değiştir, geliştir, tamir et.
// Yapı tek vertex-renkli birleştirilmiş geometri + tabela/neon/park halkası gibi birkaç küçük parça.

const W = 9.2; // genişlik (yerel x)
const D = 7.6; // derinlik (yerel z, ön yüz +z → yola bakar)
const H = 4.3;
const PARK_DIST = D / 2 + 4.6; // bina merkezinden park halkasına

/** Arazi oluşturulmadan ÖNCE çağrılır (arazi pedi kaydeder). */
export function planFieldGarages(ctx) {
  const {
    goalZ,
    isClearZone,
    isInWaterFeature,
    isOnAnyTrail,
    trailOffsetToWorldX,
    getTrailHalfWidth,
    getRoadCenterX,
    getRawTerrainHeight,
    registerTerrainPad,
    computePadTargetY,
    reserve,
  } = ctx;
  const plans = [];
  CHECKPOINT_GATES.forEach((cp, idx) => {
    if (cp.z < goalZ + 80) return;
    const sides = idx % 2 === 0 ? [1, -1] : [-1, 1];
    for (const dz of [34, 42, 28, 50, 22]) {
      const z = cp.z + dz;
      for (const side of sides) {
        const halfW = getTrailHalfWidth(z);
        const x = trailOffsetToWorldX(z, side * (halfW + 11.2));
        if (isClearZone(x, z, 12) || isInWaterFeature(x, z, 11) || isOnAnyTrail(x, z, 8)) continue;
        const hs = [[-5, -5], [5, -5], [-5, 5], [5, 5]].map(([a, b]) => getRawTerrainHeight(x + a, z + b));
        if (Math.max(...hs) - Math.min(...hs) > 7.5) continue;
        const roadX = getRoadCenterX(z);
        const targetY = computePadTargetY(roadX, x, z);
        registerTerrainPad({ x, z, flatR: 9.0, blendR: 6.5, targetY });
        const yaw = Math.atan2(roadX - x, 0.0001);
        reserve.push({ x, z, r: 14.5 });
        // Park halkası ve önündeki yol kenarı boş kalsın (terk edilmiş araç/lamba konmasın)
        const px = x + Math.sin(yaw) * PARK_DIST;
        const pz = z + Math.cos(yaw) * PARK_DIST;
        reserve.push({ x: px, z: pz, r: 10 }, { x: px, z: pz - 13, r: 8 }, { x: px, z: pz - 24, r: 7 }, { x: px, z: pz + 12, r: 7 });
        plans.push({ id: `fg_${cp.id}`, level: cp.level, x, z, side, yaw });
        return;
      }
    }
  });
  return plans;
}

function makeSignTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1e241f';
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#e08d22';
  g.fillRect(8, 8, 496, 112);
  g.fillStyle = '#1e241f';
  g.fillRect(16, 16, 480, 96);
  g.fillStyle = '#f2d23a';
  g.font = '900 52px Rubik, "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SAHA GARAJI', 256, 54);
  g.fillStyle = '#f3ece0';
  g.font = '800 22px Rubik, "Segoe UI", sans-serif';
  g.fillText('ARAÇ DEĞİŞ · GELİŞTİR · TAMİR', 256, 94);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildGarageBody(rand) {
  const b = new MeshBuilder(rand);
  const metal = 0x6d7d84;
  const metalDark = 0x56646b;
  const concrete = 0x8b8a83;
  const roof = 0x8e3b2c;
  const trim = 0x2f3437;

  // Beton taban ve önlük
  b.box(W + 1.4, 0.32, D + 1.4, concrete, { y: 0.16, jitter: 0.05 });
  b.box(W - 1.2, 0.12, 4.2, 0x7d7c76, { y: 0.06, z: D / 2 + 2.6, jitter: 0.05 });
  // Arka ve yan duvarlar (oluklu sac)
  b.box(W, H, 0.24, metal, { y: H / 2, z: -D / 2 });
  b.box(0.24, H, D, metal, { x: -W / 2, y: H / 2 });
  b.box(0.24, H, D, metal, { x: W / 2, y: H / 2 });
  for (let i = 0; i < 12; i++) {
    const zz = -D / 2 + 0.35 + i * ((D - 0.7) / 11);
    b.box(0.1, H - 0.1, 0.12, metalDark, { x: -W / 2 - 0.12, y: H / 2, z: zz, jitter: 0.03 });
    b.box(0.1, H - 0.1, 0.12, metalDark, { x: W / 2 + 0.12, y: H / 2, z: zz, jitter: 0.03 });
  }
  // İç zemin (koyu yağ lekeli)
  b.box(W - 0.4, 0.04, D - 0.3, 0x3a3b38, { y: 0.34, jitter: 0.12 });
  // Ön kolonlar + kiriş
  b.box(0.55, H, 0.45, trim, { x: -W / 2 + 0.2, y: H / 2, z: D / 2 - 0.1 });
  b.box(0.55, H, 0.45, trim, { x: W / 2 - 0.2, y: H / 2, z: D / 2 - 0.1 });
  b.box(W + 0.2, 1.15, 0.4, 0x3b4246, { y: H - 0.55, z: D / 2 - 0.05 });
  // Yarı açık sarmal kepenk (şeritli)
  for (let i = 0; i < 5; i++) {
    b.box(W - 1.1, 0.24, 0.1, i % 2 ? 0xb9b4a6 : 0xa29d90, { y: H - 1.3 - i * 0.24, z: D / 2 - 0.12, jitter: 0.03 });
  }
  b.box(W - 1.1, 0.12, 0.16, 0xe0b020, { y: H - 2.5, z: D / 2 - 0.1, jitter: 0.02 });
  // Eğimli çatı + saçak
  b.box(W + 1.0, 0.22, D + 1.3, roof, { y: H + 0.3, z: 0.2, rx: 0.07, jitter: 0.08 });
  b.box(W + 1.1, 0.12, 0.2, 0x5f2a20, { y: H + 0.62, z: -D / 2 - 0.3, jitter: 0.04 });
  // İçeride: araç lifti, tezgâh, alet panosu, raf
  b.box(0.28, 2.4, 0.28, 0xe0b020, { x: -1.9, y: 1.2 + 0.32, z: -0.4 });
  b.box(0.28, 2.4, 0.28, 0xe0b020, { x: 1.9, y: 1.2 + 0.32, z: -0.4 });
  b.box(4.1, 0.2, 0.3, 0xc99a1a, { y: 2.55, z: -0.4 });
  b.box(3.2, 0.9, 0.85, 0x7a5a3a, { x: -2.3, y: 0.77, z: -D / 2 + 0.6 });
  b.box(3.0, 1.3, 0.06, 0x3e4a3f, { x: -2.3, y: 2.0, z: -D / 2 + 0.16 });
  for (let i = 0; i < 6; i++) {
    b.box(0.08, 0.5 + rand() * 0.25, 0.05, 0xb8c0c4, { x: -3.4 + i * 0.42, y: 2.0, z: -D / 2 + 0.22, rz: (rand() - 0.5) * 0.5 });
  }
  b.box(0.6, 2.4, 1.8, 0x55524c, { x: W / 2 - 0.6, y: 1.52, z: -1.6 });
  for (let i = 0; i < 3; i++) b.box(0.62, 0.06, 1.82, 0x2f2e2b, { x: W / 2 - 0.6, y: 0.8 + i * 0.75, z: -1.6 });
  b.box(0.5, 0.5, 0.5, 0xc0532f, { x: W / 2 - 0.6, y: 1.12, z: -2.1 });
  b.box(0.45, 0.35, 0.6, 0x2f6d8a, { x: W / 2 - 0.6, y: 1.85, z: -1.4 });

  // Dışarıda: lastik yığını, varil, yakıt pompası, kum torbaları, beton bariyer
  for (let i = 0; i < 4; i++) {
    b.cyl(0.44, 0.44, 0.27, 10, 0x1b1c1e, { x: W / 2 + 1.1, y: 0.47 + i * 0.27, z: D / 2 - 0.4, ry: rand() });
  }
  b.cyl(0.44, 0.44, 0.27, 10, 0x1b1c1e, { x: W / 2 + 1.0, y: 0.5, z: D / 2 + 0.6, rx: Math.PI / 2 - 0.25, rz: 0.3 });
  [[0xb03a2e, 0], [0x2f6d8a, 0.75], [0xb03a2e, 1.5]].forEach(([c, dz]) => {
    b.cyl(0.32, 0.32, 0.95, 10, c, { x: -W / 2 - 0.85, y: 0.8, z: -1.2 + dz });
    b.cyl(0.33, 0.33, 0.05, 10, 0x2a2a2a, { x: -W / 2 - 0.85, y: 1.28, z: -1.2 + dz });
  });
  b.box(0.7, 1.55, 0.55, 0xd0452f, { x: -W / 2 - 0.9, y: 1.1, z: D / 2 + 0.7 });
  b.box(0.76, 0.3, 0.6, 0xf3ece0, { x: -W / 2 - 0.9, y: 1.98, z: D / 2 + 0.7 });
  b.box(0.36, 0.4, 0.05, 0x1d2a33, { x: -W / 2 - 0.9, y: 1.45, z: D / 2 + 0.99 });
  b.box(1.2, 0.18, 1.0, 0x9a9a94, { x: -W / 2 - 0.9, y: 0.41, z: D / 2 + 0.7 });
  for (let i = 0; i < 5; i++) {
    b.box(0.8, 0.3, 0.45, 0x9b8a62, { x: W / 2 + 1.4, y: 0.47 + (i % 2) * 0.3, z: -D / 2 + 1 + i * 0.7, ry: (rand() - 0.5) * 0.3, jitter: 0.1 });
  }
  b.taperBox(1.8, 0.85, 0.55, 0xa9a69c, { x: -W / 2 - 1.2, y: 0.74, z: -D / 2 + 0.2, ry: 0.4, kx: 0.6, kzF: 0.7, kzB: 0.7 });
  // Çatıda anten + yeşil fener direği
  b.box(0.1, 2.2, 0.1, trim, { x: W / 2 - 0.8, y: H + 1.5, z: -D / 2 + 0.8 });
  return b.build({ aoHeight: 1.1, aoMin: 0.66 });
}

let _sharedRes = null;
function getSharedRes() {
  if (_sharedRes) return _sharedRes;
  _sharedRes = {
    bodyMat: markShared(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })),
    beamTex: markShared(makeGradientTexture('cone')),
  };
  return _sharedRes;
}

/** Garaj grubunu kurar (dünya koordinatında, ön yüz yola dönük). Döner: garaj kaydı */
export function buildFieldGarage(plan, { rand, getTerrainHeight, colliders }) {
  const res = getSharedRes();
  const group = new THREE.Group();
  const y = getTerrainHeight(plan.x, plan.z);
  group.position.set(plan.x, y - 0.12, plan.z);
  group.rotation.y = plan.yaw;

  const body = new THREE.Mesh(buildGarageBody(rand), res.bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Tabela
  const signTex = makeSignTexture();
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, color: new THREE.Color(1.25, 1.25, 1.25) });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), signMat);
  sign.position.set(0, H - 0.55, D / 2 + 0.17);
  group.add(sign);
  // Neon şerit (bloom ile parlar)
  const neonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.2, 2.0) });
  const neon = new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, 0.08, 0.08), neonMat);
  neon.position.set(0, H - 1.18, D / 2 + 0.18);
  group.add(neon);
  // İçerideki iş lambası + çatı feneri
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.1, 1.2) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bulbMat);
  bulb.position.set(0, H - 0.3, 0);
  group.add(bulb);
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.6, 0.9) });
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), beaconMat);
  beacon.position.set(W / 2 - 0.8, H + 2.7, -D / 2 + 0.8);
  group.add(beacon);

  // Park halkası + ışık sütunu (yoldan görünür hedef)
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.35, 0.35),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.15, 44), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.2, PARK_DIST);
  group.add(ring);
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xe08d22,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fill = new THREE.Mesh(new THREE.CircleGeometry(2.7, 36), fillMat);
  fill.rotation.x = -Math.PI / 2;
  fill.position.set(0, 0.18, PARK_DIST);
  group.add(fill);
  const beamMat = new THREE.MeshBasicMaterial({
    map: res.beamTex,
    color: 0xffb84a,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 22, 20, 1, true), beamMat);
  beam.position.set(0, 11.2, PARK_DIST);
  beam.rotation.x = Math.PI; // gradyan: altta parlak, yukarı doğru söner
  group.add(beam);

  group.updateMatrixWorld(true);
  // Çarpışma: bina iki daire + pompa + lastikler
  const toWorld = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(group.matrixWorld);
  [[-2.3, -0.4, 3.5], [2.3, -0.4, 3.5], [-W / 2 - 0.9, D / 2 + 0.7, 0.75], [W / 2 + 1.1, D / 2 - 0.2, 0.9]].forEach(
    ([lx, lz, r]) => {
      const p = toWorld(lx, lz);
      colliders.push({ x: p.x, z: p.z, radius: r, kind: 'garage' });
    }
  );
  const park = toWorld(0, PARK_DIST);
  return {
    id: plan.id,
    level: plan.level,
    x: plan.x,
    z: plan.z,
    yaw: plan.yaw,
    parkX: park.x,
    parkZ: park.z,
    group,
    ring,
    ringMat,
    fillMat,
    beam,
    beamMat,
    beaconMat,
    visits: 0,
    freeServiceUsed: false,
    announced: false,
  };
}

/** Her kare: halka nabzı, ışık sütunu, ziyaret sonrası renk değişimi */
export function updateFieldGarages(garages, time, focusPos) {
  if (!garages) return;
  for (const g of garages) {
    if (Math.abs(focusPos.z - g.z) > 190) continue;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
    const s = 1 + pulse * 0.06;
    g.ring.scale.set(s, s, 1);
    g.ringMat.opacity = 0.6 + pulse * 0.35;
    g.fillMat.opacity = 0.1 + pulse * 0.1;
    const near = Math.hypot(focusPos.x - g.parkX, focusPos.z - g.parkZ);
    g.beamMat.opacity = THREE.MathUtils.clamp((near - 4) / 30, 0.08, 1) * (g.visits > 0 ? 0.16 : 0.34);
    g.beaconMat.color.setRGB(0.4, (1.6 + pulse * 1.4) * 1, 0.9);
  }
}
