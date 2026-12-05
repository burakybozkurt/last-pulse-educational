import * as THREE from 'three';

// Hava durumu: GPU'da animasyonlu yağmur (tek çizim çağrısı), şimşek çakması, gökyüzünde yıldırım
// çizgisi ve fırtına karartması. Görsel yoğunluk `intensity` (0..1) ile, fırtına `storm` (0..1) ile yönetilir.
const RAIN_BOX = new THREE.Vector3(56, 34, 56);

const rainVert = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aSpeed;
  uniform float uTime;
  uniform vec3 uCenter;
  uniform vec3 uBox;
  uniform vec2 uWind;
  uniform float uLen;
  uniform float uIntensity;
  varying float vAlpha;
  #include <fog_pars_vertex>
  void main() {
    vec3 drift = vec3(uWind.x, -aSpeed, uWind.y) * uTime;
    vec3 origin = uCenter - uBox * 0.5;
    vec3 p = origin + mod(aOffset + drift - origin, uBox);
    // Çizgi damlası: yerel y boyunca uzat, rüzgâr yönüne eğ
    vec3 dir = normalize(vec3(uWind.x, -aSpeed, uWind.y));
    vec3 worldPos = p + dir * position.y * uLen + vec3(position.x, 0.0, 0.0);
    // Yoğunluk düşükken damlaların bir kısmını gizle
    float keep = step(fract(aOffset.x * 0.137 + aOffset.z * 0.071), uIntensity);
    vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dCam = length(mvPosition.xyz);
    vAlpha = keep * smoothstep(5.0, 11.0, dCam) * (1.0 - smoothstep(26.0, 34.0, dCam));
    #include <fog_vertex>
  }
`;
const rainFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  #include <fog_pars_fragment>
  void main() {
    if (vAlpha < 0.01) discard;
    gl_FragColor = vec4(uColor, uOpacity * vAlpha);
    #include <fog_fragment>
  }
`;

export class WeatherSystem {
  constructor(scene, { quality = 'medium', onLightning = null } = {}) {
    this.scene = scene;
    this.onLightning = onLightning;
    this.intensity = 0; // yağmur yoğunluğu (0..1)
    this.storm = 0; // fırtına (karartma + şimşek) (0..1)
    this.targetIntensity = 0;
    this.targetStorm = 0;
    this.time = 0;
    this._boltTimer = 0;
    this._nextStrike = 6;
    this._flashSeq = [];
    this.flash = 0;
    this._build(quality);
  }

  _build(quality) {
    const count = quality === 'high' ? 4200 : quality === 'medium' ? 2800 : 1200;
    this.count = count;
    const base = new THREE.PlaneGeometry(0.028, 1, 1, 1);
    base.translate(0, -0.5, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    const offsets = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      offsets[i * 3] = Math.random() * RAIN_BOX.x;
      offsets[i * 3 + 1] = Math.random() * RAIN_BOX.y;
      offsets[i * 3 + 2] = Math.random() * RAIN_BOX.z;
      speeds[i] = 22 + Math.random() * 10;
    }
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    geo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
    geo.instanceCount = count;
    this.rainMat = new THREE.ShaderMaterial({
      vertexShader: rainVert,
      fragmentShader: rainFrag,
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uCenter: { value: new THREE.Vector3() },
          uBox: { value: RAIN_BOX.clone() },
          uWind: { value: new THREE.Vector2(3.5, 1.5) },
          uLen: { value: 0.9 },
          uIntensity: { value: 0 },
          uColor: { value: new THREE.Color(0xc9d8e6) },
          uOpacity: { value: 0.42 },
        },
      ]),
    });
    this.rain = new THREE.Mesh(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 5;
    this.rain.visible = false;
    this.scene.add(this.rain);

    // Yıldırım çizgisi (HDR beyaz → bloom ile parlar)
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.4, 4.2), fog: false, transparent: true });
    this.bolt = new THREE.Group();
    this.bolt.visible = false;
    this.scene.add(this.bolt);
  }

  _makeBolt(origin) {
    this.bolt.children.forEach((c) => c.geometry?.dispose());
    this.bolt.clear();
    const segs = [];
    let p = new THREE.Vector3(0, 0, 0);
    const pts = [p.clone()];
    const h = 85 + Math.random() * 35;
    const n = 11;
    for (let i = 1; i <= n; i++) {
      p = new THREE.Vector3((Math.random() - 0.5) * 9, -h * (i / n), (Math.random() - 0.5) * 9).add(
        new THREE.Vector3(pts[i - 1].x * 0.55, 0, pts[i - 1].z * 0.55)
      );
      pts.push(p.clone());
    }
    const addSeg = (a, b, r) => {
      const len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(r, r * 0.8, len, 4, 1, true);
      const m = new THREE.Mesh(g, this.boltMat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      this.bolt.add(m);
      segs.push(m);
    };
    for (let i = 1; i < pts.length; i++) addSeg(pts[i - 1], pts[i], 0.55 - i * 0.03);
    // Yan dallar
    for (let b = 0; b < 3; b++) {
      const si = 2 + Math.floor(Math.random() * (n - 4));
      let q = pts[si].clone();
      for (let k = 0; k < 3; k++) {
        const nq = q.clone().add(new THREE.Vector3((Math.random() - 0.5) * 12, -6 - Math.random() * 7, (Math.random() - 0.5) * 12));
        addSeg(q, nq, 0.22);
        q = nq;
      }
    }
    this.bolt.position.copy(origin);
  }

  setTargets({ intensity, storm }) {
    if (intensity !== undefined) this.targetIntensity = intensity;
    if (storm !== undefined) this.targetStorm = storm;
  }

  setImmediate({ intensity = 0, storm = 0 } = {}) {
    this.intensity = this.targetIntensity = intensity;
    this.storm = this.targetStorm = storm;
  }

  /** Bir şimşek dizisini zorla başlat (ör. sinematik anlarda) */
  strike(focusPos, camera) {
    const dist = 55 + Math.random() * 45;
    const fwd = new THREE.Vector3(0, 0, -1);
    camera?.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();
    // Kameranın önünde, ±35° içinde düşsün ki ekranda görünsün
    const yaw = (Math.random() - 0.5) * THREE.MathUtils.degToRad(70);
    const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const origin = new THREE.Vector3(focusPos.x + dir.x * dist, focusPos.y + 70, focusPos.z + dir.z * dist);
    this._makeBolt(origin);
    this._flashSeq = [
      { t: 0.0, v: 1.0 },
      { t: 0.09, v: 0.15 },
      { t: 0.16, v: 0.85 },
      { t: 0.34, v: 0.0 },
    ];
    this._boltTimer = 0.36;
    this._seqT = 0;
    if (this.onLightning) this.onLightning({ distance: dist, intensity: 0.6 + this.storm * 0.5 });
  }

  update(dt, focusPos, camera, { paused = false } = {}) {
    if (paused) return;
    this.time += dt;
    const k = 1 - Math.exp(-0.35 * dt);
    this.intensity += (this.targetIntensity - this.intensity) * k;
    this.storm += (this.targetStorm - this.storm) * k;

    this.rain.visible = this.intensity > 0.02;
    if (this.rain.visible && camera) {
      const u = this.rainMat.uniforms;
      u.uTime.value = this.time;
      u.uCenter.value.copy(camera.position);
      u.uIntensity.value = this.intensity;
      u.uOpacity.value = 0.3 + this.storm * 0.18;
      u.uWind.value.set(3 + this.storm * 6, 1.2 + this.storm * 2.5);
    }

    // Şimşek zamanlayıcısı
    if (this.storm > 0.45) {
      this._nextStrike -= dt;
      if (this._nextStrike <= 0) {
        this._nextStrike = 7 + Math.random() * 9 * (1.4 - this.storm);
        this.strike(focusPos, camera);
      }
    }
    // Çakma dizisi
    if (this._boltTimer > 0) {
      this._boltTimer -= dt;
      this._seqT += dt;
      let v = 0;
      for (let i = 0; i < this._flashSeq.length - 1; i++) {
        const a = this._flashSeq[i];
        const b = this._flashSeq[i + 1];
        if (this._seqT >= a.t && this._seqT <= b.t) {
          v = a.v + (b.v - a.v) * ((this._seqT - a.t) / (b.t - a.t));
          break;
        }
      }
      this.flash = v;
      this.bolt.visible = v > 0.3;
      this.boltMat.opacity = Math.min(1, v * 1.4);
    } else {
      this.flash = 0;
      this.bolt.visible = false;
    }
  }

  dispose() {
    this.scene.remove(this.rain);
    this.rain.geometry.dispose();
    this.rainMat.dispose();
    this.bolt.traverse((o) => o.geometry?.dispose());
    this.scene.remove(this.bolt);
    this.boltMat.dispose();
  }
}
