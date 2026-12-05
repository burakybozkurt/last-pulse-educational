import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Bölüm başına renk derecelendirmesi (lift = gölge tonu, gain = vurgu tonu)
export const GRADE_PRESETS = {
  level_1: { sat: 0.9, contrast: 1.08, lift: [0.0, 0.025, 0.035], gain: [1.03, 1.0, 0.95], vignette: 0.42 },
  level_2: { sat: 0.88, contrast: 1.1, lift: [0.035, 0.012, 0.0], gain: [1.08, 0.97, 0.86], vignette: 0.48 },
  level_3: { sat: 0.82, contrast: 1.14, lift: [0.05, 0.0, 0.0], gain: [1.12, 0.88, 0.82], vignette: 0.55 },
  demo: { sat: 0.86, contrast: 1.12, lift: [0.0, 0.02, 0.045], gain: [0.98, 1.0, 1.06], vignette: 0.55 },
  base: { sat: 0.98, contrast: 1.05, lift: [0.015, 0.01, 0.0], gain: [1.04, 1.0, 0.96], vignette: 0.3 },
  neutral: { sat: 1.0, contrast: 1.0, lift: [0, 0, 0], gain: [1, 1, 1], vignette: 0.2 },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uSat: { value: 1 },
    uContrast: { value: 1 },
    uLift: { value: new THREE.Vector3() },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uVignette: { value: 0.4 },
    uGrain: { value: 0.035 },
    uChroma: { value: 0.0035 },
    uDamage: { value: 0 },
    uLowHealth: { value: 0 },
    uBeat: { value: 0 },
    uFlash: { value: 0 },
    uSplat: { value: 0 },
    uSlowMo: { value: 0 },
    uSplatSeed: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uRes;
    uniform float uSat, uContrast, uVignette, uGrain, uChroma;
    uniform vec3 uLift, uGain;
    uniform float uDamage, uLowHealth, uBeat, uFlash, uSplat, uSlowMo, uSplatSeed;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 c = vUv - 0.5;
      float aspect = uRes.x / max(1.0, uRes.y);
      float r = length(c * vec2(aspect, 1.0)) / (0.5 * sqrt(aspect * aspect + 1.0)); // 0 merkez .. 1 köşe

      // Kromatik sapma: kenarlarda artar, hasar ve ağır çekimde güçlenir
      float ca = uChroma * (1.0 + uDamage * 3.5 + uSlowMo * 2.0) * r * r;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + c * ca * 2.0).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - c * ca * 2.0).b;

      // Renk derecelendirme
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float sat = uSat * (1.0 - uSlowMo * 0.35) * (1.0 - uLowHealth * 0.3);
      col = mix(vec3(l), col, sat);
      col = (col - 0.5) * uContrast + 0.5;
      col = col * uGain + uLift * (1.0 - col);

      // Şimşek / patlama parlaması
      col = mix(col, vec3(0.92, 0.95, 1.0), clamp(uFlash, 0.0, 1.0) * 0.55);

      // Kenar karartma (vinyet) + nabız vuruşunda hafif kararma
      float vig = smoothstep(0.35, 1.05, r);
      col *= 1.0 - vig * (uVignette + uBeat * 0.18 + uSlowMo * 0.25);

      // Hasar / düşük can: kenarlardan içeri kırmızı damar
      float edge = smoothstep(0.45, 1.0, r);
      float redAmt = edge * clamp(uDamage * 0.85 + uLowHealth * (0.35 + 0.45 * uBeat), 0.0, 0.92);
      col = mix(col, vec3(0.42, 0.02, 0.03), redAmt);

      // Ön cama yeşil enfekte sıçraması: dalgalı kenarlı lekeler + uydu damlacıklar + kısa akıntılar
      if (uSplat > 0.001) {
        vec2 p = vec2(c.x * aspect, c.y);
        float mask = 0.0;
        float hl = 0.0;
        for (int i = 0; i < 5; i++) {
          float fi = float(i) + uSplatSeed * 7.0;
          vec2 ctr = vec2((fract(sin(fi * 12.9898) * 43758.5) - 0.5) * 1.5 * aspect * 0.9,
                          (fract(sin(fi * 78.233) * 12345.6) - 0.5) * 0.75);
          // ekranın ortasını (sürüş görüşü) boş bırak
          ctr += normalize(ctr + 0.001) * 0.12;
          float rad = (0.045 + 0.06 * fract(fi * 0.618)) * (0.55 + 0.45 * uSplat);
          vec2 q = p - ctr;
          float ang = atan(q.y, q.x);
          float wob = 0.018 * sin(ang * 7.0 + fi * 3.1) + 0.012 * sin(ang * 13.0 - fi);
          float d = length(q) - wob;
          float blob = smoothstep(rad, rad - 0.006, d);
          // uydu damlacıklar
          for (int k = 0; k < 3; k++) {
            float fk = float(k);
            vec2 o = vec2(cos(fi * 2.1 + fk * 2.3), sin(fi * 1.7 + fk * 2.9)) * rad * (1.6 + fk * 0.5);
            float r2 = rad * (0.16 + 0.1 * fract(fi + fk * 0.37));
            blob = max(blob, smoothstep(r2, r2 - 0.004, length(q - o)));
          }
          // kısa akıntı izi
          float dw = rad * 0.18;
          float dl = rad * (1.2 + 1.4 * fract(fi * 0.371)) * (1.0 - uSplat * 0.4 + 0.4);
          float inDrip = step(abs(q.x - rad * 0.2), dw) * step(-dl, q.y) * step(q.y, 0.0);
          float dripEnd = smoothstep(dw * 1.4, dw * 1.4 - 0.004, length(q - vec2(rad * 0.2, -dl)));
          blob = max(blob, max(inDrip, dripEnd));
          mask = max(mask, blob);
          // parlak yansıma
          hl = max(hl, smoothstep(rad * 0.35, rad * 0.1, length(q - vec2(-rad * 0.35, rad * 0.35))) * blob);
        }
        vec3 goo = mix(vec3(0.07, 0.1, 0.015), vec3(0.42, 0.46, 0.06), 0.35 + 0.35 * sin(p.x * 40.0 + p.y * 33.0));
        goo += hl * vec3(0.55, 0.6, 0.35);
        col = mix(col, goo, mask * clamp(uSplat * 1.4, 0.0, 0.9));
      }

      // Film greni
      float n = hash(vUv * uRes + fract(uTime * 7.13) * 91.7) - 0.5;
      col += n * uGrain * (1.0 + uLowHealth * 0.8);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Sinematik görüntü efekti zinciri. Kapalıyken (düşük kalite) doğrudan renderer.render çağırır.
 */
export class PostFX {
  constructor(renderer, { quality = 'medium' } = {}) {
    this.renderer = renderer;
    this.enabled = false;
    this.time = 0;
    this.gradeId = 'level_1';
    this._grade = { ...GRADE_PRESETS.level_1 };
    this._gradeTarget = GRADE_PRESETS.level_1;
    this.state = { damage: 0, lowHealth: 0, beat: 0, flash: 0, splat: 0, slowMo: 0 };
    this.bloomBase = 0.42;
    this.bloomNightBoost = 0.55;
    this.darkness = 0;
    this._size = new THREE.Vector2();
    this.composer = null;
    this.setQuality(quality);
  }

  _build(samples) {
    this._disposeComposer();
    const r = this.renderer;
    r.getSize(this._size);
    const pr = r.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(this._size.x * pr, this._size.y * pr, {
      type: THREE.HalfFloatType,
      samples,
    });
    this.composer = new EffectComposer(r, rt);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.renderPass);
    const bloomRes = new THREE.Vector2(Math.max(64, this._size.x * 0.5), Math.max(64, this._size.y * 0.5));
    this.bloomPass = new UnrealBloomPass(bloomRes, this.bloomBase, 0.55, 0.92);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.gradePass);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(this._size.x, this._size.y);
    this.gradePass.uniforms.uRes.value.set(this._size.x * pr, this._size.y * pr);
    this._samples = samples;
  }

  _disposeComposer() {
    if (!this.composer) return;
    this.composer.passes.forEach((p) => p.dispose?.());
    this.composer.renderTarget1?.dispose();
    this.composer.renderTarget2?.dispose();
    this.composer = null;
  }

  setQuality(q) {
    this.quality = q;
    if (q === 'low') {
      this.enabled = false;
      this._disposeComposer();
      return;
    }
    this.enabled = true;
    const isGl2 = this.renderer.capabilities.isWebGL2 !== false;
    const samples = isGl2 ? (q === 'high' ? 4 : 2) : 0;
    if (!this.composer || this._samples !== samples) this._build(samples);
    this.syncSize();
  }

  syncSize() {
    if (!this.composer) return;
    this.renderer.getSize(this._size);
    const pr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(this._size.x, this._size.y);
    this.bloomPass.resolution.set(this._size.x * 0.5, this._size.y * 0.5);
    this.gradePass.uniforms.uRes.value.set(this._size.x * pr, this._size.y * pr);
  }

  setGrade(id, instant = false) {
    const preset = GRADE_PRESETS[id] || GRADE_PRESETS.level_1;
    this.gradeId = id;
    this._gradeTarget = preset;
    if (instant) this._grade = { ...preset, lift: [...preset.lift], gain: [...preset.gain] };
  }

  /** Anlık efekt tetikleyicileri */
  addDamage(amount) {
    this.state.damage = Math.min(1, this.state.damage + amount);
  }
  flash(amount) {
    this.state.flash = Math.max(this.state.flash, amount);
  }
  splat(amount = 1) {
    // Yeni sıçrama: önceki leke iyice solduysa farklı bir desen seç
    if (this.state.splat < 0.25 && this.gradePass) this.gradePass.uniforms.uSplatSeed.value = Math.random();
    this.state.splat = Math.min(1, Math.max(this.state.splat, amount));
  }

  /**
   * @param {number} dt
   * @param {{lowHealth:number, beat:number, slowMo:number, darkness:number}} live
   */
  update(dt, live = {}) {
    this.time += dt;
    const s = this.state;
    s.damage = Math.max(0, s.damage - dt * 1.6);
    s.flash = Math.max(0, s.flash - dt * 3.2);
    s.splat = Math.max(0, s.splat - dt * 0.28);
    s.lowHealth = live.lowHealth ?? 0;
    s.beat = live.beat ?? 0;
    s.slowMo = THREE.MathUtils.lerp(s.slowMo, live.slowMo ?? 0, 1 - Math.exp(-10 * dt));
    this.darkness = live.darkness ?? this.darkness;

    // Renk derecelendirmesine yumuşak geçiş
    const g = this._grade;
    const t = this._gradeTarget;
    const k = 1 - Math.exp(-1.5 * dt);
    g.sat += (t.sat - g.sat) * k;
    g.contrast += (t.contrast - g.contrast) * k;
    g.vignette += (t.vignette - g.vignette) * k;
    for (let i = 0; i < 3; i++) {
      g.lift[i] += (t.lift[i] - g.lift[i]) * k;
      g.gain[i] += (t.gain[i] - g.gain[i]) * k;
    }

    if (!this.enabled || !this.gradePass) return;
    const u = this.gradePass.uniforms;
    u.uTime.value = this.time;
    u.uSat.value = g.sat;
    u.uContrast.value = g.contrast;
    u.uLift.value.set(g.lift[0], g.lift[1], g.lift[2]);
    u.uGain.value.set(g.gain[0], g.gain[1], g.gain[2]);
    u.uVignette.value = g.vignette + this.darkness * 0.12;
    u.uDamage.value = s.damage;
    u.uLowHealth.value = s.lowHealth;
    u.uBeat.value = s.beat;
    u.uFlash.value = s.flash;
    u.uSplat.value = s.splat;
    u.uSlowMo.value = s.slowMo;
    u.uGrain.value = this.quality === 'high' ? 0.04 : 0.032;
    this.bloomPass.strength = this.bloomBase + this.darkness * this.bloomNightBoost + s.flash * 0.6;
    this.bloomPass.threshold = THREE.MathUtils.lerp(0.92, 0.62, this.darkness);
  }

  render(scene, camera) {
    if (!this.enabled || !this.composer) {
      this.renderer.render(scene, camera);
      return;
    }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render();
  }

  dispose() {
    this._disposeComposer();
  }
}
