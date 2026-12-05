import * as THREE from 'three';
import { CHECKPOINT_GATES, WORLD, ENCOUNTERS, TRADER_OUTPOSTS } from '../config.js';
import { disposeObject3D } from '../utils/dispose.js';
import { planRuinedCabins, buildRoadsideDressing } from './roadside.js';
import { planFieldGarages, buildFieldGarage } from './fieldGarage.js';
import {
  TERRAIN_ZONES,
  RIVER_CONFIG,
  configureLevelTerrain,
  createSeededRandom,
  createValleyTerrain,
  clearTerrainPads,
  registerTerrainPad,
  getRoadCenterX,
  getRoadSlopeX,
  getRoadYaw,
  getTrailHalfWidth,
  getTerrainMeshHeight,
  getStreamCenterZ,
  getDistanceToRoad,
  getRawTerrainHeight,
  getTerrainHeight,
  getTerrainNormal,
  getSideTrails,
  getSideTrailPoint,
  getRampRoutes,
  getRampRoutePoint,
  getStreams,
  getPonds,
  getWaterfalls,
  getLevelEncounterConfigs,
  isInWaterFeature,
  isOnAnyTrail,
} from './terrain.js';
import {
  createPineTree,
  createBroadleafTree,
  createPoplarTree,
  createSpruceTree,
  createSakuraTree,
  createBirchTree,
  createDeadFallenTree,
  createBoulder,
  createCliffBlock,
  createTent,
  createCampfire,
  createWoodenFence,
  createSignpost,
  createStump,
  createSolarBollard,
  createSupplyPickup,
  createExtractionPad,
  createSafeOutpost,
  createMilitaryBase,
  createLaunchRampVisual,
  createLandingApronMarker,
  createFallenLog,
  createFlatTrailStone,
  createMudPuddle,
  createWreckedCar,
  createOilBarrelCluster,
  createCrateBarricade,
  createSpikeBarricade,
  createChainedGateBarrier,
  createTireStack,
  createWaterTower,
  createBrokenRoadSlab,
  createPondVisual,
  createStreamVisual,
  createWaterfallVisual,
} from './props.js';
import {
  createEVStation,
  createGasStation,
  createRuinedHouse,
  createMilitaryBarrack,
  createBarn,
  createGuardRail,
  createBridgeStructure,
} from './buildings.js';

// Reusable scratch objects for zero-allocation camera frustum culling
const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _tmpSphere = new THREE.Sphere();

function trailOffsetToWorldX(z, signedPerpOffset) {
  const slope = getRoadSlopeX(z);
  return getRoadCenterX(z) + signedPerpOffset * Math.hypot(1, slope);
}

function alignToTerrain(obj, x, z, yaw = 0, yOffset = 0) {
  const y = getTerrainHeight(x, z);
  const normal = getTerrainNormal(x, z);
  const up = new THREE.Vector3(0, 1, 0);
  const tilt = new THREE.Quaternion().setFromUnitVectors(up, normal);
  const rotY = new THREE.Quaternion().setFromAxisAngle(up, yaw);
  obj.position.set(x, y + yOffset, z);
  obj.quaternion.multiplyQuaternions(tilt, rotY);
}

function computePadTargetY(attachX, padX, padZ) {
  const yAttach = getRawTerrainHeight(attachX, padZ);
  const yCenter = getRawTerrainHeight(padX, padZ);
  return Math.max(yAttach + 0.04, (yAttach + yCenter) * 0.5);
}

export function buildWorld(scene, options = {}) {
  const cfgIn = options || {};
  const level = Math.max(1, Math.floor(cfgIn.level || cfgIn.order || 1));
  const seed = cfgIn.seed !== undefined ? cfgIn.seed : 203509;
  const goalZ = cfgIn.goalZ ?? WORLD.GOAL_Z;
  const levelState = configureLevelTerrain({ level, seed });
  const cfg = levelState.cfg;
  const rand = createSeededRandom(seed ^ 0x9e3779b9);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const colliders = []; // { x, z, radius }
  const pickups = [];   // { id, type, x, z, mesh, collected, baseY, bonusFoot }
  const animatedFlames = [];
  const animatedWater = [];
  const waterfalls = [];
  const destructibleTrees = [];
  const destructibleProps = [];
  const evStations = [];
  const gasStations = [];
  const secondaryBridges = [];
  const extractionZones = [];

  const sideTrails = getSideTrails();
  const streams = getStreams();
  const ponds = getPonds();
  const waterfallSpecs = getWaterfalls();
  const encounterCoords = getLevelEncounterConfigs();
  const rampRoutes = getRampRoutes();

  clearTerrainPads();

  // 1. Cleanly Spaced Roadside Landmarks (never crowded next to each other or encounters!)
  const landmarkSpecs = [
    { kind: 'gas_station', z: -215 + (rand() - 0.5) * 20, side: rand() < 0.5 ? 1 : -1, offset: 13.0, clearR: 16.0 },
    { kind: 'barn', z: -320 + (rand() - 0.5) * 18, side: rand() < 0.5 ? -1 : 1, offset: 13.0, clearR: 13.5 },
    { kind: 'ev_station', z: -635 + (rand() - 0.5) * 24, side: 1, offset: 12.6, clearR: 15.5 },
    { kind: 'ruined_house', variant: 1, lootType: 'medkit', z: -835 + (rand() - 0.5) * 20, side: rand() < 0.5 ? 1 : -1, offset: 12.2, clearR: 12.5 },
    { kind: rand() < 0.5 ? 'gas_station' : 'military_barrack', z: -990 + (rand() - 0.5) * 20, side: -1, offset: 13.0, clearR: 15.0 },
  ];

  // Guarantee at most 1 special landmark (scrapyard or ruined house) on a side trail
  if (sideTrails.length > 0) {
    const st = sideTrails[0];
    const midZ = (st.zStart + st.zEnd) * 0.5 + 16;
    if (!isInWaterFeature(getRoadCenterX(midZ), midZ, 12)) {
      const pt = getSideTrailPoint(st, midZ);
      landmarkSpecs.push({
        kind: st.kind === 'service' ? 'scrapyard' : 'ruined_house',
        variant: 2,
        lootType: 'battery',
        z: midZ,
        side: st.side,
        customX: pt.worldX + st.side * (st.halfW + 10.5),
        attachX: pt.worldX,
        clearR: 13.0,
        onSideTrail: true,
      });
    }
  }

  const landmarkCenters = [];
  landmarkSpecs.forEach((lm) => {
    if (Math.abs(lm.z - RIVER_CONFIG.Z) < RIVER_CONFIG.HALF_WIDTH + 22) return;
    if (streams.some((s) => Math.abs(lm.z - s.z) < 24)) return;
    const attachX = lm.attachX !== undefined ? lm.attachX : getRoadCenterX(lm.z);
    const sideCandidates = lm.customX !== undefined ? [lm.side] : [lm.side, -lm.side];

    let chosenX = null;
    let chosenSide = lm.side;
    for (const s of sideCandidates) {
      const candX = lm.customX !== undefined
        ? lm.customX
        : trailOffsetToWorldX(lm.z, s * (getTrailHalfWidth(lm.z) + lm.offset));
      if (isInWaterFeature(candX, lm.z, 12.0)) continue;
      if (!lm.onSideTrail && isOnAnyTrail(candX, lm.z, 7.5)) continue;
      if (encounterCoords.some((ec) => Math.hypot(candX - ec.x, lm.z - ec.z) < 42)) continue;
      if (landmarkCenters.some((other) => Math.abs(lm.z - other.z) < 72 && Math.hypot(candX - other.x, lm.z - other.z) < 65)) continue;
      chosenX = candX;
      chosenSide = s;
      break;
    }
    if (chosenX === null) return;

    const padFlatR = lm.kind === 'gas_station' || lm.kind === 'ev_station' ? 10.0 : 7.6;
    const padBlendR = 6.4;
    const targetY = computePadTargetY(attachX, chosenX, lm.z);

    registerTerrainPad({ x: chosenX, z: lm.z, flatR: padFlatR, blendR: padBlendR, targetY });
    landmarkCenters.push({ ...lm, side: chosenSide, x: chosenX, attachX, targetY });
  });

  // Register Terrain Pads for Encounter Shelters, Trader Outposts, Extraction Pads, 3 Camp Alcoves & Military Base (zero-burial guarantee!)
  encounterCoords.forEach((ec) => {
    const roadX = getRoadCenterX(ec.z);
    const targetY = computePadTargetY(roadX, ec.x, ec.z);
    registerTerrainPad({ x: ec.x, z: ec.z, flatR: 5.4, blendR: 4.8, targetY });
  });

  TRADER_OUTPOSTS.forEach((op) => {
    const roadX = getRoadCenterX(op.z);
    const ox = roadX + op.sideOffset;
    const targetY = computePadTargetY(roadX, ox, op.z);
    registerTerrainPad({ x: ox, z: op.z, flatR: 6.2, blendR: 5.2, targetY });
  });

  const extractionSpecs = Array.isArray(cfgIn.extractionPoints)
    ? cfgIn.extractionPoints
    : [
        {
          id: 'ext_valley_bridge',
          name: 'Köprü Karşı Tahliye Pisti',
          z: -605,
          side: 1,
          offset: 11.5,
          radius: 7.8,
        },
      ];
  const extractionCenters = extractionSpecs.map((ex) => {
    const ez = ex.z;
    const side = ex.side || 1;
    let exX = trailOffsetToWorldX(ez, side * (getTrailHalfWidth(ez) + (ex.offset ?? 11.5)));
    if (isInWaterFeature(exX, ez, 8.0)) {
      exX = trailOffsetToWorldX(ez, -side * (getTrailHalfWidth(ez) + (ex.offset ?? 11.5)));
    }
    const attachX = getRoadCenterX(ez);
    const targetY = computePadTargetY(attachX, exX, ez);
    registerTerrainPad({ x: exX, z: ez, flatR: 6.4, blendR: 5.2, targetY });
    return { ...ex, x: exX, z: ez, targetY };
  });

  const campLootZs = [-125, -430, -735];
  const campCenters = [];
  campLootZs.forEach((baseZ, idx) => {
    const cz = baseZ + (rand() - 0.5) * 18;
    if (Math.abs(cz - RIVER_CONFIG.Z) < 24) return;
    if (streams.some((s) => Math.abs(cz - s.z) < 22)) return;
    const roadX = getRoadCenterX(cz);
    const side = idx % 2 === 0 ? -1 : 1;
    const cx = trailOffsetToWorldX(cz, side * (getTrailHalfWidth(cz) + 9.4));
    if (isInWaterFeature(cx, cz, 8) || isOnAnyTrail(cx, cz, 4.5)) return;
    if (encounterCoords.some((ec) => Math.hypot(cx - ec.x, cz - ec.z) < 38)) return;
    if (landmarkCenters.some((lm) => Math.hypot(cx - lm.x, cz - lm.z) < 44)) return;
    if (extractionCenters.some((ex) => Math.hypot(cx - ex.x, cz - ex.z) < 28)) return;
    const targetY = computePadTargetY(roadX, cx, cz);
    registerTerrainPad({ x: cx, z: cz, flatR: 5.5, blendR: 4.5, targetY });
    campCenters.push({ x: cx, z: cz, side, targetY, idx });
  });

  // Fortified Military Base Plateau Pad (wide flat compound pad for gates, barracks, HQ & helipad)
  const goalX = getRoadCenterX(goalZ);
  const goalPadY = getRawTerrainHeight(goalX, goalZ);
  registerTerrainPad({ x: goalX, z: goalZ - 12, flatR: 28.0, blendR: 12.0, targetY: goalPadY });

  // Yol kenarı rezervleri (kulübe/araç/lamba) — ağaçlar ve diğer dekor bunlardan kaçınır
  const roadsideReserve = [];

  // Helper to check if a point is inside start, outpost, river, camp, landmark, extraction, or encounter clearings
  const isClearZone = (x, z, pad = 11) => {
    if (z < goalZ + 32) return true;
    if (z > -28 && getDistanceToRoad(x, z) < 16) return true;
    if (isInWaterFeature(x, z, 3.6)) return true;
    for (const wf of waterfallSpecs) {
      if (Math.abs(x - wf.x) < wf.width + 3.2 && Math.abs(z - wf.z) < 7.5) return true;
    }
    for (let i = 0; i < extractionCenters.length; i++) {
      const ex = extractionCenters[i];
      if ((x - ex.x) ** 2 + (z - ex.z) ** 2 < 10.5 * 10.5) return true;
    }
    for (const ec of encounterCoords) {
      const distSq = (x - ec.x) ** 2 + (z - ec.z) ** 2;
      if (distSq < pad * pad) return true;
      if (Math.abs(z - ec.z) < 14 && getDistanceToRoad(x, z) < getTrailHalfWidth(z) + 3.5) {
        return true;
      }
    }
    for (const op of TRADER_OUTPOSTS) {
      const ox = getRoadCenterX(op.z) + op.sideOffset;
      const distSq = (x - ox) ** 2 + (z - op.z) ** 2;
      if (distSq < (pad + 1.5) * (pad + 1.5)) return true;
      if (Math.abs(z - op.z) < 15 && getDistanceToRoad(x, z) < getTrailHalfWidth(z) + 4.0) {
        return true;
      }
    }
    for (const cp of CHECKPOINT_GATES) {
      if (Math.abs(z - cp.z) < 11.5 && getDistanceToRoad(x, z) < 19.5) return true;
    }
    for (const cc of campCenters) {
      if (Math.abs(z - cc.z) > 10) continue;
      if ((x - cc.x) ** 2 + (z - cc.z) ** 2 < 8.5 * 8.5) return true;
    }
    for (const lm of landmarkCenters) {
      if (Math.abs(z - lm.z) > lm.clearR + 2) continue;
      if ((x - lm.x) ** 2 + (z - lm.z) ** 2 < lm.clearR * lm.clearR) return true;
    }
    for (let i = 0; i < roadsideReserve.length; i++) {
      const rv = roadsideReserve[i];
      if (Math.abs(z - rv.z) > rv.r) continue;
      if ((x - rv.x) ** 2 + (z - rv.z) ** 2 < rv.r * rv.r) return true;
    }
    return false;
  };

  // Saha garajları (kontrol noktalarından hemen önce): arazi pedleri terrain'den önce
  const garagePlans = planFieldGarages({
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
    reserve: roadsideReserve,
  });

  // Yıkık kulübe yerleri: arazi pedleri terrain oluşturulmadan önce kaydedilmeli
  const cabinPlans = planRuinedCabins({
    rand,
    goalZ,
    riverZ: RIVER_CONFIG.Z,
    riverHalf: RIVER_CONFIG.HALF_WIDTH,
    streams,
    isClearZone,
    isInWaterFeature,
    isOnAnyTrail,
    trailOffsetToWorldX,
    getTrailHalfWidth,
    getRoadCenterX,
    getRawTerrainHeight,
    registerTerrainPad,
    computePadTargetY,
    reserve: roadsideReserve,
  });

  // 2. Build Chunked Valley Terrain & Distant Mountains
  const terrain = createValleyTerrain();
  worldGroup.add(terrain);

  const terrainChunks = terrain.userData.terrainChunks || [];
  const mountainMeshes = terrain.userData.mountainMeshes || [];
  mountainMeshes.forEach((pk) => {
    pk.userData.worldBox = new THREE.Box3().setFromObject(pk);
  });

  // Build spatial Z-chunks aligned 1:1 with terrain chunks for camera frustum culling!
  const chunks = terrainChunks.map((tc) => {
    const grp = new THREE.Group();
    worldGroup.add(grp);
    const box = tc.geometry.boundingBox.clone();
    box.min.y -= 8;
    box.max.y += 32;
    box.min.z -= 12;
    box.max.z += 12;
    return {
      zMin: tc.userData.zMin,
      zMax: tc.userData.zMax,
      group: grp,
      terrainChunk: tc,
      box,
      animatedWater: [],
      waterfalls: [],
      animatedFlames: [],
    };
  });

  const getChunkForZ = (z) => {
    for (let i = 0; i < chunks.length; i++) {
      if (z <= chunks[i].zMax && z >= chunks[i].zMin) return chunks[i];
    }
    return z > chunks[0].zMax ? chunks[0] : chunks[chunks.length - 1];
  };

  const addToChunk = (obj, z) => {
    const ch = getChunkForZ(z);
    ch.group.add(obj);
    return ch;
  };


  // 3. Natural Water Visuals: Ponds, Streams & Cliffside Waterfalls (inside chunks!)
  ponds.forEach((p) => {
    const pv = createPondVisual(p.rx, p.rz);
    pv.group.position.set(p.x, p.waterY, p.z);
    const ch = addToChunk(pv.group, p.z);
    const item = { kind: 'pond', mesh: pv.surface, baseY: 0, phase: rand() * 6.28, chunk: ch };
    animatedWater.push(item);
    ch.animatedWater.push(item);
  });

  streams.forEach((st) => {
    const sv = createStreamVisual(80, st.halfWidth * 1.76, (vx) => getStreamCenterZ(st, st.xCenter + vx) - st.z);
    sv.mesh.position.set(st.xCenter, st.waterY, st.z);
    const ch = addToChunk(sv.mesh, st.z);
    const item = { kind: 'stream', mesh: sv.mesh, baseVertY: sv.baseY, phase: st.phase, chunk: ch };
    animatedWater.push(item);
    ch.animatedWater.push(item);

    if (st.bridges) {
      st.bridges.forEach((br) => {
        const bGroup = createBridgeStructure(br.halfLen * 2, br.halfW * 2, br.style);
        bGroup.position.set(br.x, br.deckY, br.z);
        bGroup.rotation.y = br.yaw || 0;
        addToChunk(bGroup, br.z);
        secondaryBridges.push({ x: br.x, z: br.z, halfLen: br.halfLen, halfW: br.halfW, style: br.style });
      });
    }
  });

  // Ramp-Jump Elevated Sky/Cliff Route Visuals (launch ramp structure + landing apron beacons)
  rampRoutes.forEach((rr) => {
    const heightGain = rr.rampLipY - rr.rampStartY;
    const rampMesh = createLaunchRampVisual(rr.halfW * 1.9, rr.rampLen, heightGain);
    rampMesh.position.set(rr.rampStartX, rr.rampStartY, rr.zRampStart);
    rampMesh.rotation.y = rr.rampYaw;
    addToChunk(rampMesh, rr.zRampStart);

    const pLand = getRampRoutePoint(rr, rr.zLandLip);
    const landY = getTerrainHeight(pLand.worldX, rr.zLandLip);
    const landMarker = createLandingApronMarker(rr.halfW * 2.2);
    landMarker.position.set(pLand.worldX, landY, rr.zLandLip);
    landMarker.rotation.y = getRoadYaw(rr.zLandLip);
    addToChunk(landMarker, rr.zLandLip);
  });

  waterfallSpecs.forEach((wf) => {
    const height = Math.max(14, wf.topY - wf.bottomY);
    const wfv = createWaterfallVisual(wf.width, height);
    wfv.group.position.set(wf.x, wf.bottomY, wf.z);
    wfv.group.rotation.y = wf.side > 0 ? -Math.PI / 2 : Math.PI / 2;
    const ch = addToChunk(wfv.group, wf.z);
    const wfItem = {
      ...wfv,
      pos: new THREE.Vector3(wf.x - wf.side * 2.8, wf.bottomY + 0.6, wf.z),
      phase: rand() * 6.28,
      chunk: ch,
    };
    waterfalls.push(wfItem);
    ch.waterfalls.push(wfItem);
  });

  // 4. Trail & Side-Trail Degradation Visual Dressing
  TERRAIN_ZONES.forEach((tz) => {
    const yaw = getRoadYaw(tz.z);
    const centerX = tz.onSideTrail
      ? getSideTrailPoint(tz.onSideTrail, tz.z).worldX + (tz.lateralBias || 0)
      : trailOffsetToWorldX(tz.z, tz.lateralBias || 0);

    if (tz.type === 'mud') {
      const puddle = createMudPuddle((tz.width || 3.4) * 0.64, tz.length * 0.34);
      alignToTerrain(puddle, centerX, tz.z, yaw, 0.04);
      addToChunk(puddle, tz.z);
    } else if (tz.type === 'rocky') {
      const halfW = tz.onSideTrail ? tz.onSideTrail.halfW : getTrailHalfWidth(tz.z);
      const stoneCount = 6 + Math.floor(rand() * 4);
      for (let i = 0; i < stoneCount; i++) {
        const sz = tz.z + (rand() - 0.5) * tz.length * 0.85;
        const baseCx = tz.onSideTrail ? getSideTrailPoint(tz.onSideTrail, sz).worldX : getRoadCenterX(sz);
        const sx = baseCx + (rand() - 0.5) * halfW * 1.7;
        const stone = createFlatTrailStone(0.45 + rand() * 0.55, rand() < 0.55);
        alignToTerrain(stone, sx, sz, rand() * Math.PI * 2, -0.04);
        addToChunk(stone, sz);
      }
    } else if (tz.type === 'pothole') {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + rand() * 0.8;
        const sx = centerX + Math.cos(a) * (tz.width * 0.72);
        const sz = tz.z + Math.sin(a) * (tz.length * 0.25);
        const rimStone = createFlatTrailStone(0.35 + rand() * 0.25, true);
        alignToTerrain(rimStone, sx, sz, rand() * Math.PI, -0.02);
        addToChunk(rimStone, sz);
      }
    } else if (tz.type === 'broken_road') {
      const slabCount = 2 + Math.floor(rand() * 2);
      for (let i = 0; i < slabCount; i++) {
        const sz = tz.z + (rand() - 0.5) * tz.length * 0.65;
        const baseCx = tz.onSideTrail ? getSideTrailPoint(tz.onSideTrail, sz).worldX : getRoadCenterX(sz);
        const sx = baseCx + (rand() - 0.5) * 3.8;
        const slab = createBrokenRoadSlab(1.8 + rand() * 0.9, 1.3 + rand() * 0.7);
        alignToTerrain(slab, sx, sz, yaw + (rand() - 0.5) * 0.5, 0.01);
        addToChunk(slab, sz);
      }
    }
  });

  let propCounter = 0;
  const addDestructibleProp = ({
    kind,
    mesh,
    x,
    z,
    yaw,
    radius,
    requiredUpgrades = null,
    upgradeHint = null,
    minSpeed = 4.2,
    speedRetention = 0.86,
    debrisColor = 0xb27948,
    climbable = false,
    propHeight = 0.5,
  }) => {
    alignToTerrain(mesh, x, z, yaw, -0.02);
    addToChunk(mesh, z);

    const y = getTerrainHeight(x, z);
    const propRecord = {
      id: `dp_${propCounter++}`,
      kind,
      mesh,
      x,
      y,
      z,
      radius,
      origRadius: radius,
      requiredUpgrades,
      upgradeHint,
      minSpeed,
      speedRetention,
      debrisColor,
      broken: false,
      fallTimer: 0,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      initialPos: mesh.position.clone(),
      initialQuat: mesh.quaternion.clone(),
    };
    destructibleProps.push(propRecord);
    colliders.push({
      x,
      z,
      radius,
      origRadius: radius,
      kind,
      climbable,
      propHeight,
      destructibleProp: propRecord,
    });
  };

  // 5. Well-Paced Trail Obstacles & Upgrade-Gated Barricades (clean spacing, never cluttered!)
  const obStep = Math.max(52, Math.round(92 / cfg.obstacleDensity));
  for (let z = -85; z > WORLD.GOAL_Z + 65; z -= obStep) {
    const obZ = z + (rand() - 0.5) * 16;
    if (isClearZone(getRoadCenterX(obZ), obZ, 12)) continue;
    // Saha garajı çıkışı temiz kalsın
    if (garagePlans.some((gp) => obZ < gp.z + 15 && obZ > gp.z - 48)) continue;
    if (streams.some((s) => Math.abs(obZ - s.z) < s.halfSpanZ + 10)) continue;

    const halfW = getTrailHalfWidth(obZ);
    const yaw = getRoadYaw(obZ);
    const side = rand() < 0.5 ? -1 : 1;
    const roll = rand();

    if (roll < 0.25) {
      const lat = side * (halfW * 0.45);
      const bx = trailOffsetToWorldX(obZ, lat);
      const isBarrel = rand() < 0.5;
      addDestructibleProp({
        kind: isBarrel ? 'oil_barrels' : 'crate_barricade',
        mesh: isBarrel ? createOilBarrelCluster(3) : createCrateBarricade(),
        x: bx,
        z: obZ,
        yaw: yaw + (rand() - 0.5) * 0.5,
        radius: 1.15,
        requiredUpgrades: null,
        minSpeed: 3.8,
        speedRetention: 0.9,
        debrisColor: isBarrel ? 0xd64c3b : 0xb27948,
      });
    } else if (roll < 0.46) {
      const lat = side * (halfW * 0.42);
      const bx = trailOffsetToWorldX(obZ, lat);
      addDestructibleProp({
        kind: 'spike_barricade',
        mesh: createSpikeBarricade(3.4),
        x: bx,
        z: obZ,
        yaw,
        radius: 1.55,
        requiredUpgrades: ['snowPlow', 'armoredDoors', 'rearRollCage'],
        upgradeHint: 'Kar Bıçağı veya Zırh gerekir!',
        minSpeed: 6.2,
        speedRetention: 0.84,
        debrisColor: 0xf59e0b,
      });
    } else if (roll < 0.64) {
      const lat = side * (halfW * 0.48);
      const bx = trailOffsetToWorldX(obZ, lat);
      const colors = [0x8b4a32, 0x4b6b5a, 0xa87c3a, 0x5c6470];
      addDestructibleProp({
        kind: 'wreck_car',
        mesh: createWreckedCar(Math.floor(rand() * 3), colors[Math.floor(rand() * colors.length)]),
        x: bx,
        z: obZ,
        yaw: yaw + (rand() - 0.5) * 0.65,
        radius: 1.55,
        requiredUpgrades: ['snowPlow', 'armoredDoors'],
        upgradeHint: 'Hurdayı parçalama: Kar Bıçağı veya Zırh!',
        minSpeed: 7.4,
        speedRetention: 0.8,
        debrisColor: 0x6b3a24,
      });
    } else if (roll < 0.82) {
      const logLen = 3.7 + rand() * 0.7;
      const latCenter = side * (halfW + 0.1);
      const lx = trailOffsetToWorldX(obZ, latCenter);
      const logYaw = yaw + (rand() - 0.5) * 0.35;
      const log = rand() < 0.45 ? createDeadFallenTree(logLen, 0.42) : createFallenLog(logLen, 0.42);
      addDestructibleProp({
        kind: 'log_blockade',
        mesh: log,
        x: lx,
        z: obZ,
        yaw: logYaw,
        radius: 1.45,
        requiredUpgrades: ['frontWinch', 'snowPlow', 'monsterWheels'],
        upgradeHint: 'Kütük barikatı: Ön Vinç, Kar Bıçağı veya Dev Teker!',
        minSpeed: 6.8,
        speedRetention: 0.85,
        debrisColor: 0x825433,
        climbable: true,
        propHeight: 0.48,
      });
    } else {
      const r = 1.12 + rand() * 0.42;
      const lat = side * (halfW - 0.4);
      const bx = trailOffsetToWorldX(obZ, lat);
      addDestructibleProp({
        kind: 'boulder',
        mesh: createBoulder(r, rand() < 0.5),
        x: bx,
        z: obZ,
        yaw: rand() * Math.PI * 2,
        radius: r * 0.84,
        requiredUpgrades: ['snowPlow', 'monsterWheels'],
        upgradeHint: 'Kaya engeli: Dev Teker veya Kar Bıçağı!',
        minSpeed: 9.2,
        speedRetention: 0.82,
        debrisColor: 0x9da0ae,
        climbable: true,
        propHeight: r * 0.56,
      });
    }
  }

  // Side Trail Obstacles (1 tactical barrier per side trail)
  sideTrails.forEach((st, idx) => {
    const zGate = st.zStart - (st.zStart - st.zEnd) * 0.3;
    const pt = getSideTrailPoint(st, zGate);
    if (isInWaterFeature(pt.worldX, zGate, 8)) return;
    if (st.kind === 'service' || idx % 2 === 0) {
      addDestructibleProp({
        kind: 'chained_gate',
        mesh: createChainedGateBarrier(st.halfW * 1.65),
        x: pt.worldX,
        z: zGate,
        yaw: getRoadYaw(zGate),
        radius: 1.85,
        requiredUpgrades: ['frontWinch', 'snowPlow'],
        upgradeHint: 'Zincirli kapı: Ön Vinç veya Kar Bıçağı gerekir!',
        minSpeed: 5.5,
        speedRetention: 0.86,
        debrisColor: 0xd9433b,
      });
    } else {
      addDestructibleProp({
        kind: 'crate_barricade',
        mesh: createCrateBarricade(),
        x: pt.worldX + (rand() - 0.5) * 1.4,
        z: zGate,
        yaw: getRoadYaw(zGate),
        radius: 1.15,
        requiredUpgrades: null,
        minSpeed: 3.5,
        speedRetention: 0.92,
        debrisColor: 0xb27948,
      });
    }
  });

  // 6. Roadside 2035 Solar Bollards, Signposts & Guard Rails on Sharp Bends
  for (let z = -34; z > WORLD.GOAL_Z + 40; z -= 44) {
    const halfW = getTrailHalfWidth(z);
    const yaw = getRoadYaw(z);
    const slope = getRoadSlopeX(z);
    const side = ((Math.abs(z) / 44) | 0) % 2 === 0 ? 1 : -1;
    const bx = trailOffsetToWorldX(z, side * (halfW + 1.35));

    if (!isClearZone(bx, z, 9) && !isOnAnyTrail(bx, z, 0.5)) {
      const bollard = createSolarBollard();
      bollard.position.set(bx, getTerrainHeight(bx, z), z);
      addToChunk(bollard, z);
      roadsideReserve.push({ x: bx, z, r: 1.2 });
    }

    if (Math.abs(slope) > 0.36 && !isClearZone(getRoadCenterX(z), z, 11)) {
      const outerSide = slope > 0 ? -1 : 1;
      const fx = trailOffsetToWorldX(z, outerSide * (halfW + 2.2));
      if (!isOnAnyTrail(fx, z, 0.5)) {
        const isGuardRail = z < -420;
        const barrier = isGuardRail ? createGuardRail(6.0) : createWoodenFence(4.0);
        alignToTerrain(barrier, fx, z, yaw + Math.PI / 2, -0.02);
        addToChunk(barrier, z);
        colliders.push({
          x: fx,
          z,
          radius: 1.35,
          kind: isGuardRail ? 'guardrail' : 'fence',
          climbable: true,
          propHeight: isGuardRail ? 0.52 : 0.42,
        });
      }
    } else if (rand() < 0.25 && !isClearZone(bx, z, 9)) {
      const sx = trailOffsetToWorldX(z, -side * (halfW + 2.5));
      if (!isOnAnyTrail(sx, z, 0.4)) {
        addDestructibleProp({
          kind: 'signpost',
          mesh: createSignpost(),
          x: sx,
          z,
          yaw: yaw + (rand() - 0.5) * 0.5,
          radius: 0.65,
          requiredUpgrades: null,
          minSpeed: 3.2,
          speedRetention: 0.94,
          debrisColor: 0x945d36,
        });
      }
    }
  }

  // 6b. Yol kenarı dekoru: yıkık kulübeler, terk edilmiş araçlar, zincirleme kazalar, sokak lambaları
  const roadside = buildRoadsideDressing({
    rand,
    goalZ,
    riverZ: RIVER_CONFIG.Z,
    riverHalf: RIVER_CONFIG.HALF_WIDTH,
    quality: cfgIn.quality || 'medium',
    worldGroup,
    addToChunk,
    chunkGroupFor: (z) => getChunkForZ(z).group,
    colliders,
    reserve: roadsideReserve,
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
  });

  const fieldGarages = garagePlans.map((plan) => {
    const g = buildFieldGarage(plan, { rand: Math.random, getTerrainHeight, colliders });
    addToChunk(g.group, plan.z);
    return g;
  });

  // 7. Forest Trees (spread organically across the widened 180m valley floor!)
  for (let z = 30; z > WORLD.GOAL_Z - 60; z -= 9.5) {
    const treesInRow = 6 + Math.floor(rand() * 3);

    for (let i = 0; i < treesInRow; i++) {
      const tz = z + (rand() - 0.5) * 8.0;
      const side = rand() < 0.5 ? -1 : 1;
      const halfW = getTrailHalfWidth(tz);
      const distFromEdge = 3.5 + Math.pow(rand(), 1.12) * 76;
      const x = trailOffsetToWorldX(tz, side * (halfW + distFromEdge));
      if (isOnAnyTrail(x, tz, 2.8)) continue;
      if (isClearZone(x, tz, 9.8)) continue;

      const y = getTerrainHeight(x, tz);
      const roll = rand();
      let tree;
      let colRadius = 0.9;

      if (roll < 0.36) {
        const s = 0.9 + rand() * 0.72;
        tree = createPineTree(s, rand() < 0.35 ? 1 : 0);
        colRadius = 0.82 * s;
      } else if (roll < 0.56) {
        const s = 0.85 + rand() * 0.55;
        tree = createSpruceTree(s, rand() < 0.4 ? 1 : 0);
        colRadius = 0.78 * s;
      } else if (roll < 0.75) {
        const s = 0.88 + rand() * 0.52;
        tree = createBroadleafTree(s, rand() < 0.25);
        colRadius = 0.88 * s;
      } else if (roll < 0.88) {
        const s = 0.85 + rand() * 0.45;
        tree = createBirchTree(s);
        colRadius = 0.56 * s;
      } else if (roll < 0.95) {
        const s = 0.9 + rand() * 0.55;
        tree = createPoplarTree(s);
        colRadius = 0.52 * s;
      } else {
        const s = 0.88 + rand() * 0.38;
        tree = createSakuraTree(s);
        colRadius = 0.62 * s;
      }

      tree.position.set(x, y - 0.18, tz);
      tree.rotation.y = rand() * Math.PI * 2;
      // Only cast shadows for roadside/mid-range trees within directional shadow frustum reach
      if (distFromEdge > 28) {
        tree.castShadow = false;
      }
      addToChunk(tree, tz);

      const treeRecord = {
        mesh: tree,
        x,
        z: tz,
        radius: colRadius,
        broken: false,
        fallTimer: 0,
        fallAxis: new THREE.Vector3(1, 0, 0),
        initialRot: tree.quaternion.clone(),
        initialY: y - 0.18,
      };
      destructibleTrees.push(treeRecord);
      if (distFromEdge < 70) {
        colliders.push({ x, z: tz, radius: colRadius, origRadius: colRadius, tree: treeRecord });
      }
    }
  }

  // 8. Meadow Boulders, Stumps, Occasional Roadside Scrap Cars & Cliff Outcrops
  for (let z = 10; z > WORLD.GOAL_Z - 20; z -= 24) {
    [-1, 1].forEach((side) => {
      if (rand() < 0.76) {
        const cz = z + (rand() - 0.5) * 14;
        const halfW = getTrailHalfWidth(cz);
        const cx = trailOffsetToWorldX(cz, side * (halfW + 76 + rand() * 20));
        if (isOnAnyTrail(cx, cz, 4.5)) return;
        const w = 5.5 + rand() * 5;
        const h = 6.5 + rand() * 8;
        const d = 4.5 + rand() * 4.5;
        const cliff = createCliffBlock(w, h, d);
        cliff.position.set(cx, getTerrainHeight(cx, cz) - 1.4, cz);
        cliff.rotation.y = rand() * Math.PI;
        addToChunk(cliff, cz);
        colliders.push({ x: cx, z: cz, radius: Math.max(w, d) * 0.44 });
      }
    });

    if (rand() < 0.72) {
      const bz = z + (rand() - 0.5) * 14;
      const side = rand() < 0.5 ? -1 : 1;
      const halfW = getTrailHalfWidth(bz);
      const bx = trailOffsetToWorldX(bz, side * (halfW + 5.0 + rand() * 36));
      if (!isOnAnyTrail(bx, bz, 3.0) && !isClearZone(bx, bz, 9.0)) {
        if (rand() < 0.62) {
          const r = 1.05 + rand() * 1.2;
          const rock = createBoulder(r, rand() < 0.48);
          rock.position.set(bx, getTerrainHeight(bx, bz) - 0.15, bz);
          rock.rotation.y = rand() * Math.PI * 2;
          addToChunk(rock, bz);
          colliders.push({ x: bx, z: bz, radius: r * 0.85, kind: 'boulder', climbable: r <= 1.6, propHeight: r * 0.58 });
        } else if (rand() < 0.72) {
          const stump = createStump();
          stump.position.set(bx, getTerrainHeight(bx, bz) - 0.05, bz);
          stump.rotation.y = rand() * Math.PI * 2;
          addToChunk(stump, bz);
          colliders.push({ x: bx, z: bz, radius: 0.72, kind: 'stump', climbable: true, propHeight: 0.45 });
        } else {
          const wreckColors = [0x8b4a32, 0x3b6e68, 0xc28a38, 0x525866];
          const wreck = createWreckedCar(Math.floor(rand() * 3), wreckColors[Math.floor(rand() * wreckColors.length)]);
          alignToTerrain(wreck, bx, bz, rand() * Math.PI * 2, 0.02);
          addToChunk(wreck, bz);
          colliders.push({ x: bx, z: bz, radius: 1.65, kind: 'wreck_car' });
        }
      }
    }
  }

  // 9. Per-Chunk Instanced Grass & Colorful Wildflowers (culled cleanly per chunk!)
  addChunkedInstancedFoliage(chunks, rand);

  // 10. Supply Pickups
  const pickupTypes = ['battery', 'scrap', 'medkit'];
  let pickupId = 0;

  for (let z = -65; z > WORLD.GOAL_Z + 55; z -= 88) {
    const type = pickupTypes[pickupId % pickupTypes.length];
    const side = pickupId % 2 === 0 ? 1 : -1;
    const halfW = getTrailHalfWidth(z);
    const px = trailOffsetToWorldX(z, side * (halfW + 1.8 + rand() * 2.0));
    if (isInWaterFeature(px, z, 2.8)) continue;
    const py = getTerrainHeight(px, z);
    const mesh = createSupplyPickup(type);
    mesh.position.set(px, py, z);
    addToChunk(mesh, z);
    pickups.push({
      id: `p_${pickupId++}`,
      type,
      x: px,
      z,
      baseY: py,
      mesh,
      collected: false,
      bonusFoot: false,
    });
  }

  sideTrails.forEach((st, idx) => {
    const sz = st.zStart - (st.zStart - st.zEnd) * 0.56;
    const pt = getSideTrailPoint(st, sz);
    if (isInWaterFeature(pt.worldX, sz, 2.5)) return;
    const ltype = pickupTypes[idx % pickupTypes.length];
    const ly = getTerrainHeight(pt.worldX, sz);
    const mesh = createSupplyPickup(ltype);
    mesh.position.set(pt.worldX, ly, sz);
    addToChunk(mesh, sz);
    pickups.push({
      id: `side_${pickupId++}`,
      type: ltype,
      x: pt.worldX,
      z: sz,
      baseY: ly,
      mesh,
      collected: false,
      bonusFoot: false,
    });
  });
  rampRoutes.forEach((rr, idx) => {
    [0.48, 0.72].forEach((uSpot, k) => {
      const sz = rr.zStart - (rr.zStart - rr.zEnd) * uSpot;
      const pt = getRampRoutePoint(rr, sz);
      const ltype = pickupTypes[(idx + k) % pickupTypes.length];
      const ly = getTerrainHeight(pt.worldX, sz);
      const mesh = createSupplyPickup(ltype);
      mesh.position.set(pt.worldX, ly, sz);
      addToChunk(mesh, sz);
      pickups.push({
        id: `ramp_${pickupId++}`,
        type: ltype,
        x: pt.worldX,
        z: sz,
        baseY: ly,
        mesh,
        collected: false,
        bonusFoot: false,
      });
    });
  });


  campCenters.forEach((cc) => {
    const { x: cx, z, side, targetY, idx } = cc;
    const ch = getChunkForZ(z);

    const fence = createWoodenFence(4.4);
    const fx = cx - side * 3.1;
    fence.position.set(fx, targetY, z + 2.2);
    fence.rotation.y = side > 0 ? Math.PI / 2 + 0.25 : -Math.PI / 2 - 0.25;
    ch.group.add(fence);
    colliders.push({ x: fx, z: z + 2.2, radius: 1.5, kind: 'fence', climbable: true, propHeight: 0.42 });

    const tent = createTent(idx % 2 === 1);
    const tx = cx + side * 2.5;
    tent.position.set(tx, targetY, z - 2.0);
    tent.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    ch.group.add(tent);
    colliders.push({ x: tx, z: z - 2.0, radius: 1.9 });

    const fire = createCampfire();
    fire.position.set(cx - side * 0.8, targetY, z - 2.5);
    ch.group.add(fire);
    const fl = fire.getObjectByName('campfireFlame');
    if (fl) {
      animatedFlames.push(fl);
      ch.animatedFlames.push(fl);
    }

    const t1 = idx % 2 === 0 ? 'battery' : 'scrap';
    const t2 = idx % 2 === 0 ? 'medkit' : 'battery';
    [
      [cx, z, t1],
      [cx + side * 0.4, z + 2.4, t2],
      [cx - side * 1.1, z - 2.1, 'parts'],
    ].forEach(([lx, lz, ltype]) => {
      const ly = getTerrainHeight(lx, lz);
      const mesh = createSupplyPickup(ltype);
      mesh.position.set(lx, ly, lz);
      ch.group.add(mesh);
      pickups.push({
        id: `camp_${pickupId++}`,
        type: ltype,
        x: lx,
        z: lz,
        baseY: ly,
        mesh,
        collected: false,
        bonusFoot: true,
      });
    });
  });

  // Off-road Salvage Parts Crates (Hurda Parça) — placed off the main patika so earning upgrades requires effort!
  const salvagePartSpots = [
    { z: -98, side: 1, off: 5.8 },
    { z: -226, side: 1, off: 6.4 },
    { z: -396, side: 1, off: 6.6 },
    { z: -526, side: -1, off: 6.5 },
    { z: -614, side: 1, off: 6.8 },
    { z: -772, side: -1, off: 6.5 },
    { z: -878, side: 1, off: 6.8 },
    { z: -1018, side: 1, off: 6.2 },
  ];
  salvagePartSpots.forEach((sp, i) => {
    if (sp.z <= goalZ + 28) return;
    const halfW = getTrailHalfWidth(sp.z);
    let px = trailOffsetToWorldX(sp.z, sp.side * (halfW + sp.off));
    if (isInWaterFeature(px, sp.z, 3.0)) {
      px = trailOffsetToWorldX(sp.z, -sp.side * (halfW + sp.off));
    }
    if (isInWaterFeature(px, sp.z, 2.5)) return;
    const py = getTerrainHeight(px, sp.z);
    const mesh = createSupplyPickup('parts');
    mesh.position.set(px, py, sp.z);
    addToChunk(mesh, sp.z);
    pickups.push({
      id: `parts_${i}`,
      type: 'parts',
      x: px,
      z: sp.z,
      baseY: py,
      mesh,
      collected: false,
      bonusFoot: true,
    });
  });

  // 11. Roadside Landmarks (Seated flush on flattened terrain pads!)
  landmarkCenters.forEach((lm, idx) => {
    const yaw = getRoadYaw(lm.z) + (lm.side > 0 ? -Math.PI / 2 : Math.PI / 2);
    const y = lm.targetY;
    const ch = getChunkForZ(lm.z);
    let bldg;

    if (lm.kind === 'ev_station') {
      bldg = createEVStation();
      bldg.position.set(lm.x, y + 0.02, lm.z);
      bldg.rotation.y = getRoadYaw(lm.z);
      ch.group.add(bldg);
      bldg.updateMatrixWorld(true);

      const cos = Math.cos(bldg.rotation.y);
      const sin = Math.sin(bldg.rotation.y);
      [
        [-6.5, -3.5, 0.7],
        [6.5, -3.5, 0.7],
        [-6.5, 3.5, 0.7],
        [6.5, 3.5, 0.7],
        [-3.2, 0, 0.85],
        [3.2, 0, 0.85],
      ].forEach(([lx, lz, rad]) => {
        const wx = lm.x + lx * cos + lz * sin;
        const wz = lm.z - lx * sin + lz * cos;
        colliders.push({ x: wx, z: wz, radius: rad });
      });

      evStations.push({
        id: `ev_${idx}`,
        x: lm.x,
        z: lm.z,
        y,
        interactRadius: bldg.userData.interactRadius || 8.5,
        chargeAmount: bldg.userData.chargeAmount || 50,
        used: false,
        mesh: bldg,
        neonMat: bldg.userData.neonMat,
      });
    } else if (lm.kind === 'gas_station') {
      bldg = createGasStation();
      bldg.position.set(lm.x, y + 0.02, lm.z);
      bldg.rotation.y = lm.side > 0 ? -Math.PI / 2 : Math.PI / 2;
      ch.group.add(bldg);
      bldg.updateMatrixWorld(true);

      const cos = Math.cos(bldg.rotation.y);
      const sin = Math.sin(bldg.rotation.y);
      [
        [-4.2, -3.2, 2.7],
        [0.2, 3.05, 0.85],
        [4.0, 3.05, 0.85],
        [7.4, 4.6, 0.65],
      ].forEach(([lx, lz, rad]) => {
        const wx = lm.x + lx * cos + lz * sin;
        const wz = lm.z - lx * sin + lz * cos;
        colliders.push({ x: wx, z: wz, radius: rad });
      });

      const wreckX = lm.x + (lm.side > 0 ? 4.5 : -4.5);
      const wreckZ = lm.z + 6.4;
      const wreck = createWreckedCar(idx % 3, idx % 2 === 0 ? 0x3b7a75 : 0xc97b36);
      wreck.position.set(wreckX, getTerrainHeight(wreckX, wreckZ), wreckZ);
      wreck.rotation.y = rand() * Math.PI;
      ch.group.add(wreck);
      colliders.push({ x: wreckX, z: wreckZ, radius: 1.7 });

      const tires = createTireStack();
      const tx = lm.x + (lm.side > 0 ? 5.2 : -5.2);
      const tz = lm.z - 4.8;
      tires.position.set(tx, getTerrainHeight(tx, tz), tz);
      ch.group.add(tires);

      gasStations.push({
        id: `gas_${idx}`,
        x: lm.x,
        z: lm.z,
        y,
        interactRadius: bldg.userData.interactRadius || 9.0,
        used: false,
        mesh: bldg,
        neonMat: bldg.userData.neonMat,
      });
    } else if (lm.kind === 'scrapyard') {
      const yardColors = [0xc2593f, 0x2f857e, 0xd49b38];
      [
        [-2.8, -2.2, 0.4, 0],
        [2.9, 1.5, -0.7, 1],
        [-2.2, 3.1, 1.1, 2],
      ].forEach(([ox, oz, ry, v], k) => {
        const wx = lm.x + ox;
        const wz = lm.z + oz;
        const wc = createWreckedCar(v, yardColors[k]);
        wc.position.set(wx, y, wz);
        wc.rotation.y = ry;
        ch.group.add(wc);
        colliders.push({ x: wx, z: wz, radius: 1.65 });
      });
      const barrels = createOilBarrelCluster(4);
      barrels.position.set(lm.x + 1.8, y, lm.z - 2.6);
      ch.group.add(barrels);

      const crate = createSupplyPickup(lm.lootType || 'scrap');
      crate.position.set(lm.x, y, lm.z);
      ch.group.add(crate);
      pickups.push({
        id: `bldg_${pickupId++}`,
        type: lm.lootType || 'scrap',
        x: lm.x,
        z: lm.z,
        baseY: y,
        mesh: crate,
        collected: false,
        bonusFoot: true,
      });
    } else {
      if (lm.kind === 'ruined_house') {
        bldg = createRuinedHouse(lm.variant || 0, lm.lootType || 'medkit');
      } else if (lm.kind === 'military_barrack') {
        bldg = createMilitaryBarrack();
      } else {
        bldg = createBarn();
      }

      bldg.position.set(lm.x, y + 0.02, lm.z);
      bldg.rotation.y = yaw;
      ch.group.add(bldg);
      bldg.updateMatrixWorld(true);

      const bRad = lm.kind === 'ruined_house' ? 3.4 : 4.4;
      colliders.push({ x: lm.x, z: lm.z, radius: bRad });

      const wx = lm.x + (bRad + 2.8) * lm.side;
      const wz = lm.z + 4.4;
      if (!isOnAnyTrail(wx, wz, 2.2)) {
        const carProp = createWreckedCar(idx % 3, idx % 2 === 0 ? 0x7c4a34 : 0x4b6b84);
        carProp.position.set(wx, getTerrainHeight(wx, wz), wz);
        carProp.rotation.y = yaw + 0.4;
        ch.group.add(carProp);
        colliders.push({ x: wx, z: wz, radius: 1.6 });
      }
      if (lm.kind === 'barn') {
        const wt = createWaterTower();
        const wtx = lm.x + lm.side * 5.6;
        const wtz = lm.z - 4.2;
        wt.position.set(wtx, getTerrainHeight(wtx, wtz), wtz);
        ch.group.add(wt);
        colliders.push({ x: wtx, z: wtz, radius: 1.6 });
      } else {
        const barrels = createOilBarrelCluster(3);
        const bx = lm.x - lm.side * 3.8;
        const bz = lm.z - 3.6;
        barrels.position.set(bx, getTerrainHeight(bx, bz), bz);
        ch.group.add(barrels);
      }

      const crate = bldg.userData.lootCrate;
      if (crate) {
        const wPos = new THREE.Vector3();
        crate.getWorldPosition(wPos);
        const ltype = crate.userData.lootType || 'scrap';
        bldg.remove(crate);
        const ly = getTerrainHeight(wPos.x, wPos.z) + 0.35;
        crate.position.set(wPos.x, ly, wPos.z);
        addToChunk(crate, wPos.z);
        pickups.push({
          id: `bldg_${pickupId++}`,
          type: ltype,
          x: wPos.x,
          z: wPos.z,
          baseY: ly,
          mesh: crate,
          collected: false,
          bonusFoot: true,
        });
      }
    }
  });

  // 11b. Dedicated Base Salvage Material Crates (Metal, Parts, Fuel, Base Scrap)
  const salvageSpecs = [
    { z: -96, side: 1, offset: 3.6, type: 'base_scrap' },
    { z: -215, side: -1, offset: 5.5, type: 'metal' },
    { z: -328, side: -1, offset: 4.8, type: 'fuel' },
    { z: -440, side: -1, offset: 5.2, type: 'parts' },
    { z: -568, side: -1, offset: 4.4, type: 'metal' },
    { z: -664, side: 1, offset: 5.0, type: 'parts' },
    { z: -772, side: -1, offset: 4.5, type: 'fuel' },
    { z: -888, side: 1, offset: 5.2, type: 'metal' },
    { z: -975, side: -1, offset: 4.6, type: 'parts' },
    { z: -1075, side: 1, offset: 4.2, type: 'fuel' },
  ];
  salvageSpecs.forEach((sv, idx) => {
    if (sv.z <= goalZ + 28) return;
    const halfW = getTrailHalfWidth(sv.z);
    let sx = trailOffsetToWorldX(sv.z, sv.side * (halfW + sv.offset));
    if (isInWaterFeature(sx, sv.z, 3.0)) {
      sx = trailOffsetToWorldX(sv.z, -sv.side * (halfW + sv.offset));
    }
    if (isInWaterFeature(sx, sv.z, 2.5)) return;
    const sy = getTerrainHeight(sx, sv.z);
    const mesh = createSupplyPickup(sv.type);
    mesh.position.set(sx, sy, sv.z);
    addToChunk(mesh, sv.z);
    pickups.push({
      id: `salvage_${idx}`,
      type: sv.type,
      x: sx,
      z: sv.z,
      baseY: sy,
      mesh,
      collected: false,
      bonusFoot: false,
    });
  });

  // 11c. Mid-Level Safe Extraction Pads (return to Base Garage with gathered materials)
  extractionCenters.forEach((ex) => {
    const ey = getTerrainHeight(ex.x, ex.z);
    const pad = createExtractionPad();
    pad.position.set(ex.x, ey - 0.05, ex.z);
    pad.rotation.y = getRoadYaw(ex.z);
    addToChunk(pad, ex.z);
    const yaw = pad.rotation.y;
    const mastX = ex.x + (-4.9) * Math.sin(yaw);
    const mastZ = ex.z + (-4.9) * Math.cos(yaw);
    colliders.push({ x: mastX, z: mastZ, radius: 0.7 });
    extractionZones.push({
      id: ex.id,
      name: ex.name,
      x: ex.x,
      z: ex.z,
      y: ey,
      radius: ex.radius || 7.8,
      beaconOrb: pad.userData.beaconOrb,
    });
  });

  // 12. Fortified Military Base ("Askeri Üs") at goalZ — drive/walk inside gates to finish level!
  const goalY = getTerrainHeight(goalX, goalZ);
  const baseYaw = getRoadYaw(goalZ);
  const milBase = createMilitaryBase();
  milBase.position.set(goalX, goalY, goalZ);
  milBase.rotation.y = baseYaw;
  addToChunk(milBase, goalZ);

  // Colliders for Military Base bastions, side blast walls & rear wall (center driveway ±6.8m & courtyard stay wide open!)
  const bCos = Math.cos(baseYaw);
  const bSin = Math.sin(baseYaw);
  [
    [-11.8, 10, 4.6],
    [11.8, 10, 4.6],
    [-12.5, -11, 5.2],
    [12.2, -12, 5.2],
    [-19.2, 0, 2.2],
    [19.2, 0, 2.2],
    [-19.2, -20, 2.2],
    [19.2, -20, 2.2],
    [-10, -33.5, 4.5],
    [0, -33.5, 4.5],
    [10, -33.5, 4.5],
  ].forEach(([lx, lz, rad]) => {
    const wx = goalX + lx * bCos + lz * bSin;
    const wz = goalZ - lx * bSin + lz * bCos;
    colliders.push({ x: wx, z: wz, radius: rad });
  });

  const militaryBase = {
    centerX: goalX,
    gateZ: goalZ + 10,
    enterZ: goalZ - 3,
    halfW: 16.5,
    minZ: goalZ - 31,
    yaw: baseYaw,
    // İniş pisti (yerel 0,-14) ve kapı (yerel 0,+10) dünya konumları
    padPos: new THREE.Vector3(goalX - 14 * bSin, goalY + 0.08, goalZ - 14 * bCos),
    gatePos: new THREE.Vector3(goalX + 10 * bSin, goalY, goalZ + 10 * bCos),
  };

  // Gölge bütçesi: yarıçapı ~0,45 m'den küçük süs nesneleri (çakıl, döküntü, şişe, küçük parçalar)
  // gölge haritasına çizilmez. Gölgeleri neredeyse görünmez ama her biri ayrı bir çizim çağrısıydı.
  worldGroup.updateMatrixWorld(true);
  chunks.forEach((ch) =>
    ch.group.traverse((o) => {
      if (!o.isMesh || !o.castShadow || o.isInstancedMesh) return;
      const geo = o.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      if (geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 0.45) o.castShadow = false;
    })
  );

  return {
    worldGroup,
    terrain,
    levelState,
    chunks,
    terrainChunks,
    mountainMeshes,
    visibleChunks: chunks.length,
    totalChunks: chunks.length,
    colliders,
    pickups,
    animatedFlames,
    animatedWater,
    waterfalls,
    destructibleTrees,
    destructibleProps,
    evStations,
    gasStations,
    secondaryBridges,
    rampRoutes,
    extractionZones,
    militaryBase,
    streetLamps: roadside.lamps,
    fieldGarages,
    goalPos: new THREE.Vector3(goalX, goalY, goalZ),
  };
}

// Strict Camera Frustum Culling: disables rendering for all terrain chunks, world objects,
// mountains, encounters, and zombies outside the active camera frustum!
export function cullWorldByCamera(world, camera, options = null) {
  if (!world || !camera || !world.chunks) return;

  camera.updateMatrixWorld();
  _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_projScreenMatrix);

  const mirrorRearZ = options && options.mirrorRearZ !== undefined ? options.mirrorRearZ : null;
  // Sisin tamamen kapattığı mesafe: bunun ötesindeki nesneler zaten sis rengindedir, çizmeye gerek yok.
  // Arazi ve dağlar kalır (ufuk çizgisi bozulmasın); yol kenarı nesneleri, NPC'ler ve zombiler gizlenir.
  const maxDist = options && options.maxDist ? options.maxDist : Infinity;
  const camPos = camera.position;
  let visibleCount = 0;

  for (let i = 0; i < world.chunks.length; i++) {
    const ch = world.chunks[i];
    let inView = _frustum.intersectsBox(ch.box);
    if (!inView && mirrorRearZ !== null && ch.zMax >= mirrorRearZ - 10 && ch.zMin <= mirrorRearZ + 120) {
      inView = true;
    }
    ch.group.visible = inView;
    if (ch.terrainChunk) ch.terrainChunk.visible = inView;
    if (inView) visibleCount++;
    const far = inView && ch.box.distanceToPoint(camPos) > maxDist;
    if (far !== !!ch._far) setChunkFar(ch, far);
  }
  world.visibleChunks = visibleCount;

  if (world.mountainMeshes) {
    for (let i = 0; i < world.mountainMeshes.length; i++) {
      const m = world.mountainMeshes[i];
      if (m.userData.worldBox) {
        m.visible = _frustum.intersectsBox(m.userData.worldBox);
      }
    }
  }

  if (options && options.encounters) {
    for (let i = 0; i < options.encounters.length; i++) {
      const enc = options.encounters[i];
      _tmpSphere.center.copy(enc.pos);
      _tmpSphere.radius = 9.0;
      enc.group.visible = enc.pos.distanceTo(camPos) < maxDist + 9 && _frustum.intersectsSphere(_tmpSphere);
    }
  }

  if (options && options.zombies) {
    for (let i = 0; i < options.zombies.length; i++) {
      const z = options.zombies[i];
      if (z.state === 'dead') {
        z.mesh.visible = false;
        continue;
      }
      _tmpSphere.center.copy(z.pos);
      _tmpSphere.radius = 2.6;
      z.mesh.visible = z.pos.distanceTo(camPos) < maxDist && _frustum.intersectsSphere(_tmpSphere);
    }
  }

  if (options && options.bridge && options.bridge.group) {
    _tmpSphere.center.set(options.bridge.roadX, options.bridge.bridgeDeckY, options.bridge.z);
    _tmpSphere.radius = 125;
    options.bridge.group.visible = _frustum.intersectsSphere(_tmpSphere);
  }

  if (options && options.checkpoints && options.checkpoints.gates) {
    const gates = options.checkpoints.gates;
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      _tmpSphere.center.set(g.roadX, g.roadY || 0, g.z);
      _tmpSphere.radius = 22;
      g.group.visible = _frustum.intersectsSphere(_tmpSphere);
    }
  }
}

// Uzak parça: içindeki nesneleri gizle, yalnızca uzaktan da görünmesi istenenleri (gece parlayan
// lamba ampulleri, userData.keepFar) bırak. Yalnızca durum değişince dolaşılır.
function setChunkFar(ch, far) {
  ch._far = far;
  const kids = ch.group.children;
  for (let i = 0; i < kids.length; i++) {
    const o = kids[i];
    if (o.userData.keepFar) continue;
    if (far) {
      o.userData._farHidden = o.visible;
      o.visible = false;
    } else if (o.userData._farHidden !== undefined) {
      o.visible = o.userData._farHidden;
      o.userData._farHidden = undefined;
    }
  }
}

const _tmpTreeQuat = new THREE.Quaternion();

export function updateWorldProps(world, dt, elapsed) {
  if (!world) return;
  updateTrees(world.destructibleTrees, dt);

  if (world.destructibleProps) {
    for (let i = 0; i < world.destructibleProps.length; i++) {
      const dp = world.destructibleProps[i];
      if (!dp.broken || dp.fallTimer >= 1.2) continue;
      dp.fallTimer += dt;
      dp.vel.y -= 18 * dt;
      dp.mesh.position.addScaledVector(dp.vel, dt);
      dp.mesh.rotation.x += dp.rotVel.x * dt;
      dp.mesh.rotation.y += dp.rotVel.y * dt;
      dp.mesh.rotation.z += dp.rotVel.z * dt;
      const floorY = getTerrainHeight(dp.mesh.position.x, dp.mesh.position.z);
      if (dp.mesh.position.y < floorY) {
        dp.mesh.position.y = floorY;
        dp.vel.y *= -0.25;
        dp.vel.x *= 0.65;
        dp.vel.z *= 0.65;
      }
    }
  }

  if (world.animatedWater) {
    for (let i = 0; i < world.animatedWater.length; i++) {
      const aw = world.animatedWater[i];
      if (aw.chunk && !aw.chunk.group.visible) continue;
      if (aw.kind === 'pond') {
        aw.mesh.position.y = aw.baseY + Math.sin(elapsed * 2.1 + aw.phase) * 0.04;
      } else if (aw.kind === 'stream' && aw.baseVertY) {
        const pos = aw.mesh.geometry.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const vx = pos.getX(k);
          const vz = pos.getZ(k);
          pos.setY(k, aw.baseVertY[k] + Math.sin(vx * 0.45 + elapsed * 3.4 + aw.phase) * 0.07 + Math.cos(vz * 0.7) * 0.04);
        }
        pos.needsUpdate = true;
      }
    }
  }

  if (world.waterfalls) {
    for (let i = 0; i < world.waterfalls.length; i++) {
      const wf = world.waterfalls[i];
      if (wf.chunk && !wf.chunk.group.visible) continue;
      const streaks = wf.foamStreaks;
      for (let j = 0; j < streaks.length; j++) {
        const fs = streaks[j];
        const cyc = (elapsed * 0.95 + fs.phase) % 1;
        fs.mesh.position.y = (0.5 - cyc) * fs.height;
      }
      if (wf.plungeFoam) {
        const pulse = 0.88 + Math.sin(elapsed * 6.5 + wf.phase) * 0.16;
        wf.plungeFoam.scale.setScalar(pulse);
      }
    }
  }
}

export function updateTrees(trees, dt) {
  if (!trees) return;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (t.broken && t.fallTimer < 1.0) {
      t.fallTimer = Math.min(1.0, t.fallTimer + dt * 2.2);
      const progress = Math.sin(t.fallTimer * Math.PI * 0.5);
      const angle = progress * 1.48;
      _tmpTreeQuat.setFromAxisAngle(t.fallAxis, angle);
      t.mesh.quaternion.multiplyQuaternions(_tmpTreeQuat, t.initialRot);
      t.mesh.position.y = t.initialY - progress * 0.32;
    }
  }
}

export function resetTrees(trees, colliders) {
  if (trees) {
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (!t.broken) continue;
      t.broken = false;
      t.fallTimer = 0;
      t.mesh.quaternion.copy(t.initialRot);
      t.mesh.position.y = t.initialY;
    }
  }
  if (colliders) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.tree && c.origRadius) {
        c.radius = c.origRadius;
      }
    }
  }
}

export function disposeWorld(scene, world) {
  if (!world || !world.worldGroup) return;
  world.streetLamps?.dispose();
  scene.remove(world.worldGroup);
  disposeObject3D(world.worldGroup);
}

function addChunkedInstancedFoliage(chunks, rand) {
  const grassGeo = new THREE.ConeGeometry(0.14, 0.72, 3);
  grassGeo.translate(0, 0.36, 0);
  const grassMat = new THREE.MeshLambertMaterial({
    color: 0x9ec934,
    flatShading: true,
  });

  const flowerGeo = new THREE.ConeGeometry(0.24, 0.12, 6);
  flowerGeo.rotateX(Math.PI);
  flowerGeo.translate(0, 0.56, 0);
  const flowerMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
  });

  const dummy = new THREE.Object3D();
  const palette = [
    new THREE.Color(0x2563eb),
    new THREE.Color(0x3b82f6),
    new THREE.Color(0xfacc15),
    new THREE.Color(0xf43f5e),
    new THREE.Color(0xf97316),
    new THREE.Color(0xffffff),
  ];

  // Bucket foliage transforms cleanly into their exact Z-chunk!
  const grassPerChunk = chunks.map(() => []);
  const flowersPerChunk = chunks.map(() => []);
  const findChunkIdx = (z) => {
    for (let i = 0; i < chunks.length; i++) {
      if (z <= chunks[i].zMax && z >= chunks[i].zMin) return i;
    }
    return z > chunks[0].zMax ? 0 : chunks.length - 1;
  };

  for (let i = 0; i < 1200; i++) {
    const z = 10 - rand() * (WORLD.LENGTH + 20);
    const halfW = getTrailHalfWidth(z);
    let x;
    let s;
    if (i < 150 && z < -28 && z > WORLD.GOAL_Z + 30) {
      x = trailOffsetToWorldX(z, (rand() - 0.5) * 0.9);
      s = 0.42 + rand() * 0.32;
    } else {
      const side = rand() < 0.5 ? -1 : 1;
      x = trailOffsetToWorldX(z, side * (halfW + 0.65 + rand() * 64));
      s = 0.75 + rand() * 0.9;
    }
    if (z < WORLD.GOAL_Z + 18 || isInWaterFeature(x, z, 1.8) || isOnAnyTrail(x, z, 0.35)) continue;
    const y = getTerrainMeshHeight(x, z);
    grassPerChunk[findChunkIdx(z)].push({
      x, y: y - 0.05, z,
      rx: (rand() - 0.5) * 0.2, ry: rand() * Math.PI * 2, rz: (rand() - 0.5) * 0.2,
      sx: s, sy: s * (0.75 + rand() * 0.55), sz: s,
    });
  }

  for (let i = 0; i < 600; i++) {
    const z = 5 - rand() * (WORLD.LENGTH + 10);
    const halfW = getTrailHalfWidth(z);
    const side = rand() < 0.5 ? -1 : 1;
    const x = trailOffsetToWorldX(z, side * (halfW + 1.1 + rand() * 54));
    if (z < WORLD.GOAL_Z + 18 || isInWaterFeature(x, z, 2.0) || isOnAnyTrail(x, z, 0.4)) continue;
    const y = getTerrainMeshHeight(x, z);
    flowersPerChunk[findChunkIdx(z)].push({
      x, y, z,
      ry: rand() * Math.PI * 2,
      s: 0.8 + rand() * 0.65,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }

  for (let c = 0; c < chunks.length; c++) {
    const gList = grassPerChunk[c];
    if (gList.length > 0) {
      const inst = new THREE.InstancedMesh(grassGeo, grassMat, gList.length);
      inst.receiveShadow = true;
      for (let i = 0; i < gList.length; i++) {
        const g = gList[i];
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(g.rx, g.ry, g.rz);
        dummy.scale.set(g.sx, g.sy, g.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      chunks[c].group.add(inst);
    }

    const fList = flowersPerChunk[c];
    if (fList.length > 0) {
      const fInst = new THREE.InstancedMesh(flowerGeo, flowerMat, fList.length);
      for (let i = 0; i < fList.length; i++) {
        const f = fList[i];
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.ry, 0);
        dummy.scale.setScalar(f.s);
        dummy.updateMatrix();
        fInst.setMatrixAt(i, dummy.matrix);
        fInst.setColorAt(i, f.color);
      }
      fInst.instanceMatrix.needsUpdate = true;
      if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
      fInst.computeBoundingSphere();
      chunks[c].group.add(fInst);
    }
  }
}
