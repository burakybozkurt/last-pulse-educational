import { WORLD } from '../config.js';
import {
  getRoadCenterX,
  getTrailHalfWidth,
  TERRAIN_ZONES,
  RIVER_CONFIG,
  getSideTrails,
  getSideTrailPoint,
  getRampRoutes,
  getRampRoutePoint,
  getStreams,
  getStreamCenterZ,
  getPonds,
} from '../world/terrain.js';

// Warm matte field-compass radar matching the sunlit low-poly forest aesthetic
export class MinimapRadar {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this._lastRenderTime = 0;
  }

  render(params) {
    const now = performance.now();
    // Throttle 2D canvas radar redraw to ~16 Hz (saves ~73% 2D canvas + terrain lookup CPU)
    if (now - this._lastRenderTime < 60 && !params.force) return;
    this._lastRenderTime = now;

    const {
      focusPos,
      vehiclePos,
      inVehicle,
      zombies,
      encounters,
      traders = [],
      checkpoints = [],
      garages = [],
      petDogs = [],
      luckyHelpers = [],
      pickups,
      hordeZ,
      scoutBonus,
      bridge,
      evStations,
      gasStations,
      secondaryBridges,
      extractionZones,
      goalZ = WORLD.GOAL_Z,
    } = params;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2 + 8;
    const range = scoutBonus ? 135 : 88;
    const scale = (w * 0.45) / range;

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 3, 0, Math.PI * 2);
    ctx.clip();

    // Matte topographic forest-slate dial
    ctx.fillStyle = '#242c24';
    ctx.fillRect(0, 0, w, h);

    // Subtle matte compass rings & crosshair
    ctx.strokeStyle = 'rgba(235, 226, 207, 0.12)';
    ctx.lineWidth = 1;
    [0.34, 0.68].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, (w / 2) * r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(w / 2, 6);
    ctx.lineTo(w / 2, h - 6);
    ctx.moveTo(6, cy);
    ctx.lineTo(w - 6, cy);
    ctx.stroke();

    const toScreen = (wx, wz) => ({
      x: cx + (wx - focusPos.x) * scale,
      y: cy + (wz - focusPos.z) * scale,
    });

    // Ponds (scenic blue lakes off trail)
    const ponds = getPonds();
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i];
      if (Math.abs(p.z - focusPos.z) > range * 1.3) continue;
      const pt = toScreen(p.x, p.z);
      ctx.fillStyle = 'rgba(47, 143, 176, 0.72)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, Math.max(3, p.rx * scale), Math.max(3, p.rz * scale), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Secondary streams
    const streams = getStreams();
    for (let i = 0; i < streams.length; i++) {
      const st = streams[i];
      if (Math.abs(st.z - focusPos.z) > range * 1.3) continue;
      ctx.strokeStyle = 'rgba(58, 166, 200, 0.75)';
      ctx.lineWidth = Math.max(3, st.halfWidth * 1.4 * scale);
      ctx.beginPath();
      let started = false;
      for (let ox = -52; ox <= 52; ox += 10) {
        const wx = st.xCenter + ox;
        const wz = getStreamCenterZ(st, wx);
        const pt = toScreen(wx, wz);
        if (!started) {
          ctx.moveTo(pt.x, pt.y);
          started = true;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
    }

    // Side Trails (Foothill / Forest / Service branches)
    const sideTrails = getSideTrails();
    for (let i = 0; i < sideTrails.length; i++) {
      const st = sideTrails[i];
      if (st.zStart < focusPos.z - range * 1.4 || st.zEnd > focusPos.z + range * 1.4) continue;
      ctx.strokeStyle =
        st.kind === 'foothill' ? '#a68256' : st.kind === 'service' ? '#8c8984' : '#96a868';
      ctx.lineWidth = Math.max(2.2, st.halfW * 1.8 * scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      let started = false;
      for (let wz = st.zStart; wz >= st.zEnd; wz -= 5) {
        const p = getSideTrailPoint(st, wz);
        const pt = toScreen(p.worldX, wz);
        if (!started) {
          ctx.moveTo(pt.x, pt.y);
          started = true;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
    }
    // Elevated Ramp-Jump Sky Route (amber-gold dashed route + launch chevron)
    const rampRoutes = getRampRoutes();
    for (let i = 0; i < rampRoutes.length; i++) {
      const rr = rampRoutes[i];
      if (rr.zStart < focusPos.z - range * 1.4 || rr.zEnd > focusPos.z + range * 1.4) continue;
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(2.6, rr.halfW * 1.5 * scale);
      ctx.lineCap = 'round';
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let stLine = false;
      for (let wz = rr.zStart; wz >= rr.zEnd; wz -= 5) {
        const p = getRampRoutePoint(rr, wz);
        if (p.inGap) {
          stLine = false;
          continue;
        }
        const pt = toScreen(p.worldX, wz);
        if (!stLine) {
          ctx.moveTo(pt.x, pt.y);
          stLine = true;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();
      ctx.restore();

      // Launch ramp chevron marker
      const lipPt = toScreen(rr.rampLipX, rr.zRampLip);
      if (lipPt.y >= -10 && lipPt.y <= h + 10) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(lipPt.x, lipPt.y - 5);
        ctx.lineTo(lipPt.x + 4, lipPt.y + 3);
        ctx.lineTo(lipPt.x - 4, lipPt.y + 3);
        ctx.closePath();
        ctx.fill();
      }
    }


    // Winding warm sand main forest trail (patika)
    ctx.strokeStyle = '#c8b48e';
    ctx.lineWidth = Math.max(3.4, getTrailHalfWidth(focusPos.z) * 2 * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    for (let dz = -range * 1.4; dz <= range * 1.4; dz += 4) {
      const wz = focusPos.z + dz;
      if (wz > 30 || wz < WORLD.GOAL_Z - 20) continue;
      const pt = toScreen(getRoadCenterX(wz), wz);
      if (!started) {
        ctx.moveTo(pt.x, pt.y);
        started = true;
      } else {
        ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.stroke();

    // Subtle dark-earth mud, rocky, pothole & broken road hazard markers
    for (const tz of TERRAIN_ZONES) {
      if (Math.abs(tz.z - focusPos.z) > range * 1.2) continue;
      const rx = tz.onSideTrail
        ? getSideTrailPoint(tz.onSideTrail, tz.z).worldX + (tz.lateralBias || 0)
        : getRoadCenterX(tz.z) + (tz.lateralBias || 0);
      const pt = toScreen(rx, tz.z);
      ctx.fillStyle =
        tz.type === 'mud'
          ? 'rgba(92, 68, 44, 0.85)'
          : tz.type === 'pothole'
            ? 'rgba(42, 34, 28, 0.88)'
            : 'rgba(138, 134, 146, 0.72)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(2.2, (tz.length * 0.28) * scale), 0, Math.PI * 2);
      ctx.fill();
    }

    // Main river channel across valley & drawbridge state indicator
    if (Math.abs(RIVER_CONFIG.Z - focusPos.z) < range * 1.4) {
      const rCenterPt = toScreen(focusPos.x, RIVER_CONFIG.Z);
      const rBandH = RIVER_CONFIG.HALF_WIDTH * 2 * scale;
      ctx.fillStyle = 'rgba(56, 152, 184, 0.72)';
      ctx.fillRect(0, rCenterPt.y - rBandH * 0.5, w, rBandH);

      const brPt = toScreen(getRoadCenterX(RIVER_CONFIG.Z), RIVER_CONFIG.Z);
      const isLowered = bridge ? bridge.isLowered : false;
      ctx.fillStyle = isLowered ? '#10b981' : '#ef4444';
      const bw = Math.max(8, getTrailHalfWidth(RIVER_CONFIG.Z) * 2 * scale);
      ctx.fillRect(brPt.x - bw * 0.5, rCenterPt.y - rBandH * 0.5, bw, rBandH);
    }

    // Secondary & Foothill Gorge Bridges
    if (secondaryBridges && secondaryBridges.length > 0) {
      ctx.fillStyle = '#d9a45b';
      for (const sb of secondaryBridges) {
        if (Math.abs(sb.z - focusPos.z) > range * 1.3) continue;
        const pt = toScreen(sb.x, sb.z);
        const bw = Math.max(4, sb.halfW * 2 * scale);
        const bh = Math.max(5, sb.halfLen * 2 * scale);
        ctx.fillRect(pt.x - bw * 0.5, pt.y - bh * 0.5, bw, bh);
      }
    }

    // Physical Checkpoint Barrier Gates (red = locked, green = open)
    for (const g of checkpoints) {
      if (Math.abs(g.z - focusPos.z) > range * 1.4) continue;
      const gPt = toScreen(g.roadX, g.z);
      ctx.strokeStyle = g.unlocked ? '#22c55e' : '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gPt.x - 12, gPt.y);
      ctx.lineTo(gPt.x + 12, gPt.y);
      ctx.stroke();
    }

    // EV Charging Stations (cyan diamond pins when unused)
    if (evStations && evStations.length > 0) {
      for (const st of evStations) {
        if (st.used) continue;
        const pt = toScreen(st.x, st.z);
        if (pt.x < -8 || pt.x > w + 8 || pt.y < -8 || pt.y > h + 8) continue;
        ctx.fillStyle = '#38f2ff';
        ctx.strokeStyle = '#14333a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 4.5);
        ctx.lineTo(pt.x + 4.5, pt.y);
        ctx.lineTo(pt.x, pt.y + 4.5);
        ctx.lineTo(pt.x - 4.5, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Classic Gas Stations (amber-red fuel pins when unused)
    if (gasStations && gasStations.length > 0) {
      for (const gs of gasStations) {
        if (gs.used) continue;
        const pt = toScreen(gs.x, gs.z);
        if (pt.x < -8 || pt.x > w + 8 || pt.y < -8 || pt.y > h + 8) continue;
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#7c2d12';
        ctx.lineWidth = 1.4;
        ctx.fillRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
        ctx.strokeRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
      }
    }

    // Pursuing horde danger wash
    const hordePt = toScreen(getRoadCenterX(hordeZ), hordeZ);
    if (hordePt.y > 0 && hordePt.y < h + 25) {
      const grad = ctx.createLinearGradient(0, hordePt.y - 12, 0, hordePt.y + 26);
      grad.addColorStop(0, 'rgba(217, 79, 61, 0)');
      grad.addColorStop(1, 'rgba(217, 79, 61, 0.5)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, hordePt.y - 12, w, 40);
    }

    // Extraction Zones (bright emerald square beacon with inner ring)
    if (extractionZones && extractionZones.length > 0) {
      for (const ex of extractionZones) {
        const pt = toScreen(ex.x, ex.z);
        if (pt.x < -10 || pt.x > w + 10 || pt.y < -10 || pt.y > h + 10) continue;
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.fillRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
        ctx.strokeRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
      }
    }

    // Fortified Military Base compound beacon at end of level
    const goalPt = toScreen(getRoadCenterX(goalZ), goalZ - 6);
    const gy = Math.max(12, goalPt.y);
    ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.6;
    ctx.fillRect(goalPt.x - 8, gy - 8, 16, 16);
    ctx.strokeRect(goalPt.x - 8, gy - 8, 16, 16);
    ctx.fillStyle = '#bbf7d0';
    ctx.fillRect(goalPt.x - 2, gy - 2, 4, 4);

    // Supply crates (crisp squares)
    const crateColors = {
      battery: '#39b6b0',
      scrap: '#e8a229',
      medkit: '#6cb34e',
      metal: '#cbd5e1',
      parts: '#60a5fa',
      fuel: '#fb923c',
      base_scrap: '#facc15',
    };
    for (const p of pickups) {
      if (p.collected) continue;
      const pt = toScreen(p.x, p.z);
      if (pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) continue;
      ctx.fillStyle = crateColors[p.type] || '#e8a229';
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
    }

    // Saha garajları: turuncu kare + "G"
    for (const g of garages) {
      const pt = toScreen(g.parkX, g.parkZ);
      if (pt.x < -10 || pt.x > w + 10 || pt.y < -10 || pt.y > h + 10) continue;
      ctx.fillStyle = g.visits > 0 ? '#7d8a6a' : '#e08d22';
      ctx.strokeStyle = '#1e241f';
      ctx.lineWidth = 2;
      ctx.fillRect(pt.x - 6, pt.y - 6, 12, 12);
      ctx.strokeRect(pt.x - 6, pt.y - 6, 12, 12);
      ctx.fillStyle = '#fff8ec';
      ctx.font = '900 9px Rubik, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('G', pt.x, pt.y + 0.5);
    }

    // Trader Outposts (distinct golden-teal workshop diamonds!)
    for (const op of traders) {
      const pt = toScreen(op.pos.x, op.pos.z);
      if (pt.x < -10 || pt.x > w + 10 || pt.y < -10 || pt.y > h + 10) continue;
      ctx.fillStyle = '#27948d';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 5.2);
      ctx.lineTo(pt.x + 5.2, pt.y);
      ctx.lineTo(pt.x, pt.y + 5.2);
      ctx.lineTo(pt.x - 5.2, pt.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Unresolved Survivor Encounters (warm amber rings)
    for (const enc of encounters) {
      if (enc.resolved) continue;
      const pt = toScreen(enc.pos.x, enc.pos.z);
      if (pt.x < -10 || pt.x > w + 10 || pt.y < -10 || pt.y > h + 10) continue;
      ctx.strokeStyle = '#f2b830';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#f7efe0';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lucky Helpers (emerald circles)
    for (const h of luckyHelpers) {
      if (h.claimed) continue;
      const pt = toScreen(h.pos.x, h.pos.z);
      if (pt.x < -8 || pt.x > w + 8 || pt.y < -8 || pt.y > h + 8) continue;
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Pet Dogs (strays & active companion in warm gold)
    for (const d of petDogs) {
      if (!d.alive) continue;
      const pt = toScreen(d.pos.x, d.pos.z);
      if (pt.x < -8 || pt.x > w + 8 || pt.y < -8 || pt.y > h + 8) continue;
      ctx.fillStyle = d.adopted ? '#fde047' : '#f59e0b';
      ctx.strokeStyle = '#1f241f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, d.adopted ? 3.5 : 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Zombies (skip defeated/KO'd)
    for (const z of zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      const pt = toScreen(z.pos.x, z.pos.z);
      if (pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) continue;
      ctx.fillStyle =
        z.type === 'pyro'
          ? '#f97316'
          : z.type === 'zombie_dog'
            ? '#fb7185'
            : z.state === 'chase'
              ? '#e05744'
              : '#7ea846';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, z.variant.id === 'bruiser' || z.type === 'behemoth' ? 3.1 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Parked EV marker when on foot
    if (!inVehicle) {
      const vPt = toScreen(vehiclePos.x, vehiclePos.z);
      ctx.fillStyle = '#e89c24';
      ctx.strokeStyle = '#f5efe2';
      ctx.lineWidth = 1.5;
      ctx.fillRect(vPt.x - 4, vPt.y - 5, 8, 10);
      ctx.strokeRect(vPt.x - 4, vPt.y - 5, 8, 10);
    }

    // Player / Vehicle directional triangle
    ctx.fillStyle = '#f5efe2';
    ctx.strokeStyle = '#242c24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5.5);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineTo(cx - 4.5, cy + 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = '#ebe2cf';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#1f241f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 1, 0, Math.PI * 2);
    ctx.stroke();
  }
}
