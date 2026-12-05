import * as THREE from 'three';
import { markShared, markSharedMap } from '../utils/dispose.js';
import { createAbandonedCar } from './roadside.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Shared low-poly flat-shaded materials faithful to the moodboard palette
const MAT = markSharedMap({
  trunk: new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.92, flatShading: true }),
  pineLight: new THREE.MeshStandardMaterial({ color: 0x9fc435, roughness: 0.85, flatShading: true }),
  pineMid: new THREE.MeshStandardMaterial({ color: 0x7ea529, roughness: 0.86, flatShading: true }),
  pineDark: new THREE.MeshStandardMaterial({ color: 0x628520, roughness: 0.88, flatShading: true }),
  broadLeaf: new THREE.MeshStandardMaterial({ color: 0x7fa030, roughness: 0.86, flatShading: true }),
  broadLeafAlt: new THREE.MeshStandardMaterial({ color: 0x8eb036, roughness: 0.85, flatShading: true }),
  poplarLeaf: new THREE.MeshStandardMaterial({ color: 0x98bc33, roughness: 0.84, flatShading: true }),
  apple: new THREE.MeshStandardMaterial({ color: 0xd9433b, roughness: 0.7, flatShading: true }),
  rockLight: new THREE.MeshStandardMaterial({ color: 0x9da0ae, roughness: 0.94, flatShading: true }),
  rockPurple: new THREE.MeshStandardMaterial({ color: 0x7d7284, roughness: 0.94, flatShading: true }),
  rockSlate: new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.92, flatShading: true }),
  rockGrassCap: new THREE.MeshStandardMaterial({ color: 0x83ab36, roughness: 0.9, flatShading: true }),
  tentBlue: new THREE.MeshStandardMaterial({ color: 0x8d93dc, roughness: 0.85, flatShading: true, side: THREE.DoubleSide }),
  tentOrange: new THREE.MeshStandardMaterial({ color: 0xe68a4e, roughness: 0.85, flatShading: true, side: THREE.DoubleSide }),
  tentDark: new THREE.MeshStandardMaterial({ color: 0x3b3d5c, roughness: 0.95, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x945d36, roughness: 0.9, flatShading: true }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xb27948, roughness: 0.88, flatShading: true }),
  mushroomRed: new THREE.MeshStandardMaterial({ color: 0xd94e3f, roughness: 0.75, flatShading: true }),
  mushroomStem: new THREE.MeshStandardMaterial({ color: 0xebd9be, roughness: 0.9, flatShading: true }),
  fireGlow: new THREE.MeshStandardMaterial({
    color: 0xffa030,
    emissive: 0xff5a10,
    emissiveIntensity: 1.4,
    roughness: 0.5,
    flatShading: true,
  }),
  solarMetal: new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.45, metalness: 0.45, flatShading: true }),
  solarPanel: new THREE.MeshStandardMaterial({ color: 0x1b3b6f, roughness: 0.25, metalness: 0.5, flatShading: true }),
  neonCyan: new THREE.MeshStandardMaterial({
    color: 0x38f2ff,
    emissive: 0x1bd4f5,
    emissiveIntensity: 1.5,
    roughness: 0.3,
    flatShading: true,
  }),
  neonAmber: new THREE.MeshStandardMaterial({
    color: 0xffcf40,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.3,
    roughness: 0.3,
    flatShading: true,
  }),
  neonGreen: new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    flatShading: true,
  }),
  droneWhite: new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.45, metalness: 0.15, flatShading: true }),
  droneYellow: new THREE.MeshStandardMaterial({ color: 0xf5b82e, roughness: 0.5, metalness: 0.1, flatShading: true }),
  mudWater: new THREE.MeshStandardMaterial({
    color: 0x4b3b2a,
    roughness: 0.22,
    metalness: 0.18,
    transparent: true,
    opacity: 0.78,
    flatShading: true,
  }),
  reedGreen: new THREE.MeshStandardMaterial({ color: 0x627c2a, roughness: 0.88, flatShading: true }),
  // Spruce / Ladin
  spruceDark: new THREE.MeshStandardMaterial({ color: 0x1e4d2b, roughness: 0.88, flatShading: true }),
  spruceMid: new THREE.MeshStandardMaterial({ color: 0x2e6b3e, roughness: 0.86, flatShading: true }),
  spruceLight: new THREE.MeshStandardMaterial({ color: 0x3c8050, roughness: 0.84, flatShading: true }),
  spruceTrunk: new THREE.MeshStandardMaterial({ color: 0x4a2e18, roughness: 0.95, flatShading: true }),
  // Sakura / Japon Kiraz
  sakuraBlossom: new THREE.MeshStandardMaterial({ color: 0xf4b8c8, roughness: 0.76, flatShading: true }),
  sakuraBlossom2: new THREE.MeshStandardMaterial({ color: 0xeea0b8, roughness: 0.74, flatShading: true }),
  sakuraTrunk: new THREE.MeshStandardMaterial({ color: 0x6b3a2a, roughness: 0.9, flatShading: true }),
  // Birch / Kayın
  birchTrunk: new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.82, flatShading: true }),
  birchLeaf: new THREE.MeshStandardMaterial({ color: 0xb8cc48, roughness: 0.84, flatShading: true }),
  // Merged vertex-colored matte foliage/tree material (1 draw call per tree!)
  treeMerged: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
});

// Merge multiple local-space sub-geometries with flat vertex colors into 1 non-indexed BufferGeometry.
// Drops unused UV/normal attributes (flatShading computes screen-space face normals on GPU).
function _mergeColoredParts(parts) {
  const converted = [];
  let totalVerts = 0;
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const nonIdx = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (nonIdx !== p.geo) p.geo.dispose();
    posV.set(p.px || 0, p.py || 0, p.pz || 0);
    euler.set(p.rx || 0, p.ry || 0, p.rz || 0);
    quat.setFromEuler(euler);
    scaleV.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    mat4.compose(posV, quat, scaleV);
    nonIdx.applyMatrix4(mat4);

    const count = nonIdx.attributes.position.count;
    totalVerts += count;
    tmpColor.setHex(p.color);
    converted.push({ geo: nonIdx, count, r: tmpColor.r, g: tmpColor.g, b: tmpColor.b });
  }

  const positions = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (let i = 0; i < converted.length; i++) {
    const { geo, count, r, g, b } = converted[i];
    const src = geo.attributes.position.array;
    positions.set(src, offset * 3);
    for (let v = 0; v < count; v++) {
      const idx = (offset + v) * 3;
      colors[idx] = r;
      colors[idx + 1] = g;
      colors[idx + 2] = b;
    }
    offset += count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return markShared(merged);
}

// Lazily built shared tree archetype geometries (9 total instead of ~4,500!)
const _TREE_GEO_CACHE = Object.create(null);

function _getPineGeo(variant) {
  const key = variant === 1 ? 'pine_1' : 'pine_0';
  if (_TREE_GEO_CACHE[key]) return _TREE_GEO_CACHE[key];
  const parts = [
    { geo: new THREE.CylinderGeometry(0.24, 0.42, 1.8, 6), py: 0.9, color: 0x5c3c28 },
  ];
  const layers = variant === 0 ? 5 : 4;
  const cols = [0x628520, 0x7ea529, 0x9fc435];
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const radius = (2.15 - t * 1.35) * (variant === 1 ? 0.85 : 1.0);
    const height = 2.05 - t * 0.35;
    parts.push({
      geo: new THREE.ConeGeometry(radius, height, 7),
      py: 1.9 + i * 1.18,
      ry: i * 0.55,
      color: cols[Math.min(2, Math.floor((i / layers) * 3))],
    });
  }
  return (_TREE_GEO_CACHE[key] = _mergeColoredParts(parts));
}

function _getBroadleafGeo(withApples) {
  const key = withApples ? 'broad_apple' : 'broad';
  if (_TREE_GEO_CACHE[key]) return _TREE_GEO_CACHE[key];
  const crownGeo = new THREE.IcosahedronGeometry(1.95, 1);
  const pos = crownGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const jitter = 0.88 + 0.2 * Math.sin(vx * 2.1 + vz * 1.9);
    pos.setXYZ(i, vx * jitter * 1.12, vy * 0.88, vz * jitter * 1.08);
  }
  const parts = [
    { geo: new THREE.CylinderGeometry(0.26, 0.48, 2.7, 6), py: 1.35, color: 0x5c3c28 },
    { geo: new THREE.CylinderGeometry(0.12, 0.2, 1.4, 5), px: 0.5, py: 2.1, pz: 0.15, rz: -0.7, color: 0x5c3c28 },
    { geo: crownGeo, py: 3.6, color: withApples ? 0x8eb036 : 0x7fa030 },
    { geo: new THREE.IcosahedronGeometry(0.95, 1), px: 1.25, py: 2.7, pz: 0.25, sx: 1.1, sy: 0.72, sz: 1.0, color: 0x8eb036 },
  ];
  if (withApples) {
    const pts = [
      [1.2, 3.3, 1.1],
      [-1.1, 3.6, 1.15],
      [0.4, 4.3, -1.2],
      [-0.7, 2.9, -1.25],
      [1.4, 3.8, -0.5],
      [-1.3, 3.9, 0.1],
    ];
    for (const [ax, ay, az] of pts) {
      parts.push({ geo: new THREE.DodecahedronGeometry(0.18, 0), px: ax, py: ay, pz: az, color: 0xd9433b });
    }
  }
  return (_TREE_GEO_CACHE[key] = _mergeColoredParts(parts));
}

function _getPoplarGeo() {
  if (_TREE_GEO_CACHE.poplar) return _TREE_GEO_CACHE.poplar;
  const parts = [
    { geo: new THREE.CylinderGeometry(0.11, 0.22, 4.4, 5), py: 2.2, rz: 0.06, color: 0x5c3c28 },
    { geo: new THREE.IcosahedronGeometry(0.85, 1), px: -0.22, py: 5.2, sx: 0.85, sy: 2.1, sz: 0.85, color: 0x98bc33 },
  ];
  return (_TREE_GEO_CACHE.poplar = _mergeColoredParts(parts));
}

function _getSpruceGeo(variant) {
  const key = variant === 1 ? 'spruce_1' : 'spruce_0';
  if (_TREE_GEO_CACHE[key]) return _TREE_GEO_CACHE[key];
  const trunkH = 2.6 + variant * 0.4;
  const parts = [
    { geo: new THREE.CylinderGeometry(0.18, 0.38, trunkH, 7), py: trunkH * 0.5, color: 0x4a2e18 },
  ];
  const layerCount = 7 + variant;
  const cols = [0x1e4d2b, 0x2e6b3e, 0x3c8050];
  for (let i = 0; i < layerCount; i++) {
    const t = i / (layerCount - 1);
    const r = (1.65 - t * 1.1) * (1 - variant * 0.08);
    const h = 1.55 - t * 0.22;
    parts.push({
      geo: new THREE.ConeGeometry(r, h, 8),
      py: trunkH + 0.3 + i * 1.05,
      ry: i * 0.72,
      color: cols[Math.floor(t * 3) % 3],
    });
  }
  return (_TREE_GEO_CACHE[key] = _mergeColoredParts(parts));
}

function _getSakuraGeo() {
  if (_TREE_GEO_CACHE.sakura) return _TREE_GEO_CACHE.sakura;
  const parts = [
    { geo: new THREE.CylinderGeometry(0.14, 0.26, 3.4, 6), py: 1.7, rz: 0.12, color: 0x6b3a2a },
    { geo: new THREE.CylinderGeometry(0.07, 0.14, 1.8, 5), px: 0.65, py: 2.9, pz: 0.2, rz: -0.65, color: 0x6b3a2a },
  ];
  const blossomData = [
    [0.0, 4.4, 0.0, 1.5, 0xf4b8c8],
    [1.3, 3.8, 0.4, 1.0, 0xeea0b8],
    [-0.9, 4.2, 0.6, 1.1, 0xf4b8c8],
    [0.5, 5.1, -0.5, 0.95, 0xeea0b8],
    [-0.4, 3.7, -0.8, 0.9, 0xf4b8c8],
  ];
  for (const [bx, by, bz, br, col] of blossomData) {
    const geo = new THREE.IcosahedronGeometry(br, 1);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      pos.setXYZ(
        j,
        pos.getX(j) * (0.9 + 0.2 * Math.sin(j * 1.3)),
        pos.getY(j) * 0.78,
        pos.getZ(j) * (0.9 + 0.2 * Math.cos(j * 1.7))
      );
    }
    parts.push({ geo, px: bx, py: by, pz: bz, color: col });
  }
  for (let p = 0; p < 6; p++) {
    const angle = (p / 6) * Math.PI * 2 + 0.4;
    const dist = 0.8 + (p % 3) * 0.55;
    parts.push({
      geo: new THREE.CircleGeometry(0.22, 4),
      px: Math.cos(angle) * dist,
      py: 0.04,
      pz: Math.sin(angle) * dist,
      rx: -Math.PI / 2,
      color: 0xfbd5e0,
    });
  }
  return (_TREE_GEO_CACHE.sakura = _mergeColoredParts(parts));
}

function _getBirchGeo() {
  if (_TREE_GEO_CACHE.birch) return _TREE_GEO_CACHE.birch;
  const parts = [
    { geo: new THREE.CylinderGeometry(0.1, 0.18, 5.2, 6), py: 2.6, rz: 0.05, color: 0xd8d0c0 },
  ];
  const canopyData = [
    [0, 6.0, 0, 1.6],
    [0.8, 5.4, 0.5, 1.1],
    [-0.7, 5.6, -0.4, 1.0],
    [0.3, 6.8, -0.6, 0.9],
  ];
  for (const [cx, cy, cz, cr] of canopyData) {
    parts.push({
      geo: new THREE.IcosahedronGeometry(cr, 1),
      px: cx, py: cy, pz: cz,
      sx: 1.1, sy: 0.75, sz: 1.1,
      color: 0xb8cc48,
    });
  }
  return (_TREE_GEO_CACHE.birch = _mergeColoredParts(parts));
}

// 1. Stylized Tiered Pine Tree (Moodboard image 4 & 5)
export function createPineTree(scale = 1, variant = 0) {
  const mesh = new THREE.Mesh(_getPineGeo(variant), MAT.treeMerged);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.scale.setScalar(scale);
  return mesh;
}

// 2. Stylized Broadleaf Tree with optional red apples (Moodboard image 1 & 2)
export function createBroadleafTree(scale = 1, withApples = false) {
  const mesh = new THREE.Mesh(_getBroadleafGeo(withApples), MAT.treeMerged);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.scale.setScalar(scale);
  return mesh;
}

// 3. Tall Slender Poplar Tree (Moodboard image 5)
export function createPoplarTree(scale = 1) {
  const mesh = new THREE.Mesh(_getPoplarGeo(), MAT.treeMerged);
  mesh.castShadow = true;
  mesh.scale.setScalar(scale);
  return mesh;
}

// 3b. Tall Alpine Spruce / Ladin Ağacı
export function createSpruceTree(scale = 1, variant = 0) {
  const mesh = new THREE.Mesh(_getSpruceGeo(variant), MAT.treeMerged);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.scale.setScalar(scale);
  mesh.userData.trunkRadius = 0.38 * scale;
  return mesh;
}

// 3c. Sakura / Japon Kiraz Ağacı (cherry blossom)
export function createSakuraTree(scale = 1) {
  const mesh = new THREE.Mesh(_getSakuraGeo(), MAT.treeMerged);
  mesh.castShadow = true;
  mesh.scale.setScalar(scale);
  mesh.userData.trunkRadius = 0.26 * scale;
  return mesh;
}

// 3d. Birch / Kayın Ağacı (white bark)
export function createBirchTree(scale = 1) {
  const mesh = new THREE.Mesh(_getBirchGeo(), MAT.treeMerged);
  mesh.castShadow = true;
  mesh.scale.setScalar(scale);
  mesh.userData.trunkRadius = 0.18 * scale;
  return mesh;
}

// 3e. Dead / Fallen Tree (pre-toppled for road hazards)
export function createDeadFallenTree(length = 6.5, radius = 0.38) {
  const group = new THREE.Group();

  // Horizontal trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.75, radius, length, 7),
    MAT.spruceTrunk
  );
  trunk.rotation.z = Math.PI / 2;
  trunk.position.y = radius * 0.6;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // Broken root ball
  const rootBall = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 1.6, 0), MAT.spruceTrunk);
  rootBall.position.set(-length * 0.5 - 0.3, radius * 0.5, 0);
  rootBall.castShadow = true;
  group.add(rootBall);

  // Snapped branches
  for (let i = 0; i < 4; i++) {
    const br = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.1, 0.9 + i * 0.3, 4),
      MAT.spruceTrunk
    );
    br.position.set((i - 1.5) * length * 0.18, radius * 0.9 + 0.2, i % 2 === 0 ? 0.4 : -0.4);
    br.rotation.set(0, 0, Math.PI / 2 - 0.5 + i * 0.15);
    br.castShadow = true;
    group.add(br);
  }

  return group;
}

// 4. Low-Poly Boulder / Cliff Outcrop (Moodboard images 1, 2, 4)
// Yontulmuş kaya: yüz yüz ton farkı, üstte yosun, dipte koyulaşma ve yanında kırık taş parçaları.
// Tek köşe-renkli geometri (tek çizim çağrısı).
const _rkA = new THREE.Vector3();
const _rkB = new THREE.Vector3();
const _rkC = new THREE.Vector3();
const _rkN = new THREE.Vector3();
const _rkCol = new THREE.Color();
const _rkMoss = new THREE.Color(0x5a8a26);
const _rkDark = new THREE.Color(0x4b4a52);

function _sculptRock(geo, seed, squashY, floorY) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Konuma bağlı (tekrarlanan köşelerde aynı) gürültü: çatlak yüzeyler
    const n = 0.82 + 0.14 * Math.sin(x * 2.7 + seed) * Math.cos(z * 2.2 - seed * 0.6) + 0.09 * Math.sin(y * 3.4 + x * 1.3 + seed * 1.7);
    pos.setXYZ(i, x * n, Math.max(floorY, y * n * squashY), z * n);
  }
}

function _paintRock(geo, baseHex, mossy, rand) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  geo.computeBoundingBox();
  const minY = geo.boundingBox.min.y;
  const spanY = Math.max(0.01, geo.boundingBox.max.y - minY);
  for (let t = 0; t < pos.count; t += 3) {
    _rkA.fromBufferAttribute(pos, t);
    _rkB.fromBufferAttribute(pos, t + 1);
    _rkC.fromBufferAttribute(pos, t + 2);
    _rkC.sub(_rkA);
    _rkN.subVectors(_rkB, _rkA).cross(_rkC).normalize();
    _rkC.add(_rkA);
    _rkCol.setHex(baseHex).multiplyScalar(0.76 + rand() * 0.46);
    if (rand() < 0.12) _rkCol.multiplyScalar(0.62); // çatlak/gölgeli yüz
    const h = ((_rkA.y + _rkB.y + _rkC.y) / 3 - minY) / spanY;
    if (mossy && _rkN.y > 0.55 && rand() < 0.62) _rkCol.lerp(_rkMoss, 0.6 + rand() * 0.3);
    else if (_rkN.y < -0.1 || h < 0.18) _rkCol.lerp(_rkDark, 0.35);
    _rkCol.multiplyScalar(0.72 + 0.28 * Math.min(1, h * 1.6)); // zemin yakınında koyulaş
    for (let v = 0; v < 3; v++) {
      col[(t + v) * 3] = _rkCol.r;
      col[(t + v) * 3 + 1] = _rkCol.g;
      col[(t + v) * 3 + 2] = _rkCol.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

export function createBoulder(radius = 1.4, purpleTint = false) {
  const rand = Math.random;
  const seed = rand() * 50;
  const body = new THREE.IcosahedronGeometry(radius, 1); // çokyüzlüler zaten indekssiz
  body.deleteAttribute('uv');
  _sculptRock(body, seed, 0.74, -radius * 0.42);
  const parts = [body];
  // Dipte 1-2 kırık taş parçası
  const chips = 1 + Math.floor(rand() * 2);
  for (let k = 0; k < chips; k++) {
    const cr = radius * (0.18 + rand() * 0.12);
    const chip = new THREE.DodecahedronGeometry(cr, 0);
    chip.deleteAttribute('uv');
    const a = rand() * Math.PI * 2;
    chip.scale(1, 0.7, 1);
    chip.rotateY(rand() * 3);
    chip.translate(Math.cos(a) * radius * 0.95, -radius * 0.42 + cr * 0.45, Math.sin(a) * radius * 0.95);
    parts.push(chip);
  }
  const geo = parts.length > 1 ? mergeGeometries(parts.map((g) => (g.deleteAttribute('normal'), g)), false) : body;
  if (parts.length > 1) parts.forEach((g) => g.dispose());
  _paintRock(geo, purpleTint ? 0x7d7284 : 0x9da0ae, !purpleTint || rand() < 0.4, rand);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, MAT.treeMerged);
  mesh.position.y = radius * 0.42;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Kayalık blok: katman katman renk bantları, çatlaklı yüzey ve üstte yosunlu çim örtüsü — tek parça.
export function createCliffBlock(width = 6, height = 7, depth = 5) {
  const rand = Math.random;
  const body = new THREE.BoxGeometry(width, height, depth, 3, 4, 3).toNonIndexed();
  body.deleteAttribute('uv');
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    pos.setXYZ(
      i,
      vx + Math.sin(vy * 0.8 + vz) * 0.45 + Math.sin(vy * 2.3) * 0.12,
      vy,
      vz + Math.cos(vy * 0.7 + vx) * 0.45 + Math.cos(vy * 2.1 + 1) * 0.12
    );
  }
  body.translate(0, height * 0.45, 0);
  const cap = new THREE.BoxGeometry(width * 0.94, 0.75, depth * 0.94, 2, 1, 2).toNonIndexed();
  cap.deleteAttribute('uv');
  const cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    if (cp.getY(i) > 0) cp.setY(i, cp.getY(i) + Math.sin(cp.getX(i) * 1.7 + cp.getZ(i)) * 0.14);
  }
  cap.translate(0, height * 0.92, 0);
  const bodyN = body.attributes.position.count;
  body.deleteAttribute('normal');
  cap.deleteAttribute('normal');
  const geo = mergeGeometries([body, cap], false);
  body.dispose();
  cap.dispose();
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const base = new THREE.Color(0x7d7284);
  const band = new THREE.Color(0x968a8f);
  const grass = new THREE.Color(0x83ab36);
  for (let t = 0; t < p.count; t += 3) {
    const y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
    if (t >= bodyN) {
      _rkCol.copy(grass).multiplyScalar(0.88 + rand() * 0.22);
    } else {
      // Yatay katman bantları + yüz başına ton farkı + dipte koyulaşma
      const strata = 0.5 + 0.5 * Math.sin(y * 1.9 + Math.sin(y * 0.6) * 1.5);
      _rkCol.copy(base).lerp(band, strata * 0.6).multiplyScalar(0.84 + rand() * 0.22);
      _rkCol.multiplyScalar(0.7 + 0.3 * Math.min(1, y / (height * 0.5)));
    }
    for (let v = 0; v < 3; v++) {
      col[(t + v) * 3] = _rkCol.r;
      col[(t + v) * 3 + 1] = _rkCol.g;
      col[(t + v) * 3 + 2] = _rkCol.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, MAT.treeMerged);
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

// 5. Lavender/Orange Camping Tent (Moodboard images 1 & 2)
export function createTent(orange = false) {
  const group = new THREE.Group();
  // Clean A-frame triangular prism sitting flat on ground with sharp ridge pointing +Y
  const prism = new THREE.CylinderGeometry(1.5, 1.5, 3.0, 3, 1);
  prism.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(prism, orange ? MAT.tentOrange : MAT.tentBlue);
  body.scale.set(1.12, 0.92, 1.0);
  body.position.y = 0.69;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const door = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.28, 3), MAT.tentDark);
  door.position.set(0, 0.64, 1.51);
  door.scale.set(1.0, 1.0, 0.08);
  group.add(door);

  return group;
}

// 6. Campfire with stone ring & glowing logs (Moodboard image 1)
export function createCampfire() {
  const group = new THREE.Group();
  const stoneGeo = new THREE.DodecahedronGeometry(0.24, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const stone = new THREE.Mesh(stoneGeo, MAT.rockPurple);
    stone.position.set(Math.cos(a) * 0.78, 0.14, Math.sin(a) * 0.78);
    stone.scale.y = 0.65;
    group.add(stone);
  }
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.0, 5), MAT.wood);
    log.rotation.z = Math.PI / 2 - 0.35;
    log.rotation.y = (i / 3) * Math.PI * 2;
    log.position.y = 0.25;
    group.add(log);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.85, 5), MAT.fireGlow);
  flame.position.y = 0.52;
  flame.name = 'campfireFlame';
  group.add(flame);

  return group;
}

// 7. Wooden Fence segment (Moodboard image 2)
export function createWoodenFence(length = 4.2) {
  const group = new THREE.Group();
  const postGeo = new THREE.BoxGeometry(0.2, 1.35, 0.2);
  const leftPost = new THREE.Mesh(postGeo, MAT.wood);
  leftPost.position.set(-length * 0.45, 0.65, 0);
  leftPost.castShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, MAT.wood);
  rightPost.position.set(length * 0.45, 0.65, 0);
  rightPost.castShadow = true;
  group.add(rightPost);

  const railGeo = new THREE.BoxGeometry(length, 0.15, 0.1);
  [0.42, 0.82, 1.15].forEach((y) => {
    const rail = new THREE.Mesh(railGeo, MAT.woodLight);
    rail.position.set(0, y, 0.08);
    rail.castShadow = true;
    group.add(rail);
  });

  return group;
}

// 8. Wooden Directional Signpost (Moodboard image 2)
export function createSignpost() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.3, 5), MAT.wood);
  pole.position.y = 1.15;
  pole.castShadow = true;
  group.add(pole);

  const board1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.38, 0.1), MAT.woodLight);
  board1.position.set(0.22, 1.85, 0.1);
  board1.rotation.z = 0.05;
  board1.castShadow = true;
  group.add(board1);

  const board2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.34, 0.1), MAT.wood);
  board2.position.set(-0.18, 1.38, -0.1);
  board2.rotation.z = -0.06;
  board2.castShadow = true;
  group.add(board2);

  return group;
}

// 9. Tree Stump with cute mushrooms (Moodboard image 2)
export function createStump() {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 0.72, 7), MAT.trunk);
  base.position.y = 0.36;
  group.add(base);

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 7), MAT.woodLight);
  top.position.y = 0.73;
  group.add(top);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.25, 5), MAT.mushroomStem);
  stem.position.set(0.62, 0.12, 0.25);
  group.add(stem);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 6), MAT.mushroomRed);
  cap.position.set(0.62, 0.28, 0.25);
  group.add(cap);

  return group;
}

// 10. 2035 Roadside Solar Reflector Bollard
export function createSolarBollard() {
  const group = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.05, 6), MAT.solarMetal);
  post.position.y = 0.52;
  group.add(post);

  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 6), MAT.neonCyan);
  glow.position.y = 0.96;
  group.add(glow);

  return group;
}

// 11. 2035 Solar Relay Tower (used in Selin's encounter & Safe Outpost)
export function createSolarTower() {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 0.7, 6), MAT.solarMetal);
  base.position.y = 0.35;
  base.castShadow = true;
  group.add(base);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 4.2, 6), MAT.solarMetal);
  mast.position.y = 2.4;
  mast.castShadow = true;
  group.add(mast);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 1.6), MAT.solarPanel);
  panel.position.set(0, 4.3, 0);
  panel.rotation.x = 0.4;
  panel.castShadow = true;
  group.add(panel);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 6, 12), MAT.neonCyan);
  ring.position.y = 3.2;
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  return group;
}

// 12. 2035 Downed Autonomous Cargo Drone
export function createCargoDrone() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 1.3), MAT.droneWhite);
  body.position.y = 0.6;
  body.rotation.z = 0.22;
  body.castShadow = true;
  group.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.24, 1.34), MAT.droneYellow);
  stripe.position.y = 0.6;
  stripe.rotation.z = 0.22;
  group.add(stripe);

  const armOffsets = [
    [-1.1, 0.9, -0.9],
    [1.1, 0.5, -0.9],
    [-1.1, 0.9, 0.9],
    [1.1, 0.5, 0.9],
  ];
  armOffsets.forEach(([ax, ay, az]) => {
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 8), MAT.solarMetal);
    rotor.position.set(ax, ay, az);
    group.add(rotor);
  });

  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), MAT.neonAmber);
  beacon.position.set(0, 1.32, 0);
  group.add(beacon);

  return group;
}

// 13. Collectible Supply Crate (Consumables & Base Salvage Materials)
export function createSupplyPickup(type) {
  const group = new THREE.Group();

  const colorMap = {
    battery: { box: 0x0ea5e9, glow: 0x38f2ff },
    scrap: { box: 0xf59e0b, glow: 0xfde047 },
    medkit: { box: 0x10b981, glow: 0x6ee7b7 },
    metal: { box: 0x64748b, glow: 0xe2e8f0 },
    parts: { box: 0xb45309, glow: 0xfb923c },
    fuel: { box: 0xc2410c, glow: 0xfb923c },
    base_scrap: { box: 0xd97706, glow: 0xfacc15 },
  };
  const cfg = colorMap[type] || colorMap.battery;

  const crateMat = new THREE.MeshStandardMaterial({
    color: cfg.box,
    roughness: type === 'parts' ? 0.38 : 0.45,
    metalness: type === 'metal' || type === 'parts' ? 0.45 : 0.15,
    flatShading: true,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: cfg.glow,
    emissive: cfg.glow,
    emissiveIntensity: 1.35,
    roughness: 0.3,
    flatShading: true,
  });

  const isBarrel = type === 'fuel';
  const box = isBarrel
    ? new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.98, 10), crateMat)
    : new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.95), crateMat);
  box.position.y = 0.68;
  box.castShadow = true;
  group.add(box);

  if (type === 'parts') {
    const gear = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.14, 6),
      MAT.solarMetal
    );
    gear.position.y = 1.12;
    group.add(gear);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
    core.position.y = 1.24;
    group.add(core);
  }

  const band = isBarrel
    ? new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.2, 10), glowMat)
    : new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.18, 1.02), glowMat);
  band.position.y = 0.68;
  group.add(band);

  // Subtle holographic vertical beacon ring so player spots pickups naturally!
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.18, 16),
    new THREE.MeshBasicMaterial({
      color: cfg.glow,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.12;
  group.add(ring);

  return group;
}

// 13b. Safe Extraction Beacon Pad (Mid-Level Return to Base Extraction Point)
export function createExtractionPad() {
  const group = new THREE.Group();

  const padMat = new THREE.MeshStandardMaterial({ color: 0x3a434a, roughness: 0.9, flatShading: true });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.25,
    flatShading: true,
  });
  const flareMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    flatShading: true,
  });

  const slab = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.0, 0.36, 8), padMat);
  slab.position.y = 0.08;
  slab.receiveShadow = true;
  group.add(slab);

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(4.1, 4.75, 24),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.28;
  group.add(innerRing);

  // 4 corner flare pylons
  [
    [-4.3, -4.3],
    [4.3, -4.3],
    [-4.3, 4.3],
    [4.3, 4.3],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.4, 6), MAT.solarMetal);
    post.position.set(px, 0.7, pz);
    post.castShadow = true;
    const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), flareMat);
    bulb.position.set(px, 1.55, pz);
    group.add(post, bulb);
  });

  // Extraction radio relay mast on back edge
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 6.2, 6), MAT.solarMetal);
  mast.position.set(0, 3.1, -4.9);
  mast.castShadow = true;
  const beaconOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), stripeMat);
  beaconOrb.position.set(0, 6.45, -4.9);
  const crossArm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.16), MAT.droneWhite);
  crossArm.position.set(0, 5.2, -4.9);
  group.add(mast, beaconOrb, crossArm);

  group.userData.beaconOrb = beaconOrb;
  return group;
}

// 14. Fortified Military Base at Level End ("Askeri Üs") — drive/walk inside gates to finish level!
export function createMilitaryBase() {
  const group = new THREE.Group();

  const concMat = new THREE.MeshStandardMaterial({ color: 0x6c726c, roughness: 0.94, flatShading: true });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2b333a, roughness: 0.72, metalness: 0.35, flatShading: true });
  const milGreen = new THREE.MeshStandardMaterial({ color: 0x3b4d36, roughness: 0.88, flatShading: true });
  const milRoof = new THREE.MeshStandardMaterial({ color: 0x4c5864, roughness: 0.78, metalness: 0.25, flatShading: true });
  const sandbagMat = new THREE.MeshStandardMaterial({ color: 0xc2aa72, roughness: 0.95, flatShading: true });
  const stripeRed = new THREE.MeshStandardMaterial({ color: 0xd9382d, roughness: 0.55, flatShading: true });
  const stripeWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, flatShading: true });

  // Wide Reinforced Base Asphalt/Concrete Courtyard Pad (local z: +14 down to -34)
  const basePad = new THREE.Mesh(new THREE.BoxGeometry(40, 1.4, 48), MAT.solarMetal);
  basePad.position.set(0, -0.66, -10);
  basePad.receiveShadow = true;
  group.add(basePad);

  // Fortified Gate Bastions & Open Checkpoint Entryway (z = +10, ±6.8m clear driveway!)
  [-11.8, 11.8].forEach((bx) => {
    const bastion = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.2, 4.2), concMat);
    bastion.position.set(bx, 2.6, 10);
    bastion.castShadow = true;
    bastion.receiveShadow = true;
    group.add(bastion);

    // Guard Watchtower rising above gate bastion
    const towerPost = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.4, 3.4), milGreen);
    towerPost.position.set(bx, 7.2, 10);
    towerPost.castShadow = true;
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.4, 4), darkSteel);
    towerRoof.rotation.y = Math.PI / 4;
    towerRoof.position.set(bx, 10.1, 10);
    const towerWindow = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 3.55), MAT.neonAmber);
    towerWindow.position.set(bx, 7.6, 10);
    group.add(towerPost, towerRoof, towerWindow);
  });

  // Overhead Military Checkpoint Gantry Spanning Gate
  const gantry = new THREE.Mesh(new THREE.BoxGeometry(22.4, 2.2, 2.6), darkSteel);
  gantry.position.set(0, 7.6, 10);
  gantry.castShadow = true;
  const greenBanner = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.85, 2.75), MAT.neonGreen);
  greenBanner.position.set(0, 7.6, 10);
  group.add(gantry, greenBanner);

  // Raised Open Striped Barrier Arms at Checkpoint Gate
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.8, 0.22), side < 0 ? stripeRed : stripeWhite);
    arm.position.set(side * 6.8, 3.4, 11.4);
    arm.rotation.z = side * -0.22;
    group.add(arm);
  });

  // Perimeter Concrete Hesco Blast Walls (Left, Right & Rear)
  [-19.2, 19.2].forEach((wx) => {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.4, 44), concMat);
    sideWall.position.set(wx, 2.2, -12);
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    group.add(sideWall);
  });
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(40, 4.8, 2.0), concMat);
  rearWall.position.set(0, 2.4, -33.5);
  rearWall.castShadow = true;
  group.add(rearWall);

  // Left Wing: Military Quonset Barracks + Sandbag Bunker
  const barrack = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.8, 14.0), milGreen);
  barrack.position.set(-12.5, 1.9, -11);
  barrack.castShadow = true;
  barrack.receiveShadow = true;
  const barrackRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.4, 14.4, 12, 1, false, 0, Math.PI),
    milRoof
  );
  barrackRoof.rotation.x = Math.PI / 2;
  barrackRoof.position.set(-12.5, 3.8, -11);
  barrackRoof.castShadow = true;
  group.add(barrack, barrackRoof);

  // Right Wing: Command HQ Bunker + Tall Radar & Comms Mast
  const hq = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.4, 11.5), concMat);
  hq.position.set(12.2, 2.2, -12);
  hq.castShadow = true;
  hq.receiveShadow = true;
  const hqTrim = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.55, 11.7), milGreen);
  hqTrim.position.set(12.2, 4.5, -12);
  const commsMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 7.5, 6), darkSteel);
  commsMast.position.set(12.2, 8.2, -12);
  const dish = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.9, 10), stripeWhite);
  dish.position.set(12.2, 11.5, -12);
  dish.rotation.x = 0.65;
  const mastBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), MAT.neonGreen);
  mastBeacon.position.set(12.2, 12.2, -12);
  group.add(hq, hqTrim, commsMast, dish, mastBeacon);

  // Sandbag Checkpoints inside Gate
  [-6.8, 6.8].forEach((sx) => {
    for (let k = 0; k < 3; k++) {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 2.6), sandbagMat);
      bag.position.set(sx + (sx < 0 ? -1.4 : 1.4), 0.3 + k * 0.55, 5.5);
      bag.castShadow = true;
      group.add(bag);
    }
  });

  // Illuminated Helipad & Safe Courtyard Finish Zone INSIDE the base (z = -6 to -20)
  const heliCircle = new THREE.Mesh(
    new THREE.RingGeometry(4.8, 5.6, 24),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide })
  );
  heliCircle.rotation.x = -Math.PI / 2;
  heliCircle.position.set(0, 0.08, -14);
  const hBarL = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 4.6), MAT.neonAmber);
  hBarL.rotation.x = -Math.PI / 2;
  hBarL.position.set(-1.6, 0.09, -14);
  const hBarR = hBarL.clone();
  hBarR.position.x = 1.6;
  const hBarC = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.9), MAT.neonAmber);
  hBarC.rotation.x = -Math.PI / 2;
  hBarC.position.set(0, 0.09, -14);
  group.add(heliCircle, hBarL, hBarR, hBarC);

  const finishPad = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 16),
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    })
  );
  finishPad.rotation.x = -Math.PI / 2;
  finishPad.position.set(0, 0.06, -4);
  group.add(finishPad);

  // Emissive floodlight beacons instead of frustum-culled PointLights
  // (avoids synchronous WebGL shader recompilation when the base chunk enters/exits frustum)
  const gateBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), MAT.neonGreen);
  gateBeacon.position.set(0, 6.2, 8.5);
  const yardBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6), MAT.neonAmber);
  yardBeacon.position.set(0, 8.5, -14);
  group.add(gateBeacon, yardBeacon);

  return group;
}
export const createSafeOutpost = createMilitaryBase;

// 28. Elevated Alternate Route Stunt Launch Ramp + Landing Apron Markers
export function createLaunchRampVisual(width = 8.6, length = 16.5, heightGain = 3.8) {
  const group = new THREE.Group();
  const slopeAngle = Math.atan2(heightGain, length);
  const deckLen = Math.hypot(length, heightGain);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.4, flatShading: true });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x8a5d3b, roughness: 0.85, flatShading: true });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.45, flatShading: true });

  // Sloped timber & steel ramp deck extending forward toward -Z
  const deckPivot = new THREE.Group();
  deckPivot.rotation.x = slopeAngle;
  group.add(deckPivot);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.36, deckLen), deckMat);
  deck.position.set(0, -0.18, -deckLen * 0.5);
  deck.castShadow = true;
  deck.receiveShadow = true;
  deckPivot.add(deck);

  // Bright warning chevron stripes along ramp surface
  const stripeCount = 5;
  for (let i = 0; i < stripeCount; i++) {
    const z = -deckLen * (0.18 + i * 0.18);
    const s = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.05, 0.55), stripeMat);
    s.position.set(0, 0.015, z);
    deckPivot.add(s);
  }

  // Steel side guard rails along the launch ramp
  [-width * 0.48, width * 0.48].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, deckLen), steelMat);
    rail.position.set(rx, 0.25, -deckLen * 0.5);
    rail.castShadow = true;
    deckPivot.add(rail);
  });

  // Support trusses at the high end & midpoint
  [0.55, 0.96].forEach((t) => {
    const h = heightGain * t + 1.2;
    const pz = -length * t;
    [-width * 0.42, width * 0.42].forEach((px) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.38, h, 0.38), steelMat);
      leg.position.set(px, h * 0.5 - 1.2, pz);
      leg.castShadow = true;
      group.add(leg);
    });
  });

  // Twin illuminated launch lip beacons at top edge
  [-width * 0.48, width * 0.48].forEach((bx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.2, 6), steelMat);
    post.position.set(bx, heightGain + 1.1, -length);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), MAT.neonAmber);
    beacon.position.set(bx, heightGain + 2.35, -length);
    group.add(post, beacon);
  });

  return group;
}

export function createLandingApronMarker(width = 10.6) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x38f2ff, emissive: 0x0ea5e9, emissiveIntensity: 1.4, flatShading: true });

  [-width * 0.5, width * 0.5].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 2.5, 6), postMat);
    post.position.set(px, 1.25, 0);
    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat);
    lamp.position.set(px, 2.7, 0);
    group.add(post, lamp);
  });

  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.85, 1.1),
    new THREE.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, 0.08, -0.6);
  group.add(strip);
  return group;
}

// =========================================================================
// Realistic Survivor Hiding Shelters (Tree, Wooden Cabin, Rock Cave, Tower, Shed)
// =========================================================================

// 15. Big Climbable Shelter Oak Tree (survivor perched safely on thick branch fork!)
export function createHideoutTree() {
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.85, 5.2, 7), MAT.trunk);
  trunk.position.y = 2.6;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // Thick horizontal climbing branch extending toward +Z (road-facing side after rotation)
  const perchBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.7, 6), MAT.trunk);
  perchBranch.rotation.x = Math.PI / 2 - 0.16;
  perchBranch.position.set(0, 3.35, 1.18);
  perchBranch.castShadow = true;
  group.add(perchBranch);

  // Counter branch on opposite side
  const sideBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2.3, 6), MAT.trunk);
  sideBranch.rotation.z = 0.85;
  sideBranch.position.set(-1.1, 3.8, -0.35);
  sideBranch.castShadow = true;
  group.add(sideBranch);

  // Lush high canopy above the perched survivor
  const crownMain = new THREE.Mesh(new THREE.IcosahedronGeometry(3.1, 1), MAT.broadLeaf);
  crownMain.position.set(-0.2, 6.4, -0.3);
  crownMain.scale.set(1.15, 0.82, 1.1);
  crownMain.castShadow = true;
  group.add(crownMain);

  const crownSide = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 1), MAT.broadLeafAlt);
  crownSide.position.set(1.5, 5.4, 0.8);
  crownSide.scale.set(1.05, 0.72, 1.0);
  crownSide.castShadow = true;
  group.add(crownSide);

  return group;
}

// 16. Barricaded Rustic Wooden Forest Cabin (with boarded windows, porch & chimney)
export function createWoodenCabin(withLogBarricade = false) {
  const group = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.9, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4b4340, roughness: 0.92, flatShading: true });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.95, flatShading: true });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    flatShading: true,
  });

  // Main cabin body (front porch faces +Z)
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.0, 3.0, 4.4), wallMat);
  body.position.set(0, 1.5, -0.5);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Pitched A-frame cabin roof
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.55, 5.4, 3), roofMat);
  roof.rotateX(-Math.PI / 2);
  roof.scale.set(1.02, 0.72, 1.0);
  roof.position.set(0, 3.62, -0.2);
  roof.castShadow = true;
  group.add(roof);

  // Stone chimney (emits gentle rising smoke!)
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.2, 0.75), MAT.rockPurple);
  chimney.position.set(-1.55, 4.4, -1.2);
  chimney.castShadow = true;
  group.add(chimney);

  // Wooden front porch deck & support posts
  const porch = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.28, 1.8), MAT.woodLight);
  porch.position.set(0, 0.14, 2.25);
  porch.receiveShadow = true;
  group.add(porch);

  [-2.2, 2.2].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.75, 0.22), MAT.trunk);
    post.position.set(px, 1.5, 2.85);
    post.castShadow = true;
    group.add(post);
  });

  // Recessed dark doorway + half-open door
  const doorway = new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.2, 0.24), interiorMat);
  doorway.position.set(0, 1.24, 1.66);
  group.add(doorway);

  const openDoor = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 0.12), MAT.woodLight);
  openDoor.position.set(-0.92, 1.22, 1.98);
  openDoor.rotation.y = -0.68;
  group.add(openDoor);

  // Boarded-up windows on front facade
  [-1.55, 1.55].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.12), lanternMat);
    win.position.set(wx, 1.75, 1.71);
    group.add(win);
    // Nailed wooden planks barricading the window
    const plank1 = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.18, 0.16), MAT.woodLight);
    plank1.position.set(wx, 1.92, 1.78);
    plank1.rotation.z = 0.12;
    const plank2 = plank1.clone();
    plank2.position.y = 1.55;
    plank2.rotation.z = -0.14;
    group.add(plank1, plank2);
  });

  // Warm porch lantern
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), lanternMat);
  lantern.position.set(1.0, 2.32, 2.12);
  group.add(lantern);

  if (withLogBarricade) {
    // Stacked fallen logs fortifying the porch entrance!
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 3.6, 6), MAT.trunk);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.45 + i * 0.34, 3.15 + (i % 2) * 0.14);
      log.castShadow = true;
      group.add(log);
    }
  }

  return group;
}

// 17. Hillside Rocky Cave Grotto (survivors crouched inside cave mouth!)
export function createRockCave() {
  const group = new THREE.Group();

  const darkCavernMat = new THREE.MeshStandardMaterial({ color: 0x1a1820, roughness: 1.0, flatShading: true });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffc857,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    flatShading: true,
  });

  // Massive faceted cave mound framing a deep opening facing +Z
  const leftWall = createCliffBlock(2.8, 5.2, 5.4);
  leftWall.position.set(-2.55, -0.3, -0.4);
  leftWall.rotation.y = 0.18;
  group.add(leftWall);

  const rightWall = createCliffBlock(2.8, 5.0, 5.4);
  rightWall.position.set(2.55, -0.3, -0.4);
  rightWall.rotation.y = -0.16;
  group.add(rightWall);

  const backWall = createCliffBlock(6.2, 5.6, 2.6);
  backWall.position.set(0, -0.2, -3.2);
  group.add(backWall);

  const roofArch = createCliffBlock(7.2, 2.3, 5.6);
  roofArch.position.set(0, 3.45, -0.6);
  group.add(roofArch);

  // Deep shadow interior slab inside cave
  const shadowMouth = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 3.6), darkCavernMat);
  shadowMouth.position.set(0, 1.6, -1.6);
  group.add(shadowMouth);

  // Accent boulders flanking cave entrance + warm camping lantern on floor
  const b1 = createBoulder(1.05, true);
  b1.position.set(-2.4, 0.35, 2.35);
  const b2 = createBoulder(0.9, false);
  b2.position.set(2.35, 0.3, 2.2);
  group.add(b1, b2);

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.36, 6), lanternMat);
  lantern.position.set(-0.95, 0.24, 1.25);
  group.add(lantern);

  return group;
}

// 18. Wooden Forest Fire Watchtower (elevated platform with stilts, ladder & railing)
export function createWatchtower() {
  const group = new THREE.Group();

  const postGeo = new THREE.BoxGeometry(0.26, 4.8, 0.26);
  [
    [-1.4, 2.4, -1.4],
    [1.4, 2.4, -1.4],
    [-1.4, 2.4, 1.4],
    [1.4, 2.4, 1.4],
  ].forEach(([px, py, pz]) => {
    const post = new THREE.Mesh(postGeo, MAT.trunk);
    post.position.set(px, py, pz);
    post.castShadow = true;
    group.add(post);
  });

  // Diagonal X-bracing
  const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.6, 0.14), MAT.wood);
  brace.position.set(0, 2.1, -1.35);
  brace.rotation.z = 0.56;
  const brace2 = brace.clone();
  brace2.rotation.z = -0.56;
  group.add(brace, brace2);

  // Elevated lookout floor platform (y = 4.2)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.28, 3.6), MAT.woodLight);
  deck.position.y = 4.2;
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Wooden safety railing around deck
  const railH = 5.15;
  const rFront = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.14), MAT.wood);
  rFront.position.set(0, railH, 1.7);
  const rBack = rFront.clone();
  rBack.position.z = -1.7;
  const rLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.6), MAT.wood);
  rLeft.position.set(-1.7, railH, 0);
  const rRight = rLeft.clone();
  rRight.position.x = 1.7;
  group.add(rFront, rBack, rLeft, rRight);

  // Slanted shade canopy roof above lookout
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.22, 4.0), MAT.wood);
  roof.position.set(0, 6.75, 0);
  roof.rotation.x = -0.14;
  roof.castShadow = true;
  group.add(roof);

  // Canopy corner pillars
  [
    [-1.55, 5.5, -1.55],
    [1.55, 5.5, -1.55],
    [-1.55, 5.5, 1.55],
    [1.55, 5.5, 1.55],
  ].forEach(([px, py, pz]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.16), MAT.trunk);
    p.position.set(px, py, pz);
    group.add(p);
  });

  // Wooden access ladder on front-right
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.4, 0.1), MAT.woodLight);
  railL.position.set(0.65, 2.15, 1.85);
  railL.rotation.x = -0.15;
  const railR = railL.clone();
  railR.position.x = 1.3;
  group.add(railL, railR);
  for (let i = 0; i < 8; i++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.08), MAT.woodLight);
    rung.position.set(0.97, 0.55 + i * 0.48, 2.1 - i * 0.072);
    group.add(rung);
  }

  // Red signal cloth tied to front rail so player spots someone is up there!
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.55, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xd9433b, roughness: 0.8, flatShading: true })
  );
  cloth.position.set(-0.95, 4.88, 1.78);
  group.add(cloth);

  return group;
}

// 19. 2035 Grounded Solar Relay Maintenance Shed (barricaded metal utility hut)
export function createSolarShed() {
  const group = new THREE.Group();

  const shedMat = new THREE.MeshStandardMaterial({ color: 0x566470, roughness: 0.72, metalness: 0.25, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2f3840, roughness: 0.8, flatShading: true });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x8f6038, roughness: 0.88, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.8, 3.6), shedMat);
  body.position.set(0, 1.4, -0.4);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Slanted roof + practical solar array
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.24, 4.1), MAT.solarMetal);
  roof.position.set(0, 2.95, -0.4);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  group.add(roof);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 2.2), MAT.solarPanel);
  panel.position.set(0, 3.12, -0.4);
  panel.rotation.x = 0.14;
  group.add(panel);

  // Half-open maintenance doorway facing +Z
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.2), doorMat);
  door.position.set(0, 1.12, 1.38);
  group.add(door);

  // Barricade supply crates stacked beside door
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 0.9), crateMat);
  c1.position.set(-1.45, 0.45, 1.85);
  c1.rotation.y = 0.25;
  c1.castShadow = true;
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.9), crateMat);
  c2.position.set(1.45, 0.42, 1.9);
  c2.rotation.y = -0.2;
  c2.castShadow = true;
  group.add(c1, c2);

  // Modest amber service beacon on corner of roof (realistic utility light)
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.28, 6), MAT.neonAmber);
  beacon.position.set(1.9, 3.25, 1.2);
  group.add(beacon);

  return group;
}

// 15. Fallen Forest Log partially encroaching onto the patika (Moodboard fallen timber!)
export function createFallenLog(length = 4.2, radius = 0.44) {
  const group = new THREE.Group();

  const mainLog = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.86, radius, length, 7),
    MAT.trunk
  );
  mainLog.rotation.z = Math.PI / 2;
  mainLog.position.y = radius * 0.72;
  mainLog.castShadow = true;
  mainLog.receiveShadow = true;
  group.add(mainLog);

  // Light wood cut-end caps
  const capGeo = new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 0.06, 7);
  const capL = new THREE.Mesh(capGeo, MAT.woodLight);
  capL.rotation.z = Math.PI / 2;
  capL.position.set(-length * 0.5, radius * 0.72, 0);
  const capR = new THREE.Mesh(capGeo, MAT.woodLight);
  capR.rotation.z = Math.PI / 2;
  capR.position.set(length * 0.5, radius * 0.72, 0);
  group.add(capL, capR);

  // Broken branch stub + tiny moss patch for visual readability
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 1.05, 5), MAT.trunk);
  stub.position.set(length * 0.16, radius * 1.35, 0.15);
  stub.rotation.set(0.25, 0, -0.58);
  stub.castShadow = true;
  group.add(stub);

  const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), MAT.rockGrassCap);
  moss.scale.set(1.5, 0.45, 0.9);
  moss.position.set(-length * 0.18, radius * 1.42, 0.04);
  group.add(moss);

  return group;
}

// 16. Flat Low-Poly Trail Stone (Moodboard stepping/gravel stones for rough rocky stretches)
const _FLAT_STONE_GEO = markShared(new THREE.CylinderGeometry(0.82, 1.0, 0.26, 6));
export function createFlatTrailStone(radius = 0.7, purpleTint = false) {
  const mesh = new THREE.Mesh(_FLAT_STONE_GEO, purpleTint ? MAT.rockPurple : MAT.rockLight);
  mesh.scale.set(radius, 1, radius);
  mesh.position.y = 0.06;
  mesh.receiveShadow = true;
  return mesh;
}

// 17. Glossy Mud Puddle & Edge Reeds (visually telegraphs boggy mud pits on the patika!)
export function createMudPuddle(rx = 2.4, rz = 4.6) {
  const group = new THREE.Group();

  const puddleGeo = new THREE.CircleGeometry(1, 10);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddle = new THREE.Mesh(puddleGeo, MAT.mudWater);
  puddle.scale.set(rx, 1, rz);
  puddle.position.y = 0.08;
  puddle.receiveShadow = true;
  group.add(puddle);

  // Small mossy stones & reeds framing the puddle edge
  const reedGeo = new THREE.ConeGeometry(0.08, 0.65, 4);
  reedGeo.translate(0, 0.32, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const reed = new THREE.Mesh(reedGeo, MAT.reedGreen);
    reed.position.set(Math.cos(a) * rx * 0.92, 0.02, Math.sin(a) * rz * 0.85);
    reed.rotation.set((Math.sin(i * 2.1)) * 0.18, a, (Math.cos(i * 1.7)) * 0.18);
    group.add(reed);
  }

  return group;
}

// 18. Rusted Wrecked Car ("Hurda Araba" — pickup / sedan / van variants)
export function createWreckedCar(variant = 0, paintHex = 0x8b4a32) {
  // Yeni ayrıntılı, tek çizim çağrılı hurda araç modeli (roadside.js)
  const type = ['sedan', 'hatch', 'pickup'][((variant % 3) + 3) % 3];
  return createAbandonedCar({ type, paint: paintHex, condition: 'wreck' });
}

// 19. Oil Barrel Cluster (destructible light prop)
export function createOilBarrelCluster(count = 3) {
  const group = new THREE.Group();
  const colors = [0xd64c3b, 0x27948d, 0xe08d22, 0x4b5563];
  const coords = [
    [-0.45, 0.52, 0.15],
    [0.45, 0.52, -0.15],
    [0.0, 0.52, 0.62],
    [-0.1, 1.48, 0.2],
  ];
  for (let i = 0; i < Math.min(count, coords.length); i++) {
    const mat = new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.72, flatShading: true });
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 1.02, 8), mat);
    barrel.position.set(coords[i][0], coords[i][1], coords[i][2]);
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    group.add(barrel);
  }
  return group;
}

// 20. Wooden Crate & Pallet Barricade (destructible by any moving vehicle)
export function createCrateBarricade() {
  const group = new THREE.Group();
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), MAT.wood);
  c1.position.set(-0.65, 0.45, 0);
  c1.rotation.y = 0.2;
  c1.castShadow = true;
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), MAT.woodLight);
  c2.position.set(0.62, 0.42, 0.14);
  c2.rotation.y = -0.25;
  c2.castShadow = true;
  const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.75, 0.8), MAT.wood);
  c3.position.set(0.05, 1.25, 0.05);
  c3.rotation.y = 0.4;
  c3.castShadow = true;
  group.add(c1, c2, c3);
  return group;
}

// 21. Heavy Spike & Hazard Barricade (Upgrade-gated: Snow Plow or Armored Doors!)
export function createSpikeBarricade(width = 3.8) {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.65, metalness: 0.4, flatShading: true });
  const warnMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, flatShading: true });

  const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.38, 0.34), warnMat);
  beam.position.y = 0.85;
  beam.castShadow = true;
  group.add(beam);

  const baseBeam = new THREE.Mesh(new THREE.BoxGeometry(width * 0.95, 0.28, 0.42), steelMat);
  baseBeam.position.y = 0.22;
  baseBeam.castShadow = true;
  group.add(baseBeam);

  // Crossed heavy timber/steel spikes
  for (let i = -1; i <= 1; i++) {
    const x = i * (width * 0.32);
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.45, 0.22), steelMat);
    s1.position.set(x, 0.65, 0);
    s1.rotation.x = 0.55;
    s1.castShadow = true;
    const s2 = s1.clone();
    s2.rotation.x = -0.55;
    group.add(s1, s2);
  }
  return group;
}

// 22. Chained Steel Gate Barrier (Upgrade-gated: Front Winch or Snow Plow!)
export function createChainedGateBarrier(width = 4.6) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.35, flatShading: true });
  const barMat = new THREE.MeshStandardMaterial({ color: 0xd9433b, roughness: 0.5, flatShading: true });

  [-width * 0.46, width * 0.46].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.55, 6), postMat);
    post.position.set(px, 0.78, 0);
    post.castShadow = true;
    group.add(post);
  });
  const gateBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, 0.24), barMat);
  gateBar.position.y = 0.95;
  gateBar.castShadow = true;
  const chain = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, 0.1, 0.3), MAT.neonAmber);
  chain.position.y = 0.95;
  group.add(gateBar, chain);
  return group;
}

// 23. Tire Stack & Water Tower (environmental color props)
export function createTireStack() {
  const group = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.92, flatShading: true });
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 6, 10), tireMat);
    t.rotation.x = Math.PI / 2;
    t.position.set((i % 2) * 0.08, 0.18 + i * 0.31, (i % 2) * -0.05);
    t.castShadow = true;
    group.add(t);
  }
  return group;
}

export function createWaterTower() {
  const group = new THREE.Group();
  const legGeo = new THREE.BoxGeometry(0.24, 5.2, 0.24);
  [
    [-1.1, -1.1],
    [1.1, -1.1],
    [-1.1, 1.1],
    [1.1, 1.1],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, MAT.trunk);
    leg.position.set(lx, 2.5, lz);
    leg.castShadow = true;
    group.add(leg);
  });
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 2.6, 10), MAT.woodLight);
  tank.position.y = 6.2;
  tank.castShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.35, 10), MAT.rockPurple);
  roof.position.y = 8.15;
  roof.castShadow = true;
  group.add(tank, roof);
  return group;
}

// 24. Broken Road Asphalt Slabs & Pothole Warning Stones (trail degradation dressing)
export function createBrokenRoadSlab(w = 2.4, d = 1.6) {
  const group = new THREE.Group();
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x5c5b60, roughness: 0.95, flatShading: true });
  const s1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.16, d * 0.6), slabMat);
  s1.position.set(-w * 0.22, 0.06, -d * 0.15);
  s1.rotation.set(0.14, 0.18, -0.12);
  s1.receiveShadow = true;
  const s2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.14, d * 0.52), slabMat);
  s2.position.set(w * 0.26, 0.05, d * 0.18);
  s2.rotation.set(-0.16, -0.22, 0.14);
  s2.receiveShadow = true;
  group.add(s1, s2);
  return group;
}

// 25. Scenic Valley Pond Water Surface + Reeds & Shore Stones
export function createPondVisual(rx, rz) {
  const group = new THREE.Group();
  const geo = new THREE.CircleGeometry(1, 20);
  geo.rotateX(-Math.PI / 2);
  geo.scale(rx * 0.94, 1, rz * 0.94);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2f8fb0,
    roughness: 0.16,
    metalness: 0.35,
    transparent: true,
    opacity: 0.84,
    flatShading: true,
  });
  const surface = new THREE.Mesh(geo, waterMat);
  surface.receiveShadow = true;
  group.add(surface);

  // Shore reeds & smooth boulders around edge
  const reedGeo = new THREE.ConeGeometry(0.09, 0.85, 4);
  reedGeo.translate(0, 0.42, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const px = Math.cos(a) * rx * 0.92;
    const pz = Math.sin(a) * rz * 0.92;
    const reed = new THREE.Mesh(reedGeo, MAT.reedGreen);
    reed.position.set(px, -0.05, pz);
    reed.rotation.set(Math.sin(i) * 0.15, a, Math.cos(i) * 0.15);
    group.add(reed);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const stone = createBoulder(0.75 + (i % 3) * 0.25, i % 2 === 0);
    stone.position.set(Math.cos(a) * rx * 0.96, 0.05, Math.sin(a) * rz * 0.96);
    group.add(stone);
  }
  return { group, surface, waterMat };
}

// 26. Scenic Mountain Stream Surface
export function createStreamVisual(lengthX = 72, widthZ = 9, meanderOffsetFn = null) {
  const geo = new THREE.PlaneGeometry(lengthX, widthZ, 36, 6);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const baseY = new Float32Array(pos.count);
  // Uçlara doğru suyu daralt: arazi oyuğu ±32m'den sonra yumuşadığı için düz kesik dikdörtgen uç
  // yerine doğal sivri bir dere ağzı oluşur (taper 0.62*L/2 → 0.8*L/2).
  const halfL = lengthX * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const ax = Math.abs(vx);
    const tt = THREE.MathUtils.clamp((ax - halfL * 0.62) / (halfL * 0.18), 0, 1);
    const taper = 1 - tt * tt * (3 - 2 * tt);
    let vz = pos.getZ(i) * Math.max(0.04, taper);
    if (meanderOffsetFn) vz += meanderOffsetFn(vx);
    pos.setZ(i, vz);
    // Daralan uçlar hafifçe aşağı insin, yamaca gömülsün
    pos.setY(i, pos.getY(i) - (1 - taper) * 0.5);
    baseY[i] = pos.getY(i);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3aa6c8,
    roughness: 0.18,
    metalness: 0.3,
    transparent: true,
    opacity: 0.84,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, baseY };
}

// 27. Cliffside Animated Waterfall (rock ledge + cascading water strips + plunge foam)
export function createWaterfallVisual(width = 4.2, height = 20) {
  const group = new THREE.Group();
  const tilt = -0.26; // Top leans backward (-Z) into the valley cliff wall; bottom cascades forward (+Z) into pond
  const topBackZ = -height * 0.5 * Math.sin(Math.abs(tilt));
  const botFwdZ = height * 0.5 * Math.sin(Math.abs(tilt));

  // Natural upper canyon spill notch & rocky overhang embedded in valley wall
  const spillNotch = createCliffBlock(width * 1.9, 4.2, 4.4);
  spillNotch.position.set(0, height - 0.4, topBackZ - 2.1);
  group.add(spillNotch);

  // Flanking canyon rock buttresses welded into the valley wall slope on both sides
  for (let i = 0; i < 4; i++) {
    const u = i / 3;
    const y = THREE.MathUtils.lerp(1.2, height * 0.84, u);
    const z = THREE.MathUtils.lerp(botFwdZ - 0.8, topBackZ - 1.6, u);
    const s = 1.7 - u * 0.35;
    const rockL = createBoulder(s, i % 2 === 0);
    rockL.position.set(-width * 0.68, y, z);
    const rockR = createBoulder(s * 0.94, i % 2 === 1);
    rockR.position.set(width * 0.68, y, z);
    group.add(rockL, rockR);
  }

  // Backing wet rock chute slightly behind water sheet so no air gap ever shows
  const wetWall = new THREE.Mesh(
    new THREE.BoxGeometry(width * 1.18, height + 1.4, 2.2),
    MAT.rockSlate
  );
  wetWall.position.set(0, height * 0.5, -1.05);
  wetWall.rotation.x = tilt;
  wetWall.receiveShadow = true;
  group.add(wetWall);

  // Inclined cascading water sheet + animated white foam streaks
  const fallGroup = new THREE.Group();
  fallGroup.position.set(0, height * 0.5, 0.25);
  fallGroup.rotation.x = tilt;
  group.add(fallGroup);

  const fallMat = new THREE.MeshStandardMaterial({
    color: 0x4cc9f0,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.38,
    roughness: 0.14,
    transparent: true,
    opacity: 0.85,
    flatShading: true,
  });
  const fallMesh = new THREE.Mesh(new THREE.BoxGeometry(width, height + 0.6, 0.52), fallMat);
  fallGroup.add(fallMesh);

  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xe0f7ff,
    transparent: true,
    opacity: 0.82,
  });
  const foamStreaks = [];
  for (let i = 0; i < 4; i++) {
    const streak = new THREE.Mesh(new THREE.BoxGeometry(width * 0.18, height * 0.26, 0.24), foamMat);
    streak.position.set((i - 1.5) * (width * 0.24), 0, 0.34);
    fallGroup.add(streak);
    foamStreaks.push({ mesh: streak, phase: i * 0.27, height });
  }

  // Plunge foam ring directly on the pond water surface at cliff toe
  const plungeFoam = new THREE.Mesh(
    new THREE.RingGeometry(width * 0.38, width * 0.95, 18),
    new THREE.MeshBasicMaterial({ color: 0xe0f7ff, side: THREE.DoubleSide, transparent: true, opacity: 0.68 })
  );
  plungeFoam.rotation.x = -Math.PI / 2;
  plungeFoam.position.set(0, 0.4, botFwdZ + 0.95);
  group.add(plungeFoam);

  return { group, fallMat, foamStreaks, plungeFoam };
}

// 19. Hurdacı Kaya's Fortified Roadside Barter Stall / Mobile Workshop Outpost
export function createTraderOutpost() {
  const group = new THREE.Group();

  const tarpA = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.82, flatShading: true, side: THREE.DoubleSide });
  const tarpB = new THREE.MeshStandardMaterial({ color: 0x1d706b, roughness: 0.82, flatShading: true, side: THREE.DoubleSide });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.88, flatShading: true });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f2428, roughness: 0.92, flatShading: true });
  const redFlagMat = new THREE.MeshStandardMaterial({ color: 0xd64c3b, roughness: 0.75, flatShading: true });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 4.2), MAT.woodLight);
  deck.position.set(0, 0.12, -0.2);
  deck.receiveShadow = true;
  group.add(deck);

  const postGeo = new THREE.BoxGeometry(0.24, 3.25, 0.24);
  [
    [-2.45, 1.65, -1.9],
    [2.45, 1.65, -1.9],
    [-2.45, 1.82, 1.55],
    [2.45, 1.82, 1.55],
  ].forEach(([px, py, pz]) => {
    const post = new THREE.Mesh(postGeo, MAT.trunk);
    post.position.set(px, py, pz);
    post.castShadow = true;
    group.add(post);
  });

  // Striped ochre & teal slanted canvas awning
  for (let i = 0; i < 5; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 4.35), i % 2 === 0 ? tarpA : tarpB);
    strip.position.set(-2.32 + i * 1.16, 3.38, -0.15);
    strip.rotation.x = -0.13;
    strip.castShadow = true;
    group.add(strip);
  }

  // Front wooden barter counter (facing +Z toward the valley road!)
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.02, 0.88), benchMat);
  counter.position.set(0, 0.72, 1.25);
  counter.castShadow = true;
  counter.receiveShadow = true;
  group.add(counter);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.12, 1.04), MAT.woodLight);
  counterTop.position.set(0, 1.26, 1.25);
  counterTop.castShadow = true;
  group.add(counterTop);

  // Salvage parts & lanterns on counter
  const partCrate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.5), MAT.solarMetal);
  partCrate.position.set(-1.1, 1.52, 1.22);
  partCrate.rotation.y = 0.2;
  const batteryProp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.32), MAT.neonCyan);
  batteryProp.position.set(1.15, 1.53, 1.22);
  const lanternL = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), MAT.neonAmber);
  lanternL.position.set(-1.72, 2.72, 1.55);
  const lanternR = lanternL.clone();
  lanternR.position.x = 1.72;
  group.add(partCrate, batteryProp, lanternL, lanternR);

  // Back supply crates & stacked monster tires
  const backCrateL = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.1, 1.05), benchMat);
  backCrateL.position.set(-1.75, 0.78, -1.25);
  backCrateL.castShadow = true;
  const backCrateR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 1.0), MAT.solarMetal);
  backCrateR.position.set(1.78, 0.92, -1.25);
  backCrateR.castShadow = true;
  group.add(backCrateL, backCrateR);

  for (let t = 0; t < 3; t++) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.2, 6, 10), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(-3.1, 0.22 + t * 0.36, 0.45);
    tire.castShadow = true;
    group.add(tire);
  }

  // Tall glowing amber beacon mast + pennant flag
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 5.4, 6), MAT.solarMetal);
  mast.position.set(2.55, 2.7, 1.55);
  mast.castShadow = true;
  const beaconOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), MAT.neonAmber);
  beaconOrb.position.set(2.55, 5.55, 1.55);
  const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.25, 3), redFlagMat);
  pennant.rotation.z = -Math.PI / 2;
  pennant.position.set(3.15, 4.9, 1.55);
  group.add(mast, beaconOrb, pennant);

  const fire = createCampfire();
  fire.position.set(3.55, 0, 0.2);
  group.add(fire);

  return { group, beaconOrb, flame: fire.getObjectByName('campfireFlame') };
}
