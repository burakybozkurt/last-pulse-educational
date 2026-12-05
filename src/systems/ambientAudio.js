// Prosedürel ortam sesleri (WebAudio): yağmur, gök gürültüsü, sürü uğultusu, kalp atışı ve gerilim
// dronu. Hepsi SoundFX'in masterGain'ine bağlanır; böylece ses seviyesi ve sessize alma ayarlarına uyar.
export class AmbientAudio {
  constructor(sound) {
    this.sound = sound;
    this.ready = false;
    this.levels = { rain: 0, horde: 0, tension: 0 };
  }

  _init() {
    const s = this.sound;
    if (this.ready || !s.ctx || !s._noiseBuffer || !s.masterGain) return this.ready;
    const ctx = s.ctx;
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(s.masterGain);

    // Yağmur: uzun döngülü beyaz gürültü, yüksek geçiren + alçak geçiren
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    const rainSrc = this._loopNoise();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7200;
    rainSrc.connect(hp);
    hp.connect(lp);
    lp.connect(this.rainGain);
    this.rainGain.connect(this.bus);
    // Yağmurun alt katmanı (çatıya/toprağa vuran tok ses)
    const rainLowSrc = this._loopNoise(0.37);
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass';
    rlp.frequency.value = 420;
    this.rainLowGain = ctx.createGain();
    this.rainLowGain.gain.value = 0;
    rainLowSrc.connect(rlp);
    rlp.connect(this.rainLowGain);
    this.rainLowGain.connect(this.bus);

    // Sürü uğultusu: bant geçiren gürültü + yavaş LFO ile dalgalanan frekans + derin hırıltı
    this.hordeGain = ctx.createGain();
    this.hordeGain.gain.value = 0;
    const hSrc = this._loopNoise(0.71);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 260;
    bp.Q.value = 0.9;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.31;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 120;
    lfo.connect(lfoG);
    lfoG.connect(bp.frequency);
    lfo.start();
    hSrc.connect(bp);
    bp.connect(this.hordeGain);
    const growl = ctx.createOscillator();
    growl.type = 'sawtooth';
    growl.frequency.value = 52;
    const growl2 = ctx.createOscillator();
    growl2.type = 'sawtooth';
    growl2.frequency.value = 55.7;
    const glp = ctx.createBiquadFilter();
    glp.type = 'lowpass';
    glp.frequency.value = 180;
    const trem = ctx.createOscillator();
    trem.frequency.value = 2.3;
    const tremG = ctx.createGain();
    tremG.gain.value = 0.35;
    const growlAmp = ctx.createGain();
    growlAmp.gain.value = 0.5;
    trem.connect(tremG);
    tremG.connect(growlAmp.gain);
    growl.connect(glp);
    growl2.connect(glp);
    glp.connect(growlAmp);
    growlAmp.connect(this.hordeGain);
    growl.start();
    growl2.start();
    trem.start();
    this.hordeGain.connect(this.bus);

    // Gerilim dronu: D2 + A2 testere dalgaları, gerilimle açılan alçak geçiren filtre
    this.tensionGain = ctx.createGain();
    this.tensionGain.gain.value = 0;
    this.tensionFilter = ctx.createBiquadFilter();
    this.tensionFilter.type = 'lowpass';
    this.tensionFilter.frequency.value = 260;
    this.tensionFilter.Q.value = 4;
    [73.42, 73.9, 110.0].forEach((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(this.tensionFilter);
      o.start();
    });
    this.tensionFilter.connect(this.tensionGain);
    this.tensionGain.connect(this.bus);

    this.ready = true;
    return true;
  }

  _loopNoise(offset = 0) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.sound._noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 1 - offset * 0.15;
    src.start(0, offset);
    return src;
  }

  /** Her karede çağrılır: hedef seviyelere yumuşak geçiş */
  update({ rain = 0, horde = 0, tension = 0, active = true } = {}) {
    if (!this._init()) return;
    const t = this.ctx.currentTime;
    if (t - (this._lastUpd || 0) < 0.08) return; // otomasyon olaylarını kısıtla
    this._lastUpd = t;
    const a = active ? 1 : 0;
    this.levels.rain = rain;
    this.levels.horde = horde;
    this.levels.tension = tension;
    this.rainGain.gain.setTargetAtTime(rain * 0.085 * a, t, 0.6);
    this.rainLowGain.gain.setTargetAtTime(rain * 0.05 * a, t, 0.6);
    this.hordeGain.gain.setTargetAtTime(Math.pow(horde, 1.6) * 0.16 * a, t, 0.4);
    const ten = Math.max(0, (tension - 0.35) / 0.65);
    this.tensionGain.gain.setTargetAtTime(ten * ten * 0.045 * a, t, 0.8);
    this.tensionFilter.frequency.setTargetAtTime(240 + ten * 900, t, 0.8);
  }

  /** Helikopter rotoru: alçak geçiren gürültü + ~13 Hz kare dalga ile "çop-çop" genlik modülasyonu */
  setRotor(level = 0) {
    if (!this._init()) return;
    const ctx = this.ctx;
    if (!this.rotorGain) {
      if (level <= 0) return;
      const src = this._loopNoise(0.53);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const chop = ctx.createGain();
      chop.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 12.5;
      const lfoAmt = ctx.createGain();
      lfoAmt.gain.value = 0.48;
      lfo.connect(lfoAmt);
      lfoAmt.connect(chop.gain);
      lfo.start();
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.value = 48;
      const thumpG = ctx.createGain();
      thumpG.gain.value = 0.35;
      thump.connect(thumpG);
      thumpG.connect(chop);
      thump.start();
      src.connect(lp);
      lp.connect(chop);
      this.rotorGain = ctx.createGain();
      this.rotorGain.gain.value = 0;
      chop.connect(this.rotorGain);
      this.rotorGain.connect(this.bus);
      this._rotorLfo = lfo;
    }
    const t = ctx.currentTime;
    if (t - (this._rotorUpd || 0) < 0.08) return;
    this._rotorUpd = t;
    this.rotorGain.gain.setTargetAtTime(level * level * 0.32, t, 0.25);
    this._rotorLfo.frequency.setTargetAtTime(11 + level * 3.5, t, 0.4);
  }

  /** "Lub-dub" kalp atışı */
  heartbeat(intensity = 1) {
    if (!this._init() || this.sound.muted) return;
    const ctx = this.ctx;
    const thump = (delay, gain, f0) => {
      const now = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, now);
      o.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gain, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      o.connect(g);
      g.connect(this.bus);
      o.start(now);
      o.stop(now + 0.22);
    };
    const k = Math.min(1, Math.max(0.2, intensity));
    thump(0, 0.34 * k, 70);
    thump(0.17, 0.22 * k, 58);
  }

  /** Gök gürültüsü: yakınsa çatırtı + uzun gümbürtü */
  thunder(intensity = 1, delaySec = 1.2) {
    if (!this._init() || this.sound.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delaySec;
    const rumble = (start, dur, gain, freq) => {
      const src = ctx.createBufferSource();
      src.buffer = this.sound._noiseBuffer;
      src.loop = true;
      src.playbackRate.value = 0.5;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(freq, start);
      lp.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.35), start + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(gain, start + 0.08);
      g.gain.setTargetAtTime(gain * 0.55, start + 0.3, 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.bus);
      src.start(start);
      src.stop(start + dur + 0.05);
    };
    const k = Math.min(1.2, Math.max(0.3, intensity));
    if (delaySec < 0.9) {
      // Yakın şimşek: keskin çatırtı
      const src = ctx.createBufferSource();
      src.buffer = this.sound._noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.28 * k, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.bus);
      src.start(now);
      src.stop(now + 0.4);
    }
    rumble(now, 3.6, 0.42 * k, 320);
    rumble(now + 0.45, 2.8, 0.25 * k, 180);
  }
}
