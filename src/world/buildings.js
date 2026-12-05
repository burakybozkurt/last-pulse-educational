import * as THREE from 'three';
import { markSharedMap } from '../utils/dispose.js';
import { MeshBuilder, SHARED_MAT } from './roadside.js';

// ─────────────────────────────────────────────
//  Shared building materials (kıyamet-sonrası)
// ─────────────────────────────────────────────
const BMAT = markSharedMap({
  concrete: new THREE.MeshStandardMaterial({ color: 0x8a8e7c, roughness: 0.95, flatShading: true }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0x626456, roughness: 0.96, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7a5438, roughness: 0.9, flatShading: true }),
  woodWorn: new THREE.MeshStandardMaterial({ color: 0x5e3d26, roughness: 0.95, flatShading: true }),
  roofMetal: new THREE.MeshStandardMaterial({ color: 0x556070, roughness: 0.75, metalness: 0.3, flatShading: true }),
  roofRed: new THREE.MeshStandardMaterial({ color: 0x8b2a2a, roughness: 0.88, flatShading: true }),
  rust: new THREE.MeshStandardMaterial({ color: 0x7c3c1a, roughness: 0.92, metalness: 0.25, flatShading: true }),
  glassBreak: new THREE.MeshStandardMaterial({ color: 0x94b8c0, roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.55, flatShading: true }),
  neonEV: new THREE.MeshStandardMaterial({ color: 0x38f2ff, emissive: 0x1bd4f5, emissiveIntensity: 1.6, roughness: 0.3, flatShading: true }),
  neonRed: new THREE.MeshStandardMaterial({ color: 0xff3a3a, emissive: 0xd42020, emissiveIntensity: 1.4, roughness: 0.3, flatShading: true }),
  neonYellow: new THREE.MeshStandardMaterial({ color: 0xffe040, emissive: 0xd4a800, emissiveIntensity: 1.2, roughness: 0.3, flatShading: true }),
  asphalt: new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.98, flatShading: true }),
  militaryGreen: new THREE.MeshStandardMaterial({ color: 0x3a4c35, roughness: 0.9, flatShading: true }),
  sandbag: new THREE.MeshStandardMaterial({ color: 0xc4aa70, roughness: 0.95, flatShading: true }),
  guardPost: new THREE.MeshStandardMaterial({ color: 0x778899, roughness: 0.6, metalness: 0.5, flatShading: true }),
  guardRail: new THREE.MeshStandardMaterial({ color: 0x94a8b8, roughness: 0.5, metalness: 0.55, flatShading: true }),
  cliffMarker: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd4700a, emissiveIntensity: 0.9, flatShading: true }),
});

// ─────────────────────────────────────────────
//  EV Şarj / Benzin İstasyonu
// ─────────────────────────────────────────────
export function createEVStation() {
  const group = new THREE.Group();

  // Deep retaining concrete foundation so pad edges stay grounded on steep valley terrain
  const pad = new THREE.Mesh(new THREE.BoxGeometry(16.4, 2.2, 10.4), BMAT.asphalt);
  pad.position.y = -0.88;
  pad.receiveShadow = true;
  group.add(pad);

  // Main canopy structure (like a gas station roof)
  const canopyLeg = (x, z) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.8, 0.5), BMAT.rust);
    leg.position.set(x, 2.4, z);
    leg.castShadow = true;
    group.add(leg);
  };
  canopyLeg(-6.5, -3.5); canopyLeg(6.5, -3.5);
  canopyLeg(-6.5, 3.5);  canopyLeg(6.5, 3.5);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.4, 7.5), BMAT.roofMetal);
  roof.position.set(0, 4.9, 0);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Per-station neon material so we can dim it once drained/used
  const stationNeon = BMAT.neonEV.clone();

  // EV charger units (x2)
  [-3.2, 3.2].forEach((x) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.6), BMAT.concreteDark);
    base.position.set(x, 0.8, 0);
    base.castShadow = true;
    group.add(base);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.65, 0.08), stationNeon);
    screen.position.set(x, 1.3, -0.33);
    group.add(screen);

    // Charging cable
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), BMAT.rust);
    cable.position.set(x + 0.5, 0.7, -0.1);
    cable.rotation.z = -0.5;
    group.add(cable);
  });

  // Neon sign: "EV DOLUM"
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.9, 0.18), BMAT.concreteDark);
  signBoard.position.set(0, 5.5, -3.7);
  group.add(signBoard);

  const signText = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.55, 0.12), stationNeon);
  signText.position.set(0, 5.5, -3.75);
  group.add(signText);

  // Warning stripes on pad
  for (let i = 0; i < 3; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 7), BMAT.neonYellow);
    stripe.position.set(-3 + i * 3, 0.23, 0);
    group.add(stripe);
  }

  // Broken gas pump prop (decorative relic)
  const oldPump = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.9, 0.5), BMAT.rust);
  oldPump.position.set(-6, 0.95, 2);
  oldPump.rotation.y = 0.3;
  oldPump.castShadow = true;
  group.add(oldPump);

  group.userData.type = 'ev_station';
  group.userData.interactRadius = 8.5;
  group.userData.chargeAmount = 50; // Percentage charge given
  group.userData.cost = 1; // Legacy metadata
  group.userData.neonMat = stationNeon;

  return group;
}

// ─────────────────────────────────────────────
//  Yıkık Ev (3 varyant)
// ─────────────────────────────────────────────
export function createRuinedHouse(variant = 0, lootType = 'medkit') {
  const group = new THREE.Group();
  const rand = Math.random;
  const b = new MeshBuilder(rand);
  const C = {
    plaster: 0x8a8e7c,
    plasterDark: 0x737664,
    stone: 0x9c9f8e,
    base: 0x626456,
    brick: 0x8a4b3a,
    wood: 0x7a5438,
    woodDark: 0x5e3d26,
    frame: 0x3b2a1e,
    metal: 0x556070,
    metalRust: 0x7c4a2a,
    rubble: 0x6f7163,
  };

  // Zemin kaidesi (köşeler havada kalmasın)
  if (variant === 2) b.box(5.8, 1.4, 4.8, C.stone, { y: -0.68, jitter: 0.05 });
  else b.box(8.6, 1.4, 7.6, C.stone, { y: -0.68, jitter: 0.05 });

  /** Pencere/kapı boşluklu duvar: axis 'x' → duvar x boyunca uzanır (kalınlık z'de) */
  const wall = ({ axis, at, from, to, h, t = 0.4, holes = [], color = C.plaster, jagged = 0 }) => {
    const span = to - from;
    const put = (u0, u1, y0, y1, col = color) => {
      if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return;
      const mid = (u0 + u1) / 2;
      const o = axis === 'x' ? { x: mid, y: (y0 + y1) / 2, z: at } : { x: at, y: (y0 + y1) / 2, z: mid };
      if (axis === 'x') b.box(u1 - u0, y1 - y0, t, col, o);
      else b.box(t, y1 - y0, u1 - u0, col, o);
    };
    // Sütunlara böl: delikler arası dolu sütunlar, delik sütunlarında alt/üst parçalar
    const cuts = [from, to];
    holes.forEach((hh) => cuts.push(hh.u0, hh.u1));
    cuts.sort((a, c) => a - c);
    for (let i = 0; i < cuts.length - 1; i++) {
      const u0 = cuts[i];
      const u1 = cuts[i + 1];
      const mid = (u0 + u1) / 2;
      // Yıkık üst kenar: sütun yüksekliği rastgele düşer
      const top = jagged > 0 ? h - rand() * jagged * (0.4 + Math.abs(mid - from) / span) : h;
      const hole = holes.find((hh) => mid > hh.u0 && mid < hh.u1);
      if (hole) {
        put(u0, u1, 0, hole.y0);
        put(u0, u1, hole.y1, Math.max(hole.y1, top));
        if (top < hole.y0 + 0.3) continue; // duvar pencerenin altında kırılmış: çerçeve yok
        // Koyu ahşap pencere/kapı çerçevesi
        const fw = 0.09;
        const fo = (u, y, w, hgt) =>
          axis === 'x'
            ? b.box(w, hgt, t + 0.06, C.frame, { x: u, y, z: at })
            : b.box(t + 0.06, hgt, w, C.frame, { x: at, y, z: u });
        if (hole.y0 > 0.05) fo((u0 + u1) / 2, hole.y0, u1 - u0 + fw * 2, fw);
        fo((u0 + u1) / 2, Math.min(hole.y1, top), u1 - u0 + fw * 2, fw);
        fo(u0, (hole.y0 + Math.min(hole.y1, top)) / 2, fw, Math.min(hole.y1, top) - hole.y0);
        fo(u1, (hole.y0 + Math.min(hole.y1, top)) / 2, fw, Math.min(hole.y1, top) - hole.y0);
      } else {
        put(u0, u1, 0, top);
        // Dökülen sıvanın altından görünen tuğlalar
        if (rand() < 0.45 && top > 1.2) {
          const bu = u0 + 0.3 + rand() * Math.max(0.1, u1 - u0 - 0.9);
          const by = 0.6 + rand() * (top - 1.2);
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 2 + (r % 2); c++) {
              const uu = bu + c * 0.3 + (r % 2) * 0.15;
              const yy = by + r * 0.14;
              if (axis === 'x') b.box(0.26, 0.11, 0.05, C.brick, { x: uu, y: yy, z: at + (t / 2 + 0.01) * Math.sign(at || 1) });
              else b.box(0.05, 0.11, 0.26, C.brick, { x: at + (t / 2 + 0.01) * Math.sign(at || 1), y: yy, z: uu });
            }
          }
        }
      }
    }
  };

  /** Köşe taşları (dönüşümlü uzun/kısa bloklar) */
  const quoins = (x, z, h) => {
    for (let y = 0.25, k = 0; y < h - 0.2; y += 0.5, k++) {
      const long = k % 2 === 0;
      b.box(long ? 0.62 : 0.48, 0.42, long ? 0.48 : 0.62, C.stone, { x, y, z, jitter: 0.1 });
    }
  };

  /** Döküntü yığını */
  const rubble = (x, z, n, spread = 1.2) => {
    for (let i = 0; i < n; i++) {
      const r = 0.14 + rand() * 0.26;
      b.add(new THREE.DodecahedronGeometry(r, 0), rand() < 0.3 ? C.brick : C.rubble, {
        x: x + (rand() - 0.5) * spread * 2,
        y: r * 0.6,
        z: z + (rand() - 0.5) * spread,
        rx: rand() * 3,
        ry: rand() * 3,
        sy: 0.7,
        jitter: 0.12,
      });
    }
  };

  if (variant === 0) {
    // Taş ev kalıntısı: pencereli arka duvar, kırık yan duvar, çökmüş ön duvar ve kiriş iskeleti
    wall({ axis: 'x', at: -3.1, from: -3, to: 3, h: 3.5, holes: [{ u0: -1.6, u1: -0.4, y0: 1.3, y1: 2.4 }, { u0: 0.9, u1: 2.0, y0: 1.3, y1: 2.4 }] });
    wall({ axis: 'z', at: -2.8, from: -2.9, to: 3.1, h: 3.5, jagged: 1.9, holes: [{ u0: 0.2, u1: 1.3, y0: 1.2, y1: 2.3 }] });
    quoins(-2.85, -3.15, 3.5);
    quoins(2.85, -3.15, 2.9);
    // Çökmüş ön duvar parçası
    b.box(3, 1.6, 0.4, C.plasterDark, { x: 1.5, y: 0.8, z: 3.1, rx: 0.35 });
    b.box(1.6, 0.9, 0.4, C.plasterDark, { x: -1.6, y: 0.4, z: 3.0, rx: -0.5, ry: 0.2 });
    // Çökmüş çatı: kirişler + tahta parçası
    b.box(4.5, 0.3, 3.2, C.woodDark, { x: -0.5, y: 1.4, z: 1.5, rx: 0.4 });
    for (let i = 0; i < 3; i++) {
      b.box(0.18, 0.2, 6.2, C.wood, { x: -2 + i * 1.6, y: 3.3 - i * 0.55, z: -0.1, rx: 0.08 + i * 0.16, rz: (rand() - 0.5) * 0.2 });
    }
    rubble(1.2, 2.2, 9, 1.6);
    rubble(-1.8, -1.6, 4, 0.8);
  } else if (variant === 1) {
    // İki katlı kabuk: pencere sıraları, kat döşemesi, yarısı yıkılmış üst kat ve sarkan demirler
    b.box(8, 0.9, 7, C.plaster, { y: -0.15, jitter: 0.04 });
    const winRow = (y0) => [
      { u0: -2.9, u1: -1.9, y0, y1: y0 + 1.1 },
      { u0: -0.5, u1: 0.5, y0, y1: y0 + 1.1 },
      { u0: 1.9, u1: 2.9, y0, y1: y0 + 1.1 },
    ];
    wall({ axis: 'x', at: -3.3, from: -4, to: 4, h: 4, holes: winRow(1.1) });
    wall({ axis: 'z', at: 3.6, from: -3.5, to: 3.5, h: 4, holes: [{ u0: -1.8, u1: -0.8, y0: 1.1, y1: 2.2 }, { u0: 0.9, u1: 1.9, y0: 1.1, y1: 2.2 }] });
    wall({ axis: 'z', at: -3.6, from: -3.5, to: 3.5, h: 4, jagged: 1.4, holes: [{ u0: -0.6, u1: 0.4, y0: 1.1, y1: 2.2 }] });
    quoins(-3.8, -3.3, 4);
    quoins(3.8, -3.3, 4);
    // Üst kat: kırık döşeme + yarım duvar
    b.box(7.2, 0.3, 6.4, C.woodDark, { y: 4.1, rz: 0.06 });
    for (let i = 0; i < 4; i++) {
      const x = -3.6 + i * 1.3;
      const hh = 1.6 - i * 0.35 - rand() * 0.3;
      b.box(1.3, hh, 0.36, C.plasterDark, { x, y: 4.25 + hh / 2, z: -3.3 });
    }
    // Sarkan inşaat demirleri
    for (let i = 0; i < 5; i++) {
      b.cyl(0.025, 0.025, 0.9 + rand() * 0.6, 4, C.metalRust, { x: 1.5 + i * 0.45, y: 4.5, z: -3.3 + rand() * 0.2, rz: (rand() - 0.5) * 0.5, rx: -0.3 });
    }
    rubble(1.5, 2.5, 12, 1.8);
  } else {
    // Ahşap baraka: tek tek tahtalar (eksik/kırık olanlar), köşe direkleri, oluklu sac çatı
    b.box(5, 0.85, 4, C.wood, { y: -0.18, jitter: 0.06 });
    const planks = (axis, at, from, to, h) => {
      for (let u = from + 0.16; u < to - 0.1; u += 0.34) {
        if (rand() < 0.08) continue; // eksik tahta
        const ph = h - rand() * (rand() < 0.2 ? 1.2 : 0.15);
        const col = rand() < 0.5 ? C.wood : C.woodDark;
        if (axis === 'x') b.box(0.3, ph, 0.12, col, { x: u, y: ph / 2, z: at, rz: (rand() - 0.5) * 0.04, jitter: 0.12 });
        else b.box(0.12, ph, 0.3, col, { x: at, y: ph / 2, z: u, rx: (rand() - 0.5) * 0.04, jitter: 0.12 });
      }
    };
    planks('x', -1.9, -2.5, 2.5, 3);
    planks('z', 2.25, -2, 2, 3);
    planks('z', -2.25, -2, 0.6, 3); // kapı boşluğu
    [[-2.3, -1.95], [2.3, -1.95], [-2.3, 1.95], [2.3, 1.95]].forEach(([x, z]) => b.box(0.22, 3.1, 0.22, C.frame, { x, y: 1.55, z }));
    // Yatay kuşak
    b.box(5, 0.14, 0.16, C.frame, { y: 2.2, z: -1.82 });
    // Oluklu sac çatı: dönüşümlü şeritler, bir köşesi kalkık
    for (let i = 0; i < 9; i++) {
      const x = -2.4 + i * 0.6;
      b.box(0.62, i % 2 ? 0.06 : 0.12, 4.4, i === 7 ? C.metalRust : C.metal, { x, y: 3.25 + x * 0.0, z: 0, rx: 0.08, rz: i === 8 ? -0.35 : 0, jitter: 0.08 });
    }
    rubble(1.6, 1.4, 4, 0.8);
  }

  const mesh = new THREE.Mesh(b.build({ aoHeight: 1.1, aoMin: 0.6 }), SHARED_MAT);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Loot crate inside
  const lootCrate = new THREE.Group();
  const crateBox = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), BMAT.wood);
  crateBox.castShadow = true;
  lootCrate.add(crateBox);
  const crateGlow = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.4), BMAT.neonYellow);
  crateGlow.position.y = 0.26;
  lootCrate.add(crateGlow);
  lootCrate.position.set(0.8, 0.35, 0.5);
  lootCrate.userData.isLoot = true;
  lootCrate.userData.lootType = lootType;
  lootCrate.userData.collected = false;
  group.add(lootCrate);

  group.userData.type = 'ruined_house';
  group.userData.lootCrate = lootCrate;
  return group;
}

// ─────────────────────────────────────────────
//  Askeri Baraka
// ─────────────────────────────────────────────
export function createMilitaryBarrack() {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(11.2, 1.6, 8.6), BMAT.concreteDark);
  plinth.position.set(0, -0.78, 0.8);
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main structure
  const body = new THREE.Mesh(new THREE.BoxGeometry(10, 3.8, 5.5), BMAT.militaryGreen);
  body.position.y = 1.9;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Curved roof (Quonset hut style)
  const roofCurve = new THREE.Mesh(
    new THREE.CylinderGeometry(2.9, 2.9, 10.2, 12, 1, false, 0, Math.PI),
    BMAT.roofMetal
  );
  roofCurve.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  roofCurve.position.y = 3.1;
  roofCurve.castShadow = true;
  group.add(roofCurve);

  // Windows (knocked out)
  [-3, 0, 3].forEach((x) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.08), BMAT.glassBreak);
    win.position.set(x, 1.8, -2.78);
    group.add(win);
  });

  // Door frame
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.1), BMAT.woodWorn);
  door.position.set(0, 1.1, 2.76);
  group.add(door);

  // Sandbag wall in front (shared geometry, no tiny-bag shadow spam)
  const sandbagGeo = new THREE.BoxGeometry(0.9, 0.5, 0.65);
  for (let i = -3; i <= 3; i++) {
    const bag = new THREE.Mesh(sandbagGeo, BMAT.sandbag);
    bag.position.set(i * 0.9, 0.25, 4.0 + Math.abs(i) * 0.08);
    bag.rotation.y = i * 0.05;
    group.add(bag);
  }
  for (let i = -2; i <= 2; i++) {
    const bag2 = new THREE.Mesh(sandbagGeo, BMAT.sandbag);
    bag2.position.set(i * 0.9, 0.72, 3.9);
    group.add(bag2);
  }

  // Loot ammo box (placed in front of doorway by sandbags so player can reach it!)
  const lootCrate = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.4), BMAT.militaryGreen);
  box.castShadow = true;
  lootCrate.add(box);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.3), BMAT.neonYellow);
  glow.position.y = 0.22;
  lootCrate.add(glow);
  lootCrate.position.set(-3.4, 0.24, 3.15);
  lootCrate.userData.isLoot = true;
  lootCrate.userData.lootType = 'battery';
  lootCrate.userData.collected = false;
  group.add(lootCrate);

  group.userData.type = 'military_barrack';
  group.userData.lootCrate = lootCrate;
  return group;
}

// ─────────────────────────────────────────────
//  Ahır / Barn
// ─────────────────────────────────────────────
export function createBarn() {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.6, 6.8), BMAT.concreteDark);
  plinth.position.y = -0.78;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main barn body
  const body = new THREE.Mesh(new THREE.BoxGeometry(9, 5.1, 6), BMAT.woodWorn);
  body.position.y = 2.55;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Pitched roof
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 4), BMAT.roofRed);
  roofL.position.set(0, 5.0, 0);
  roofL.rotation.z = -0.52;
  roofL.castShadow = true;
  group.add(roofL);
  const roofR = roofL.clone();
  roofR.rotation.z = 0.52;
  group.add(roofR);

  // Ridge cap
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 0.5), BMAT.roofRed);
  ridge.position.y = 5.4;
  group.add(ridge);

  // Barn doors (ajar)
  const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.5, 2.0), BMAT.wood);
  doorL.position.set(4.52, 1.75, -0.4);
  doorL.rotation.y = 0.45;
  doorL.castShadow = true;
  group.add(doorL);

  // Loot scrap right outside ajar barn door
  const lootCrate = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.5), BMAT.rust);
  lootCrate.add(box);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.3), BMAT.neonYellow);
  glow.position.y = 0.23;
  lootCrate.add(glow);
  lootCrate.position.set(5.4, 0.24, 0.6);
  lootCrate.userData.isLoot = true;
  lootCrate.userData.lootType = 'scrap';
  lootCrate.userData.collected = false;
  group.add(lootCrate);

  group.userData.type = 'barn';
  group.userData.lootCrate = lootCrate;
  return group;
}

// ─────────────────────────────────────────────
//  Uçurum kenarı korkuluğu (Cliff guard rail)
// ─────────────────────────────────────────────
export function createGuardRail(length = 8) {
  const group = new THREE.Group();
  const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.1, 5);
  const postCount = Math.max(2, Math.floor(length / 2.5));
  for (let i = 0; i <= postCount; i++) {
    const post = new THREE.Mesh(postGeo, BMAT.guardPost);
    post.position.set((i / postCount - 0.5) * length, 0.55, 0);
    group.add(post);
  }

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.1, 0.1), BMAT.guardRail);
  topRail.position.set(0, 1.0, 0);
  group.add(topRail);

  const midRail = topRail.clone();
  midRail.position.y = 0.6;
  group.add(midRail);

  return group;
}

// ─────────────────────────────────────────────
//  Uçurum kenarı derin çukur markörü (görünmez duvar değil, görsel)
// ─────────────────────────────────────────────
export function createCliffEdgeMarkers(zLength = 100) {
  const group = new THREE.Group();
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5);
  const count = Math.max(2, Math.floor(zLength / 12));
  for (let i = 0; i < count; i++) {
    const pole = new THREE.Mesh(poleGeo, BMAT.cliffMarker);
    pole.position.set(0, 0.45, (i / (count - 1) - 0.5) * zLength);
    group.add(pole);
  }
  return group;
}

// ─────────────────────────────────────────────
//  Klasik Kıyamet-Sonrası Benzinlik (Gas Station)
// ─────────────────────────────────────────────
export function createGasStation() {
  const group = new THREE.Group();

  const trimCream = new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.72, flatShading: true });
  const fuelRed = new THREE.MeshStandardMaterial({ color: 0xc83b2b, roughness: 0.6, flatShading: true });
  const pumpBlue = new THREE.MeshStandardMaterial({ color: 0x2a6f8e, roughness: 0.65, flatShading: true });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.72, metalness: 0.3, flatShading: true });

  // Deep retaining concrete apron (zero terrain burial / zero floating edges)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(17.5, 2.2, 12.0), BMAT.concreteDark);
  apron.position.set(0, -1.06, 0);
  apron.receiveShadow = true;
  group.add(apron);

  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.14, 11.7), BMAT.asphalt);
  topSlab.position.set(0, 0.05, 0);
  topSlab.receiveShadow = true;
  group.add(topSlab);

  // Mini-mart / Office booth behind pumps
  const store = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.3, 4.2), trimCream);
  store.position.set(-4.2, 1.72, -3.2);
  store.castShadow = true;
  store.receiveShadow = true;
  group.add(store);

  const storeTrim = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.45, 4.4), fuelRed);
  storeTrim.position.set(-4.2, 3.32, -3.2);
  group.add(storeTrim);

  // Boarded store window & door
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 0.16), steelDark);
  door.position.set(-2.4, 1.18, -1.06);
  const win = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.35, 0.14), BMAT.glassBreak);
  win.position.set(-5.3, 1.75, -1.06);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.18), BMAT.woodWorn);
  plank.position.set(-5.3, 1.75, -0.96);
  plank.rotation.z = 0.08;
  group.add(door, win, plank);

  // Fuel Canopy over drive-through lane
  [
    [-1.4, 1.9],
    [5.6, 1.9],
    [-1.4, 4.2],
    [5.6, 4.2],
  ].forEach(([cx, cz]) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.44, 4.6, 0.44), steelDark);
    col.position.set(cx, 2.38, cz);
    col.castShadow = true;
    group.add(col);
  });

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.55, 5.4), trimCream);
  canopy.position.set(2.1, 4.85, 3.05);
  canopy.castShadow = true;
  group.add(canopy);

  const canopyBand = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.34, 5.55), fuelRed);
  canopyBand.position.set(2.1, 4.82, 3.05);
  group.add(canopyBand);

  const signGlow = BMAT.neonYellow.clone();
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.65, 0.16), signGlow);
  signBoard.position.set(2.1, 5.5, 5.75);
  group.add(signBoard);

  // 2 Classic Fuel Pump Islands
  [0.2, 4.0].forEach((px, idx) => {
    const island = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.28, 1.1), BMAT.concrete);
    island.position.set(px, 0.22, 3.05);
    group.add(island);

    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.65, 0.65), idx === 0 ? fuelRed : pumpBlue);
    pump.position.set(px, 1.15, 3.05);
    pump.castShadow = true;
    group.add(pump);

    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.45, 0.68), trimCream);
    dial.position.set(px, 1.48, 3.05);
    group.add(dial);
  });

  // Roadside Price Totem Sign
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.6, 0.32), steelDark);
  pole.position.set(7.4, 2.8, 4.6);
  pole.castShadow = true;
  const totem = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.4, 0.28), fuelRed);
  totem.position.set(7.4, 4.4, 4.6);
  const totemFace = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.32), trimCream);
  totemFace.position.set(7.4, 4.4, 4.6);
  group.add(pole, totem, totemFace);

  // Decorative drums & spare tires near store wall
  [-7.2, -6.5].forEach((dx, i) => {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 8), i === 0 ? fuelRed : pumpBlue);
    drum.position.set(dx, 0.64, 0.2);
    drum.castShadow = true;
    group.add(drum);
  });

  // Supply crate beside mini-mart
  const lootCrate = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.62), BMAT.wood);
  box.castShadow = true;
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.4), signGlow);
  glow.position.y = 0.27;
  lootCrate.add(box, glow);
  lootCrate.position.set(-1.1, 0.36, -0.5);
  lootCrate.userData.isLoot = true;
  lootCrate.userData.lootType = 'scrap';
  lootCrate.userData.collected = false;
  group.add(lootCrate);

  group.userData.type = 'gas_station';
  group.userData.interactRadius = 9.0;
  group.userData.neonMat = signGlow;
  group.userData.lootCrate = lootCrate;
  return group;
}

// ─────────────────────────────────────────────
//  Yan Patika / Dere / Dağ Eteği Köprüleri
// ─────────────────────────────────────────────
export function createBridgeStructure(length = 15, width = 7.4, style = 'timber') {
  const group = new THREE.Group();

  const woodMat = BMAT.wood;
  const woodDark = BMAT.woodWorn;
  const stoneMat = BMAT.concreteDark;
  const steelMat = BMAT.roofMetal;
  const warnMat = BMAT.neonYellow;

  // Deep stone abutment piers ONLY at the two outer riverbanks (center span over water stays 100% open!)
  const pierGeo = new THREE.BoxGeometry(width + 1.0, 5.2, 2.0);
  [-length * 0.5 + 0.4, length * 0.5 - 0.4].forEach((pz) => {
    const pier = new THREE.Mesh(pierGeo, stoneMat);
    pier.position.set(0, -3.02, pz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
  });

  // Bank edge support pilings (outside center water channel so middle span stays completely hollow!)
  [-length * 0.38, length * 0.38].forEach((pz) => {
    [-width * 0.44, width * 0.44].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.6, 6), style === 'steel_truss' ? steelMat : woodDark);
      post.position.set(px, -2.72, pz);
      post.castShadow = true;
      group.add(post);
    });
  });

  // Main deck planks (top at y = -0.04, bottom at y = -0.40 -> zero overlap with piers!)
  const deckMat = style === 'stone' ? BMAT.concrete : woodMat;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.36, length), deckMat);
  deck.position.set(0, -0.22, 0);
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  // Cross plank ridges cleanly above main deck (y = 0.00 -> top at +0.04)
  const plankCount = Math.max(6, Math.floor(length / 1.15));
  for (let i = 0; i < plankCount; i++) {
    const pz = -length * 0.46 + (i / (plankCount - 1)) * length * 0.92;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.08, 0.55), style === 'stone' ? stoneMat : woodDark);
    plank.position.set(0, 0.0, pz);
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Side guard rails / stone parapets / steel trusses
  [-width * 0.48, width * 0.48].forEach((rx) => {
    const railH = style === 'steel_truss' ? 1.25 : 0.78;
    const railMat = style === 'steel_truss' ? steelMat : style === 'stone' ? stoneMat : woodDark;
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, length), railMat);
    topBeam.position.set(rx, railH, 0);
    topBeam.castShadow = true;
    group.add(topBeam);

    const postCount = 5;
    for (let i = 0; i < postCount; i++) {
      const pz = -length * 0.46 + (i / (postCount - 1)) * length * 0.92;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, railH + 0.2, 0.28), railMat);
      post.position.set(rx, railH * 0.5, pz);
      post.castShadow = true;
      group.add(post);
    }

    // Approach corner warning markers
    [-length * 0.48, length * 0.48].forEach((ez) => {
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.3), warnMat);
      marker.position.set(rx, railH + 0.16, ez);
      group.add(marker);
    });
  });

  return group;
}
