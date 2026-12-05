import * as THREE from 'three';

// Kamera ile odak noktası arasına giren nesneleri (ağaç tacı, direk, çatı kirişi) geçici olarak gizler.
// Diyalog kamerası ve garaj yörünge kamerası için kullanılır; arazi/dağ gibi büyük yüzeyler ve
// instanced (toplu çizilen) nesneler dokunulmadan bırakılır.
export class OcclusionClearer {
  constructor({ maxRadius = 22 } = {}) {
    this.maxRadius = maxRadius;
    this.hidden = new Set();
    this._ray = new THREE.Raycaster();
    this._dir = new THREE.Vector3();
    this._tgt = new THREE.Vector3();
    this._side = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._timer = 0;
    this._hits = [];
  }

  _eligible(obj, exclude) {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return false;
    if (!obj.visible) return false;
    if (obj.userData && (obj.userData.isTerrain || obj.userData.noOcclusionHide)) return false;
    const geo = obj.geometry;
    if (!geo) return false;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const s = obj.matrixWorld.getMaxScaleOnAxis();
    if (geo.boundingSphere.radius * s > this.maxRadius) return false;
    for (let p = obj; p; p = p.parent) {
      if (exclude && exclude.has(p)) return false;
    }
    return true;
  }

  /**
   * @param {THREE.Vector3} eye kamera konumu
   * @param {THREE.Vector3} target odak (ör. NPC göğsü / araç merkezi)
   * @param {THREE.Object3D[]} roots taranacak kökler
   * @param {object} opts { exclude:Set<Object3D>, spread:number (yan ışın açıklığı, m), sticky:boolean }
   */
  update(eye, target, roots, opts = {}) {
    const { exclude = null, spread = 0.7, sticky = false, interval = 0.12, dt = 0.016, endPad = 0.45, camera = null } = opts;
    // Sprite'lar (toz, efekt) raycast için kamera ister; verilmezse sahnedeki sprite'lar hata fırlatır
    this._ray.camera = camera || this._fallbackCam || (this._fallbackCam = new THREE.PerspectiveCamera());
    this._timer -= dt;
    if (this._timer > 0) return;
    this._timer = interval;

    const nowHit = new Set();
    this._dir.subVectors(target, eye);
    const dist = this._dir.length();
    if (dist < 0.3) return;
    this._side.crossVectors(this._dir, this._up).normalize();

    const offsets = [
      [0, 0],
      [spread, 0],
      [-spread, 0],
      [0, spread * 1.2],
      [0, -spread * 0.6],
    ];
    for (const [sx, sy] of offsets) {
      this._tgt.copy(target).addScaledVector(this._side, sx);
      this._tgt.y += sy;
      this._dir.subVectors(this._tgt, eye);
      const d = this._dir.length();
      this._dir.multiplyScalar(1 / d);
      this._ray.set(eye, this._dir);
      this._ray.near = 0.05;
      this._ray.far = Math.max(0.1, d - endPad);
      this._hits.length = 0;
      this._ray.intersectObjects(roots, true, this._hits);
      for (const h of this._hits) {
        if (this._eligible(h.object, exclude) || this.hidden.has(h.object)) nowHit.add(h.object);
      }
    }

    for (const o of nowHit) {
      o.visible = false; // dünya culling'i tekrar açmış olabilir, her turda zorla
      this.hidden.add(o);
    }
    if (sticky) {
      for (const o of this.hidden) o.visible = false;
    }
    if (!sticky) {
      for (const o of Array.from(this.hidden)) {
        if (!nowHit.has(o)) {
          // Hâlâ arada mı kontrol etmek için görünür yapmadan tekrar test etmeyiz; bir sonraki
          // turda yeniden çarparsa tekrar gizlenir (yörünge kamerası için yeterli).
          o.visible = true;
          this.hidden.delete(o);
        }
      }
    }
  }

  restoreAll() {
    for (const o of this.hidden) o.visible = true;
    this.hidden.clear();
    this._timer = 0;
  }
}
