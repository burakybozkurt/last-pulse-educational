import * as THREE from 'three';
import { CHECKPOINT_GATES, ENCOUNTERS, FIRE_RING, TRADER_OUTPOSTS, WORLD, ZOMBIE_AI } from '../config.js';
import {
  getRoadCenterX,
  getTerrainHeight,
  getTrailHalfWidth,
  RIVER_CONFIG,
  getLevelEncounterConfigs,
  getSideTrails,
  getSideTrailPoint,
  isInWaterFeature,
} from '../world/terrain.js';
import { testCircleVsVehicleOBB } from './vehicle.js';
import {
  BaseZombie,
  BehemothZombie,
  CrawlerZombie,
  HowlerZombie,
  LYING_PIVOT_Y,
  PyroZombie,
  STAND_PIVOT_Y,
  ZOMBIE_VARIANTS,
  ZombieDog,
  LeaperZombie,
  ArmoredZombie,
  createEnemyInstance,
} from './enemyClasses.js';

export { BaseZombie, BehemothZombie, CrawlerZombie, HowlerZombie, PyroZombie, ZOMBIE_VARIANTS, ZombieDog };

function pushOutOfWorldColliders(pos, radius, colliders) {
  if (!colliders || colliders.length === 0) return false;
  let hitAny = false;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.radius <= 0) continue;
    const dz = pos.z - c.z;
    if (Math.abs(dz) > 8) continue;
    const dx = pos.x - c.x;
    if (Math.abs(dx) > 8) continue;
    const minD = radius + c.radius;
    const dSq = dx * dx + dz * dz;
    if (dSq < minD * minD) {
      hitAny = true;
      if (dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        pos.x += (dx / d) * (minD - d);
        pos.z += (dz / d) * (minD - d);
      } else {
        pos.x += minD;
      }
    }
  }
  return hitAny;
}

function segmentIntersectsCircle(ax, az, bx, bz, cx, cz, r) {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 0.0001) return false;
  const t = THREE.MathUtils.clamp(((cx - ax) * abx + (cz - az) * abz) / abLenSq, 0, 1);
  const px = ax + abx * t;
  const pz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz < r * r;
}

/**
 * Zombi Yapay Zekâ ve Sürü Yöneticisi
 *
 * BaseZombie kalıtım hiyerarşisini (CrawlerZombie, HowlerZombie, BehemothZombie) yönetir:
 * - Doğrudan görüş konisi + engel kesmesi & sessizlik/iz kaybettirme
 * - Howler alarm uluması ve yarıçap içi sürü çağrısı
 * - Şişe dikkat dağıtma & sersemletme (stun), Taunt, Ateş Çemberi güvenli sınırları
 */
export class ZombieManager {
  constructor(scene, worldColliders = [], options = {}) {
    this.scene = scene;
    this.env = options.env || null;
    this.zombies = [];
    this._activeIndices = [];
    this._aiCtx = {
      targetPos: null,
      dx: 0,
      dz: 0,
      dist: 0,
      canSee: false,
      hearsPlayer: false,
      taunted: false,
      alerted: false,
      targetSilent: false,
      targetFireZone: null,
      targetInVehicle: false,
      ignorePlayer: false,
      fireZones: null,
      zoneSpeedMult: 1,
      visionRange: 0,
      moveWithFireAvoidance: this._moveWithFireAvoidance,
      findContainingFireZone: this._findContainingFireZone,
      vehicle: null,
      callbacks: null,
      latchedCount: 0,
      testVehicleHit: testCircleVsVehicleOBB,
      onHowl: (howler, howlRadius) => {
        const count = this.broadcastHowlerAlert(howler, howlRadius, this._aiCtx.targetPos);
        const cb = this._currentCallbacks;
        if (cb && cb.onHowlerScream) {
          cb.onHowlerScream(howler, howlRadius, count);
        }
      },
      onPyroFlame: (pyro, tPos, inVeh) => {
        const cb = this._currentCallbacks;
        if (cb && cb.onPyroFlame) {
          cb.onPyroFlame(pyro, tPos, inVeh);
        }
      },
    };
    this._currentCallbacks = null;
    if (options.autoSpawn !== false) {
      this.spawnValleyZombies(worldColliders);
    }
  }

  _getTerrainHeight(x, z) {
    return this.env && this.env.getTerrainHeight ? this.env.getTerrainHeight(x, z) : getTerrainHeight(x, z);
  }

  _getRoadCenterX(z) {
    return this.env && this.env.getRoadCenterX ? this.env.getRoadCenterX(z) : getRoadCenterX(z);
  }

  clearAll() {
    for (let i = 0; i < this.zombies.length; i++) {
      this.zombies[i].dispose();
    }
    this.zombies = [];
    this._activeIndices.length = 0;
  }

  dispose() {
    this.clearAll();
    this._currentCallbacks = null;
  }

  spawnZombieAt(x, z, variantId = 'crawler', isHordePack = false, worldColliders = [], yaw = null) {
    const startYaw = yaw !== null ? yaw : Math.random() * Math.PI * 2;
    this._addZombie(x, z, variantId, isHordePack, Math.random() * Math.PI * 2, worldColliders, startYaw);
    return this.zombies[this.zombies.length - 1];
  }

  /**
   * Ölen evcil köpeği anında saldırgan bir Zombi Köpeğe dönüştürür!
   */
  spawnTurnedPetDogAt(x, z, worldColliders = [], targetPos = null, petName = 'Köpek') {
    const startYaw = targetPos
      ? Math.atan2(-(targetPos.x - x), -(targetPos.z - z))
      : Math.random() * Math.PI * 2;
    const zObj = this._addZombie(x, z, 'zombie_dog', false, Math.random() * Math.PI * 2, worldColliders, startYaw);
    zObj.hp = 2;
    zObj.maxHp = 2;
    zObj.state = 'chase';
    zObj.alertTimer = 28.0;
    zObj.isTurnedPetDog = true;
    zObj.turnedPetName = petName;
    if (targetPos) {
      zObj.lastKnownX = targetPos.x;
      zObj.lastKnownZ = targetPos.z;
    }
    return zObj;
  }

  /**
   * Reddedilen veya arabada ihanet eden enfekte NPC'yi anında saldırgan düşmana dönüştürür!
   */
  spawnHostileInfectedAt(x, z, worldColliders = [], targetPos = null, npcName = 'Enfekte Kurtulan') {
    const startYaw = targetPos
      ? Math.atan2(-(targetPos.x - x), -(targetPos.z - z))
      : Math.random() * Math.PI * 2;
    const zObj = this._addZombie(x, z, 'runner', false, Math.random() * Math.PI * 2, worldColliders, startYaw);
    zObj.hp = 2;
    zObj.maxHp = 2;
    zObj.state = 'chase';
    zObj.alertTimer = 24.0;
    zObj.isInfectedNpc = true;
    zObj.infectedNpcName = npcName;
    if (targetPos) {
      zObj.lastKnownX = targetPos.x;
      zObj.lastKnownZ = targetPos.z;
    }
    return zObj;
  }

  /**
   * 10 saniyelik Çivili Sopa yakın dövüş savurma darbesi — ön konideki zombileri sertçe savurur & devirir!
   */
  applyMeleeBatSwing(origin, yaw, radius = 3.9, arcCos = 0.05, onHit = null) {
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    let hits = 0;

    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      const dx = z.pos.x - origin.x;
      const dz = z.pos.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius + z.radius) continue;

      const nx = dist > 0.01 ? dx / dist : fwdX;
      const nz = dist > 0.01 ? dz / dist : fwdZ;
      const dot = nx * fwdX + nz * fwdZ;
      if (dist > 1.35 && dot < arcCos) continue;

      z.hp = Math.max(0, z.hp - 2);
      z.hitFlashTimer = 0.36;
      const killed = z.hp <= 0;
      const launchSpd = killed ? 12.8 : 10.5 * z.getKnockbackResistance();
      this._launchVehicleKnockout(z, nx, nz, launchSpd, killed);
      hits++;
      if (onHit) onHit(z, killed);
    }
    return hits;
  }

  /**
   * Dost Evcil Köpek ısırığı — zombiyi sersemletir, geri iter ve canını azaltır.
   */
  damageZombieFromPet(z, damage = 1, dirX = 0, dirZ = 1) {
    if (!z || z.state === 'dead' || z.state === 'ko') return { hit: false, killed: false };
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    z.hp = Math.max(0, z.hp - damage);
    z.hitFlashTimer = 0.3;
    const killed = z.hp <= 0;
    if (killed) {
      this._launchVehicleKnockout(z, nx, nz, 8.8, true);
    } else {
      z.onStunInterrupted();
      z.state = 'stagger';
      z.timer = 0.55;
      z.airY = 0;
      const kb = 6.2 * z.getKnockbackResistance();
      z.vel.set(nx * kb, 1.2, nz * kb);
      z.yaw = Math.atan2(nx, nz);
    }
    return { hit: true, killed };
  }

  /**
   * Verilen noktaya en yakın aktif zombiyi bulur (Evcil köpek AI & yakınlık altyazıları için).
   */
  getNearestActiveZombie(pos, maxDist = 15) {
    let best = null;
    let bestD = maxDist;
    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      const d = Math.hypot(z.pos.x - pos.x, z.pos.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }
    return best ? { zombie: best, dist: bestD } : null;
  }

  knockoutAll(origin) {
    let count = 0;
    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      const dx = z.pos.x - origin.x;
      const dz = z.pos.z - origin.z;
      const len = Math.hypot(dx, dz) || 1;
      z.hp = 0;
      this._launchVehicleKnockout(z, dx / len, dz / len, 13.5, true);
      count++;
    }
    return count;
  }

  spawnValleyZombies(worldColliders = [], options = {}) {
    this.clearAll();

    const cfg = options || {};
    const level = Math.max(1, Math.floor(cfg.level || cfg.order || 1));
    let seed = (cfg.seed !== undefined ? (cfg.seed ^ 0x9e3779b9) : 918273) >>> 0 || 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const levelEncs = getLevelEncounterConfigs();
    const encList = levelEncs && levelEncs.length > 0 ? levelEncs.map((ec) => ec.cfg) : ENCOUNTERS;
    const goalZ = cfg.goalZ ?? WORLD.GOAL_Z;
    const densityMult = cfg.zombieDensityMult ?? 1.0;

    const nearEncounter = (x, z) => {
      for (const enc of encList) {
        const ex = this._getRoadCenterX(enc.z) + enc.sideOffset;
        if ((x - ex) ** 2 + (z - enc.z) ** 2 < 9.5 * 9.5) return true;
      }
      for (const op of TRADER_OUTPOSTS) {
        const ox = this._getRoadCenterX(op.z) + op.sideOffset;
        if ((x - ox) ** 2 + (z - op.z) ** 2 < 12.0 * 12.0) return true;
      }
      for (const cp of CHECKPOINT_GATES) {
        if (Math.abs(z - cp.z) < 10.0) return true;
      }
      return false;
    };

    const extraChance = Math.min(0.45, (level - 1) * 0.12);
    const stepZ = Math.max(11, Math.round(18 / densityMult));
    // İlk ~65 m güvenli: oyuncu (ve öğretici) sakin bir başlangıç yapsın
    for (let z = -76; z > goalZ + 44; z -= stepZ) {
      const progress = Math.min(1, Math.abs(z) / Math.abs(goalZ));
      let count = progress < 0.33 ? 1 : progress < 0.7 ? (rand() < 0.65 ? 2 : 1) : 2 + (rand() < 0.5 ? 1 : 0);
      if (rand() < extraChance) count += 1;

      for (let i = 0; i < count; i++) {
        const zz = z + (rand() - 0.5) * 14;
        const roadX = this._getRoadCenterX(zz);
        const halfW = getTrailHalfWidth(zz);
        const onRoadChance = 0.28 + progress * 0.22;
        let x;
        if (rand() < onRoadChance) {
          x = roadX + (rand() - 0.5) * (halfW * 1.5);
        } else {
          const side = rand() < 0.5 ? -1 : 1;
          x = roadX + side * (halfW + 3.2 + rand() * 17);
        }

        if (nearEncounter(x, zz)) continue;
        if (isInWaterFeature(x, zz, 2.8)) continue;

        // Seviyeye ve ilerlemeye göre kademeli düşman havuzu:
        // Erken bölge (z > -410): Standart zombiler (+ ileri seviyelerde erken runner/howler)
        // Orta bölge (-410 >= z > -810): Enfekte Köpekler (+ Howler, Bruiser, Runner)
        // İleri bölge (z <= -810): Alev Püskürten Zombiler (+ Enfekte Köpekler, Behemoth, Howler, Bruiser)
        const eliteBoost = Math.max(0, densityMult - 1.0) * 0.14 + extraChance * 0.18;
        let typeId = ['crawler', 'casual', 'worker', 'office'][Math.floor(rand() * 4)];
        if (zz > -410) {
          if (zz < -240 && rand() < 0.16 + eliteBoost) typeId = 'runner';
          else if (level >= 2 && zz < -180 && rand() < 0.12 + eliteBoost * 0.5) typeId = 'howler';
        } else if (zz > -810) {
          const r = rand();
          if (r < 0.28) typeId = 'zombie_dog';
          else if (r < 0.44 + eliteBoost * 0.3) typeId = 'howler';
          else if (r < 0.58 + eliteBoost * 0.4) typeId = 'bruiser';
          else if (r < 0.72 + eliteBoost * 0.4) typeId = 'runner';
        } else {
          const r = rand();
          if (r < 0.26) typeId = 'pyro';
          else if (r < 0.46) typeId = 'zombie_dog';
          else if (r < 0.60 + eliteBoost * 0.3) typeId = 'behemoth';
          else if (r < 0.74 + eliteBoost * 0.3) typeId = 'howler';
          else if (r < 0.84 + eliteBoost * 0.3) typeId = 'bruiser';
        }

        // Yeni tehditler: Sıçrayan (öğretici bölgeden sonra) ve Zırhlı (kalkanlı) zombiler
        const special = rand();
        if (zz < -320 && special < (zz > -410 ? 0.1 : 0.14) + eliteBoost * 0.2) typeId = 'leaper';
        else if (zz < -360 && special > (zz > -810 ? 0.9 : 0.88) - eliteBoost * 0.2) typeId = 'riot';

        this._addZombie(x, zz, typeId, false, rand() * Math.PI * 2, worldColliders);
      }
    }

    // Side trail patrols & ambushes
    const sideTrails = getSideTrails();
    for (const st of sideTrails) {
      const ambushCount = 2 + Math.min(2, level - 1);
      for (let k = 0; k < ambushCount; k++) {
        const sz = st.zStart - (st.zStart - st.zEnd) * (0.25 + k * 0.24);
        const pt = getSideTrailPoint(st, sz);
        const sx = pt.worldX + (rand() - 0.5) * st.halfW;
        if (isInWaterFeature(sx, sz, 2.5)) continue;
        const typeId = k === 0 ? 'runner' : k === 1 ? 'howler' : level >= 2 ? 'behemoth' : 'crawler';
        this._addZombie(sx, sz, typeId, false, rand() * Math.PI * 2, worldColliders);
      }
    }

    encList.forEach((enc, idx) => {
      const ex = this._getRoadCenterX(enc.z) + enc.sideOffset;
      const dirToRoad = enc.sideOffset > 0 ? -1 : 1;
      const guards = enc.shelterType === 'tree' || enc.shelterType === 'watchtower' ? 3 : 2;
      const guardPool =
        enc.z <= -810
          ? ['pyro', 'zombie_dog', 'worker']
          : enc.z <= -410
            ? ['zombie_dog', 'crawler', 'casual']
            : ['crawler', 'casual', 'worker'];
      for (let g = 0; g < guards; g++) {
        const angle = (g / guards) * Math.PI * 1.4 - 0.7;
        const gx = ex + dirToRoad * (3.6 + Math.cos(angle) * 2.1);
        const gz = enc.z + Math.sin(angle) * 3.3;
        if (isInWaterFeature(gx, gz, 2.0)) continue;
        const typeId = guardPool[(idx + g) % guardPool.length];
        this._addZombie(gx, gz, typeId, false, rand() * Math.PI * 2, worldColliders);
      }
    });
    for (let i = 0; i < 10; i++) {
      const zz = 62 + (i % 4) * 5.2; // sürü öncüsü başlangıcın ~70 m arkasında
      const x = this._getRoadCenterX(zz) + (i - 4.5) * 2.8;
      const typeId = i % 5 === 0 ? 'runner' : i % 3 === 0 ? 'crawler' : 'casual';
      this._addZombie(x, zz, typeId, true, rand() * Math.PI * 2, worldColliders);
    }
  }

  _addZombie(x, z, typeOrVariant, isHordePack, phase, worldColliders, startYaw = Math.PI) {
    const typeId = typeof typeOrVariant === 'string' ? typeOrVariant : typeOrVariant.id;
    const zObj = createEnemyInstance(typeId, {
      x,
      z,
      isHordePack,
      phase,
      yaw: startYaw,
    });

    pushOutOfWorldColliders(zObj.pos, zObj.radius + 0.15, worldColliders);
    zObj.homeX = zObj.pos.x;
    zObj.homeZ = zObj.pos.z;
    zObj.pos.y = this._getTerrainHeight(zObj.pos.x, zObj.pos.z);

    zObj.mesh.position.copy(zObj.pos);
    zObj.mesh.rotation.y = startYaw;
    this.scene.add(zObj.mesh);
    this.zombies.push(zObj);
    return zObj;
  }

  /**
   * Howler uluduğunda belirli yarıçap içindeki tüm diğer zombilere oyuncunun konumunu bildirir.
   */
  broadcastHowlerAlert(howler, radius, targetPos) {
    let alertedCount = 0;
    for (const z of this.zombies) {
      if (z === howler || z.state === 'dead' || z.state === 'ko' || z.state === 'stunned') continue;
      const dist = Math.hypot(z.pos.x - howler.pos.x, z.pos.z - howler.pos.z);
      if (dist <= radius) {
        z.alertTimer = ZOMBIE_AI.ALERT_AGGRO_DURATION;
        z.investigateTimer = 0;
        z.investigateHoldTimer = 0;
        z.waitFireTimer = 0;
        z.fireIgnoreTimer = 0;
        if (z.state !== 'stagger' && z.state !== 'howl') {
          z.state = 'chase';
          if (targetPos) {
            z.yaw = Math.atan2(-(targetPos.x - z.pos.x), -(targetPos.z - z.pos.z));
          }
        }
        alertedCount++;
      }
    }
    return alertedCount;
  }

  /**
   * Taunt (Dikkat Çekme) ile menzildeki tüm düşmanları oyuncuya çeker.
   */
  applyTaunt(origin, radius, aggroDuration = ZOMBIE_AI.TAUNT_AGGRO_DURATION) {
    let count = 0;
    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko' || z.state === 'stunned') continue;
      const dist = Math.hypot(z.pos.x - origin.x, z.pos.z - origin.z);
      if (dist <= radius) {
        z.tauntTimer = aggroDuration;
        z.investigateTimer = 0;
        z.investigateHoldTimer = 0;
        z.waitFireTimer = 0;
        z.fireIgnoreTimer = 0;
        if (z.state !== 'stagger' && z.state !== 'howl') {
          z.state = 'chase';
          z.yaw = Math.atan2(-(origin.x - z.pos.x), -(origin.z - z.pos.z));
        }
        count++;
      }
    }
    return count;
  }

  /**
   * Boş alana düşen şişe ses/uyarı alanına çevredeki düşmanları yönlendirir.
   */
  notifySoundDistraction(soundPos, soundRadius, duration) {
    let count = 0;
    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko' || z.state === 'stunned' || z.state === 'stagger') continue;
      const dist = Math.hypot(z.pos.x - soundPos.x, z.pos.z - soundPos.z);
      if (dist <= soundRadius) {
        z.tauntTimer = 0;
        z.alertTimer = 0;
        z.waitFireTimer = 0;
        z.onStunInterrupted();
        z.state = 'investigate';
        z.investigatePos.copy(soundPos);
        z.investigateTimer = duration;
        z.investigateHoldTimer = 1.15;
        z.yaw = Math.atan2(-(soundPos.x - z.pos.x), -(soundPos.z - z.pos.z));
        count++;
      }
    }
    return count;
  }

  /**
   * Doğrudan şişe isabetinde darbe tepkisi ve stun uygular.
   */
  applyBottleHit(z, stunDuration, dirX = 0, dirZ = 1, damage = 1) {
    if (!z || typeof z.onBottleHit !== 'function') return false;
    z.onStunInterrupted();
    return z.onBottleHit(stunDuration, dirX, dirZ, damage);
  }

  /**
   * Yeni bir ateş çemberi açıldığında içindeki zombileri hemen güvenli sınırın dışına iter.
   */
  repulseFromFireZone(zone) {
    if (!zone) return 0;
    let pushed = 0;
    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      const dx = z.pos.x - zone.x;
      const dz = z.pos.z - zone.z;
      const dist = Math.hypot(dx, dz);
      const minR = zone.radius + z.radius + FIRE_RING.BORDER_MARGIN;
      if (dist < minR) {
        const nx = dist > 0.001 ? dx / dist : Math.cos(z.phase);
        const nz = dist > 0.001 ? dz / dist : Math.sin(z.phase);
        z.pos.x = zone.x + nx * (minR + 0.35);
        z.pos.z = zone.z + nz * (minR + 0.35);
        if (z.state !== 'stunned') {
          z.onStunInterrupted();
          z.state = 'stagger';
          z.timer = 0.65;
          const kb = 7.5 * z.getKnockbackResistance();
          z.vel.set(nx * kb, 1.5, nz * kb);
        }
        pushed++;
      }
    }
    return pushed;
  }

  applyRepulseWave(origin, radius, strength, onBonkCallback) {
    let hitCount = 0;
    for (const z of this.zombies) {
      if (z.state === 'dead' || z.state === 'ko') continue;
      if (z.state === 'stagger' && z.timer > 0.45) continue;

      const dx = z.pos.x - origin.x;
      const dz = z.pos.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius) {
        const nx = dist > 0.01 ? dx / dist : Math.cos(z.phase);
        const nz = dist > 0.01 ? dz / dist : Math.sin(z.phase);
        const push = strength * (1.12 - (dist / radius) * 0.5) * z.getKnockbackResistance();

        z.onStunInterrupted();
        z.state = 'stagger';
        z.timer = 0.85;
        z.airY = 0;
        z.vel.set(nx * push, 2.2, nz * push);
        z.yaw = Math.atan2(nx, nz);
        hitCount++;
        if (onBonkCallback) onBonkCallback(z.pos);
      }
    }
    return hitCount;
  }

  _launchVehicleKnockout(z, dirX, dirZ, speedBoost, killed) {
    z.hitGrace = 0.35;
    z.onStunInterrupted();
    if (killed) {
      z.state = 'ko';
      z.landed = false;
      z.koRestTimer = 0.65;
      z.timer = 0.28;
      z.airY = 0.22;
      z.koFallDir = 1;
      // Ragdoll uçuşu: hızla orantılı yükseklik + takla/yuvarlanma
      z.vel.set(dirX * speedBoost, 6.0 + Math.min(4.8, speedBoost * 0.21), dirZ * speedBoost);
      z.yaw = Math.atan2(dirX, dirZ);
      const spinMag = 7 + Math.random() * 6 + Math.min(6, speedBoost * 0.15);
      z.koSpin = Math.random() < 0.7 ? -spinMag : spinMag;
      z.koRoll = (Math.random() - 0.5) * 9;
    } else {
      const resist = z.getKnockbackResistance();
      z.state = 'stagger';
      z.timer = 0.9;
      z.airY = 0.08;
      z.vel.set(dirX * (speedBoost * 0.82 * resist), 2.8, dirZ * (speedBoost * 0.82 * resist));
      z.yaw = Math.atan2(dirX, dirZ);
    }
  }

  _canSeeTarget(z, targetPos, worldColliders, vehicle, targetInVehicle, visionRange, visionFovRad) {
    const dx = targetPos.x - z.pos.x;
    const dz = targetPos.z - z.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > visionRange) return false;
    if (dist < 0.2) return true;

    const fwdX = -Math.sin(z.yaw);
    const fwdZ = -Math.cos(z.yaw);
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    if (dot < Math.cos(visionFovRad * 0.5)) return false;

    if (worldColliders) {
      const minX = Math.min(z.pos.x, targetPos.x);
      const maxX = Math.max(z.pos.x, targetPos.x);
      const minZ = Math.min(z.pos.z, targetPos.z);
      const maxZ = Math.max(z.pos.z, targetPos.z);
      for (let i = 0; i < worldColliders.length; i++) {
        const c = worldColliders[i];
        if (c.blocksSight === false || c.radius < 0.85) continue;
        const r = c.radius;
        if (c.x + r < minX || c.x - r > maxX || c.z + r < minZ || c.z - r > maxZ) continue;
        const tdx = targetPos.x - c.x;
        const tdz = targetPos.z - c.z;
        const innerR = r * 0.75;
        if (tdx * tdx + tdz * tdz < innerR * innerR) continue;
        if (segmentIntersectsCircle(z.pos.x, z.pos.z, targetPos.x, targetPos.z, c.x, c.z, r * 0.86)) {
          return false;
        }
      }
    }

    if (!targetInVehicle && vehicle) {
      if (segmentIntersectsCircle(z.pos.x, z.pos.z, targetPos.x, targetPos.z, vehicle.position.x, vehicle.position.z, 1.55)) {
        return false;
      }
    }

    return true;
  }

  _findContainingFireZone = (x, z, fireZones, extraRadius = 0) => {
    if (!fireZones || fireZones.length === 0) return null;
    for (let i = 0; i < fireZones.length; i++) {
      const fz = fireZones[i];
      const r = fz.radius + extraRadius;
      if ((x - fz.x) ** 2 + (z - fz.z) ** 2 < r * r) {
        return fz;
      }
    }
    return null;
  };

  _moveWithFireAvoidance = (z, goalX, goalZ, speed, dt, fireZones) => {
    const dx = goalX - z.pos.x;
    const dz = goalZ - z.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return;

    let moveX = dx / dist;
    let moveZ = dz / dist;

    if (fireZones && fireZones.length > 0) {
      for (let i = 0; i < fireZones.length; i++) {
        const fz = fireZones[i];
        const safeR = fz.radius + z.radius + FIRE_RING.BORDER_MARGIN;
        const rx = z.pos.x - fz.x;
        const rz = z.pos.z - fz.z;
        const dCenter = Math.hypot(rx, rz);

        if (dCenter < safeR + 1.35 && dCenter > 0.001) {
          const nx = rx / dCenter;
          const nz = rz / dCenter;
          const inward = moveX * nx + moveZ * nz;
          if (inward < 0) {
            const tx1 = -nz;
            const tz1 = nx;
            const dot1 = tx1 * moveX + tz1 * moveZ;
            const sign = dot1 >= 0 ? 1 : -1;
            const pushOut = dCenter < safeR + 0.3 ? 0.35 : 0.05;
            moveX = tx1 * sign + nx * pushOut;
            moveZ = tz1 * sign + nz * pushOut;
            const mLen = Math.hypot(moveX, moveZ) || 1;
            moveX /= mLen;
            moveZ /= mLen;
          }
        }
      }
    }

    z.pos.x += moveX * speed * dt;
    z.pos.z += moveZ * speed * dt;
    z.rotateToward(Math.atan2(-moveX, -moveZ), dt);
  };

  _enforceFireZones(z, fireZones) {
    if (!fireZones || fireZones.length === 0) return;
    for (let i = 0; i < fireZones.length; i++) {
      const fz = fireZones[i];
      const safeR = fz.radius + z.radius + FIRE_RING.BORDER_MARGIN;
      const dx = z.pos.x - fz.x;
      const dz = z.pos.z - fz.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < safeR * safeR) {
        const d = Math.sqrt(dSq);
        const nx = d > 0.0001 ? dx / d : Math.cos(z.phase);
        const nz = d > 0.0001 ? dz / d : Math.sin(z.phase);
        z.pos.x = fz.x + nx * safeR;
        z.pos.z = fz.z + nz * safeR;
        if (z.state === 'stagger' || z.state === 'ko' || z.state === 'stunned') {
          const vn = z.vel.x * nx + z.vel.z * nz;
          if (vn < 0) {
            z.vel.x -= 1.35 * vn * nx;
            z.vel.z -= 1.35 * vn * nz;
          }
        }
      }
    }
  }

  _resolveVehicleOBB(z, vehicle, targetInVehicle, callbacks) {
    if (!vehicle) return false;
    const halfW = vehicle.halfW || 1.18;
    const halfL = vehicle.halfL || 2.68;
    const pad = vehicle.upgrades && vehicle.upgrades.snowPlow ? 0.22 : 0.06;
    const hit = testCircleVsVehicleOBB(
      z.pos.x,
      z.pos.z,
      z.radius,
      vehicle.position,
      vehicle.yaw,
      pad,
      halfW,
      halfL
    );
    if (!hit) return false;

    const absCarSpeed = Math.abs(vehicle.speed);
    const fwdX = -Math.sin(vehicle.yaw);
    const fwdZ = -Math.cos(vehicle.yaw);
    const rightX = Math.cos(vehicle.yaw);
    const rightZ = -Math.sin(vehicle.yaw);

    let pushNX = hit.nx;
    let pushNZ = hit.nz;
    let extraPush = 0.04;

    const movingFwdHitFront = vehicle.speed > 5.2 && hit.localZ < 1.35;
    const movingRevHitRear = vehicle.speed < -5.2 && hit.localZ > -1.35;
    const relImpact = vehicle.velocity.x * hit.nx + vehicle.velocity.z * hit.nz;
    const isRamImpact =
      z.hitGrace <= 0 &&
      z.state !== 'ko' &&
      (absCarSpeed > 5.2 || vehicle.nitroActive) &&
      (relImpact > 3.0 || movingFwdHitFront || movingRevHitRear || vehicle.nitroActive);

    if (isRamImpact) {
      const sideSign = Math.abs(hit.localX) > 0.14 ? Math.sign(hit.localX) : (Math.sin(z.phase) >= 0 ? 1 : -1);
      const travelSign = Math.sign(vehicle.speed) || 1;
      // Zırhlı: kalkan araca dönükse (önden) darbeyi karşılar — nitro, kar bıçağı veya ~94 km/s üstü delip geçer
      if (z.isArmored && z.state !== 'stagger' && z.state !== 'stunned' && !vehicle.nitroActive && !(vehicle.upgrades && vehicle.upgrades.snowPlow) && absCarSpeed < 26) {
        const zfX = -Math.sin(z.yaw);
        const zfZ = -Math.cos(z.yaw);
        const facingCar = zfX * fwdX * travelSign + zfZ * fwdZ * travelSign;
        if (facingCar < -0.4) {
          z.hitGrace = 0.65;
          z.pos.x += pushNX * (hit.penetration + 0.35);
          z.pos.z += pushNZ * (hit.penetration + 0.35);
          z.onStunInterrupted();
          z.state = 'stagger';
          z.timer = 0.45;
          z.airY = 0.04;
          z.vel.set(fwdX * travelSign * 4.2, 1.6, fwdZ * travelSign * 4.2);
          if (callbacks && callbacks.onArmorBlock) callbacks.onArmorBlock(z, absCarSpeed);
          return true;
        }
      }
      let defX = hit.nx * 0.65 + rightX * sideSign * 0.72 + fwdX * travelSign * 0.45;
      let defZ = hit.nz * 0.65 + rightZ * sideSign * 0.72 + fwdZ * travelSign * 0.45;
      const dLen = Math.hypot(defX, defZ) || 1;
      defX /= dLen;
      defZ /= dLen;

      z.pos.x += pushNX * (hit.penetration + 0.22) + rightX * sideSign * 0.18;
      z.pos.z += pushNZ * (hit.penetration + 0.22) + rightZ * sideSign * 0.18;

      const hasPlow = !!(vehicle.upgrades && vehicle.upgrades.snowPlow);
      const dmg = absCarSpeed >= 13.5 || vehicle.nitroActive || hasPlow ? 2 : 1;
      z.hp = Math.max(0, z.hp - dmg);
      const killed = z.hp <= 0;
      const launchSpd = (10.5 + absCarSpeed * 0.5) * (hasPlow ? 1.28 : 1.0) * (vehicle.nitroActive ? 1.25 : 1.0);
      this._launchVehicleKnockout(z, defX, defZ, launchSpd, killed);

      if (callbacks && callbacks.onVehicleBonk) {
        callbacks.onVehicleBonk(z, killed);
      }
      return true;
    }

    z.pos.x += pushNX * (hit.penetration + extraPush);
    z.pos.z += pushNZ * (hit.penetration + extraPush);

    if (z.state === 'stagger' || z.state === 'ko') {
      const vn = z.vel.x * pushNX + z.vel.z * pushNZ;
      if (vn < 0) {
        z.vel.x -= 1.35 * vn * pushNX;
        z.vel.z -= 1.35 * vn * pushNZ;
      }
      return true;
    }

    if (targetInVehicle && z.state !== 'stunned' && z.attackCooldown <= 0) {
      z.attackCooldown = z.getAttackCooldown(1.35);
      if (callbacks && callbacks.onZombieHit) {
        callbacks.onZombieHit(z, true);
      }
    }
    return true;
  }

  /**
   * Kaputa/tavana yapışmış Sıçrayan: aracı izler, pençeler (hasar), direksiyon sert sağa-sola kırılınca,
   * sert frenle veya nitroyla silkelenip fırlar. Araç bozulur/oyuncu inerse kendiliğinden düşer.
   */
  _updateLatched(z, dt, vehicle, targetInVehicle, callbacks) {
    if (!vehicle || !targetInVehicle || vehicle.broken || vehicle.hull <= 0) {
      this._throwOffLatched(z, vehicle, callbacks, false);
      return;
    }
    const yaw = vehicle.yaw;
    if (!z.latchInit) {
      z.latchInit = true;
      z.shake = 0;
      z.clawT = 0.75;
      z.prevVehYaw = yaw;
      z.prevVehSpeed = vehicle.speed;
      z.prevYawRate = 0;
      z.latchProgress = 0;
    }
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const hood = vehicle.getHoodWorldPosition();
    if (z.latchSlot === 1) {
      hood.x -= fwdX * 1.7;
      hood.z -= fwdZ * 1.7;
      hood.y += 0.5;
    }
    z.pos.set(hood.x, hood.y, hood.z);
    z.airY = Math.max(0, hood.y - this._getTerrainHeight(hood.x, hood.z));
    z.yaw = yaw + Math.PI;

    // Silkeleme ölçeri: ani yön değişimi (özellikle sağ-sol ters kırma), sert fren, nitro
    let dyaw = yaw - z.prevVehYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const yawRate = dyaw / Math.max(1e-3, dt);
    const reversal = Math.abs(yawRate) > 0.55 && Math.sign(yawRate) !== Math.sign(z.prevYawRate) ? 0.38 : 0;
    z.shake += Math.abs(yawRate) * dt * 0.85 + reversal;
    const accel = (vehicle.speed - z.prevVehSpeed) / Math.max(1e-3, dt);
    if (accel < -14) z.shake += dt * 2.2;
    if (vehicle.nitroActive) z.shake += dt * 0.9;
    z.shake = Math.max(0, z.shake - dt * 0.2);
    z.prevVehYaw = yaw;
    if (Math.abs(yawRate) > 0.3) z.prevYawRate = yawRate;
    z.prevVehSpeed = vehicle.speed;
    z.latchProgress = Math.min(1, z.shake / 2.4);
    if (z.shake >= 2.4) {
      this._throwOffLatched(z, vehicle, callbacks, true);
      return;
    }

    z.clawT -= dt;
    if (z.clawT <= 0) {
      z.clawT = 1.05;
      if (callbacks && callbacks.onLeaperClaw) callbacks.onLeaperClaw(z);
    }

    // Tutunma pozu: çömelmiş, pençeler cama vuruyor
    const t = performance.now() * 0.001 + z.phase;
    z.parts.stunStars.visible = false;
    z.parts.pivot.position.y = STAND_PIVOT_Y - 0.38;
    z.parts.pivot.rotation.set(0.7 + Math.sin(t * 9) * 0.08, 0, Math.sin(t * 5) * 0.16);
    z.parts.armL.rotation.set(Math.PI * 0.85 + Math.sin(t * 13) * 0.5, 0, -0.25);
    z.parts.armR.rotation.set(Math.PI * 0.85 + Math.sin(t * 13 + 1.7) * 0.5, 0, 0.25);
    z.parts.legL.rotation.x = -1.15;
    z.parts.legR.rotation.x = -1.0;
    z.parts.head.rotation.x = -0.35;
    z.mesh.position.copy(z.pos);
    z.mesh.rotation.set(0, z.yaw, 0);
  }

  _throwOffLatched(z, vehicle, callbacks, byPlayer) {
    z.latchInit = false;
    const yaw = vehicle ? vehicle.yaw : z.yaw;
    const side = Math.random() < 0.5 ? -1 : 1;
    let dx = Math.cos(yaw) * side * 0.85 - Math.sin(yaw) * 0.3;
    let dz = -Math.sin(yaw) * side * 0.85 - Math.cos(yaw) * 0.3;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const air = Math.max(0.6, z.airY);
    // Aracın gövdesinden dışarı al ki tekrar çarpışmaya girmesin
    z.pos.x += dx * 1.6;
    z.pos.z += dz * 1.6;
    if (byPlayer) {
      z.hp = 0;
      this._launchVehicleKnockout(z, dx, dz, 11.5 + Math.abs(vehicle ? vehicle.speed : 0) * 0.3, true);
      if (callbacks && callbacks.onLeaperThrown) callbacks.onLeaperThrown(z);
    } else {
      this._launchVehicleKnockout(z, dx, dz, 6.5, false);
    }
    z.airY = air;
    z.hitGrace = 0.7;
    z.leapCd = 4;
  }

  update(dt, targetPos, targetInVehicle, vehicle, worldColliders, hordeFrontZ, zoneSpeedMult, callbacks, options = null) {
    this._aiCtx.vehicle = vehicle;
    this._aiCtx.callbacks = callbacks;
    let latched = 0;
    for (let i = 0; i < this.zombies.length; i++) if (this.zombies[i].state === 'latched') latched++;
    this._aiCtx.latchedCount = latched;
    this.latchedCount = latched;
    const baseNoise = targetInVehicle
      ? 22 + Math.min(22, Math.abs(vehicle ? vehicle.speed : 0) * 0.9)
      : 12.0;
    const noiseRadius = options && options.noiseRadius != null ? options.noiseRadius : baseNoise;
    const targetSilent = !!(options && options.targetSilent && !targetInVehicle);
    const targetInvulnerable = !!(options && options.targetInvulnerable);
    const fireZones = options && options.fireZones ? options.fireZones : [];
    const defaultVisionRange = options && options.visionRange != null ? options.visionRange : ZOMBIE_AI.VISION_RANGE;
    const visionFovDeg = options && options.visionFovDeg != null ? options.visionFovDeg : ZOMBIE_AI.VISION_FOV_DEG;
    const visionFovRad = THREE.MathUtils.degToRad(visionFovDeg);
    const ignorePlayer = !!(options && options.ignorePlayer);
    const attackCdOverride = options && options.attackCooldown != null ? options.attackCooldown : null;
    const freezeAI = !!(options && options.freezeAI);

    const targetFireZone = !targetInVehicle ? this._findContainingFireZone(targetPos.x, targetPos.z, fireZones, 0.2) : null;
    const activeIndices = this._activeIndices;
    activeIndices.length = 0;
    this._currentCallbacks = callbacks;
    let hasDisposedDead = false;

    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];

      if (z.state === 'dead') {
        if (z.isHordePack && !this.env) {
          z.respawnCooldown -= dt;
          const farBehindZ = Math.max(hordeFrontZ + 18, targetPos.z + 52);
          if (z.respawnCooldown <= 0 && farBehindZ > targetPos.z + 46) {
            const rx = this._getRoadCenterX(farBehindZ) + ((i % 7) - 3) * 3.1;
            z.pos.set(rx, 0, farBehindZ);
            pushOutOfWorldColliders(z.pos, z.radius + 0.2, worldColliders);
            z.pos.y = this._getTerrainHeight(z.pos.x, z.pos.z);
            z.hp = z.getMaxHp();
            z.maxHp = z.hp;
            z.state = 'chase';
            z.airY = 0;
            z.landed = false;
            z.vel.set(0, 0, 0);
            z.parts.stunStars.visible = false;
            z.parts.pivot.position.y = z.parts.isQuadruped ? 0.46 : STAND_PIVOT_Y;
            z.parts.pivot.rotation.set(0, 0, 0);
            z.syncScale();
            z.mesh.position.copy(z.pos);
            z.mesh.visible = true;
          }
        }
        continue;
      }

      if (z.isHordePack && !this.env && z.state !== 'ko' && z.state !== 'stagger' && z.state !== 'stunned') {
        const desiredZ = hordeFrontZ + (i % 4) * 4.5;
        if (z.pos.z > targetPos.z + 44 && desiredZ > targetPos.z + 38 && z.pos.z - desiredZ > 18) {
          z.pos.z = desiredZ;
          z.pos.x = this._getRoadCenterX(desiredZ) + ((i % 7) - 3) * 3.2;
          pushOutOfWorldColliders(z.pos, z.radius + 0.15, worldColliders);
          z.pos.y = this._getTerrainHeight(z.pos.x, z.pos.z);
        }
      }

      const dzToTarget = targetPos.z - z.pos.z;
      const absDz = Math.abs(dzToTarget);
      if (!z.isHordePack && absDz > 95 && z.state !== 'ko' && z.state !== 'stagger' && z.state !== 'stunned') {
        if (absDz > 115) z.mesh.visible = false;
        continue;
      }

      z.tickCooldowns(dt);

      // --- KAPUTA YAPIŞMIŞ SIÇRAYAN ---
      if (z.state === 'latched') {
        this._updateLatched(z, dt, vehicle, targetInVehicle, callbacks);
        continue;
      }

      // --- KO ---
      if (z.state === 'ko') {
        z.parts.stunStars.visible = false;
        if (!z.landed) {
          z.pos.x += z.vel.x * dt;
          z.pos.z += z.vel.z * dt;
          z.vel.y -= 20.0 * dt;
          z.airY += z.vel.y * dt;

          if (pushOutOfWorldColliders(z.pos, z.radius, worldColliders)) {
            z.vel.x *= -0.35;
            z.vel.z *= -0.35;
          }
          this._resolveVehicleOBB(z, vehicle, targetInVehicle, null);

          const floorY = this._getTerrainHeight(z.pos.x, z.pos.z);
          if (z.airY <= 0) {
            z.airY = 0;
            if (Math.abs(z.vel.y) > 3.2) {
              if (callbacks && callbacks.onZombieBounce) callbacks.onZombieBounce(z, Math.abs(z.vel.y));
              z.vel.y = Math.abs(z.vel.y) * 0.3;
              z.vel.x *= 0.55;
              z.vel.z *= 0.55;
              if (z.koSpin) z.koSpin *= 0.35;
              if (z.koRoll) z.koRoll *= 0.3;
            } else {
              z.landed = true;
              z.vel.y = 0;
            }
          }

          const pv = z.parts.pivot.rotation;
          const falling = z.vel.y < -1.5 && z.airY < 1.1;
          if (z.koSpin && !falling) {
            pv.x += z.koSpin * dt;
            pv.z += (z.koRoll || 0) * dt;
          } else {
            // İnişe yakın: en yakın "yatar" açıya otur (tam turlar korunur → sıçrama yok)
            const TAU = Math.PI * 2;
            const baseX = z.koFallDir * (Math.PI * 0.5);
            const targetRotX = baseX + Math.round((pv.x - baseX) / TAU) * TAU;
            const targetRotZ = Math.round(pv.z / TAU) * TAU;
            pv.x = THREE.MathUtils.lerp(pv.x, targetRotX, Math.min(1, dt * 12));
            pv.z = THREE.MathUtils.lerp(pv.z, targetRotZ, Math.min(1, dt * 10));
          }
          const standY = z.parts.isQuadruped ? 0.46 : STAND_PIVOT_Y;
          const heightBlend = THREE.MathUtils.clamp(z.airY / 0.85, 0, 1);
          z.parts.pivot.position.y = THREE.MathUtils.lerp(LYING_PIVOT_Y, standY, heightBlend);

          z.pos.y = floorY + z.airY;
          z.mesh.position.copy(z.pos);
          z.mesh.rotation.set(0, z.yaw, 0);
        } else {
          z.pos.x += z.vel.x * dt;
          z.pos.z += z.vel.z * dt;
          const damp = Math.exp(-8.5 * dt);
          z.vel.x *= damp;
          z.vel.z *= damp;

          pushOutOfWorldColliders(z.pos, z.radius, worldColliders);
          this._resolveVehicleOBB(z, vehicle, targetInVehicle, null);

          z.pos.y = this._getTerrainHeight(z.pos.x, z.pos.z);
          z.parts.pivot.position.y = LYING_PIVOT_Y;
          z.parts.pivot.rotation.set(z.koFallDir * (Math.PI * 0.5), 0, 0);
          z.mesh.position.copy(z.pos);
          z.mesh.rotation.set(0, z.yaw, 0);

          if (z.koRestTimer > 0) {
            z.koRestTimer -= dt;
          } else {
            z.timer -= dt;
            const s = Math.max(0.01, (z.timer / 0.28) * z.getDisplayScale());
            z.mesh.scale.setScalar(s);
            if (z.timer <= 0) {
              if (callbacks && callbacks.onZombieKoPoof) {
                callbacks.onZombieKoPoof(z.pos);
              }
              z.state = 'dead';
              z.mesh.visible = false;
              if (z.isHordePack) {
                z.respawnCooldown = 4.5;
              } else {
                // Non-horde dead zombies never respawn; dispose their GPU materials/geometries immediately
                z.dispose();
                z._disposed = true;
                hasDisposedDead = true;
              }
            }
          }
        }
        continue;
      }

      // --- STAGGER ---
      if (z.state === 'stagger') {
        z.parts.stunStars.visible = false;
        z.timer -= dt;
        z.pos.x += z.vel.x * dt;
        z.pos.z += z.vel.z * dt;

        const damp = Math.exp(-4.6 * dt);
        z.vel.x *= damp;
        z.vel.z *= damp;

        if (z.airY > 0 || z.vel.y > 0) {
          z.vel.y -= 18 * dt;
          z.airY = Math.max(0, z.airY + z.vel.y * dt);
          if (z.airY === 0) z.vel.y = 0;
        }

        if (pushOutOfWorldColliders(z.pos, z.radius, worldColliders)) {
          z.vel.x *= -0.35;
          z.vel.z *= -0.35;
        }
        this._enforceFireZones(z, fireZones);
        this._resolveVehicleOBB(z, vehicle, targetInVehicle, callbacks);
        if (this.env && this.env.clampBounds) this.env.clampBounds(z.pos);

        z.pos.y = this._getTerrainHeight(z.pos.x, z.pos.z) + z.airY;
        z.mesh.position.copy(z.pos);
        z.mesh.rotation.set(0, z.yaw, 0);

        const slideIntensity = Math.min(1, Math.hypot(z.vel.x, z.vel.z) / 8.0);
        z.parts.pivot.position.y = z.parts.isQuadruped ? 0.46 : STAND_PIVOT_Y;
        z.parts.pivot.rotation.x = THREE.MathUtils.lerp(z.parts.pivot.rotation.x, 0.38 * slideIntensity, Math.min(1, dt * 12));
        z.parts.pivot.rotation.z = Math.sin(z.timer * 18) * 0.16;
        if (!z.parts.isQuadruped) {
          z.parts.armL.rotation.x = Math.PI * 0.72;
          z.parts.armR.rotation.x = Math.PI * 0.72;
        }

        if (z.timer <= 0) {
          z.state = 'stunned';
          z.timer = 1.15;
          z.airY = 0;
          z.vel.set(0, 0, 0);
        }
        continue;
      }

      // --- STUNNED ---
      if (z.state === 'stunned') {
        z.timer -= dt;
        if (z.vel.lengthSq() > 0.001) {
          z.pos.x += z.vel.x * dt;
          z.pos.z += z.vel.z * dt;
          const damp = Math.exp(-12 * dt);
          z.vel.multiplyScalar(damp);
          if (z.vel.lengthSq() < 0.02) z.vel.set(0, 0, 0);
        }

        pushOutOfWorldColliders(z.pos, z.radius, worldColliders);
        this._enforceFireZones(z, fireZones);
        this._resolveVehicleOBB(z, vehicle, targetInVehicle, callbacks);
        if (this.env && this.env.clampBounds) this.env.clampBounds(z.pos);

        z.pos.y = this._getTerrainHeight(z.pos.x, z.pos.z);
        z.mesh.position.copy(z.pos);
        z.mesh.rotation.set(0, z.yaw, 0);
        z.parts.pivot.position.y = z.parts.isQuadruped ? 0.46 : STAND_PIVOT_Y;
        z.parts.pivot.rotation.x = THREE.MathUtils.lerp(z.parts.pivot.rotation.x, 0.12, Math.min(1, dt * 10));
        z.parts.pivot.rotation.z = Math.sin(z.timer * 14) * 0.22;
        if (!z.parts.isQuadruped) {
          z.parts.armL.rotation.x = Math.PI * 0.25;
          z.parts.armR.rotation.x = Math.PI * 0.25;
        }
        z.parts.head.rotation.z = Math.sin(z.timer * 10) * 0.24;

        z.parts.stunStars.visible = true;
        z.parts.stunStars.rotation.y += dt * 6.5;

        if (z.timer <= 0) {
          z.state = 'idle';
          z.parts.stunStars.visible = false;
          z.parts.pivot.rotation.set(0, 0, 0);
          z.parts.head.rotation.set(0, 0, 0);
        }
        continue;
      }

      z.parts.stunStars.visible = false;

      // --- AKTİF SINIF YAPAY ZEKÂSI ---
      if (!freezeAI) {
        const dx = targetPos.x - z.pos.x;
        const dz = targetPos.z - z.pos.z;
        const dist = Math.hypot(dx, dz);
        const zVisionRange = z.getVisionRange(defaultVisionRange);

        const canSee =
          !ignorePlayer &&
          this._canSeeTarget(z, targetPos, worldColliders, vehicle, targetInVehicle, zVisionRange, visionFovRad);
        z.canSeeTarget = canSee;

        const hearsPlayer = !ignorePlayer && !targetSilent && dist <= (z.isHordePack ? 145 : noiseRadius);
        const taunted = !ignorePlayer && z.tauntTimer > 0;
        const alerted = !ignorePlayer && z.alertTimer > 0;

        const aiCtx = this._aiCtx;
        aiCtx.targetPos = targetPos;
        aiCtx.dx = dx;
        aiCtx.dz = dz;
        aiCtx.dist = dist;
        aiCtx.canSee = canSee;
        aiCtx.hearsPlayer = hearsPlayer;
        aiCtx.taunted = taunted;
        aiCtx.alerted = alerted;
        aiCtx.targetSilent = targetSilent;
        aiCtx.targetFireZone = targetFireZone;
        aiCtx.targetInVehicle = targetInVehicle;
        aiCtx.ignorePlayer = ignorePlayer;
        aiCtx.fireZones = fireZones;
        aiCtx.zoneSpeedMult = zoneSpeedMult;
        aiCtx.visionRange = zVisionRange;
        z.updateActiveBehavior(dt, aiCtx);
      } else {
        z.canSeeTarget = false;
      }

      pushOutOfWorldColliders(z.pos, z.radius, worldColliders);
      this._enforceFireZones(z, fireZones);
      activeIndices.push(i);
    }

    // Kalabalık ayrıştırması
    for (let a = 0; a < activeIndices.length; a++) {
      const za = this.zombies[activeIndices[a]];
      for (let b = a + 1; b < activeIndices.length; b++) {
        const zb = this.zombies[activeIndices[b]];
        const sx = za.pos.x - zb.pos.x;
        if (Math.abs(sx) > 2.2) continue;
        const sz = za.pos.z - zb.pos.z;
        if (Math.abs(sz) > 2.2) continue;
        const minSep = za.radius + zb.radius;
        const sdSq = sx * sx + sz * sz;
        if (sdSq < minSep * minSep && sdSq > 0.0001) {
          const sd = Math.sqrt(sdSq);
          const push = (minSep - sd) * 0.5;
          const nx = sx / sd;
          const nz = sz / sd;
          za.pos.x += nx * push;
          za.pos.z += nz * push;
          zb.pos.x -= nx * push;
          zb.pos.z -= nz * push;
        }
      }
    }

    // Son sert kısıt geçişi
    for (let a = 0; a < activeIndices.length; a++) {
      const z = this.zombies[activeIndices[a]];

      if (!targetInVehicle && !ignorePlayer && !targetFireZone && z.state !== 'leap') {
        const pdx = z.pos.x - targetPos.x;
        const pdz = z.pos.z - targetPos.z;
        const pMin = z.radius + 0.52;
        const pdSq = pdx * pdx + pdz * pdz;
        if (pdSq < pMin * pMin) {
          if (pdSq > 0.0001) {
            const pd = Math.sqrt(pdSq);
            z.pos.x = targetPos.x + (pdx / pd) * pMin;
            z.pos.z = targetPos.z + (pdz / pd) * pMin;
          } else {
            z.pos.x += pMin;
          }
          if (!freezeAI && !targetInvulnerable && z.attackCooldown <= 0 && z.state !== 'howl' && z.state !== 'flame') {
            z.attackCooldown = z.getAttackCooldown(attackCdOverride ?? 1.35);
            if (callbacks && callbacks.onZombieHit) {
              callbacks.onZombieHit(z, false);
            }
          }
        }
      }

      if (z.state !== 'leap') this._resolveVehicleOBB(z, vehicle, targetInVehicle, callbacks);
      this._enforceFireZones(z, fireZones);

      if (this.env && this.env.clampBounds) {
        this.env.clampBounds(z.pos);
      }

      z.pos.y = this._getTerrainHeight(z.pos.x, z.pos.z) + z.airY;
      z.mesh.position.copy(z.pos);
      z.mesh.rotation.set(0, z.yaw, 0);

      if (z.state === 'idle' || z.state === 'chase' || z.state === 'search' || z.state === 'howl' || z.state === 'flame' || z.state === 'investigate' || z.state === 'wait_fire' || z.state === 'crouch' || z.state === 'leap') {
        z.updatePose(dt, freezeAI);
      }
    }

    if (hasDisposedDead) {
      let write = 0;
      for (let i = 0; i < this.zombies.length; i++) {
        const z = this.zombies[i];
        if (!z._disposed) {
          this.zombies[write++] = z;
        }
      }
      this.zombies.length = write;
    }
    this._currentCallbacks = null;
  }
}
