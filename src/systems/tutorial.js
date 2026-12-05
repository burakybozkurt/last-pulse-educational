// Oyun içi öğretici: Bölüm 1'in ilk yüzlerce metresine gömülü, adım adım ilerleyen kart.
// Her adım ya oyundaki durumu yoklayarak (hız, nitro, drift) ya da main.js'teki
// `tutorial.notify(olay)` kancalarıyla tamamlanır. [T] ile her an atlanabilir, ana menüden tekrar oynanabilir.

const STORAGE_KEY = 'lp_tutorial_done_v1';

export function isTutorialDone() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setTutorialDone(done = true) {
  try {
    if (done) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* depolama kapalı olabilir */
  }
}

const kbd = (k) => `<span class="lp-kbd">${k}</span>`;

export class Tutorial {
  /**
   * @param {object} game  Ana oyun nesnesi (vehicle, player, inVehicle, skills, sound ... okunur)
   * @param {object} hooks { spawnRamTargets(): void, spawnLootCrate(): void }
   */
  constructor(game, hooks = {}) {
    this.game = game;
    this.hooks = hooks;
    this.active = false;
    this.index = 0;
    this.stepT = 0;
    this.doneT = -1;
    this._build();
  }

  _key(mode, skill, fallback) {
    try {
      return this.game.skills?.getSkillKeyLabel(mode, skill) || fallback;
    } catch {
      return fallback;
    }
  }

  _makeSteps() {
    const nitroKey = this._key('vehicle', 'veh_nitro', 'SHIFT');
    const driftKey = this._key('vehicle', 'veh_drift', 'SPACE');
    return [
      {
        id: 'drive',
        title: 'SÜRMEYİ ÖĞREN',
        body: `${kbd('W')} hızlan · ${kbd('A')} ${kbd('D')} direksiyon · ${kbd('S')} fren / geri vites`,
        needsVehicle: true,
        enter: (s) => {
          s.startZ = this.game.vehicle.position.z;
        },
        progress: (s) => Math.min(1, Math.max(0, (s.startZ - this.game.vehicle.position.z) / 35)),
      },
      {
        id: 'nitro',
        title: 'NİTRO',
        body: `${kbd(nitroKey)} basılı tut: turbo! Depo zombi ezdikçe ve drift attıkça dolar.`,
        needsVehicle: true,
        enter: (s) => {
          s.t = 0;
          this.game.vehicle.addNitro?.(45);
        },
        tick: (s, dt) => {
          if (this.game.vehicle.nitroActive) s.t += dt;
        },
        progress: (s) => Math.min(1, s.t / 0.9),
      },
      {
        id: 'drift',
        title: 'DRİFT',
        body: `Dönerken ${kbd(driftKey)} basılı tut: arka kayar, keskin virajı alırsın ve nitro kazanırsın.`,
        needsVehicle: true,
        enter: (s) => {
          s.t = 0;
        },
        tick: (s, dt) => {
          if (this.game.vehicle.isDrifting) s.t += dt;
        },
        progress: (s) => Math.min(1, s.t / 0.7),
      },
      {
        id: 'ram',
        title: 'ZOMBİLERİ EZ',
        body: 'Önündeki zombilere hızla çarp! Yavaş çarpışma araca hasar verir; hız = güvenli ezme. Arka arkaya ezmek KOMBO yapar.',
        needsVehicle: true,
        enter: (s) => {
          s.kills = 0;
          this.hooks.spawnRamTargets?.();
        },
        onEvent: (s, evt) => {
          if (evt === 'zombieKilled') s.kills++;
        },
        progress: (s) => Math.min(1, s.kills / 3),
        counter: (s) => `${Math.min(3, s.kills)}/3`,
        timeout: 45,
      },
      {
        id: 'foot',
        title: 'ARAÇTAN İN / BİN',
        body: `${kbd('E')} ile in, tekrar ${kbd('E')} ile bin. Yayayken zombiler seni geç fark eder ama savunmasızsın.`,
        enter: (s) => {
          s.exited = !this.game.inVehicle;
          s.entered = false;
        },
        onEvent: (s, evt) => {
          if (evt === 'exitVehicle') s.exited = true;
          if (evt === 'enterVehicle' && s.exited) s.entered = true;
        },
        progress: (s) => (s.entered ? 1 : s.exited ? 0.5 : 0),
        counter: (s) => (s.exited ? 'İndin ✓ · Şimdi bin' : 'İn'),
        timeout: 50,
      },
      {
        id: 'loot',
        title: 'MALZEME TOPLA',
        body: 'Yol kenarında parlayan sandığın üstünden geç. Malzemeler üssünü ve aracını geliştirir; garajlarda harcarsın.',
        enter: (s) => {
          s.got = false;
          this.hooks.spawnLootCrate?.();
        },
        onEvent: (s, evt) => {
          if (evt === 'pickup') s.got = true;
        },
        progress: (s) => (s.got ? 1 : 0),
        timeout: 45,
      },
      {
        id: 'rescue',
        title: 'KURTULANLARI BUL',
        body: `Yol kenarında yardım bağıran kurtulanlara yaklaş, ${kbd('F')} ile konuş. Onu araca alır mısın, malzeme mi verirsin? Karar senin.`,
        enter: (s) => {
          s.talked = false;
        },
        onEvent: (s, evt) => {
          if (evt === 'encounter') s.talked = true;
        },
        progress: (s) => (s.talked ? 1 : 0),
        timeout: 70,
      },
      {
        id: 'escape',
        title: 'HAYATTA KAL!',
        body: 'Sürü hep arkanda. Yol boyunca <b>GARAJ</b> noktalarında araç değiştir ve geliştir; sonunda <b>Tahliye Tepesi</b>ni savun!',
        auto: 6,
      },
    ];
  }

  _build() {
    const el = document.createElement('div');
    el.className = 'lp-tut hidden';
    el.innerHTML = `
      <div class="lp-tut__head">
        <span class="lp-tut__tag">ÖĞRETİCİ</span>
        <span class="lp-tut__step"></span>
        <span class="lp-tut__skip">${kbd('T')} ATLA</span>
      </div>
      <div class="lp-tut__title"></div>
      <div class="lp-tut__body"></div>
      <div class="lp-tut__foot">
        <div class="lp-tut__bar"><i></i></div>
        <span class="lp-tut__counter"></span>
      </div>
      <div class="lp-tut__check">✓</div>`;
    document.body.appendChild(el);
    this.el = el;
    this.elStep = el.querySelector('.lp-tut__step');
    this.elTitle = el.querySelector('.lp-tut__title');
    this.elBody = el.querySelector('.lp-tut__body');
    this.elBar = el.querySelector('.lp-tut__bar i');
    this.elCounter = el.querySelector('.lp-tut__counter');
    el.querySelector('.lp-tut__skip').addEventListener('click', () => this.skip());
  }

  /** Öğreticiyi baştan başlat */
  start() {
    this.steps = this._makeSteps();
    this.active = true;
    this.index = -1;
    this._vis = null;
    this._next();
    this.el.classList.remove('hidden');
  }

  get current() {
    return this.active ? this.steps[this.index] : null;
  }

  /** Sürü öğretici sırasında yavaş gelir */
  get hordeMult() {
    return this.active && this.index < this.steps.length - 1 ? 0.45 : 1;
  }

  _next() {
    this.index++;
    if (this.index >= this.steps.length) {
      this.finish();
      return;
    }
    const s = this.steps[this.index];
    s.state = {};
    this.stepT = 0;
    this.doneT = -1;
    s.enter?.(s.state);
    this.el.classList.remove('is-done');
    this.el.classList.remove('is-enter');
    void this.el.offsetWidth; // animasyonu yeniden tetikle
    this.el.classList.add('is-enter');
    this.elStep.textContent = `${this.index + 1} / ${this.steps.length}`;
    this.elTitle.textContent = s.title;
    this.elBody.innerHTML = s.body;
    this._lastNeed = null;
    this._render(0);
  }

  _render(p) {
    const s = this.current;
    if (!s) return;
    this.elBar.style.transform = `scaleX(${p})`;
    const c = s.counter ? s.counter(s.state) : s.auto ? '' : `%${Math.round(p * 100)}`;
    if (c !== this._lastCounter) {
      this.elCounter.textContent = c;
      this._lastCounter = c;
    }
  }

  notify(evt, data) {
    const s = this.current;
    if (!s || this.doneT >= 0) return;
    s.onEvent?.(s.state, evt, data);
  }

  update(dt) {
    const s = this.current;
    if (!s) return;
    const g = this.game;
    if (this.doneT >= 0) {
      this.doneT += dt;
      if (this.doneT > 1.1) this._next();
      return;
    }
    this.stepT += dt;
    const needCar = s.needsVehicle && !g.inVehicle && !g.doorAnim;
    if (needCar !== this._lastNeed) {
      this._lastNeed = needCar;
      this.elBody.innerHTML = needCar ? `Önce araca bin: ${kbd('E')}` : s.body;
    }
    if (!needCar) s.tick?.(s.state, dt);
    let p = s.auto ? Math.min(1, this.stepT / s.auto) : s.progress(s.state);
    const timedOut = s.timeout && this.stepT > s.timeout;
    this._render(p);
    if (p >= 1 || timedOut) {
      this.doneT = 0;
      if (!s.auto) {
        this.el.classList.add('is-done');
        g.sound?.playPickup?.();
      }
    }
  }

  skip() {
    if (!this.active) return;
    this.finish(false);
    this.game.showToast?.('Öğretici atlandı. Ana menüden tekrar oynayabilirsin.', 'info');
  }

  finish(completed = true) {
    this.active = false;
    this.el.classList.add('hidden');
    setTutorialDone(true);
    if (completed) this.game.achievements?.unlock('graduate');
  }

  /** Bölüm kapanırken / menüye dönerken sessizce gizle (tamamlandı sayılmaz) */
  abort() {
    this.active = false;
    this.el.classList.add('hidden');
  }

  setVisible(v) {
    if (!this.active || v === this._vis) return;
    this._vis = v;
    this.el.classList.toggle('is-hidden-soft', !v);
  }
}
