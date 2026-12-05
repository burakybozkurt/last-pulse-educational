import * as THREE from 'three';
import { MeshBuilder, makeGradientTexture } from '../world/roadside.js';

// Görünür dev sürü: hordeZ çizgisinin arkasında yüzlerce zombiden oluşan, yolu boydan boya kaplayan
// yürüyen duvar. Yürüme animasyonu GPU'da (köşe shader'ı), geceleri kırmızı gözler parlar.
// Çizim maliyeti: 3 instanced mesh + toz bulutu sprite'ları.

const TAG = { body: 0, armL: 1, armR: 2, legL: 3, legR: 4, eye: 5 };

function buildZombieGeo(variant) {
  const b = new MeshBuilder(Math.random, { tags: true });
  const skins = [0x7d9a6a, 0x8f9c7a, 0x6f8a66];
  const shirts = [
    [0x5a4a6a, 0x3c4a5e],
    [0x7a3a2a, 0x4a3a2a],
    [0x4c5a3a, 0x2e3440],
  ];
  const skin = skins[variant % 3];
  const [shirt, pants] = shirts[variant % 3];
  // Bacaklar (kalça pivotu y=0.85)
  b.box(0.2, 0.85, 0.22, pants, { x: -0.13, y: 0.43, tag: TAG.legL });
  b.box(0.2, 0.85, 0.22, pants, { x: 0.13, y: 0.43, tag: TAG.legR });
  b.box(0.22, 0.1, 0.3, 0x2a2420, { x: -0.13, y: 0.05, z: -0.04, tag: TAG.legL });
  b.box(0.22, 0.1, 0.3, 0x2a2420, { x: 0.13, y: 0.05, z: -0.04, tag: TAG.legR });
  // Gövde (öne eğik), yırtık gömlek
  b.taperBox(0.54, 0.68, 0.3, shirt, { y: 1.2, z: -0.04, rx: 0.22, kx: 1.08, kzF: 1, kzB: 1, tag: TAG.body });
  b.box(0.2, 0.18, 0.02, skin, { x: 0.1, y: 1.08, z: -0.2, rx: 0.22, tag: TAG.body });
  // Baş (öne düşük) + gözler
  b.box(0.3, 0.32, 0.3, skin, { y: 1.68, z: -0.17, rx: 0.3, tag: TAG.body });
  b.box(0.32, 0.1, 0.32, 0x2a221c, { y: 1.85, z: -0.15, rx: 0.3, tag: TAG.body });
  b.box(0.06, 0.05, 0.03, 0xffd0c0, { x: -0.07, y: 1.7, z: -0.33, tag: TAG.eye, jitter: 0 });
  b.box(0.06, 0.05, 0.03, 0xffd0c0, { x: 0.07, y: 1.7, z: -0.33, tag: TAG.eye, jitter: 0 });
  // Kollar ileri uzanmış (omuz pivotu y=1.45)
  b.box(0.13, 0.13, 0.62, variant === 1 ? skin : shirt, { x: -0.33, y: 1.42, z: -0.36, rx: 0.12, tag: TAG.armL });
  b.box(0.13, 0.13, 0.62, shirt, { x: 0.33, y: 1.42, z: -0.36, rx: 0.2, tag: TAG.armR });
  b.box(0.11, 0.11, 0.16, skin, { x: -0.33, y: 1.38, z: -0.72, tag: TAG.armL });
  b.box(0.11, 0.11, 0.16, skin, { x: 0.33, y: 1.35, z: -0.73, tag: TAG.armR });
  return b.build({ aoHeight: 0.7, aoMin: 0.55 });
}

function makeHordeMaterial(uniforms) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uEyeGlow = uniforms.uEyeGlow;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aTag;
        attribute float aPhase;
        uniform float uTime;
        varying float vEye;
        vec3 rotX(vec3 p, vec3 pivot, float a) {
          vec3 q = p - pivot;
          float c = cos(a), s = sin(a);
          return vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c) + pivot;
        }`
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3(position);
        float spd = 6.2 + fract(aPhase * 3.17) * 2.6;
        float sw = sin(uTime * spd + aPhase);
        if (aTag > 2.5 && aTag < 4.5) {
          transformed = rotX(transformed, vec3(0.0, 0.85, 0.0), (aTag < 3.5 ? sw : -sw) * 0.55);
        } else if (aTag > 0.5 && aTag < 2.5) {
          float a = (aTag < 1.5 ? sw : -sw) * 0.22 + sin(uTime * 2.3 + aPhase * 1.7) * 0.18;
          transformed = rotX(transformed, vec3(0.0, 1.45, 0.0), a);
        }
        transformed.y += abs(sw) * 0.07;
        transformed.x += sin(uTime * 3.1 + aPhase * 2.0) * 0.07 * transformed.y;
        vEye = step(4.5, aTag);`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uEyeGlow;
        varying float vEye;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vEye * uEyeGlow * vec3(3.2, 0.32, 0.12);`
      );
  };
  mat.customProgramCacheKey = () => 'hordeWall_v1';
  return mat;
}

export class HordeWall {
  /**
   * @param {THREE.Scene} scene
   * @param {{ getTerrainHeight:Function, getRoadCenterX:Function, getTrailHalfWidth:Function, quality:string }} opts
   */
  constructor(scene, { getTerrainHeight, getRoadCenterX, getTrailHalfWidth, quality = 'medium' }) {
    this.scene = scene;
    this.getH = getTerrainHeight;
    this.getX = getRoadCenterX;
    this.getHalfW = getTrailHalfWidth;
    this.group = new THREE.Group();
    this.group.name = 'hordeWall';
    scene.add(this.group);
    this.uniforms = { uTime: { value: 0 }, uEyeGlow: { value: 0.3 } };
    this.mat = makeHordeMaterial(this.uniforms);
    this.time = 0;
    this.visible = false;
    this.depth = 58;

    const total = quality === 'high' ? 420 : quality === 'medium' ? 300 : 150;
    this.meshes = [];
    this.inst = []; // { mesh, idx, lat, back, phase, wob, scale }
    const per = Math.ceil(total / 3);
    for (let v = 0; v < 3; v++) {
      const geo = buildZombieGeo(v);
      const phases = new Float32Array(per);
      const mesh = new THREE.InstancedMesh(geo, this.mat, per);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < per; i++) {
        phases[i] = Math.random() * 100;
        // Öndekiler sık, arkadakiler seyrek: back = derinlik * r^1.5
        const back = this.depth * Math.pow(Math.random(), 1.5);
        this.inst.push({
          mesh,
          idx: i,
          lat: Math.random() * 2 - 1,
          back,
          phase: phases[i],
          wob: 0.6 + Math.random() * 1.4,
          scale: 0.88 + Math.random() * 0.3,
          yaw: (Math.random() - 0.5) * 0.7,
          latK: 1,
          y: 0,
          yT: 0,
        });
      }
      geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
    this._yCursor = 0;

    // Toz bulutu: sürünün kaldırdığı kahverengi pus
    this.dustTex = makeGradientTexture('pool');
    this.dust = [];
    const dustN = quality === 'low' ? 6 : 12;
    for (let i = 0; i < dustN; i++) {
      const m = new THREE.SpriteMaterial({
        map: this.dustTex,
        color: 0x8a7a66,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        fog: true,
      });
      const sp = new THREE.Sprite(m);
      sp.userData = { lat: Math.random() * 2 - 1, back: Math.random() * 22, life: Math.random(), rate: 0.12 + Math.random() * 0.1, size: 9 + Math.random() * 9 };
      this.group.add(sp);
      this.dust.push(sp);
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this.group.visible = false;
  }

  /**
   * @param {number} dt
   * @param {number} hordeZ sürünün ön hattı (oyuncunun arkasında, +z)
   * @param {THREE.Vector3} focusPos
   * @param {{ darkness?:number, active?:boolean, forceVisible?:boolean }} opts
   */
  update(dt, hordeZ, focusPos, { darkness = 0, active = true, forceVisible = false } = {}) {
    const gap = hordeZ - focusPos.z;
    const show = (active && gap < 150) || forceVisible;
    this.group.visible = show;
    this.visible = show;
    if (!show) return;
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uEyeGlow.value = 0.15 + darkness * 1.1;

    // Arazi yüksekliği pahalı olabilir: her karede örneklerin üçte birini yenile, arada yumuşat
    const n = this.inst.length;
    const slice = Math.ceil(n / 3);
    const start = this._yCursor;
    this._yCursor = (this._yCursor + slice) % n;

    const t = this.time;
    for (let k = 0; k < n; k++) {
      const it = this.inst[k];
      const z = hordeZ + it.back + Math.sin(t * 0.5 * it.wob + it.phase) * 1.2;
      const halfW = this.getHalfW(z);
      const band = halfW + 5 + it.back * 0.32;
      const roadX = this.getX(z);
      const wobX = Math.sin(t * 0.35 + it.phase * 1.3) * 0.6;
      let x = roadX + it.lat * it.latK * band + wobX;
      const inSlice = (k - start + n) % n < slice;
      if (inSlice || !it.init) {
        // Uçurum/dik yamaç üstüne çıkanları hemen yola doğru çek; düz zeminde yavaşça yeniden yayıl
        const roadY = this.getH(roadX, z);
        it.yT = this.getH(x, z);
        for (let tries = 0; tries < 6 && it.yT - roadY > 2.6 && it.latK > 0.08; tries++) {
          it.latK *= 0.6;
          x = roadX + it.lat * it.latK * band + wobX;
          it.yT = this.getH(x, z);
        }
        if (it.yT - roadY < 1.2 && it.latK < 1) it.latK = Math.min(1, it.latK + 0.03);
      }
      it.y = !it.init ? it.yT : it.y + (it.yT - it.y) * Math.min(1, dt * 8);
      it.init = true;
      this._p.set(x, it.y - 0.02, z);
      this._e.set(0, it.yaw + Math.sin(t * 0.8 + it.phase) * 0.15, 0);
      this._q.setFromEuler(this._e);
      const s = it.scale;
      this._s.set(s, s, s);
      this._m.compose(this._p, this._q, this._s);
      it.mesh.setMatrixAt(it.idx, this._m);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;

    // Toz
    const dustCol = darkness > 0.5 ? 0x3a3530 : 0x8a7a66;
    for (const sp of this.dust) {
      const u = sp.userData;
      u.life += dt * u.rate;
      if (u.life > 1) {
        u.life = 0;
        u.lat = Math.random() * 2 - 1;
        u.back = Math.random() * 24;
      }
      const z = hordeZ + u.back;
      const x = this.getX(z) + u.lat * (this.getHalfW(z) + 8);
      const y = this.getH(x, z) + 1.5 + u.life * 5;
      sp.position.set(x, y, z);
      const sc = u.size * (0.6 + u.life * 0.8);
      sp.scale.set(sc, sc * 0.6, 1);
      sp.material.color.setHex(dustCol);
      sp.material.opacity = Math.sin(u.life * Math.PI) * 0.32;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.meshes.forEach((m) => {
      m.geometry.dispose();
      m.dispose();
    });
    this.mat.dispose();
    this.dust.forEach((s) => s.material.dispose());
    this.dustTex.dispose();
  }
}
