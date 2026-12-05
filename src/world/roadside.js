import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markShared } from '../utils/dispose.js';

// Yol kenarı dekoru: terk edilmiş arabalar, yıkık kulübeler ve sokak lambaları.
// Her model, yüz başına hafif renk sapması ve zemine yakın "ortam gölgesi" taşıyan tek bir
// vertex-renkli geometriye birleştirilir → model başına tek çizim çağrısı, dokusuz ama zengin görünüm.

export const SHARED_MAT = markShared(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

export class MeshBuilder {
  /** tags: true ise her parçaya 'aTag' (float) köşe niteliği yazılır (shader animasyonu için) */
  constructor(rand = Math.random, { tags = false } = {}) {
    this.rand = rand;
    this.parts = [];
    this.tags = tags;
  }

  /** geo: yeni oluşturulmuş geometri (burada tüketilir ve dispose edilir) */
  add(geo, hex, o = {}) {
    const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, jitter = 0.07 } = o;
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _s.set(sx, sy, sz);
    _p.set(x, y, z);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    _c.setHex(hex);
    for (let t = 0; t < n; t += 3) {
      const k = 1 + (this.rand() - 0.5) * 2 * jitter;
      for (let v = 0; v < 3 && t + v < n; v++) {
        col[(t + v) * 3] = _c.r * k;
        col[(t + v) * 3 + 1] = _c.g * k;
        col[(t + v) * 3 + 2] = _c.b * k;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (this.tags) g.setAttribute('aTag', new THREE.BufferAttribute(new Float32Array(n).fill(o.tag || 0), 1));
    this.parts.push(g);
    return this;
  }

  box(w, h, d, hex, o) {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, o);
  }

  /** Üst yüzü daralan kutu (araç kabini, lamba başlığı) */
  taperBox(w, h, d, hex, { kx = 0.85, kzF = 0.75, kzB = 0.85, ...o } = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0) {
        pos.setX(i, pos.getX(i) * kx);
        const zz = pos.getZ(i);
        pos.setZ(i, zz < 0 ? zz * kzF : zz * kzB);
      }
    }
    return this.add(g, hex, o);
  }

  cyl(rt, rb, h, seg, hex, o) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), hex, o);
  }

  /** Birleştir; aoHeight > 0 ise zemine yakın köşeleri karart */
  build({ aoHeight = 0.9, aoMin = 0.62 } = {}) {
    const merged = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    if (aoHeight > 0) {
      const pos = merged.attributes.position;
      const col = merged.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        const t = THREE.MathUtils.clamp(pos.getY(i) / aoHeight, 0, 1);
        const k = aoMin + (1 - aoMin) * t * t * (3 - 2 * t);
        col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
      }
    }
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return merged;
  }
}

function mixHex(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}

// ───────────────────────────────── ARAÇLAR ─────────────────────────────────

const CAR_TYPES = {
  sedan: { L: 4.3, W: 1.78, H: 0.6, cabL: 2.15, cabH: 0.56, cabZ: 0.15, kzF: 0.62, kzB: 0.78 },
  hatch: { L: 3.85, W: 1.72, H: 0.62, cabL: 2.05, cabH: 0.6, cabZ: 0.42, kzF: 0.66, kzB: 0.95 },
  pickup: { L: 4.95, W: 1.88, H: 0.72, cabL: 1.55, cabH: 0.62, cabZ: -0.42, kzF: 0.7, kzB: 0.98 },
  van: { L: 4.6, W: 1.9, H: 1.62, cabL: 0, cabH: 0, cabZ: 0, kzF: 1, kzB: 1 },
  police: { L: 4.4, W: 1.8, H: 0.6, cabL: 2.15, cabH: 0.56, cabZ: 0.15, kzF: 0.62, kzB: 0.78 },
};
export const CAR_TYPE_IDS = Object.keys(CAR_TYPES);

/**
 * Terk edilmiş araç modeli (ön yüz -z). condition: 'abandoned' | 'wreck' | 'burned'
 * Tek Mesh döner; userData.halfLen çarpışma dairelerini yerleştirmek için kullanılır.
 */
export function createAbandonedCar({ type = 'sedan', paint = 0x8b4a32, condition = 'abandoned', rand = Math.random } = {}) {
  const spec = CAR_TYPES[type] || CAR_TYPES.sedan;
  const b = new MeshBuilder(rand);
  const burned = condition === 'burned';
  const wreck = condition === 'wreck';
  const { L, W } = spec;
  const clear = 0.3;

  let body = burned ? mixHex(paint, 0x2e2a27, 0.72) : mixHex(paint, 0x9a8f7a, condition === 'abandoned' ? 0.18 : 0.34);
  if (type === 'police' && !burned) body = 0xe8ebee;
  const rust = burned ? 0x4a3326 : 0x7a3f22;
  const dark = burned ? 0x141210 : 0x1d2125;
  const trim = burned ? 0x2a2522 : 0x3a3f44;
  const glass = burned ? 0x121110 : wreck && rand() < 0.5 ? 0x8fa3ad : 0x24313b;
  const tire = 0x17191c;

  // Gövde + etek + tamponlar
  const bodyH = type === 'van' ? spec.H : spec.H;
  const bodyY = clear + bodyH / 2;
  if (type === 'van') {
    b.taperBox(W, bodyH, L, body, { y: bodyY, kx: 0.95, kzF: 0.9, kzB: 0.99, jitter: 0.05 });
    // Ön cam ve yan pencere şeridi
    b.box(W * 0.88, 0.5, 0.06, glass, { y: clear + bodyH - 0.38, z: -L / 2 + 0.2, rx: -0.25, jitter: 0.03 });
    b.box(W + 0.02, 0.42, L * 0.55, glass, { y: clear + bodyH - 0.42, z: 0.15, jitter: 0.03 });
    b.box(W * 0.96, 0.08, L * 0.92, mixHex(body, 0x000000, 0.2), { y: clear + bodyH + 0.03 });
  } else {
    b.box(W, bodyH, L, body, { y: bodyY, jitter: 0.05 });
    // Kaput eğimi: ön üst kenarı yumuşatan ince eğik plaka
    b.box(W * 0.98, 0.08, L * 0.24, body, { y: clear + bodyH + 0.0, z: -L / 2 + L * 0.12, rx: 0.12, jitter: 0.05 });
  }
  b.box(W + 0.03, 0.13, L - 0.5, dark, { y: clear + 0.07, jitter: 0.04 });
  b.box(W + 0.06, 0.2, 0.2, trim, { y: clear + 0.12, z: -L / 2 - 0.06, rz: wreck ? 0.12 : 0 });
  b.box(W + 0.06, 0.2, 0.2, trim, { y: clear + 0.12, z: L / 2 + 0.06 });
  // Izgara + farlar + stoplar
  b.box(W * 0.46, 0.18, 0.04, dark, { y: clear + bodyH * 0.62, z: -L / 2 - 0.01 });
  const headOn = !burned && !(wreck && rand() < 0.5);
  [-1, 1].forEach((s) => {
    b.box(0.3, 0.13, 0.05, headOn && (s > 0 || rand() < 0.7) ? 0xe7e2c6 : 0x2a2a2a, {
      x: s * (W / 2 - 0.26),
      y: clear + bodyH * 0.62,
      z: -L / 2 - 0.01,
      jitter: 0.02,
    });
    b.box(0.26, 0.14, 0.05, burned ? 0x2a1a16 : 0x8a1c1c, { x: s * (W / 2 - 0.22), y: clear + bodyH * 0.7, z: L / 2 + 0.01, jitter: 0.03 });
  });

  // Kabin (camlı sera + tavan + B direği)
  const top = clear + bodyH;
  if (spec.cabL > 0) {
    const { cabL, cabH, cabZ, kzF, kzB } = spec;
    b.taperBox(W * 0.9, cabH, cabL, glass, { y: top + cabH / 2, z: cabZ, kx: 0.84, kzF, kzB, jitter: 0.03 });
    const roofW = W * 0.9 * 0.84;
    const roofL = cabL * ((kzF + kzB) / 2);
    const crush = wreck ? -0.12 - rand() * 0.12 : 0;
    b.box(roofW + 0.04, 0.07, roofL + 0.04, body, {
      y: top + cabH + 0.03 + crush,
      z: cabZ + (cabL / 2) * (kzB - kzF) * 0.5,
      rz: wreck ? (rand() - 0.5) * 0.12 : 0,
      jitter: 0.04,
    });
    b.taperBox(W * 0.9 + 0.02, cabH * 0.96, 0.13, body, { y: top + cabH / 2, z: cabZ + cabL * 0.06, kx: 0.84, kzF: 1, kzB: 1 });
    // Aynalar
    [-1, 1].forEach((s) => b.box(0.14, 0.1, 0.08, body, { x: s * (W / 2 + 0.05), y: top + 0.12, z: cabZ - cabL * 0.42 }));
  }

  // Pikap kasası
  if (type === 'pickup') {
    const bedZ0 = spec.cabZ + spec.cabL / 2 + 0.08;
    const bedL = L / 2 - bedZ0;
    const bedC = bedZ0 + bedL / 2;
    [-1, 1].forEach((s) => b.box(0.08, 0.38, bedL, body, { x: s * (W / 2 - 0.04), y: top + 0.19, z: bedC }));
    b.box(W, 0.38, 0.08, body, { y: top + 0.19, z: L / 2 - 0.04, rx: wreck ? 0.5 : 0 });
    b.box(W - 0.16, 0.04, bedL, dark, { y: top + 0.02, z: bedC });
    // Kasada eşya: varil / çuval
    if (rand() < 0.7) b.cyl(0.26, 0.26, 0.62, 9, rand() < 0.5 ? 0x2f5d7c : 0x9b3a2a, { x: -0.35, y: top + 0.33, z: bedC + 0.2 });
    if (rand() < 0.6) b.box(0.55, 0.32, 0.45, 0x8a7356, { x: 0.38, y: top + 0.18, z: bedC - 0.3, ry: 0.3 });
  }

  // Polis tepe lambası + kapı şeridi
  if (type === 'police' && !burned) {
    const roofY = top + spec.cabH + 0.1;
    b.box(0.5, 0.09, 0.2, 0xc81e1e, { x: -0.27, y: roofY, z: spec.cabZ, jitter: 0.02 });
    b.box(0.5, 0.09, 0.2, 0x1e4fd8, { x: 0.27, y: roofY, z: spec.cabZ, jitter: 0.02 });
    [-1, 1].forEach((s) => b.box(0.02, 0.2, L * 0.62, 0x1a2a52, { x: s * (W / 2 + 0.005), y: clear + bodyH * 0.55, jitter: 0.02 }));
  }

  // Pas lekeleri
  const patches = burned ? 5 : wreck ? 4 : 2;
  for (let i = 0; i < patches; i++) {
    const s = rand() < 0.5 ? -1 : 1;
    b.box(0.02, 0.18 + rand() * 0.2, 0.3 + rand() * 0.6, rust, {
      x: s * (W / 2 + 0.008),
      y: clear + 0.15 + rand() * (bodyH - 0.3),
      z: (rand() - 0.5) * (L - 1.2),
      jitter: 0.12,
    });
  }
  if (!burned && rand() < 0.6) {
    b.box(W * 0.5, 0.02, 0.5 + rand() * 0.4, rust, { x: (rand() - 0.5) * 0.5, y: top + 0.01, z: -L / 2 + 0.7, jitter: 0.12 });
  }

  // Tekerlekler: patlak / eksik / yanmış jant
  const wheelR = type === 'van' || type === 'pickup' ? 0.4 : 0.36;
  const missing = wreck && rand() < 0.55 ? Math.floor(rand() * 4) : -1;
  const flat = !burned && missing < 0 && rand() < 0.45 ? Math.floor(rand() * 4) : -1;
  const wheelPos = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  wheelPos.forEach(([sx, sz], idx) => {
    const wx = sx * (W / 2 - 0.1);
    const wz = sz * (L / 2 - 0.82);
    if (idx === missing) {
      b.box(0.36, 0.32, 0.42, 0x8a8781, { x: wx * 0.85, y: 0.16, z: wz, jitter: 0.1 }); // briket
      return;
    }
    const r = burned ? wheelR * 0.72 : idx === flat ? wheelR * 0.8 : wheelR;
    b.cyl(r, r, 0.26, 10, burned ? 0x3b3632 : tire, { x: wx, y: r, z: wz, rz: Math.PI / 2, jitter: 0.04 });
    if (!burned) b.cyl(r * 0.5, r * 0.5, 0.27, 8, 0x8d949b, { x: wx + sx * 0.01, y: r, z: wz, rz: Math.PI / 2, jitter: 0.03 });
  });

  // Açık kapı (aceleyle terk edilmiş)
  if (spec.cabL > 0 && !burned && rand() < (wreck ? 0.3 : 0.45)) {
    const s = rand() < 0.5 ? -1 : 1;
    const a = s * (0.7 + rand() * 0.4);
    const hingeZ = spec.cabZ - spec.cabL * 0.45;
    const dl = Math.min(1.05, spec.cabL * 0.55);
    const cx = s * (W / 2) + Math.sin(a) * dl * 0.5;
    const cz = hingeZ + Math.cos(a) * dl * 0.5;
    b.box(0.07, bodyH * 0.92, dl, body, { x: cx, y: clear + bodyH * 0.5, z: cz, ry: a });
    b.box(0.06, spec.cabH * 0.75, dl * 0.8, glass, { x: cx, y: top + spec.cabH * 0.38, z: cz, ry: a, jitter: 0.03 });
  }

  // Bavul yığını (kaçış hikâyesi)
  if (condition === 'abandoned' && type !== 'van' && rand() < 0.4 && spec.cabL > 0) {
    const ry = top + spec.cabH + 0.08;
    const cols = [0x6b3f2a, 0x2f4f6b, 0x8a6a2a, 0x4a4a52];
    for (let i = 0; i < 2 + Math.floor(rand() * 2); i++) {
      b.box(0.55 + rand() * 0.2, 0.22, 0.4, cols[i % cols.length], { x: (rand() - 0.5) * 0.3, y: ry + i * 0.2, z: spec.cabZ + (rand() - 0.5) * 0.6, ry: rand() * 0.5 });
    }
  }

  const geo = b.build({ aoHeight: 0.85, aoMin: burned ? 0.45 : 0.58 });
  const mesh = new THREE.Mesh(geo, SHARED_MAT);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.halfLen = L / 2;
  mesh.userData.height = clear + bodyH + (spec.cabH || 0) + 0.1;
  return mesh;
}

// ─────────────────────────────── YIKIK KULÜBE ───────────────────────────────

const WOOD = [0x6e5a45, 0x7a6450, 0x5e4c3a, 0x86705a, 0x655140];
const WOOD_BURNT = [0x4a403a, 0x3a322c, 0x5a4e44, 0x2e2824, 0x63574b];
const ROOF = [0x7c4a2e, 0x8d5634, 0x6b4a3a, 0x5c5a55, 0x7a6a5a];

/** variant 0: harap ama ayakta · 1: yarı çökmüş · 2: yanmış iskelet. Ön yüz +z. */
export function createRuinedCabin({ variant = 0, rand = Math.random } = {}) {
  const b = new MeshBuilder(rand);
  const W = 5.2;
  const D = 4.2;
  const wallH = 2.35;
  const pitch = 0.5;
  const base = 0.38;
  const burnt = variant === 2;
  const woods = burnt ? WOOD_BURNT : WOOD;
  const pickWood = () => woods[Math.floor(rand() * woods.length)];
  const plankW = 0.34;
  const t = 0.12;

  // Taş temel + iç zemin
  b.box(W + 0.4, base, D + 0.4, 0x7d7a74, { y: base / 2, jitter: 0.12 });
  b.box(W - 0.2, 0.06, D - 0.2, burnt ? 0x3a3430 : 0x2b231c, { y: base + 0.03, jitter: 0.05 });

  // Duvar örücü: dikey tahtalar; delikler (kapı/pencere) ve kırık üst kenar
  const wallTop = (u, halfSpan, gable) => (gable ? wallH + (halfSpan - Math.abs(u)) * pitch : wallH);
  const wall = ({ axis, at, span, holes = [], gable = false, broken = 0 }) => {
    const n = Math.floor(span / plankW);
    for (let i = 0; i < n; i++) {
      const u = -span / 2 + plankW * (i + 0.5);
      let hTop = wallTop(u, span / 2, gable);
      if (broken > 0) {
        // Kırık duvar: rastgele, bir uçtan diğerine azalan yükseklik
        const fall = broken * (0.35 + 0.65 * ((i / n) * 0.7 + rand() * 0.3));
        hTop = Math.max(0.25, hTop * (1 - fall));
      }
      if (rand() < (burnt ? 0.22 : 0.06)) continue; // eksik tahta
      const segs = [];
      const hole = holes.find((h) => u > h.u0 && u < h.u1);
      if (hole) {
        if (hole.y0 > 0.05) segs.push([0, hole.y0]);
        if (hTop > hole.y1) segs.push([hole.y1, hTop]);
      } else segs.push([0, hTop]);
      const col = pickWood();
      for (const [y0, y1] of segs) {
        const h = y1 - y0;
        if (h < 0.05) continue;
        const o = { y: base + y0 + h / 2, jitter: 0.1, rz: 0, rx: 0 };
        const lean = (rand() - 0.5) * 0.03;
        if (axis === 'x') {
          o.x = u;
          o.z = at;
          o.rz = lean;
          b.box(plankW - 0.02, h, t, col, o);
        } else {
          o.x = at;
          o.z = u;
          o.rx = lean;
          b.box(t, h, plankW - 0.02, col, o);
        }
      }
    }
  };

  const frontHoles = [
    { u0: -0.55, u1: 0.45, y0: 0, y1: 1.95 },
    { u0: 1.05, u1: 1.95, y0: 0.9, y1: 1.65 },
  ];
  wall({ axis: 'x', at: D / 2, span: W, holes: frontHoles, gable: variant !== 2, broken: burnt ? 0.4 : 0 });
  wall({ axis: 'x', at: -D / 2, span: W, holes: [{ u0: -1.6, u1: -0.8, y0: 0.9, y1: 1.6 }], gable: variant !== 2, broken: burnt ? 0.35 : 0 });
  wall({ axis: 'z', at: -W / 2, span: D, holes: [{ u0: -0.5, u1: 0.4, y0: 0.95, y1: 1.6 }], broken: burnt ? 0.4 : 0 });
  wall({ axis: 'z', at: W / 2, span: D, holes: [{ u0: -0.4, u1: 0.5, y0: 0.95, y1: 1.6 }], broken: variant === 1 ? 0.75 : burnt ? 0.6 : 0 });

  // Köşe dikmeleri
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([sx, sz]) => {
    const h = variant === 1 && sx > 0 ? wallH * 0.55 : burnt ? wallH * (0.5 + rand() * 0.5) : wallH;
    b.box(0.2, h, 0.2, burnt ? 0x2e2824 : 0x4a3a2c, { x: sx * (W / 2), y: base + h / 2, z: sz * (D / 2), jitter: 0.08 });
  });

  // Pencere / kapı kasaları
  const frame = burnt ? 0x2e2824 : 0x5a4634;
  b.box(1.06, 0.1, 0.16, frame, { x: -0.05, y: base + 1.98, z: D / 2 + 0.02 });
  b.box(0.98, 0.08, 0.2, frame, { x: 1.5, y: base + 0.88, z: D / 2 + 0.04 });
  b.box(0.98, 0.08, 0.16, frame, { x: 1.5, y: base + 1.67, z: D / 2 + 0.02 });

  // Çatı: oluklu sac şeritler + mertekler
  const ang = Math.atan(pitch);
  const slopeLen = W / 2 / Math.cos(ang) + 0.45;
  const strips = 10;
  const stripD = (D + 0.7) / strips;
  const roofSlab = (side, { fallen = false, holes = 0 } = {}) => {
    const holeSet = new Set();
    for (let h = 0; h < holes; h++) holeSet.add(1 + Math.floor(rand() * (strips - 2)));
    for (let i = 0; i < strips; i++) {
      if (holeSet.has(i)) continue;
      const zc = -(D + 0.7) / 2 + stripD * (i + 0.5);
      const col = ROOF[Math.floor(rand() * ROOF.length)];
      if (!fallen) {
        const cx = side * (slopeLen / 2 - 0.2) * Math.cos(ang);
        const cy = base + wallH + (W / 2 - Math.abs(cx)) * pitch + 0.12;
        b.box(slopeLen, 0.06, stripD - 0.015, col, { x: cx, y: cy + (i % 2) * 0.02, z: zc, rz: -side * ang, jitter: 0.1 });
      } else {
        // Çöken kanat: duvarın içine doğru dik eğimle düşmüş
        const len = slopeLen * (0.7 + rand() * 0.25);
        b.box(len, 0.06, stripD - 0.015, col, {
          x: side * W * 0.24,
          y: base + wallH * 0.52 + (rand() - 0.5) * 0.15,
          z: zc,
          rz: -side * (ang + 0.62 + (rand() - 0.5) * 0.12),
          jitter: 0.12,
        });
      }
    }
  };
  if (variant === 0) {
    roofSlab(-1, { holes: 1 });
    roofSlab(1, { holes: 2 });
  } else if (variant === 1) {
    roofSlab(-1, { holes: 1 });
    roofSlab(1, { fallen: true, holes: 3 });
  }
  // Mertekler (yanmış varyantta tek başına kalan iskelet)
  const rafterCol = burnt ? 0x2a2420 : 0x4a3a2c;
  const rafterCount = burnt ? 3 : 5;
  for (let r = 0; r < rafterCount; r++) {
    const zc = -D / 2 + (D / (rafterCount - 1)) * r;
    [-1, 1].forEach((side) => {
      if (burnt && rand() < 0.4) return;
      if (variant === 1 && side > 0 && r > 1) return;
      const cx = side * (slopeLen / 2 - 0.2) * Math.cos(ang);
      const cy = base + wallH + (W / 2 - Math.abs(cx)) * pitch;
      b.box(slopeLen - 0.3, 0.12, 0.1, rafterCol, { x: cx, y: cy, z: zc, rz: -side * ang + (burnt ? (rand() - 0.5) * 0.3 : 0) });
    });
  }
  if (!burnt) b.box(0.14, 0.14, D + 0.6, rafterCol, { y: base + wallH + (W / 2) * pitch + 0.08 });

  // Taş baca
  const chH = wallH + 1.9;
  for (let k = 0; k < 6; k++) {
    const h = chH / 6;
    b.box(0.68 - k * 0.02, h, 0.68 - k * 0.02, mixHex(0x7d7a74, k % 2 ? 0x5f5c57 : 0x8e8a83, rand()), {
      x: -W / 2 + 0.55,
      y: base + h * (k + 0.5),
      z: -D / 2 + 0.45,
      ry: (rand() - 0.5) * 0.08,
      jitter: 0.14,
    });
  }

  // Sundurma: döşeme + direkler (biri devrik)
  b.box(W * 0.8, 0.12, 1.2, burnt ? 0x3a322c : 0x5e4c3a, { y: base - 0.1, z: D / 2 + 0.65, jitter: 0.12 });
  b.box(0.14, 2.1, 0.14, rafterCol, { x: -W * 0.38, y: base + 1.0, z: D / 2 + 1.15 });
  b.box(0.14, 2.1, 0.14, rafterCol, { x: W * 0.3, y: 0.3, z: D / 2 + 1.6, rz: 1.35, ry: 0.4 });

  if (!burnt) {
    // Çivilenmiş pencere (X tahtaları) + hayatta kalan işareti (kırmızı X)
    b.box(1.15, 0.12, 0.05, 0x8a7356, { x: 1.5, y: base + 1.27, z: D / 2 + 0.1, rz: 0.62 });
    b.box(1.15, 0.12, 0.05, 0x7a6450, { x: 1.5, y: base + 1.27, z: D / 2 + 0.11, rz: -0.62 });
    b.box(0.9, 0.08, 0.02, 0xa3221c, { x: -1.35, y: base + 1.35, z: D / 2 + 0.08, rz: 0.7, jitter: 0.04 });
    b.box(0.9, 0.08, 0.02, 0xa3221c, { x: -1.35, y: base + 1.35, z: D / 2 + 0.085, rz: -0.7, jitter: 0.04 });
    // Kapı: varyant 0'da menteşeden sarkık açık, 1'de sundurmada yerde
    if (variant === 0) b.box(0.9, 1.9, 0.07, 0x5a4634, { x: -0.9, y: base + 0.97, z: D / 2 + 0.42, ry: 1.15, rz: 0.04 });
    else b.box(0.9, 0.07, 1.9, 0x5a4634, { x: 0.1, y: base + 0.02, z: D / 2 + 1.35, ry: 0.35 });
  }

  // Çevre döküntüsü: tahtalar, varil, sandık
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2;
    const r = 3.4 + rand() * 1.4;
    b.box(1.1 + rand() * 0.8, 0.07, 0.24, pickWood(), { x: Math.cos(a) * r, y: 0.05, z: Math.sin(a) * r, ry: rand() * Math.PI, rz: (rand() - 0.5) * 0.1 });
  }
  b.cyl(0.3, 0.3, 0.86, 10, burnt ? 0x2c241f : 0x7a3f22, { x: W / 2 + 0.7, y: 0.43, z: D / 2 - 0.4, jitter: 0.1 });
  if (!burnt) b.box(0.7, 0.55, 0.6, 0x8a6a48, { x: -W / 2 - 0.8, y: 0.27, z: D / 2 + 0.2, ry: 0.4 });

  const geo = b.build({ aoHeight: 1.4, aoMin: burnt ? 0.72 : 0.55 });
  const mesh = new THREE.Mesh(geo, SHARED_MAT);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ─────────────────────────────── SOKAK LAMBALARI ───────────────────────────────

const LAMP_ARM = 1.95;
const LAMP_TOP = 6.55;
const BULB_LOCAL = new THREE.Vector3(LAMP_ARM, LAMP_TOP - 0.08, 0);

let _lampGeoCache = null;
function getLampGeos() {
  if (_lampGeoCache) return _lampGeoCache;
  const build = (broken) => {
    const b = new MeshBuilder(() => 0.5);
    b.box(0.46, 0.35, 0.46, 0x8a8780, { y: 0.17, jitter: 0 });
    b.cyl(0.06, 0.1, LAMP_TOP, 8, 0x3d4446, { y: 0.35 + LAMP_TOP / 2 - 0.2, jitter: 0 });
    b.cyl(0.13, 0.13, 0.12, 8, 0x2f3538, { y: 1.3, jitter: 0 });
    if (!broken) {
      b.box(LAMP_ARM, 0.08, 0.08, 0x3d4446, { x: LAMP_ARM / 2, y: LAMP_TOP + 0.05, rz: 0.05, jitter: 0 });
      b.box(0.9, 0.05, 0.05, 0x3d4446, { x: 0.42, y: LAMP_TOP - 0.28, rz: 0.55, jitter: 0 });
      b.taperBox(0.78, 0.17, 0.34, 0x2a2f32, { x: LAMP_ARM, y: LAMP_TOP + 0.04, kx: 0.7, kzF: 0.6, kzB: 0.6, jitter: 0 });
    } else {
      // Bükülmüş kol, sarkan başlık, kırık cam
      b.box(LAMP_ARM * 0.6, 0.08, 0.08, 0x3d4446, { x: 0.55, y: LAMP_TOP - 0.05, rz: -0.32, jitter: 0 });
      b.box(0.08, 0.7, 0.04, 0x1d2122, { x: 1.12, y: LAMP_TOP - 0.62, rz: 0.1, jitter: 0 });
      b.taperBox(0.78, 0.17, 0.34, 0x2a2f32, { x: 1.18, y: LAMP_TOP - 1.05, rz: -1.2, kx: 0.7, kzF: 0.6, kzB: 0.6, jitter: 0 });
      b.box(0.3, 0.02, 0.2, 0x4a5358, { x: 1.4, y: 0.03, z: 0.3, ry: 0.6, jitter: 0 });
    }
    return markShared(b.build({ aoHeight: 0.6, aoMin: 0.7 }));
  };
  const coneGeo = new THREE.CylinderGeometry(0.26, 3.4, LAMP_TOP - 0.1, 18, 1, true);
  coneGeo.translate(0, -(LAMP_TOP - 0.1) / 2, 0);
  const poolGeo = new THREE.CircleGeometry(4.6, 28);
  poolGeo.rotateX(-Math.PI / 2);
  _lampGeoCache = {
    pole: build(false),
    broken: build(true),
    bulb: markShared(new THREE.BoxGeometry(0.56, 0.05, 0.24)),
    cone: markShared(coneGeo),
    pool: markShared(poolGeo),
    coneTex: markShared(makeGradientTexture('cone')),
    poolTex: markShared(makeGradientTexture('pool')),
  };
  return _lampGeoCache;
}

export function makeGradientTexture(kind) {
  const c = document.createElement('canvas');
  c.width = kind === 'pool' ? 128 : 4;
  c.height = 128;
  const g = c.getContext('2d');
  if (kind === 'cone') {
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.7, 'rgba(255,255,255,0.14)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 128);
  } else {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.62)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

const LAMP_COLORS = {
  sodium: { bulb: new THREE.Color(3.2, 2.05, 0.9), light: 0xffb866, glow: new THREE.Color(1.0, 0.68, 0.32) },
  led: { bulb: new THREE.Color(2.6, 2.85, 3.2), light: 0xdbe6ff, glow: new THREE.Color(0.5, 0.58, 0.74) },
};
const BULB_OFF = new THREE.Color(0.16, 0.16, 0.15);

function makeLampMats(colorKey) {
  const { coneTex, poolTex } = getLampGeos();
  const glow = LAMP_COLORS[colorKey].glow;
  return {
    colorKey,
    bulb: new THREE.MeshBasicMaterial({ color: BULB_OFF.clone(), fog: false }),
    cone: new THREE.MeshBasicMaterial({
      color: glow.clone(),
      alphaMap: coneTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
    pool: new THREE.MeshBasicMaterial({
      color: glow.clone(),
      alphaMap: poolTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  };
}

function applyLampMats(mats, level, glow = level) {
  const c = LAMP_COLORS[mats.colorKey].bulb;
  mats.bulb.color.copy(BULB_OFF).lerp(c, level);
  mats.cone.opacity = 0.13 * glow;
  mats.pool.opacity = 0.2 * glow;
}

/**
 * Sokak lambası sistemi. Dağılım: %55 yanıyor, %25 yanıp sönüyor, %20 bozuk.
 * Uzaktaki lambalar sahte ışık konisi + zemin halkası ile parlar; oyuncuya en yakın
 * birkaç lamba gerçek PointLight alır (kalite: yüksek 4, orta 2, düşük 0).
 */
export class StreetLamps {
  constructor(worldGroup, { quality = 'medium' } = {}) {
    this.group = worldGroup;
    this.lamps = [];
    this.shared = { sodium: makeLampMats('sodium'), led: makeLampMats('led') };
    this.ownMats = [];
    this.lit = -1;
    this._assignT = 0;
    this.lightCount = quality === 'high' ? 4 : quality === 'medium' ? 2 : 0;
    this.lights = [];
    for (let i = 0; i < this.lightCount; i++) {
      const l = new THREE.PointLight(0xffb866, 0, 22, 1.25);
      l.castShadow = false;
      l.userData.lamp = null;
      worldGroup.add(l);
      this.lights.push(l);
    }
    this.lightsEnabled = this.lightCount > 0;
  }

  setQuality(q) {
    this.lightsEnabled = this.lightCount > 0 && q !== 'low';
  }

  /** Lambayı oluşturur ve parent'a ekler (genellikle dünya parçası grubu) */
  addLamp(parent, { x, y, z, yaw, state, colorKey, normal, groundY, rand }) {
    const geos = getLampGeos();
    const holder = new THREE.Group();
    holder.position.set(x, y - 0.05, z);
    holder.rotation.y = yaw;
    if (state === 'broken') holder.rotation.z = (rand() - 0.5) * 0.22;
    const pole = new THREE.Mesh(state === 'broken' ? geos.broken : geos.pole, SHARED_MAT);
    pole.castShadow = true;
    holder.add(pole);
    parent.add(holder);
    const lamp = { x, z, state, colorKey, level: 0, flick: 1, timer: rand() * 2, holder, worldBulb: new THREE.Vector3() };
    if (state !== 'broken') {
      holder.userData.keepFar = true; // ampul sisin ötesinden de parlasın
      const mats = state === 'flicker' ? makeLampMats(colorKey) : this.shared[colorKey];
      if (state === 'flicker') this.ownMats.push(mats);
      lamp.mats = mats;
      const bulb = new THREE.Mesh(geos.bulb, mats.bulb);
      bulb.position.copy(BULB_LOCAL);
      holder.add(bulb);
      const cone = new THREE.Mesh(geos.cone, mats.cone);
      cone.position.copy(BULB_LOCAL);
      cone.renderOrder = 6;
      cone.visible = false;
      holder.add(cone);
      lamp.cone = cone;
      // Zemin ışık halkası: arazinin eğimine oturt
      holder.updateMatrixWorld(true);
      const bw = bulb.getWorldPosition(new THREE.Vector3());
      const pool = new THREE.Mesh(geos.pool, mats.pool);
      pool.position.set(bw.x, groundY(bw.x, bw.z) + 0.07, bw.z);
      pool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal(bw.x, bw.z));
      pool.renderOrder = 4;
      pool.visible = false;
      parent.add(pool);
      lamp.pool = pool;
      lamp.worldBulb.copy(bw);
    }
    this.lamps.push(lamp);
    return lamp;
  }

  update(dt, focusPos, darkness = 0) {
    if (!this.lamps.length) return;
    const lit = THREE.MathUtils.smoothstep(darkness, 0.2, 0.5);
    // Koni + zemin halkası yalnızca gerçekten karanlıkta (gündüz fırtınasında soluk disk görünmesin)
    const glow = THREE.MathUtils.smoothstep(darkness, 0.48, 0.85);
    this.glow = glow;
    if (Math.abs(lit - this.lit) > 0.004 || Math.abs(glow - (this._lastGlow ?? -1)) > 0.004) {
      this.lit = lit;
      this._lastGlow = glow;
      applyLampMats(this.shared.sodium, lit, glow);
      applyLampMats(this.shared.led, lit, glow);
      const vis = glow > 0.02;
      for (const l of this.lamps) {
        if (!l.cone || l.state === 'flicker') continue;
        l.cone.visible = vis;
        l.pool.visible = vis;
      }
    }

    // Yanıp sönen lambalar: uzun yanma, kısa kesik "takılma" patlamaları
    for (const l of this.lamps) {
      if (l.state !== 'flicker') continue;
      l.timer -= dt;
      if (l.timer <= 0) {
        if (l.flick > 0.5) {
          l.flick = Math.random() < 0.5 ? 0 : 0.18;
          l.timer = 0.04 + Math.random() * (Math.random() < 0.2 ? 0.9 : 0.16);
        } else {
          l.flick = 1;
          l.timer = Math.random() < 0.35 ? 0.03 + Math.random() * 0.1 : 0.5 + Math.random() * 2.6;
        }
      }
      const level = lit * l.flick;
      applyLampMats(l.mats, level, glow * l.flick);
      const vis = glow * l.flick > 0.02;
      l.cone.visible = vis;
      l.pool.visible = vis;
    }

    // Gerçek ışıkların en yakın lambalara atanması
    if (!this.lightCount) return;
    this._assignT -= dt;
    if (this._assignT <= 0 && focusPos) {
      this._assignT = 0.25;
      const cands = [];
      for (const l of this.lamps) {
        if (l.state === 'broken') continue;
        const d2 = (l.x - focusPos.x) ** 2 + (l.z - focusPos.z) ** 2;
        if (d2 < 70 * 70) cands.push([d2, l]);
      }
      cands.sort((a, b) => a[0] - b[0]);
      const want = new Set(cands.slice(0, this.lightCount).map((c) => c[1]));
      const free = [];
      for (const light of this.lights) {
        if (light.userData.lamp && want.has(light.userData.lamp)) want.delete(light.userData.lamp);
        else free.push(light);
      }
      for (const lamp of want) {
        const light = free.pop();
        if (!light) break;
        light.userData.lamp = lamp;
        light.userData.fade = 0;
        light.position.copy(lamp.worldBulb);
        light.position.y -= 0.35;
        light.color.setHex(LAMP_COLORS[lamp.colorKey].light);
      }
      for (const light of free) light.userData.lamp = null;
    }
    for (const light of this.lights) {
      const lamp = light.userData.lamp;
      if (!lamp || !this.lightsEnabled) {
        light.intensity = 0;
        continue;
      }
      light.userData.fade = Math.min(1, (light.userData.fade || 0) + dt * 2.5);
      const lv = lit * (lamp.state === 'flicker' ? lamp.flick : 1);
      light.intensity = 14 * lv * light.userData.fade;
    }
  }

  dispose() {
    this.ownMats.forEach((m) => {
      m.bulb.dispose();
      m.cone.dispose();
      m.pool.dispose();
    });
    Object.values(this.shared).forEach((m) => {
      m.bulb.dispose();
      m.cone.dispose();
      m.pool.dispose();
    });
    this.lights.forEach((l) => l.parent?.remove(l));
  }
}

// ─────────────────────────────── YERLEŞİM ───────────────────────────────

/**
 * Arazi oluşturulmadan ÖNCE çağrılır: kulübe yerlerini seçip düz zemin pedleri kaydeder.
 * @returns {Array<{x,z,yaw,variant,side}>}
 */
export function planRuinedCabins(ctx) {
  const { rand, goalZ, riverZ, riverHalf, streams, isClearZone, isInWaterFeature, isOnAnyTrail, trailOffsetToWorldX, getTrailHalfWidth, getRoadCenterX, getRawTerrainHeight, registerTerrainPad, computePadTargetY, reserve } = ctx;
  const plans = [];
  let k = 0;
  for (let z = -95 - rand() * 25; z > goalZ + 70; z -= 78 + rand() * 40) {
    if (Math.abs(z - riverZ) < riverHalf + 26) continue;
    if (streams.some((s) => Math.abs(z - s.z) < 20)) continue;
    const firstSide = rand() < 0.5 ? 1 : -1;
    for (const side of [firstSide, -firstSide]) {
      const halfW = getTrailHalfWidth(z);
      const off = halfW + 8 + rand() * 6;
      const x = trailOffsetToWorldX(z, side * off);
      if (isClearZone(x, z, 12) || isInWaterFeature(x, z, 8) || isOnAnyTrail(x, z, 6)) continue;
      if (plans.some((p) => Math.hypot(p.x - x, p.z - z) < 40)) continue;
      // Çok dik yamaçlara kurma
      const hs = [[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([dx, dz]) => getRawTerrainHeight(x + dx, z + dz));
      if (Math.max(...hs) - Math.min(...hs) > 4.6) continue;
      const roadX = getRoadCenterX(z);
      const targetY = computePadTargetY(roadX, x, z);
      registerTerrainPad({ x, z, flatR: 4.6, blendR: 4.2, targetY });
      const yaw = Math.atan2(roadX - x, 0.0001) + (rand() - 0.5) * 0.5;
      const variant = k % 3 === 2 ? 2 : rand() < 0.5 ? 0 : 1;
      plans.push({ x, z, yaw, variant, side });
      reserve.push({ x, z, r: 6.8 });
      k++;
      break;
    }
  }
  return plans;
}

/** Arazi + yol kenarı objeleri kurulduktan sonra çağrılır. Döner: { lamps: StreetLamps } */
export function buildRoadsideDressing(ctx) {
  const {
    rand,
    goalZ,
    riverZ,
    riverHalf,
    quality,
    worldGroup,
    addToChunk,
    chunkGroupFor,
    colliders,
    reserve,
    cabinPlans,
    isClearZone,
    isOnAnyTrail,
    isInWaterFeature,
    trailOffsetToWorldX,
    getTrailHalfWidth,
    getRoadYaw,
    getTerrainHeight,
    getTerrainNormal,
    alignToTerrain,
  } = ctx;

  const free = (x, z, r) => {
    for (const c of colliders) {
      const rr = (c.radius || 1) + r;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < rr * rr) return false;
    }
    for (const c of reserve) {
      const rr = c.r + r;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < rr * rr) return false;
    }
    return true;
  };
  const paints = [0x8b4a32, 0x3b6e68, 0xc28a38, 0x525866, 0x2f4f7a, 0x7a2a2a, 0xd8d2c4, 0x4b6b3a, 0x2a2a2e];
  const pickType = () => {
    const r = rand();
    return r < 0.34 ? 'sedan' : r < 0.56 ? 'hatch' : r < 0.78 ? 'pickup' : r < 0.93 ? 'van' : 'police';
  };
  const placeCar = (x, z, yaw, { condition = 'abandoned', flipped = false, tiltZ = 0, type = pickType() } = {}) => {
    let paint = paints[Math.floor(rand() * paints.length)];
    if (type === 'van' && paint === 0x2a2a2e) paint = 0xd8d2c4;
    const car = createAbandonedCar({ type, paint, condition, rand });
    if (flipped) {
      alignToTerrain(car, x, z, yaw, car.userData.height + 0.02);
      car.rotateZ(Math.PI + (rand() - 0.5) * 0.12);
    } else {
      alignToTerrain(car, x, z, yaw, -0.03);
      if (tiltZ) car.rotateZ(tiltZ);
    }
    addToChunk(car, z);
    const hl = car.userData.halfLen * 0.55;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    colliders.push({ x: x + fx * hl, z: z + fz * hl, radius: 1.05, kind: 'wreck_car' });
    colliders.push({ x: x - fx * hl, z: z - fz * hl, radius: 1.05, kind: 'wreck_car' });
    reserve.push({ x, z, r: 2.6 });
    return car;
  };

  // 1) Yıkık kulübeler (+ bazen önünde terk edilmiş araç)
  for (const p of cabinPlans) {
    const cabin = createRuinedCabin({ variant: p.variant, rand });
    cabin.position.set(p.x, getTerrainHeight(p.x, p.z) - 0.08, p.z);
    cabin.rotation.y = p.yaw;
    addToChunk(cabin, p.z);
    colliders.push({ x: p.x, z: p.z, radius: 3.0, kind: 'ruin' });
    if (rand() < 0.55) {
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const cx = p.x + fx * 5.6 + fz * 3.4 * (rand() < 0.5 ? 1 : -1);
      const cz = p.z + fz * 5.6 - fx * 3.4;
      if (!isOnAnyTrail(cx, cz, 2.2) && !isInWaterFeature(cx, cz, 3) && free(cx, cz, 1.4)) {
        placeCar(cx, cz, p.yaw + Math.PI / 2 + (rand() - 0.5) * 0.8, { condition: p.variant === 2 ? 'burned' : rand() < 0.5 ? 'wreck' : 'abandoned' });
      }
    }
  }

  // 2) Banket boyunca terk edilmiş araçlar ve iki zincirleme kaza alanı
  const pileZs = [0.32, 0.68].map((f) => -60 + (goalZ + 60 - -60) * f);
  const usedPile = new Set();
  for (let z = -64 - rand() * 20; z > goalZ + 55; z -= 30 + rand() * 26) {
    if (Math.abs(z - riverZ) < riverHalf + 18) continue;
    const pileIdx = pileZs.findIndex((pz, i) => !usedPile.has(i) && Math.abs(z - pz) < 26);
    const isPile = pileIdx >= 0;
    if (isPile) usedPile.add(pileIdx);
    if (!isPile && rand() < 0.15) continue;
    const count = isPile ? 3 : 1;
    let placed = 0;
    let baseZ = null;
    for (let i = 0; i < count * 8 && placed < count; i++) {
      // Karşılaşma/karakol bantlarından kaçmak için z'yi kaydırarak dene; kaza alanı ilk araca kilitlenir
      const shift = [0, 12, -12, 22, -22, 6, -6, 17][i % 8];
      const zz = baseZ !== null ? baseZ + (rand() - 0.5) * 10 : z + shift;
      const halfW = getTrailHalfWidth(zz);
      const roadYaw = getRoadYaw(zz);
      const side = rand() < 0.5 ? 1 : -1;
      const lat = halfW + 1.35 + rand() * 2.4;
      const x = trailOffsetToWorldX(zz, side * lat);
      if (isClearZone(x, zz, 10) || isOnAnyTrail(x, zz, 0.9) || isInWaterFeature(x, zz, 3.5) || !free(x, zz, 1.5)) continue;
      if (isPile && baseZ === null) baseZ = zz;
      const along = rand() < 0.7;
      const yaw = roadYaw + (along ? 0 : Math.PI / 2) + (rand() < 0.5 ? Math.PI : 0) + (rand() - 0.5) * (along ? 0.6 : 0.4);
      const cond = isPile ? (placed === 0 ? 'burned' : 'wreck') : rand() < 0.62 ? 'abandoned' : rand() < 0.6 ? 'wreck' : 'burned';
      placeCar(x, zz, yaw, {
        condition: cond,
        flipped: isPile && placed === 1,
        tiltZ: lat > halfW + 2.6 ? side * (0.07 + rand() * 0.08) : 0,
      });
      placed++;
    }
  }

  // 3) Sokak lambaları
  const lamps = new StreetLamps(worldGroup, { quality });
  const spots = [];
  let alt = 0;
  for (let z = -46; z > goalZ + 44; z -= 26 + rand() * 7) {
    if (Math.abs(z - riverZ) < riverHalf + 14) continue;
    const first = alt++ % 2 === 0 ? 1 : -1;
    let done = false;
    for (const dz of [0, -5, 5, -9]) {
      const zz = z + dz;
      const halfW = getTrailHalfWidth(zz);
      for (const side of [first, -first]) {
        const x = trailOffsetToWorldX(zz, side * (halfW + 1.95));
        if (isClearZone(x, zz, 6) || isOnAnyTrail(x, zz, 0.6) || isInWaterFeature(x, zz, 2.5) || !free(x, zz, 0.9)) continue;
        if (spots.some((p) => Math.abs(p.z - zz) < 14)) continue;
        spots.push({ x, z: zz, side });
        done = true;
        break;
      }
      if (done) break;
    }
  }
  // Dağılım: %55 yanık, %25 titrek, %20 bozuk (tam oranlı, karışık sırada)
  const states = spots.map((_, i) => (i < Math.round(spots.length * 0.2) ? 'broken' : i < Math.round(spots.length * 0.45) ? 'flicker' : 'lit'));
  for (let i = states.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [states[i], states[j]] = [states[j], states[i]];
  }
  spots.forEach((s, i) => {
    const y = getTerrainHeight(s.x, s.z);
    const yaw = getRoadYaw(s.z) + (s.side > 0 ? Math.PI : 0);
    lamps.addLamp(chunkGroupFor(s.z), {
      x: s.x,
      y,
      z: s.z,
      yaw,
      state: states[i],
      colorKey: rand() < 0.7 ? 'sodium' : 'led',
      normal: (x, z) => getTerrainNormal(x, z),
      groundY: (x, z) => getTerrainHeight(x, z),
      rand,
    });
    colliders.push({ x: s.x, z: s.z, radius: 0.32, kind: 'lamp' });
    reserve.push({ x: s.x, z: s.z, r: 1.4 });
  });

  return { lamps };
}
