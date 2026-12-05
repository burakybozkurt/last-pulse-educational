import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Zombi çizim çağrısı birleştirme: bir zombi ~20 ayrı parçadan (bacak, ayakkabı, omuz, kol, pençe, kafa,
// kaş, çene, ağız, göz bebekleri, saç...) oluşuyordu ve her parça ayrı bir çizim çağrısıydı. Aynı eklemle
// birlikte hareket eden parçalar (her bacak, her kol, kafa, gövde) tek bir köşe-renkli (vertex color)
// geometride birleştirilir. Parlayan gözler aynı malzemeyle tek parçada toplanır. Saydam, metalik veya
// ışık saçan (emissive) parçalar olduğu gibi bırakılır. Sonuç: zombi başına ~20 yerine ~7 çizim çağrısı.

const _inv = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _hsl = { h: 0, s: 0, l: 0 };

function bodyMergeable(mat) {
  if (!mat || Array.isArray(mat) || mat.transparent || mat.map) return false;
  if (mat.isMeshBasicMaterial) return mat.color.getHSL(_hsl).l < 0.22; // koyu, ışıksız detaylar (göz bebeği, ağız)
  if (!mat.isMeshStandardMaterial) return false;
  if (mat.metalness > 0.2) return false;
  if (mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0) return false;
  return true;
}

function prepGeo(mesh, withColor) {
  let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  _m.multiplyMatrices(_inv, mesh.matrixWorld);
  g.applyMatrix4(_m);
  if (withColor) {
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    const c = mesh.material.color;
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return g;
}

/**
 * createZombieMeshParts sonucunu yerinde sadeleştirir. parts.skinMat/shirtMat yeni gövde malzemesini
 * gösterir (vuruş parlaması ve Pyro kızarması emissive üzerinden çalışmaya devam eder).
 */
export function mergeZombieParts(parts) {
  if (!parts || parts.isQuadruped || !parts.pivot) return parts;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, flatShading: true });
  const animated = new Set([parts.legL, parts.legR, parts.armL, parts.armR, parts.head, parts.stunStars].filter(Boolean));
  const nodes = [parts.pivot, parts.legL, parts.legR, parts.armL, parts.armR, parts.head].filter(Boolean);
  const oldMats = new Set([parts.skinMat, parts.shirtMat].filter(Boolean));
  parts.group.updateMatrixWorld(true);

  for (const node of nodes) {
    _inv.copy(node.matrixWorld).invert();
    const body = [];
    const byMat = new Map();
    const visit = (o) => {
      for (const c of o.children) {
        if (animated.has(c) || !c.visible) continue;
        if (c.isMesh) {
          if (bodyMergeable(c.material)) body.push(c);
          else if (c.children.length === 0 && !c.material.transparent && !Array.isArray(c.material)) {
            if (!byMat.has(c.material)) byMat.set(c.material, []);
            byMat.get(c.material).push(c);
          }
          if (c.children.length) visit(c);
        } else if (!c.isLight && !c.isSprite) {
          visit(c); // sabit alt grup (ör. kalkan)
        }
      }
    };
    visit(node);

    const removeMesh = (mesh) => {
      // Birleşmeyen çocuklar (ör. saydam vizör) dünya konumunu koruyarak düğüme taşınır
      for (const ch of [...mesh.children]) {
        if (!ch.isMesh || !body.includes(ch)) node.attach(ch);
      }
      mesh.parent?.remove(mesh);
    };

    if (body.length >= 2) {
      const geos = body.map((m) => prepGeo(m, true));
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (merged) {
        const mesh = new THREE.Mesh(merged, bodyMat);
        // Gölgeyi gövde verir; kafanın küçük gölgesi gölge geçişinde ayrı bir çizim çağrısıydı
        mesh.castShadow = node !== parts.head && body.some((m) => m.castShadow);
        body.forEach((m) => {
          if (m.material !== bodyMat && !m.material.userData?.shared) oldMats.add(m.material);
          removeMesh(m);
        });
        node.add(mesh);
      }
    } else if (body.length === 1) {
      // Tek parça: yine de gövde malzemesine geçir ki vuruş parlaması her yerde aynı çalışsın
      const m = body[0];
      const g = prepGeo(m, true);
      const mesh = new THREE.Mesh(g, bodyMat);
      mesh.castShadow = m.castShadow;
      if (!m.material.userData?.shared) oldMats.add(m.material);
      removeMesh(m);
      node.add(mesh);
    }

    for (const [mat, list] of byMat) {
      if (list.length < 2) continue;
      const geos = list.map((m) => prepGeo(m, false));
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = list.some((m) => m.castShadow);
      list.forEach((m) => m.parent?.remove(m));
      node.add(mesh);
    }
  }

  // Artık hiçbir parçada kullanılmayan, zombiye özel eski malzemeler
  const inUse = new Set();
  parts.group.traverse((o) => {
    if (o.material) inUse.add(o.material);
  });
  oldMats.forEach((m) => {
    if (m !== parts.throatMat && !inUse.has(m) && !m.userData?.shared) m.dispose();
  });
  parts.skinMat = bodyMat;
  parts.shirtMat = bodyMat;
  parts.bodyMat = bodyMat;
  parts.jaw = null;
  parts.mouth = null;
  return parts;
}
