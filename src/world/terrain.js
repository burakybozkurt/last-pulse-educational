import * as THREE from 'three';
import { WORLD, ENCOUNTERS, TRADER_OUTPOSTS, getLevelConfig } from '../config.js';

// Primary river crossing (interactive drawbridge)
export const RIVER_CONFIG = {
  Z: -490,
  HALF_WIDTH: 9.6,      // Canyon spans ~19.2m across Z
  DEPTH: 4.6,           // Deep carved riverbed below normal bank height
  WATER_Y_OFFSET: -1.5, // Water surface relative to bank height
};

// Active mutable level data (rebuilt cleanly per level / random seed)
export const TERRAIN_ZONES = [];

const _levelState = {
  level: 1,
  seed: 203509,
  cfg: getLevelConfig(1),
  roadParams: {
    a1: 28.5, f1: 0.0132, p1: 0.0,
    a2: 12.6, f2: 0.0295, p2: 1.1,
    a3: 4.2,  f3: 0.058,  p3: -0.6,
  },
  riverBankY: 14.0,
  climbHeight: 38.0,
  hillWaves: {
    w1Amp: 9.5, w1Freq: 0.0118, w1Phase: 0.4,
    w2Amp: 5.4, w2Freq: 0.0265, w2Phase: 1.25,
    w3Amp: 2.3, w3Freq: 0.056,  w3Phase: 2.1,
  },
  sideTrails: [],
  rampRoutes: [],
  streams: [],
  ponds: [],
  waterfalls: [],
  terrainPads: [],
  encounterCoords: [],
};

let _bridgeLowered = false;
export function setBridgeLowered(state) {
  _bridgeLowered = Boolean(state);
}
export function isBridgeLowered() {
  return _bridgeLowered;
}

// Seeded PRNG (Mulberry32)
export function createSeededRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Zero-allocation scratch object for side trail evaluation in hot terrain loops
const _sideScratch = {
  inTrail: false,
  blend: 0,
  trail: null,
  centerX: 0,
  offset: 0,
  halfW: 3.4,
  elevOffset: 0,
  onBridge: false,
  bridgeDeckY: 0,
  bridgeHalfW: 3.6,
};

function _smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Smooth ease near valley entrance and Tahliye Tepesi outpost
function getCurveEnvelope(z) {
  const startEase = _smoothstep(4, 54, -z);
  const endEase = _smoothstep(WORLD.GOAL_Z + 14, WORLD.GOAL_Z + 86, z);
  return 0.22 + 0.78 * startEase * endEase;
}

// Winding, organic backcountry patika centerline (seeded per level)
export function getRoadCenterX(z) {
  const env = getCurveEnvelope(z);
  const r = _levelState.roadParams;
  const winding =
    Math.sin(z * r.f1 + r.p1) * r.a1 +
    Math.sin(z * r.f2 + r.p2) * r.a2 +
    Math.cos(z * r.f3 + r.p3) * r.a3;
  return winding * env;
}

export function getRoadSlopeX(z) {
  const eps = 0.3;
  return (getRoadCenterX(z + eps) - getRoadCenterX(z - eps)) / (2 * eps);
}

export function getRoadYaw(z) {
  return Math.atan2(getRoadSlopeX(z), 1);
}

export function getTrailHalfWidth(z) {
  const progress = THREE.MathUtils.clamp(-z / Math.abs(WORLD.GOAL_Z), 0, 1);
  let w = WORLD.ROAD_HALF_WIDTH + 0.25 - progress * 0.85;
  w += Math.sin(z * 0.041 + _levelState.roadParams.p1) * 0.45 + Math.cos(z * 0.089 + 0.7) * 0.28;

  if (z > -34) {
    const t = _smoothstep(-34, -4, z);
    w = THREE.MathUtils.lerp(w, 6.4, t);
  }
  if (z < WORLD.GOAL_Z + 44) {
    const t = _smoothstep(0, 34, WORLD.GOAL_Z + 44 - z);
    w = THREE.MathUtils.lerp(w, 6.8, t);
  }
  return THREE.MathUtils.clamp(w, 3.6, 6.8);
}

export function getSignedRoadOffset(x, z) {
  const roadX = getRoadCenterX(z);
  const slope = getRoadSlopeX(z);
  return (x - roadX) / Math.hypot(1, slope);
}

export function getDistanceToRoad(x, z) {
  return Math.abs(getSignedRoadOffset(x, z));
}

// Compute side trail world X and elevation offset at z (zero allocation)
export function getSideTrailPoint(trail, z) {
  const u = (trail.zStart - z) / Math.max(1, trail.zStart - trail.zEnd);
  const rampIn = _smoothstep(0, 0.22, u);
  const rampOut = 1 - _smoothstep(0.78, 1.0, u);
  const shape = rampIn * rampOut;
  const wiggle = 1 + Math.sin(u * Math.PI * 3.0 + trail.phase) * 0.14;
  const lateral = trail.side * trail.peakOffset * shape * wiggle;
  const roadX = getRoadCenterX(z);
  const slope = getRoadSlopeX(z);
  const worldX = roadX + lateral * Math.hypot(1, slope);
  const elevOffset = trail.elevGain * Math.pow(shape, 1.12);
  return { worldX, lateral, shape, elevOffset, u };
}

function _evalSideTrails(x, z) {
  _sideScratch.inTrail = false;
  _sideScratch.blend = 0;
  _sideScratch.trail = null;
  _sideScratch.onBridge = false;

  const list = _levelState.sideTrails;
  let bestBlend = 0;

  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    if (z > st.zStart + 2 || z < st.zEnd - 2) continue;

    const u = (st.zStart - z) / Math.max(1, st.zStart - st.zEnd);
    const rampIn = _smoothstep(0, 0.22, u);
    const rampOut = 1 - _smoothstep(0.78, 1.0, u);
    const shape = rampIn * rampOut;
    if (shape < 0.02) continue;

    const wiggle = 1 + Math.sin(u * Math.PI * 3.0 + st.phase) * 0.14;
    const lateral = st.side * st.peakOffset * shape * wiggle;
    const roadX = getRoadCenterX(z);
    const slope = getRoadSlopeX(z);
    const centerX = roadX + lateral * Math.hypot(1, slope);
    const dx = x - centerX;
    const outerSpan = st.halfW + 6.5;
    if (Math.abs(dx) > outerSpan) continue;

    const off = Math.abs(dx);
    const blend = 1 - _smoothstep(st.halfW + 0.6, outerSpan, off);
    if (blend > bestBlend) {
      bestBlend = blend;
      _sideScratch.inTrail = off <= st.halfW + 0.55;
      _sideScratch.blend = blend;
      _sideScratch.trail = st;
      _sideScratch.centerX = centerX;
      _sideScratch.offset = dx;
      _sideScratch.halfW = st.halfW;
      _sideScratch.elevOffset = st.elevGain * Math.pow(shape, 1.12);
      _sideScratch.onBridge = false;

      if (st.bridges && st.bridges.length > 0) {
        for (let b = 0; b < st.bridges.length; b++) {
          const br = st.bridges[b];
          if (Math.abs(z - br.z) <= br.halfLen && off <= br.halfW + 0.35) {
            _sideScratch.onBridge = true;
            _sideScratch.bridgeDeckY = br.deckY;
            _sideScratch.bridgeHalfW = br.halfW;
            break;
          }
        }
      }
    }
  }
  return _sideScratch;
}

const _rampScratch = {
  inTrail: false,
  inGap: false,
  blend: 0,
  route: null,
  centerX: 0,
  offset: 0,
  halfW: 4.3,
  elevOffset: 0,
};

export function getRampRoutePoint(rr, z) {
  const u = THREE.MathUtils.clamp((rr.zStart - z) / Math.max(1, rr.zStart - rr.zEnd), 0, 1);
  let latShape;
  if (u < 0.17) {
    latShape = _smoothstep(0, 0.17, u);
  } else if (u > 0.82) {
    latShape = 1 - _smoothstep(0.82, 1.0, u);
  } else {
    latShape = 1.0;
  }
  const wiggle = 1 + Math.sin(u * Math.PI * 2.5 + rr.phase) * 0.08;
  const lateral = rr.side * rr.peakOffset * latShape * wiggle;
  const roadX = getRoadCenterX(z);
  const slope = getRoadSlopeX(z);
  const worldX = roadX + lateral * Math.hypot(1, slope);

  let elevOffset = 0;
  let inGap = false;
  let halfW = rr.halfW;
  if (u < 0.16) {
    elevOffset = _smoothstep(0, 0.16, u) * 0.8;
  } else if (u < 0.345) {
    // Terrain dips smoothly BELOW the elevated timber launch ramp & canyon jump gap (altı boş!)
    const dipT = _smoothstep(0.16, 0.24, u);
    const riseT = u > 0.305 ? _smoothstep(0.305, 0.345, u) : 0;
    elevOffset = THREE.MathUtils.lerp(0.8, -2.4, dipT);
    if (riseT > 0) elevOffset = THREE.MathUtils.lerp(elevOffset, 4.9, riseT);
    inGap = u > 0.27;
  } else if (u < 0.44) {
    const lT = (u - 0.345) / 0.095;
    elevOffset = THREE.MathUtils.lerp(4.9, rr.elevGain, _smoothstep(0, 1, lT));
    halfW = rr.halfW + 1.25;
  } else if (u <= 0.84) {
    elevOffset = rr.elevGain;
  } else {
    elevOffset = rr.elevGain * (1 - _smoothstep(0.84, 1.0, u));
  }
  return { worldX, lateral, elevOffset, halfW, inGap, u };
}

function _evalRampRoutes(x, z) {
  _rampScratch.inTrail = false;
  _rampScratch.inGap = false;
  _rampScratch.blend = 0;
  _rampScratch.route = null;

  const list = _levelState.rampRoutes;
  for (let i = 0; i < list.length; i++) {
    const rr = list[i];
    if (z > rr.zStart + 2 || z < rr.zEnd - 2) continue;
    const pt = getRampRoutePoint(rr, z);
    const dx = x - pt.worldX;
    const outerSpan = pt.halfW + 6.5;
    if (Math.abs(dx) > outerSpan) continue;
    const off = Math.abs(dx);
    const blend = 1 - _smoothstep(pt.halfW + 0.5, outerSpan, off);
    if (blend > _rampScratch.blend) {
      _rampScratch.inTrail = !pt.inGap && off <= pt.halfW + 0.55;
      _rampScratch.inGap = pt.inGap;
      _rampScratch.blend = blend;
      _rampScratch.route = rr;
      _rampScratch.centerX = pt.worldX;
      _rampScratch.offset = dx;
      _rampScratch.halfW = pt.halfW;
      _rampScratch.elevOffset = pt.elevOffset;
    }
  }
  return _rampScratch;
}

// Evaluate stream center X at z
export function getStreamCenterZ(stream, x) {
  const sign = Math.cos(stream.phase || 0) >= 0 ? 1 : -1;
  return stream.z + Math.sin((x - stream.xCenter) * 0.08) * 2.4 * sign;
}

function _isOnStreamBridge(stream, x, z) {
  if (!stream.bridges) return null;
  for (let i = 0; i < stream.bridges.length; i++) {
    const br = stream.bridges[i];
    const dx = x - br.x;
    const dz = z - br.z;
    if (Math.abs(dx) > br.halfLen + 4 || Math.abs(dz) > br.halfLen + 4) continue;
    const cos = Math.cos(br.yaw || 0);
    const sin = Math.sin(br.yaw || 0);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (Math.abs(localZ) <= br.halfLen && Math.abs(localX) <= br.halfW + 0.15) {
      return br;
    }
  }
  return null;
}

// Base valley height along Z (steep hills, deep canyon dips, crests & climbs)
function getBaseValleyHeight(z) {
  const progress = THREE.MathUtils.clamp(-z / WORLD.LENGTH, 0, 1);
  const h = _levelState.hillWaves;
  const climb = progress * _levelState.climbHeight;

  const rolling =
    Math.sin(z * h.w1Freq + h.w1Phase) * h.w1Amp +
    Math.cos(z * h.w2Freq + h.w2Phase) * h.w2Amp +
    Math.sin(z * h.w3Freq + h.w3Phase) * h.w3Amp;

  let plateauFactor = 1.0;
  if (z < WORLD.GOAL_Z + 48) {
    plateauFactor = THREE.MathUtils.clamp((z - (WORLD.GOAL_Z - 10)) / 58, 0, 1);
  } else if (z > -20) {
    plateauFactor = _smoothstep(-8, 22, -z);
  }

  return climb + rolling * plateauFactor;
}

const _hazardScratch = { mud: 0, rocky: 0, pothole: 0, brokenRoad: 0 };

function _evalHazardsWith(x, z, signedOff, halfW, sideInfo) {
  let mud = 0;
  let rocky = 0;
  let pothole = 0;
  let brokenRoad = 0;

  for (let i = 0; i < TERRAIN_ZONES.length; i++) {
    const tz = TERRAIN_ZONES[i];
    const dz = Math.abs(z - tz.z);
    const halfLen = tz.length * 0.5;
    if (dz > halfLen) continue;

    const zFalloff = 1 - _smoothstep(halfLen * 0.32, halfLen, dz);
    const targetOff = tz.onSideTrail && sideInfo.trail === tz.onSideTrail ? sideInfo.offset : signedOff;
    const absTarget = Math.abs(targetOff);
    const spanW = tz.onSideTrail && sideInfo.trail === tz.onSideTrail ? sideInfo.halfW : halfW;

    if (tz.type === 'mud') {
      const latDist = Math.abs(targetOff - (tz.lateralBias || 0));
      if (latDist < tz.width) {
        const latFalloff = 1 - _smoothstep(tz.width * 0.32, tz.width, latDist);
        const v = zFalloff * latFalloff * (tz.intensity || 1.0);
        if (v > mud) mud = v;
      }
    } else if (tz.type === 'rocky') {
      const span = spanW + 2.8;
      if (absTarget < span) {
        const latFalloff = 1 - _smoothstep(spanW * 0.55, span, absTarget);
        const v = zFalloff * latFalloff * (tz.intensity || 0.9);
        if (v > rocky) rocky = v;
      }
    } else if (tz.type === 'pothole') {
      const latDist = Math.abs(targetOff - (tz.lateralBias || 0));
      if (latDist < tz.width) {
        const latFalloff = 1 - _smoothstep(tz.width * 0.2, tz.width, latDist);
        const v = zFalloff * latFalloff * (tz.intensity || 1.0);
        if (v > pothole) pothole = v;
      }
    } else if (tz.type === 'broken_road') {
      const span = spanW + 1.4;
      if (absTarget < span) {
        const latFalloff = 1 - _smoothstep(spanW * 0.45, span, absTarget);
        const v = zFalloff * latFalloff * (tz.intensity || 1.0);
        if (v > brokenRoad) brokenRoad = v;
      }
    }
  }

  _hazardScratch.mud = mud > 1 ? 1 : mud;
  _hazardScratch.rocky = rocky > 1 ? 1 : rocky;
  _hazardScratch.pothole = pothole > 1 ? 1 : pothole;
  _hazardScratch.brokenRoad = brokenRoad > 1 ? 1 : brokenRoad;
  return _hazardScratch;
}

// Evaluate rough terrain hazard & degradation intensities at (x, z)
export function getHazardAt(x, z) {
  const signedOff = getSignedRoadOffset(x, z);
  const halfW = getTrailHalfWidth(z);
  const sideInfo = _evalSideTrails(x, z);
  return _evalHazardsWith(x, z, signedOff, halfW, sideInfo);
}

// Compute terrain MESH height WITHOUT bridge decks (keeps rivers/ravines completely hollow under bridges!)
export function getRawTerrainHeight(x, z) {
  const signedOff = getSignedRoadOffset(x, z);
  const dx = Math.abs(signedOff);
  const halfW = getTrailHalfWidth(z);
  const sideInfo = _evalSideTrails(x, z);
  const progress = THREE.MathUtils.clamp(-z / WORLD.LENGTH, 0, 1);

  let plateauFactor = 1.0;
  if (z < WORLD.GOAL_Z + 48) {
    plateauFactor = THREE.MathUtils.clamp((z - (WORLD.GOAL_Z - 10)) / 58, 0, 1);
  } else if (z > -20) {
    plateauFactor = _smoothstep(-8, 22, -z);
  }

  const baseRoadH = getBaseValleyHeight(z);
  const camberSlope = Math.sin(z * 0.022 + 0.7) * (0.045 + progress * 0.045) * plateauFactor;
  const clampedOff = THREE.MathUtils.clamp(signedOff, -halfW - 4, halfW + 4);
  const camberH = camberSlope * clampedOff;

  const { mud, rocky, pothole, brokenRoad } = _evalHazardsWith(x, z, signedOff, halfW, sideInfo);
  const mudDip = -0.32 * mud * plateauFactor;
  const potholeDip =
    pothole > 0.05
      ? (-0.42 - 0.18 * Math.sin(x * 1.35 + z * 1.15)) * pothole * plateauFactor
      : 0;
  const brokenDip =
    brokenRoad > 0.05
      ? (Math.sin(z * 0.42 + x * 0.35) * 0.24 - 0.16) * brokenRoad * plateauFactor
      : 0;
  const rockyBumps =
    (Math.sin(z * 0.28 + x * 0.32) * 0.21 + Math.cos(z * 0.43 - x * 0.25) * 0.14) *
    rocky *
    plateauFactor;
  const trailRipple =
    Math.sin(z * 0.16 + signedOff * 0.35) * (0.07 + progress * 0.06) * plateauFactor;

  let trailProfile = 0;
  if (dx <= halfW + 1.8) {
    const u = dx / halfW;
    const rutLeft = Math.exp(-Math.pow((signedOff + 1.35) / 0.85, 2));
    const rutRight = Math.exp(-Math.pow((signedOff - 1.35) / 0.85, 2));
    const ruts = -(rutLeft + rutRight) * 0.16;
    const centerCrown = Math.exp(-Math.pow(signedOff / 0.95, 2)) * 0.08;
    const bankRise = _smoothstep(0.72, 1.25, u) * 0.26;
    trailProfile = (ruts + centerCrown + bankRise) * plateauFactor;
  }

  // Primary River Canyon (leveled banks across valley floor + deep open channel under drawbridge)
  const dzRiver = Math.abs(z - RIVER_CONFIG.Z);
  let riverBankBlend = 0;
  let riverDip = 0;
  if (dzRiver < RIVER_CONFIG.HALF_WIDTH + 9.0) {
    riverBankBlend =
      dzRiver < RIVER_CONFIG.HALF_WIDTH
        ? 1.0
        : 1 - _smoothstep(RIVER_CONFIG.HALF_WIDTH, RIVER_CONFIG.HALF_WIDTH + 9.0, dzRiver);
    if (dzRiver < RIVER_CONFIG.HALF_WIDTH) {
      const t = dzRiver / RIVER_CONFIG.HALF_WIDTH;
      const channel = Math.cos(t * Math.PI * 0.5);
      riverDip = channel * channel * RIVER_CONFIG.DEPTH;
    }
  }

  // Secondary Mountain Stream (leveled banks across +/-40m + deep curved channel, hollow under bridge!)
  const streams = _levelState.streams;
  let streamDip = 0;
  let streamBankBlend = 0;
  let streamBankY = 0;
  for (let i = 0; i < streams.length; i++) {
    const st = streams[i];
    const dxSpan = Math.abs(x - st.xCenter);
    if (dxSpan > 54) continue;
    const sz = getStreamCenterZ(st, x);
    const dStream = Math.abs(z - sz);
    if (dStream < st.halfWidth + 7.5) {
      const endFade = 1 - _smoothstep(42, 54, dxSpan);
      const dipFade = 1 - _smoothstep(32, 41, dxSpan);
      if (dStream < st.halfWidth) {
        const t = dStream / st.halfWidth;
        const c = Math.cos(t * Math.PI * 0.5);
        streamBankBlend = Math.max(streamBankBlend, endFade);
        streamBankY = st.bankY;
        const d = c * c * st.depth * dipFade;
        if (d > streamDip) streamDip = d;
      } else {
        const bankT = (1 - _smoothstep(st.halfWidth, st.halfWidth + 7.5, dStream)) * endFade;
        if (bankT > streamBankBlend) {
          streamBankBlend = bankT;
          streamBankY = st.bankY;
        }
      }
    }
  }

  // Main Trail surface
  if (dx <= halfW + 0.35) {
    let roadH =
      baseRoadH +
      camberH +
      trailProfile +
      mudDip +
      potholeDip +
      brokenDip +
      rockyBumps +
      trailRipple;
    if (riverBankBlend > 0.01) {
      roadH = THREE.MathUtils.lerp(roadH, _levelState.riverBankY, riverBankBlend);
    }
    if (streamBankBlend > 0.01) {
      roadH = THREE.MathUtils.lerp(roadH, streamBankY, streamBankBlend);
    }
    return roadH - riverDip - streamDip;
  }

  // Off-road dramatic hills, gullies & foothill depth
  const meadowDist = dx - halfW;
  let campFlat = 1.0;
  for (let i = 0; i < _levelState.encounterCoords.length; i++) {
    const ec = _levelState.encounterCoords[i];
    const dzz = z - ec.z;
    if (Math.abs(dzz) > 14) continue;
    const d = Math.hypot(x - ec.x, dzz);
    if (d < 13) campFlat = Math.min(campFlat, _smoothstep(5, 13, d));
  }

  const reliefAmp = _levelState.cfg.slopeAmp;
  const hillNoise =
    (Math.sin(x * 0.068 + z * 0.044) * 3.1 +
      Math.cos(x * 0.041 - z * 0.064) * 2.5 +
      Math.sin(x * 0.125 + z * 0.105) * 0.85) *
    reliefAmp *
    campFlat;

  const gully =
    Math.sin(x * 0.092 - z * 0.036 + 0.9) * Math.cos(z * 0.029) * 2.4 * reliefAmp * campFlat;

  const meadowBlend = _smoothstep(0, 11, meadowDist);
  let h =
    baseRoadH +
    camberH +
    0.25 * plateauFactor +
    (mudDip + potholeDip + brokenDip + rockyBumps) * (1 - meadowBlend) +
    (hillNoise + gully) * meadowBlend * plateauFactor;

  // Side trails carve/sculpt elevated mountain foothill ledges or forest tracks (reuses sideInfo from above)
  if (sideInfo.blend > 0.01) {
    const sideRoadH =
      baseRoadH +
      sideInfo.elevOffset +
      mudDip +
      potholeDip +
      brokenDip +
      rockyBumps +
      trailRipple * 0.8;
    h = THREE.MathUtils.lerp(h, sideRoadH, sideInfo.blend);

  }
  const rampInfo = _evalRampRoutes(x, z);
  if (rampInfo.blend > 0.01) {
    const rampRoadH =
      baseRoadH +
      rampInfo.elevOffset +
      trailRipple * 0.4;
    h = THREE.MathUtils.lerp(h, rampRoadH, rampInfo.blend);
  }
  if (riverBankBlend > 0.01) {
    h = THREE.MathUtils.lerp(h, _levelState.riverBankY, riverBankBlend);
  }
  if (streamBankBlend > 0.01) {
    h = THREE.MathUtils.lerp(h, streamBankY, streamBankBlend);
  }
  h -= riverDip + streamDip;

  // Ponds / Lakes: level 360-degree shoreline berm to rimY so water NEVER floats in air!
  const ponds = _levelState.ponds;
  for (let i = 0; i < ponds.length; i++) {
    const p = ponds[i];
    const ndx = (x - p.x) / p.rx;
    const ndz = (z - p.z) / p.rz;
    const normD = Math.hypot(ndx, ndz);
    if (normD < 1.55) {
      if (normD <= 1.0) {
        const t = THREE.MathUtils.clamp((1 - normD) / 0.34, 0, 1);
        const bowl = t * t * (3 - 2 * t);
        h = THREE.MathUtils.lerp(p.rimY, p.rimY - p.depth, bowl);
      } else {
        const shoreT = _smoothstep(1.0, 1.55, normD);
        h = THREE.MathUtils.lerp(p.rimY, h, shoreT);
      }
    }
  }
  const baseWallStart = Math.max(76, 88 - progress * 8);
  let effWallStart = baseWallStart;
  let maxCove = 0;
  let activeWf = null;
  const wfs = _levelState.waterfalls;
  const sOffSign = signedOff >= 0 ? 1 : -1;
  for (let i = 0; i < wfs.length; i++) {
    const wf = wfs[i];
    if (wf.side !== sOffSign) continue;
    const dz = Math.abs(z - wf.z);
    if (dz >= 44) continue;
    const cove = 1 - _smoothstep(wf.pondRz * 0.72, 44, dz);
    if (cove > maxCove) {
      maxCove = cove;
      activeWf = wf;
    }
    const coveWallStart = Math.min(baseWallStart, wf.wallBaseOff - halfW);
    const pulled = THREE.MathUtils.lerp(baseWallStart, coveWallStart, cove);
    if (pulled < effWallStart) effWallStart = pulled;
  }

  if (meadowDist > effWallStart) {
    const wallT = (meadowDist - effWallStart) / 48;
    const ridgeNoise =
      Math.sin(z * 0.032 + x * 0.024) * 5.8 +
      Math.cos(z * 0.071 - x * 0.051) * 2.6;
    h += Math.pow(wallT, 1.75) * 34.0 + Math.min(1, wallT) * ridgeNoise * (1 - maxCove * 0.45);

    if (maxCove > 0.01 && activeWf) {
      const cliffDist = meadowDist - effWallStart;
      let cliffRise = _smoothstep(0, 14.5, cliffDist) * 25.0 * maxCove;
      // Natural canyon chute notch at waterfall top so water pours cleanly out of the cliff face
      const dzWf = Math.abs(z - activeWf.z);
      if (dzWf < activeWf.width * 0.85 && cliffDist > 2.0 && cliffDist < 12.0) {
        const notchZ = 1 - _smoothstep(0, activeWf.width * 0.85, dzWf);
        const notchX = Math.sin(THREE.MathUtils.clamp((cliffDist - 2.0) / 10.0, 0, 1) * Math.PI);
        cliffRise -= notchZ * notchX * 2.2;
      }
      h += Math.max(0, cliffRise);
    }
  }

  // Close south entrance behind player
  if (z > 28) {
    h += Math.pow((z - 28) / 28, 1.7) * 18;
  }

  return h;
}

// Pure terrain mesh height including flattened building/shelter pads (excludes bridges)
export function getTerrainMeshHeight(x, z) {
  let h = getRawTerrainHeight(x, z);

  const pads = _levelState.terrainPads;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    const outer = pad.flatR + pad.blendR;
    const dz = z - pad.z;
    if (Math.abs(dz) > outer) continue;
    const dx = x - pad.x;
    if (Math.abs(dx) > outer) continue;
    const d = Math.hypot(dx, dz);
    if (d >= outer) continue;
    if (d <= pad.flatR) {
      h = pad.targetY;
    } else {
      const t = 1 - _smoothstep(pad.flatR, outer, d);
      h = THREE.MathUtils.lerp(h, pad.targetY, t);
    }
  }

  return h;
}

export function getBridgeDeckHeightAt(x, z) {
  // 1. Lowered Main River Drawbridge
  if (_bridgeLowered) {
    const dzRiver = Math.abs(z - RIVER_CONFIG.Z);
    if (dzRiver <= RIVER_CONFIG.HALF_WIDTH + 1.0) {
      const dxRoad = getDistanceToRoad(x, z);
      const halfW = getTrailHalfWidth(z);
      if (dxRoad <= halfW + 1.0) {
        const deckTop = _levelState.riverBankY + 0.32;
        const endT = _smoothstep(RIVER_CONFIG.HALF_WIDTH + 1.0, RIVER_CONFIG.HALF_WIDTH - 0.5, dzRiver);
        return THREE.MathUtils.lerp(_levelState.riverBankY, deckTop, endT);
      }
    }
  }

  // 2. Secondary Stream Bridge (spans cleanly over carved open stream!)
  const streams = _levelState.streams;
  for (let i = 0; i < streams.length; i++) {
    const st = streams[i];
    if (!st.bridges) continue;
    for (let b = 0; b < st.bridges.length; b++) {
      const br = st.bridges[b];
      const dx = x - br.x;
      const dz = z - br.z;
      if (Math.abs(dx) > br.halfLen + 4 || Math.abs(dz) > br.halfLen + 4) continue;
      const cos = Math.cos(br.yaw || 0);
      const sin = Math.sin(br.yaw || 0);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      if (Math.abs(localX) <= br.halfW + 0.15 && Math.abs(localZ) <= br.halfLen) {
        const endT = _smoothstep(br.halfLen, br.halfLen - 1.4, Math.abs(localZ));
        return THREE.MathUtils.lerp(br.bankY, br.deckY + 0.04, endT);
      }
    }
  }

  // 3. Elevated Route Launch Ramp Deck (matches createLaunchRampVisual 1:1!)
  const rState = getRampSurfaceState(x, z);
  if (rState && rState.onRamp) {
    return rState.deckY;
  }
  return null;
}

export function getTerrainHeight(x, z) {
  const meshH = getTerrainMeshHeight(x, z);
  const bridgeH = getBridgeDeckHeightAt(x, z);
  return bridgeH !== null ? Math.max(meshH, bridgeH) : meshH;
}

export function getTerrainNormal(x, z, target = new THREE.Vector3()) {
  const e = 0.65;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  return target.set(hL - hR, 2 * e, hD - hU).normalize();
}

// Surface physics descriptor queried by EscapeVehicle, PlayerCharacter & particles
export function getSurfaceInfo(x, z) {
  const absOff = getDistanceToRoad(x, z);
  const halfW = getTrailHalfWidth(z);
  const sideInfo = _evalSideTrails(x, z);

  // Main River water channel (dry when crossing lowered drawbridge!)
  const dzRiver = Math.abs(z - RIVER_CONFIG.Z);
  if (dzRiver < RIVER_CONFIG.HALF_WIDTH - 0.6 && !(_bridgeLowered && absOff <= halfW + 1.2)) {
    return {
      surface: 'water',
      mud: 0,
      rocky: 0,
      speedMult: 0.36,
      dragMult: 3.2,
      gripMult: 0.58,
      bumpiness: 0.34,
    };
  }

  // Secondary streams
  const streams = _levelState.streams;
  for (let i = 0; i < streams.length; i++) {
    const st = streams[i];
    if (Math.abs(x - st.xCenter) > 42) continue;
    const sz = getStreamCenterZ(st, x);
    if (Math.abs(z - sz) < st.halfWidth - 0.9 && !_isOnStreamBridge(st, x, z)) {
      return {
        surface: 'water',
        mud: 0,
        rocky: 0,
        speedMult: 0.42,
        dragMult: 2.9,
        gripMult: 0.64,
        bumpiness: 0.36,
      };
    }
  }
  // Ponds
  const ponds = _levelState.ponds;
  for (let i = 0; i < ponds.length; i++) {
    const p = ponds[i];
    const ndx = (x - p.x) / (p.rx * 0.85);
    const ndz = (z - p.z) / (p.rz * 0.85);
    if (ndx * ndx + ndz * ndz < 1.0) {
      return {
        surface: 'water',
        mud: 0,
        rocky: 0,
        speedMult: 0.38,
        dragMult: 3.1,
        gripMult: 0.6,
        bumpiness: 0.3,
      };
    }
  }

  // Bridges on side trails or streams give crisp dry plank traction
  if (sideInfo.onBridge) {
    return {
      surface: 'trail',
      mud: 0,
      rocky: 0,
      speedMult: 1.0,
      dragMult: 0.95,
      gripMult: 1.0,
      bumpiness: 0.14,
    };
  }
  for (let i = 0; i < streams.length; i++) {
    if (_isOnStreamBridge(streams[i], x, z)) {
      return {
        surface: 'trail',
        mud: 0,
        rocky: 0,
        speedMult: 1.0,
        dragMult: 0.95,
        gripMult: 1.0,
        bumpiness: 0.14,
      };
    }
  }

  const { mud, rocky, pothole, brokenRoad } = getHazardAt(x, z);

  if (mud > 0.34) {
    const intensity = THREE.MathUtils.clamp((mud - 0.34) / 0.66, 0, 1);
    return {
      surface: 'mud',
      mud,
      rocky,
      speedMult: THREE.MathUtils.lerp(0.76, 0.52, intensity),
      dragMult: THREE.MathUtils.lerp(1.4, 2.6, intensity),
      gripMult: THREE.MathUtils.lerp(0.86, 0.62, intensity),
      bumpiness: 0.44,
    };
  }

  const onAnyTrail = absOff <= halfW + 0.85 || sideInfo.inTrail;

  if (!onAnyTrail) {
    return {
      surface: 'offroad',
      mud: 0,
      rocky,
      speedMult: 0.72,
      dragMult: 1.65,
      gripMult: 0.84,
      bumpiness: 0.65,
    };
  }

  if (pothole > 0.3 || brokenRoad > 0.35) {
    const sev = Math.max(pothole, brokenRoad);
    return {
      surface: 'rocky',
      mud: 0,
      rocky: sev,
      speedMult: THREE.MathUtils.lerp(0.86, 0.68, sev),
      dragMult: THREE.MathUtils.lerp(1.25, 1.72, sev),
      gripMult: THREE.MathUtils.lerp(0.88, 0.72, sev),
      bumpiness: 1.05,
    };
  }

  if (rocky > 0.32) {
    const intensity = THREE.MathUtils.clamp((rocky - 0.32) / 0.68, 0, 1);
    return {
      surface: 'rocky',
      mud: 0,
      rocky,
      speedMult: THREE.MathUtils.lerp(0.92, 0.76, intensity),
      dragMult: THREE.MathUtils.lerp(1.1, 1.42, intensity),
      gripMult: THREE.MathUtils.lerp(0.94, 0.8, intensity),
      bumpiness: 0.9,
    };
  }

  const sideMult = sideInfo.inTrail && sideInfo.trail
    ? sideInfo.trail.kind === 'foothill' ? 0.94 : sideInfo.trail.kind === 'forest' ? 0.88 : 0.92
    : 1.0;

  return {
    surface: 'trail',
    mud: 0,
    rocky: 0,
    speedMult: sideMult,
    dragMult: 1.0,
    gripMult: 1.0,
    bumpiness: sideInfo.inTrail ? 0.3 : 0.22,
  };
}

// Pad registration & query API
export function clearTerrainPads() {
  _levelState.terrainPads.length = 0;
}

export function registerTerrainPad(pad) {
  _levelState.terrainPads.push(pad);
}

export function getActiveLevelState() {
  return _levelState;
}

export function getSideTrails() {
  return _levelState.sideTrails;
}

export function getStreams() {
  return _levelState.streams;
}

export function getPonds() {
  return _levelState.ponds;
}

export function getWaterfalls() {
  return _levelState.waterfalls;
}

export function getLevelEncounterConfigs() {
  return _levelState.encounterCoords;
}

export function getRampRoutes() {
  return _levelState.rampRoutes;
}

export function getRampSurfaceState(x, z) {
  const list = _levelState.rampRoutes;
  for (let i = 0; i < list.length; i++) {
    const rr = list[i];
    if (z > rr.zRampStart + 4 || z < rr.zRampLip - 6) continue;
    const ddx = x - rr.rampStartX;
    const ddz = z - rr.zRampStart;
    const cos = Math.cos(rr.rampYaw);
    const sin = Math.sin(rr.rampYaw);
    const lx = ddx * cos - ddz * sin;
    const lzFwd = -ddx * sin - ddz * cos;
    if (Math.abs(lx) <= rr.halfW + 0.5 && lzFwd >= -0.5 && lzFwd <= rr.rampLen + 2.4) {
      const t = lzFwd / Math.max(1, rr.rampLen);
      const planeY = rr.rampStartY + t * (rr.rampLipY - rr.rampStartY);
      const onRamp = lzFwd >= 0 && lzFwd <= rr.rampLen && Math.abs(lx) <= rr.halfW + 0.25;
      return {
        route: rr,
        onRamp,
        lx,
        lzFwd,
        length: rr.rampLen,
        slopeAngle: rr.rampSlope,
        deckY: planeY,
        planeY,
      };
    }
  }
  return null;
}

export function getTerrainRampImpulse(x, z, speed, airY, yaw) {
  if (airY > 0.35 || Math.abs(speed) < 8.5) return null;
  const st = getRampSurfaceState(x, z);
  if (!st) return null;
  const rr = st.route;
  if (Math.abs(st.lx) <= rr.halfW + 0.45 && st.lzFwd >= rr.rampLen - 0.9 && st.lzFwd <= rr.rampLen + 1.6) {
    const rampFwdX = -Math.sin(rr.rampYaw);
    const rampFwdZ = -Math.cos(rr.rampYaw);
    const carDirSign = speed >= 0 ? 1 : -1;
    const carFwdX = -Math.sin(yaw) * carDirSign;
    const carFwdZ = -Math.cos(yaw) * carDirSign;
    if (carFwdX * rampFwdX + carFwdZ * rampFwdZ > 0.35) {
      const absSpd = Math.abs(speed);
      return {
        vy: THREE.MathUtils.clamp(absSpd * Math.sin(rr.rampSlope) + 6.4 + absSpd * 0.14, 9.6, 14.4),
        launchPitch: rr.rampSlope,
        mode: 'crest',
      };
    }
  }
  return null;
}

// Helper to test if a point lies inside any pond or river/stream water
export function isInWaterFeature(x, z, pad = 2.0) {
  if (Math.abs(z - RIVER_CONFIG.Z) < RIVER_CONFIG.HALF_WIDTH + pad) return true;
  for (let i = 0; i < _levelState.streams.length; i++) {
    const st = _levelState.streams[i];
    if (Math.abs(x - st.xCenter) > 44 + pad) continue;
    const sz = getStreamCenterZ(st, x);
    if (Math.abs(z - sz) < st.halfWidth + pad) return true;
  }
  for (let i = 0; i < _levelState.ponds.length; i++) {
    const p = _levelState.ponds[i];
    const ndx = (x - p.x) / (p.rx + pad);
    const ndz = (z - p.z) / (p.rz + pad);
    if (ndx * ndx + ndz * ndz < 1.0) return true;
  }
  return false;
}

export function isOnAnyTrail(x, z, extraPad = 0) {
  if (getDistanceToRoad(x, z) <= getTrailHalfWidth(z) + extraPad) return true;
  const list = _levelState.sideTrails;
  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    if (z > st.zStart + 2 || z < st.zEnd - 2) continue;
    const pt = getSideTrailPoint(st, z);
    if (pt.shape > 0.05 && Math.abs(x - pt.worldX) <= st.halfW + extraPad) return true;
  }
  const rList = _levelState.rampRoutes;
  for (let i = 0; i < rList.length; i++) {
    const rr = rList[i];
    if (z > rr.zStart + 2 || z < rr.zEnd - 2) continue;
    const pt = getRampRoutePoint(rr, z);
    if (Math.abs(x - pt.worldX) <= pt.halfW + extraPad) return true;
  }
  return false;
}

// Procedurally generate level topography, side trails, water bodies, degradation & encounters
export function configureLevelTerrain({ level = 1, seed = 203509 } = {}) {
  const lv = Math.max(1, Math.floor(level));
  const cfg = getLevelConfig(lv);
  const rand = createSeededRandom(seed);

  _levelState.level = lv;
  _levelState.seed = seed;
  _levelState.cfg = cfg;
  _levelState.terrainPads.length = 0;
  _levelState.sideTrails.length = 0;
  _levelState.streams.length = 0;
  _levelState.ponds.length = 0;
  _levelState.waterfalls.length = 0;
  _levelState.encounterCoords.length = 0;
  _levelState.rampRoutes.length = 0;
  TERRAIN_ZONES.length = 0;
  _bridgeLowered = false;

  // 1. Seeded main river Z (keeps classic ~ -490 vicinity with modest shift)
  RIVER_CONFIG.Z = Math.round(-472 - rand() * 38);
  RIVER_CONFIG.HALF_WIDTH = 9.2 + Math.min(2.2, (lv - 1) * 0.4);
  RIVER_CONFIG.DEPTH = 4.4 + Math.min(1.2, (lv - 1) * 0.25);

  // 2. Seeded winding road & smooth vertical hills/dips (realistic curvature)
  _levelState.roadParams = {
    a1: 21 + rand() * 8,
    f1: 0.0105 + rand() * 0.0035,
    p1: rand() * Math.PI * 2,
    a2: 7.5 + rand() * 4.5,
    f2: 0.023 + rand() * 0.007,
    p2: rand() * Math.PI * 2,
    a3: 2.5 + rand() * 1.8,
    f3: 0.048 + rand() * 0.012,
    p3: rand() * Math.PI * 2,
  };
  _levelState.climbHeight = 34 + (lv - 1) * 4 + rand() * 6;
  _levelState.hillWaves = {
    w1Amp: (7.8 + rand() * 2.8) * cfg.slopeAmp,
    w1Freq: 0.0105 + rand() * 0.003,
    w1Phase: rand() * Math.PI * 2,
    w2Amp: (4.2 + rand() * 1.8) * cfg.slopeAmp,
    w2Freq: 0.023 + rand() * 0.005,
    w2Phase: rand() * Math.PI * 2,
    w3Amp: (1.6 + rand() * 0.8) * cfg.slopeAmp,
    w3Freq: 0.048 + rand() * 0.012,
    w3Phase: rand() * Math.PI * 2,
  };
  _levelState.riverBankY = getBaseValleyHeight(RIVER_CONFIG.Z);

  // 3. Occasional Surprise Side Trails (1-2 widely spaced branches across 1150m, NEVER overlapping!)
  const candidateBranches = [
    { zStart: -195, zEnd: -375, kind: rand() < 0.65 ? 'foothill' : 'forest' },
    { zStart: -630, zEnd: -815, kind: rand() < 0.55 ? 'foothill' : 'service' },
    { zStart: -885, zEnd: -1035, kind: rand() < 0.5 ? 'forest' : 'service' },
  ];
  const pickFirst = Math.floor(rand() * 2);
  const chosenSlots = [candidateBranches[pickFirst]];
  if (pickFirst === 0 && rand() < 0.72) {
    chosenSlots.push(candidateBranches[rand() < 0.55 ? 1 : 2]);
  } else if (pickFirst === 1 && rand() < 0.55) {
    chosenSlots.push(candidateBranches[0]);
  }

  let prevSide = rand() < 0.5 ? 1 : -1;
  chosenSlots.forEach((slot, idx) => {
    const side = prevSide;
    prevSide = -prevSide;

    const zStart = slot.zStart + (rand() - 0.5) * 14;
    const zEnd = slot.zEnd + (rand() - 0.5) * 14;
    if (zStart - zEnd < 120) return;
    if (zStart > RIVER_CONFIG.Z - 28 && zEnd < RIVER_CONFIG.Z + 28) return;

    const isFoothill = slot.kind === 'foothill';
    const isForest = slot.kind === 'forest';
    const peakOffset = isFoothill
      ? 34 + rand() * 8
      : isForest
        ? 21 + rand() * 6
        : 18 + rand() * 5;
    const halfW = isFoothill ? 3.5 : isForest ? 3.1 : 3.7;
    const elevGain = isFoothill
      ? 5.4 + rand() * 3.2 + (lv - 1) * 0.4
      : isForest
        ? -0.6 + rand() * 1.4
        : 0.5 + rand() * 1.4;

    const trail = {
      id: `side_${idx}`,
      kind: slot.kind,
      side,
      zStart,
      zEnd,
      peakOffset,
      halfW,
      elevGain,
      phase: rand() * Math.PI * 2,
      bridges: [],
    };
    _levelState.sideTrails.push(trail);
  });

  // 3b. Elevated Ramp-Jump Sky/Cliff Route (1 clean alternate upper route with launch ramp + canyon gap!)
  {
    const rampBand = Math.abs(-255 - RIVER_CONFIG.Z) > 90 && rand() < 0.65
      ? { zStart: -205, zEnd: -358 }
      : { zStart: -635, zEnd: -790 };
    const zStart = rampBand.zStart + (rand() - 0.5) * 10;
    const zEnd = rampBand.zEnd + (rand() - 0.5) * 10;
    const conflictTrail = _levelState.sideTrails.find(
      (st) => st.zEnd <= zStart + 10 && st.zStart >= zEnd - 10
    );
    const rrSide = conflictTrail ? -conflictTrail.side : (rand() < 0.5 ? 1 : -1);
    const peakOffset = 25 + rand() * 4.5;
    const halfW = 4.3;
    const elevGain = 7.4 + rand() * 1.4;
    const phase = rand() * Math.PI * 2;
    const rr = {
      id: 'ramp_route_0',
      side: rrSide,
      zStart,
      zEnd,
      peakOffset,
      halfW,
      elevGain,
      phase,
      zRampStart: zStart - (zStart - zEnd) * 0.16,
      zRampLip: zStart - (zStart - zEnd) * 0.27,
      zLandLip: zStart - (zStart - zEnd) * 0.345,
      rampStartX: 0,
      rampLipX: 0,
      landLipX: 0,
      rampStartY: 0,
      rampLipY: 0,
      rampLen: 16,
      rampYaw: 0,
      rampSlope: 0.24,
    };
    rr.rampStartX = getRampRoutePoint(rr, rr.zRampStart).worldX;
    rr.rampLipX = getRampRoutePoint(rr, rr.zRampLip).worldX;
    rr.landLipX = getRampRoutePoint(rr, rr.zLandLip).worldX;
    rr.rampStartY = getBaseValleyHeight(rr.zRampStart) + 0.8;
    rr.rampLipY = rr.rampStartY + 4.1;
    rr.rampLen = Math.hypot(rr.rampLipX - rr.rampStartX, rr.zRampStart - rr.zRampLip);
    rr.rampYaw = Math.atan2(-(rr.rampLipX - rr.rampStartX), rr.zRampStart - rr.zRampLip);
    rr.rampSlope = Math.atan2(rr.rampLipY - rr.rampStartY, rr.rampLen);
    _levelState.rampRoutes.push(rr);
  }


  // 4. Secondary Valley Stream (at most 1 clean stream crossing in a gap WITHOUT side trails -> ZERO clustered bridges!)
  const streamZones = [-135, -405, -590, -855, -970];
  for (let k = 0; k < streamZones.length; k++) {
    const sz = streamZones[(k + Math.floor(rand() * streamZones.length)) % streamZones.length] + (rand() - 0.5) * 16;
    if (Math.abs(sz - RIVER_CONFIG.Z) < 55) continue;
    const crossesSide = _levelState.sideTrails.some((st) => sz <= st.zStart + 18 && sz >= st.zEnd - 18);
    if (crossesSide) continue;

    const roadX = getRoadCenterX(sz);
    const halfW = getTrailHalfWidth(sz);
    const bankY = getBaseValleyHeight(sz);
    const stream = {
      id: 'stream_0',
      z: sz,
      xCenter: roadX,
      halfSpanZ: 7.4,
      halfWidth: 4.5 + rand() * 0.6,
      meander: 2.0,
      phase: rand() * Math.PI * 2,
      depth: 2.65 + rand() * 0.35,
      bankY,
      waterY: bankY - 0.72,
      bridges: [],
    };
    stream.bridges.push({
      x: roadX,
      z: sz,
      halfLen: stream.halfSpanZ + 1.2,
      halfW: halfW + 0.85,
      bankY,
      deckY: bankY + 0.24,
      yaw: getRoadYaw(sz),
      style: rand() < 0.5 ? 'timber' : 'steel_truss',
    });
    _levelState.streams.push(stream);
    break;
  }

  // 5. Scenic Ponds (2 well-spaced basins) & Pond-Fed Cliff Waterfalls (ZERO floating water!)
  const pondCandidates = [-155, -365, -665, -935];
  for (let idx = 0; idx < pondCandidates.length && _levelState.ponds.length < 2; idx++) {
    const pz = pondCandidates[idx] + (rand() - 0.5) * 24;
    if (Math.abs(pz - RIVER_CONFIG.Z) < 34) continue;
    if (_levelState.streams.some((st) => Math.abs(pz - st.z) < 34)) continue;
    const roadX = getRoadCenterX(pz);
    const slope = getRoadSlopeX(pz);
    const scaleX = Math.hypot(1, slope);
    const rx = 7.4 + rand() * 2.0;
    const rz = 9.0 + rand() * 2.2;

    let chosenSide = 0;
    let chosenX = 0;
    let chosenOff = 0;
    let chosenRimY = 0;
    const prefSide = idx % 2 === 0 ? -1 : 1;
    for (const s of [prefSide, -prefSide]) {
      for (const distOff of [52 + rand() * 6, 60 + rand() * 6]) {
        const candX = roadX + s * distOff * scaleX;
        if (isOnAnyTrail(candX, pz, 9.5)) continue;
        let minH = Infinity;
        let maxH = -Infinity;
        const hC = getRawTerrainHeight(candX, pz);
        minH = Math.min(minH, hC);
        maxH = Math.max(maxH, hC);
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          const sx = candX + Math.cos(ang) * rx;
          const sz = pz + Math.sin(ang) * rz;
          if ((sx - candX) * s > rx * 0.45) continue;
          const sh = getRawTerrainHeight(sx, sz);
          minH = Math.min(minH, sh);
          maxH = Math.max(maxH, sh);
        }
        if (maxH - minH > 4.6) continue;
        chosenSide = s;
        chosenX = candX;
        chosenOff = distOff;
        chosenRimY = minH + 0.15;
        break;
      }
      if (chosenSide !== 0) break;
    }
    if (chosenSide === 0) continue;

    const depth = 2.7 + rand() * 0.5;
    const pond = {
      id: `pond_${idx}`,
      x: chosenX,
      z: pz,
      rx,
      rz,
      side: chosenSide,
      rimY: chosenRimY,
      depth,
      waterY: chosenRimY - 0.45,
    };
    _levelState.ponds.push(pond);

    const wfSide = chosenSide;
    const wallBaseOff = chosenOff + rx * 0.56;
    const wfX = chosenX + wfSide * (rx * 0.72) * scaleX;
    const wfZ = pz + (rand() - 0.5) * 2.2;
    const bottomY = pond.waterY - 0.35;
    const topY = pond.rimY + 18.5 + rand() * 4.0;
    _levelState.waterfalls.push({
      id: `wf_${idx}`,
      x: wfX,
      z: wfZ,
      side: wfSide,
      wallBaseOff,
      pondRz: rz,
      width: 4.0 + rand() * 1.1,
      topY,
      bottomY,
      pondX: chosenX,
      pondZ: pz,
    });
  }

  // 6. Trail & Side-Trail Degradation Zones (clean natural pacing, escalates smoothly by level)
  const zoneStep = Math.max(46, Math.round(78 / cfg.hazardDensity));
  for (let z = -90; z > WORLD.GOAL_Z + 65; z -= zoneStep) {
    if (Math.abs(z - RIVER_CONFIG.Z) < 26) continue;
    if (_levelState.streams.some((st) => Math.abs(z - st.z) < 24)) continue;
    const r = rand();
    const zz = z + (rand() - 0.5) * 14;
    if (r < 0.34) {
      TERRAIN_ZONES.push({
        type: 'mud',
        z: zz,
        length: 15 + rand() * 8,
        lateralBias: (rand() - 0.5) * 2.6,
        width: 3.0 + rand() * 1.1,
        depth: 0.28 + Math.min(0.14, (lv - 1) * 0.03),
        intensity: Math.min(1.0, 0.78 + (lv - 1) * 0.08),
      });
    } else if (r < 0.64) {
      TERRAIN_ZONES.push({
        type: 'rocky',
        z: zz,
        length: 18 + rand() * 8,
        intensity: Math.min(1.15, 0.72 + rand() * 0.3 + (lv - 1) * 0.06),
      });
    } else if (r < 0.84) {
      TERRAIN_ZONES.push({
        type: 'pothole',
        z: zz,
        length: 8 + rand() * 5,
        lateralBias: (rand() - 0.5) * 2.8,
        width: 2.0 + rand() * 0.8,
        intensity: Math.min(1.0, 0.82 + (lv - 1) * 0.08),
      });
    } else {
      TERRAIN_ZONES.push({
        type: 'broken_road',
        z: zz,
        length: 13 + rand() * 7,
        intensity: Math.min(1.0, 0.76 + (lv - 1) * 0.09),
      });
    }
  }

  // Also seed mud / potholes / broken road segments inside side trails
  _levelState.sideTrails.forEach((st) => {
    const midZ = (st.zStart + st.zEnd) * 0.5;
    TERRAIN_ZONES.push({
      type: st.kind === 'service' ? 'broken_road' : st.kind === 'forest' ? 'mud' : 'rocky',
      z: midZ + (rand() - 0.5) * 26,
      length: 18 + rand() * 8,
      lateralBias: (rand() - 0.5) * 1.5,
      width: st.halfW * 0.9,
      intensity: Math.min(1.0, 0.85 + (lv - 1) * 0.08),
      onSideTrail: st,
    });
    if (lv >= 2 || rand() < 0.65) {
      TERRAIN_ZONES.push({
        type: 'pothole',
        z: st.zStart - (st.zStart - st.zEnd) * 0.32,
        length: 9 + rand() * 4,
        lateralBias: (rand() - 0.5) * 1.4,
        width: 2.1,
        intensity: 0.9,
        onSideTrail: st,
      });
    }
  });

  // 7. Encounter coordinates (slightly varied per level while keeping clear of rivers)
  ENCOUNTERS.forEach((enc, idx) => {
    const zJitter = (rand() - 0.5) * 22;
    let ez = enc.z + zJitter;
    if (Math.abs(ez - RIVER_CONFIG.Z) < 26) {
      ez = RIVER_CONFIG.Z + (ez >= RIVER_CONFIG.Z ? 28 : -28);
    }
    const side = rand() < 0.5 ? Math.sign(enc.sideOffset) : -Math.sign(enc.sideOffset);
    const absOff = Math.abs(enc.sideOffset);
    const ex = getRoadCenterX(ez) + side * absOff;
    _levelState.encounterCoords.push({
      cfg: { ...enc, z: ez, sideOffset: side * absOff },
      x: ex,
      z: ez,
      idx,
    });
  });

  return _levelState;
}

// Initialize default Level 1 topography immediately on module load
configureLevelTerrain({ level: 1, seed: 203509 });

// High-detail crisp low-poly flat-shaded valley terrain with two-track patika,
// side trails, mountain foothill ledges, potholes, mud pits, rivers, streams & ponds
export function createValleyTerrain() {
  const group = new THREE.Group();
  const terrainChunks = [];

  const zStart = 85;
  const zEnd = -1310;
  const zSpan = zStart - zEnd;
  const xHalf = 210;

  const chunkCount = 16;
  const segZPerChunk = 48;
  const segZ = chunkCount * segZPerChunk;
  const segX = 112;

  const gridX = new Float32Array((segZ + 1) * (segX + 1));
  const gridY = new Float32Array((segZ + 1) * (segX + 1));
  const gridZ = new Float32Array((segZ + 1) * (segX + 1));

  for (let iz = 0; iz <= segZ; iz++) {
    const tz = iz / segZ;
    const z = zStart - tz * zSpan;
    const roadX = getRoadCenterX(z);
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const signed = (tx - 0.5) * 2;
      const shaped = Math.sign(signed) * Math.pow(Math.abs(signed), 1.35);
      const x = roadX + shaped * xHalf;
      const idx = iz * (segX + 1) + ix;
      gridX[idx] = x;
      gridY[idx] = getTerrainMeshHeight(x, z);
      gridZ[idx] = z;
    }
  }

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  });

  const cRutDirt = new THREE.Color(0xc5a87d);
  const cTrailLight = new THREE.Color(0xd5be96);
  const cTrailCenterMoss = new THREE.Color(0x9aa954);
  const cRoadEdge = new THREE.Color(0xaa8f66);
  const cFoothillDirt = new THREE.Color(0xb8966a);
  const cServiceRoad = new THREE.Color(0x888480);
  const cPotholeDark = new THREE.Color(0x5a4a3c);
  const cMudDark = new THREE.Color(0x5b442f);
  const cMudDeep = new THREE.Color(0x453322);
  const cGravel = new THREE.Color(0x95918f);
  const cGravelDark = new THREE.Color(0x7c7880);
  const cGrassSun = new THREE.Color(0x8bb838);
  const cGrassMid = new THREE.Color(0x76a22f);
  const cGrassDeep = new THREE.Color(0x638928);
  const cRockPurple = new THREE.Color(0x7f7588);
  const cRockSlate = new THREE.Color(0x9592a1);
  const cOutpostPad = new THREE.Color(0xb8c0c8);
  const cRiverBed = new THREE.Color(0x3e4d40);
  const cRiverWetStone = new THREE.Color(0x48525b);
  const cPondSilt = new THREE.Color(0x354d47);
  const tmpColor = new THREE.Color();
  const tmpMix = new THREE.Color();

  for (let ch = 0; ch < chunkCount; ch++) {
    const iz0 = ch * segZPerChunk;
    const iz1 = iz0 + segZPerChunk;
    const positions = [];
    const indices = [];

    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = 0; ix <= segX; ix++) {
        const gIdx = iz * (segX + 1) + ix;
        positions.push(gridX[gIdx], gridY[gIdx], gridZ[gIdx]);
      }
    }

    for (let rz = 0; rz < segZPerChunk; rz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = rz * (segX + 1) + ix;
        const b = a + 1;
        const c = (rz + 1) * (segX + 1) + ix;
        const d = c + 1;
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }

    const indexedGeo = new THREE.BufferGeometry();
    indexedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    indexedGeo.setIndex(indices);

    // Drop unused UV and normal buffers (flatShading computes screen-space face normals on GPU,
    // saving ~10.3 MB VRAM and speeding up level build).
    const geo = indexedGeo.toNonIndexed();
    indexedGeo.dispose();

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    for (let i = 0; i < posAttr.count; i += 3) {
      const ax = posAttr.getX(i), ay = posAttr.getY(i), az = posAttr.getZ(i);
      const bx = posAttr.getX(i + 1), by = posAttr.getY(i + 1), bz = posAttr.getZ(i + 1);
      const cx0 = posAttr.getX(i + 2), cy0 = posAttr.getY(i + 2), cz0 = posAttr.getZ(i + 2);
      const cx = (ax + bx + cx0) / 3;
      const cz = (az + bz + cz0) / 3;

      // Cross product (b-a) x (c-a) for triangle face normal Y component
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx0 - ax, e2y = cy0 - ay, e2z = cz0 - az;
      const nx = e1y * e2z - e1z * e2y;
      const nyy = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const nLen = Math.hypot(nx, nyy, nz) || 1;
      const ny = nyy / nLen;

      const signedOff = getSignedRoadOffset(cx, cz);
      const dx = Math.abs(signedOff);
      const halfW = getTrailHalfWidth(cz);
      const edgeJitter = Math.sin(cz * 0.25 + cx * 0.14) * 0.55 + Math.cos(cz * 0.63) * 0.28;
      const effHalfW = halfW + edgeJitter;

      const sideInfo = _evalSideTrails(cx, cz);
      const rampInfo = _evalRampRoutes(cx, cz);
      const { mud, rocky, pothole, brokenRoad } = _evalHazardsWith(cx, cz, signedOff, halfW, sideInfo);
      const facetJitter = (Math.sin(cx * 1.7 + cz * 2.3) * 0.5 + 0.5) * 0.075 - 0.037;
      const zoneWarm = _smoothstep(740, 1080, -cz);

      let inPond = false;
      for (let p = 0; p < _levelState.ponds.length; p++) {
        const pond = _levelState.ponds[p];
        const ndx = (cx - pond.x) / (pond.rx * 1.02);
        const ndz = (cz - pond.z) / (pond.rz * 1.02);
        if (ndx * ndx + ndz * ndz < 1.0) {
          inPond = true;
          break;
        }
      }
      let inStream = false;
      for (let s = 0; s < _levelState.streams.length; s++) {
        const st = _levelState.streams[s];
        if (Math.abs(cx - st.xCenter) < 33) {
          const sz = getStreamCenterZ(st, cx);
          if (Math.abs(cz - sz) < st.halfWidth * 1.02) {
            inStream = true;
            break;
          }
        }
      }

      if (cz < WORLD.GOAL_Z + 18 && cz > WORLD.GOAL_Z - 36 && dx < 24) {
        tmpColor.copy(cOutpostPad);
      } else if (rampInfo.inTrail && !rampInfo.inGap) {
        tmpColor.copy(cFoothillDirt).lerp(cTrailLight, 0.35);
      } else if (rampInfo.inGap) {
        tmpColor.copy(cRockSlate).lerp(cPotholeDark, 0.45);
      } else if (Math.abs(cz - RIVER_CONFIG.Z) < RIVER_CONFIG.HALF_WIDTH + 1.2) {
        const rDist = Math.abs(cz - RIVER_CONFIG.Z) / (RIVER_CONFIG.HALF_WIDTH + 1.2);
        const rMix = Math.cos(rDist * Math.PI * 0.5);
        tmpMix.copy(cRiverWetStone).lerp(cRiverBed, Math.sin(cx * 0.5 + cz) * 0.5 + 0.5);
        tmpColor.copy(dx < effHalfW ? cRoadEdge : cGrassMid).lerp(tmpMix, rMix * 0.94);
      } else if (inPond || inStream) {
        tmpColor.copy(cPondSilt).lerp(cRiverWetStone, (Math.sin(cx * 0.6 + cz * 0.4) + 1) * 0.5);
      } else if (dx < effHalfW) {
        const inRut =
          Math.exp(-Math.pow((signedOff + 1.35) / 0.8, 2)) +
          Math.exp(-Math.pow((signedOff - 1.35) / 0.8, 2));
        const inCenter = Math.exp(-Math.pow(signedOff / 0.82, 2));
        const mossPatch = (Math.sin(cz * 0.17 + cx * 0.23) * 0.5 + 0.5) * 0.52;

        tmpColor.copy(cTrailLight).lerp(cRutDirt, Math.min(1, inRut * 0.85));
        if (inCenter > 0.25 && cz < -26) {
          tmpColor.lerp(cTrailCenterMoss, inCenter * mossPatch);
        }

        const edgeT = _smoothstep(effHalfW * 0.65, effHalfW, dx);
        tmpColor.lerp(cRoadEdge, edgeT * 0.55);

        if (brokenRoad > 0.15) tmpColor.lerp(cServiceRoad, Math.min(0.85, brokenRoad * 0.9));
        if (rocky > 0.15) {
          const gMix = Math.sin(cx * 0.7 + cz * 0.6) * 0.5 + 0.5;
          tmpMix.copy(cGravel).lerp(cGravelDark, gMix);
          tmpColor.lerp(tmpMix, Math.min(0.88, rocky * 0.82));
        }
        if (pothole > 0.15) tmpColor.lerp(cPotholeDark, Math.min(0.92, pothole * 0.95));
        if (mud > 0.12) {
          tmpMix.copy(cMudDark).lerp(cMudDeep, mud);
          tmpColor.lerp(tmpMix, Math.min(0.95, mud * 1.15));
        }
      } else if (sideInfo.inTrail && sideInfo.trail) {
        const kind = sideInfo.trail.kind;
        const baseCol =
          kind === 'foothill' ? cFoothillDirt : kind === 'service' ? cServiceRoad : cRoadEdge;
        tmpColor.copy(baseCol);
        const edgeT = _smoothstep(sideInfo.halfW * 0.58, sideInfo.halfW + 0.55, Math.abs(sideInfo.offset));
        tmpColor.lerp(kind === 'foothill' ? cRockSlate : cGrassMid, edgeT * 0.55);
        if (brokenRoad > 0.15) tmpColor.lerp(cGravelDark, brokenRoad * 0.75);
        if (pothole > 0.15) tmpColor.lerp(cPotholeDark, pothole * 0.88);
        if (rocky > 0.15) tmpColor.lerp(cGravel, rocky * 0.75);
        if (mud > 0.12) tmpColor.lerp(cMudDeep, Math.min(0.92, mud * 1.05));
      } else if (dx < effHalfW + 1.85) {
        const t = (dx - effHalfW) / 1.85;
        tmpColor.copy(cRoadEdge).lerp(cGrassSun, THREE.MathUtils.clamp(t, 0, 1));
        if (mud > 0.18) tmpColor.lerp(cMudDark, mud * 0.65);
        if (rocky > 0.25) tmpColor.lerp(cGravel, rocky * 0.45);
      } else if (ny < 0.79 && dx > 16) {
        const rockMix = (Math.sin(cx * 0.15 + cz * 0.12) + 1) * 0.5;
        tmpColor.copy(cRockPurple).lerp(cRockSlate, rockMix);
      } else {
        const grassNoise = (Math.sin(cx * 0.08 + cz * 0.06) + 1) * 0.5;
        tmpColor.copy(cGrassSun).lerp(cGrassMid, grassNoise);
        if (dx > 36) tmpColor.lerp(cGrassDeep, 0.45);
        if (zoneWarm > 0) {
          tmpColor.offsetHSL(-0.045 * zoneWarm, -0.02 * zoneWarm, 0.01 * zoneWarm);
        }
      }

      tmpColor.offsetHSL(0, 0, facetJitter);

      for (let k = 0; k < 3; k++) {
        colors[(i + k) * 3] = tmpColor.r;
        colors[(i + k) * 3 + 1] = tmpColor.g;
        colors[(i + k) * 3 + 2] = tmpColor.b;
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const chunkMesh = new THREE.Mesh(geo, mat);
    chunkMesh.receiveShadow = true;
    chunkMesh.frustumCulled = true;
    chunkMesh.userData.zMin = gridZ[iz1 * (segX + 1)];
    chunkMesh.userData.zMax = gridZ[iz0 * (segX + 1)];
    group.add(chunkMesh);
    terrainChunks.push(chunkMesh);
  }

  const mountainGroup = createDistantMountains();
  group.add(mountainGroup);

  group.userData.terrainChunks = terrainChunks;
  group.userData.mountainMeshes = mountainGroup.children;
  return group;
}

function createDistantMountains() {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshLambertMaterial({
    color: 0x7b7588,
    flatShading: true,
  });
  const snowMat = new THREE.MeshLambertMaterial({
    color: 0xf1f5f9,
    flatShading: true,
  });

  const peaks = [
    { x: -165, z: -1370, r: 95, h: 155 },
    { x: -55, z: -1420, r: 115, h: 185 },
    { x: 75, z: -1400, r: 105, h: 170 },
    { x: 195, z: -1360, r: 95, h: 148 },
    { x: -230, z: -980, r: 110, h: 138 },
    { x: 245, z: -920, r: 120, h: 145 },
    { x: -250, z: -500, r: 115, h: 128 },
    { x: 255, z: -480, r: 120, h: 135 },
  ];

  peaks.forEach((p, idx) => {
    const peak = new THREE.Group();
    const bodyGeo = new THREE.ConeGeometry(p.r, p.h, 6 + (idx % 3));
    const body = new THREE.Mesh(bodyGeo, baseMat);
    body.position.y = p.h * 0.5;
    peak.add(body);

    const capGeo = new THREE.ConeGeometry(p.r * 0.37, p.h * 0.37, 6 + (idx % 3));
    const cap = new THREE.Mesh(capGeo, snowMat);
    cap.position.y = p.h * 0.82;
    peak.add(cap);

    peak.position.set(p.x, 8, p.z);
    peak.rotation.y = idx * 0.85;
    group.add(peak);
  });

  return group;
}
