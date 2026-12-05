import * as THREE from 'three';
import { MeshBuilder, makeGradientTexture } from '../world/roadside.js';

// Tahliye Tepesi finali: askeri üsse girince helikopter çağrılır; zorluk seviyesine göre 45/60/75 sn
// kapıdan dalga dalga gelen zombilere karşı dayanılır. Helikopter iner → oyuncu piste koşar → TAHLİYE.

function buildHelicopter() {
  const b = new MeshBuilder(Math.random);
  const olive = 0x4f5d3a;
  const oliveDark = 0x3a452b;
  const glass = 0x1c2a33;
  const metal = 0x2b2f33;
  // Gövde (ön -z)
  b.taperBox(2.4, 2.0, 5.4, olive, { y: 1.9, kx: 0.82, kzF: 0.72, kzB: 0.9, jitter: 0.05 });
  b.taperBox(2.2, 1.3, 1.7, glass, { y: 1.75, z: -3.0, kx: 0.75, kzF: 0.45, kzB: 1, jitter: 0.02 });
  b.box(2.5, 0.5, 4.6, oliveDark, { y: 0.95, jitter: 0.04 });
  // Kuyruk bomu ve dikey/yatay dengeleyici
  b.taperBox(0.7, 0.7, 6.2, olive, { y: 2.3, z: 5.4, kx: 0.7, kzF: 1, kzB: 0.6 });
  b.box(0.18, 1.8, 1.1, oliveDark, { y: 3.2, z: 8.3, rx: -0.25 });
  b.box(2.2, 0.12, 0.7, oliveDark, { y: 2.4, z: 7.8 });
  // Motor kaportası + rotor direği
  b.box(1.5, 0.6, 2.4, oliveDark, { y: 3.15, z: 0.4 });
  b.cyl(0.18, 0.22, 0.6, 8, metal, { y: 3.7, z: 0.1 });
  // Kızaklar
  [-1, 1].forEach((s) => {
    b.box(0.14, 0.14, 5.2, metal, { x: s * 1.45, y: 0.08, z: -0.2 });
    b.box(0.1, 0.9, 0.1, metal, { x: s * 1.3, y: 0.5, z: -1.4, rz: s * 0.3 });
    b.box(0.1, 0.9, 0.1, metal, { x: s * 1.3, y: 0.5, z: 1.1, rz: s * 0.3 });
  });
  // Yan kapı açıklığı (koyu) + beyaz haç/şerit
  b.box(0.06, 1.1, 1.6, 0x15181a, { x: 1.2, y: 1.8, z: 0.2 });
  b.box(0.06, 1.1, 1.6, 0x15181a, { x: -1.2, y: 1.8, z: 0.2 });
  b.box(2.42, 0.18, 0.5, 0xe8e2d0, { y: 2.5, z: 2.2 });
  const body = new THREE.Mesh(b.build({ aoHeight: 0, aoMin: 1 }), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  body.castShadow = true;

  const g = new THREE.Group();
  g.add(body);
  const bladeMat = new THREE.MeshLambertMaterial({ color: 0x1d2023 });
  const rotor = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 6.4), bladeMat);
    bl.position.z = 3.2;
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    arm.add(bl);
    rotor.add(arm);
  }
  // Dönerken görünen bulanık disk
  const discMat = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(6.4, 28), discMat);
  disc.rotation.x = -Math.PI / 2;
  rotor.add(disc);
  rotor.position.set(0, 4.05, 0.1);
  g.add(rotor);
  const tail = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.18), bladeMat);
    tb.rotation.x = (i * Math.PI) / 2;
    tail.add(tb);
  }
  tail.position.set(0.25, 3.25, 8.4);
  g.add(tail);
  // Seyir lambaları (bloom)
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.15) }));
  red.position.set(-1.25, 1.2, -1.6);
  const grn = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 3, 0.4) }));
  grn.position.set(1.25, 1.2, -1.6);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4) }));
  strobe.position.set(0, 3.95, 8.9);
  g.add(red, grn, strobe);
  // Arama ışığı konisi
  const coneMat = new THREE.MeshBasicMaterial({
    map: makeGradientTexture('cone'),
    color: 0xfff1c9,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 5.5, 24, 18, 1, true), coneMat);
  cone.position.set(0, 0.6 - 12, -2.6);
  g.add(cone);
  g.userData = { rotor, tail, strobe, cone, coneMat, discMat };
  return g;
}

const ease = (x) => x * x * (3 - 2 * x);

export class FinaleDirector {
  constructor(game) {
    this.game = game;
    this.active = false;
  }

  /**
   * @param {object} o { padPos: Vector3, gatePos: Vector3, inward: Vector3 (kapıdan içeri yön), duration }
   */
  start({ padPos, gatePos, inward, duration }) {
    const g = this.game;
    this.active = true;
    this.t = 0;
    this.duration = duration;
    this.padPos = padPos.clone();
    this.gatePos = gatePos.clone();
    this.inward = inward.clone().normalize();
    this.outward = this.inward.clone().negate();
    this.side = new THREE.Vector3(-this.inward.z, 0, this.inward.x);
    this.phase = 'hold'; // hold → landing → landed → boarding
    this.waveT = 2.5;
    this.wave = 0;
    this.spawned = [];
    this.kills = 0;
    this._boardT = -1;

    this.heli = buildHelicopter();
    this.heli.visible = false;
    g.scene.add(this.heli);

    // İniş pisti halkası
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.4, 2.4, 0.8),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(5.2, 5.9, 48), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.copy(this.padPos).add(new THREE.Vector3(0, 0.22, 0));
    g.scene.add(this.ring);

    this._buildHud();
  }

  _buildHud() {
    const el = document.createElement('div');
    el.className = 'lp-finale';
    el.innerHTML = `
      <div class="lp-finale__tag">TAHLİYE TEPESİ</div>
      <div class="lp-finale__title">HELİKOPTER YOLDA — DAYAN!</div>
      <div class="lp-finale__row"><div class="lp-finale__bar"><i></i></div><b class="lp-finale__time">0:00</b></div>
      <div class="lp-finale__sub">Kapıdan sürü dalgaları geliyor · ez, kaç, hayatta kal</div>`;
    document.body.appendChild(el);
    this.hud = el;
    this.hudTitle = el.querySelector('.lp-finale__title');
    this.hudBar = el.querySelector('.lp-finale__bar i');
    this.hudTime = el.querySelector('.lp-finale__time');
    this.hudSub = el.querySelector('.lp-finale__sub');
  }

  setHudVisible(v) {
    if (this.hud) this.hud.classList.toggle('is-hidden', !v);
  }

  get remaining() {
    return Math.max(0, this.duration - this.t);
  }

  _spawnWave() {
    const g = this.game;
    this.wave++;
    const alive = this.spawned.filter((z) => z.state !== 'dead');
    this.spawned = alive;
    if (alive.length > 22) return;
    const prog = this.t / this.duration;
    const n = 3 + Math.floor(prog * 4) + (this.wave % 3 === 0 ? 2 : 0);
    for (let i = 0; i < n; i++) {
      const back = 7 + Math.random() * 12;
      const lat = (Math.random() - 0.5) * 12;
      const x = this.gatePos.x + this.outward.x * back + this.side.x * lat;
      const z = this.gatePos.z + this.outward.z * back + this.side.z * lat;
      const r = Math.random();
      let variant = 'casual';
      if (r < 0.12 + prog * 0.08) variant = 'leaper';
      else if (r < 0.2 + prog * 0.1) variant = 'riot';
      else if (r < 0.42) variant = 'runner';
      else if (r < 0.5 && prog > 0.4) variant = 'bruiser';
      else variant = ['casual', 'worker', 'office', 'crawler'][Math.floor(Math.random() * 4)];
      const yaw = Math.atan2(-this.inward.x, -this.inward.z);
      const zb = g.zombies.spawnZombieAt(x, z, variant, false, g.world.colliders, yaw);
      if (zb) {
        zb.state = 'chase';
        zb.finaleSpawn = true;
        this.spawned.push(zb);
      }
    }
    if (this.wave === 1 || this.wave % 4 === 0) {
      g.sound.playHowlerScream?.();
      g.cameraRig.shake?.(0.15, 0.4);
    }
  }

  update(dt) {
    if (!this.active) return null;
    const g = this.game;
    this.t += dt;
    const rem = this.remaining;

    // Dalgalar (helikopter inene kadar)
    if (this.phase === 'hold' || this.phase === 'landing') {
      this.waveT -= dt;
      if (this.waveT <= 0) {
        this.waveT = THREE.MathUtils.lerp(4.2, 2.4, Math.min(1, this.t / this.duration));
        this._spawnWave();
      }
    }

    // Final zombileri oyuncunun yerini hep bilir (duvarlar görüşü kesse de içeri dalarlar)
    const tgt = g.inVehicle ? g.vehicle.position : g.player.position;
    for (const zb of this.spawned) {
      if (zb.state === 'search' || zb.state === 'idle' || zb.state === 'investigate') zb.state = 'chase';
      zb.lastKnownX = tgt.x;
      zb.lastKnownZ = tgt.z;
    }

    // Helikopter yaklaşma/iniş yolu (son 14 sn)
    const approachDur = Math.min(14, this.duration * 0.4);
    const heliStart = this.duration - approachDur;
    const heli = this.heli;
    const ud = heli.userData;
    if (this.t >= heliStart) {
      if (!heli.visible) {
        heli.visible = true;
        g.showToast('Helikopter görüş alanında! İniş pistini açık tut!', 'warning');
      }
      if (this.phase === 'hold') this.phase = 'landing';
      const k = Math.min(1, (this.t - heliStart) / approachDur);
      const from = this._heliFrom || (this._heliFrom = this.padPos.clone().add(this.side.clone().multiplyScalar(-70)).add(this.inward.clone().multiplyScalar(110)).add(new THREE.Vector3(0, 60, 0)));
      const hover = this.padPos.clone().add(new THREE.Vector3(0, 16, 0));
      const pos = new THREE.Vector3();
      if (k < 0.72) {
        pos.lerpVectors(from, hover, ease(k / 0.72));
      } else {
        pos.copy(hover);
        pos.y = THREE.MathUtils.lerp(hover.y, this.padPos.y + 0.05, ease((k - 0.72) / 0.28));
      }
      heli.position.copy(pos);
      // Uçuş yönüne dön, inişte pist yönüne hizalan
      const dir = hover.clone().sub(from).setY(0).normalize();
      const yaw = Math.atan2(-dir.x, -dir.z);
      heli.rotation.y = yaw;
      heli.rotation.x = k < 0.72 ? -0.18 * (1 - k / 0.72) : 0;
      heli.rotation.z = Math.sin(this.t * 0.9) * 0.03;
      const alt = pos.y - this.padPos.y;
      ud.coneMat.opacity = 0.28 * THREE.MathUtils.clamp((alt - 2) / 8, 0, 1) * (0.5 + 0.5 * (g.effectiveDarkness ?? 0.5));
      if (alt < 9 && Math.random() < dt * 30) {
        const a = Math.random() * Math.PI * 2;
        const r = 3 + Math.random() * 5;
        g.particles.spawnDust(new THREE.Vector3(this.padPos.x + Math.cos(a) * r, this.padPos.y + 0.2, this.padPos.z + Math.sin(a) * r), 2);
      }
      if (k >= 1 && this.phase === 'landing') {
        this.phase = 'landed';
        g.showToast('HELİKOPTER İNDİ! Yeşil halkaya gel ve bin!', 'extract');
        g.sound.playCheckpointUnlock?.();
        g.cameraRig.shake?.(0.2, 0.5);
      }
    }
    if (heli.visible) {
      ud.rotor.rotation.y += dt * 26;
      ud.tail.rotation.x += dt * 40;
      ud.strobe.visible = Math.sin(this.t * 9) > 0.6;
    }
    // Rotor sesi (mesafeye göre)
    const focus = g.inVehicle ? g.vehicle.position : g.player.position;
    const dist = heli.visible ? heli.position.distanceTo(focus) : 999;
    g.ambient?.setRotor?.(heli.visible ? THREE.MathUtils.clamp(1 - dist / 140, 0, 1) : 0);

    // Pist halkası
    const ringOn = this.phase === 'landed' ? 1 : this.phase === 'landing' ? 0.5 : 0.25;
    this.ring.material.opacity = ringOn * (0.55 + 0.4 * Math.sin(this.t * 4));

    // HUD
    const titleTxt =
      this.phase === 'landed' || this.phase === 'boarding'
        ? 'HELİKOPTERE BİN!'
        : this.phase === 'landing'
          ? 'HELİKOPTER İNİYOR — PİSTİ TUT!'
          : 'HELİKOPTER YOLDA — DAYAN!';
    if (titleTxt !== this._lastTitle) {
      this._lastTitle = titleTxt;
      this.hudTitle.textContent = titleTxt;
      this.hud.classList.toggle('is-go', this.phase === 'landed');
    }
    const p = Math.min(1, this.t / this.duration);
    this.hudBar.style.transform = `scaleX(${p})`;
    const padDist = Math.hypot(focus.x - this.padPos.x, focus.z - this.padPos.z);
    const timeTxt =
      this.phase === 'landed' || this.phase === 'boarding' ? `${Math.round(padDist)}m` : `${Math.floor(rem / 60)}:${String(Math.ceil(rem % 60) % 60).padStart(2, '0')}`;
    if (timeTxt !== this._lastTime) {
      this._lastTime = timeTxt;
      this.hudTime.textContent = timeTxt;
    }
    if (this.phase === 'hold' && rem <= 10 && Math.ceil(rem) !== this._lastBeep) {
      this._lastBeep = Math.ceil(rem);
      g.sound.playNpcBlip?.(660 + (10 - this._lastBeep) * 40);
    }

    // Biniş
    if (this.phase === 'landed' && padDist < 6.2) {
      this.phase = 'boarding';
      this._boardT = 0;
      g.requestSlowMo?.(1.4, 0.35, { force: true });
      g.spawnComicPopup?.(focus, 'TAHLİYE!', '#4ade80');
      g.sound.playRescue?.();
    }
    if (this.phase === 'boarding') {
      this._boardT += dt;
      if (this._boardT > 1.6) return { done: true, kills: this.kills };
    }
    return null;
  }

  dispose() {
    this.active = false;
    const g = this.game;
    g.ambient?.setRotor?.(0);
    if (this.heli) {
      g.scene.remove(this.heli);
      this.heli.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) {
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
      this.heli = null;
    }
    if (this.ring) {
      g.scene.remove(this.ring);
      this.ring.geometry.dispose();
      this.ring.material.dispose();
      this.ring = null;
    }
    this.hud?.remove();
    this.hud = null;
  }
}
