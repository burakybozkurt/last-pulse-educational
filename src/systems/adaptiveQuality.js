// Uyarlanabilir kalite: oyun sırasında ölçülen kare süresine göre grafik kalitesini kademeli düşürür.
// Jüri bilgisayarı zayıf olsa bile demonun takılmaması için. Asla otomatik olarak yükseltmez.
//
// Basamaklar: high → medium → low → low + düşük çözünürlük (pixelRatio 0.8 → 0.67)
export class AdaptiveQuality {
  constructor({ onDowngrade, targetFps = 42, windowSec = 2.5, warmupSec = 4 } = {}) {
    this.onDowngrade = onDowngrade;
    this.targetFrameMs = 1000 / targetFps;
    this.windowSec = windowSec;
    this.warmupSec = warmupSec;
    this.enabled = true;
    this.reset();
  }

  reset() {
    this._accum = 0;
    this._frames = 0;
    this._warm = this.warmupSec;
  }

  /** @param {number} realDtSec gerçek (kırpılmamış) kare süresi  @param {boolean} active oyun oynanıyor mu */
  sample(realDtSec, active) {
    if (!this.enabled) return;
    if (!active) {
      // Menü/duraklatma sonrası ilk saniyeler shader derleme takılmaları içerir, sayma.
      this._warm = Math.max(this._warm, 1.5);
      this._accum = 0;
      this._frames = 0;
      return;
    }
    if (this._warm > 0) {
      this._warm -= realDtSec;
      return;
    }
    // Sekme arka plana alınınca gelen dev kareleri yok say
    if (realDtSec > 0.5) return;
    this._accum += realDtSec;
    this._frames++;
    if (this._accum < this.windowSec) return;
    const avgMs = (this._accum / this._frames) * 1000;
    this._accum = 0;
    this._frames = 0;
    if (avgMs > this.targetFrameMs) {
      const changed = this.onDowngrade ? this.onDowngrade(avgMs) : false;
      // Bir düşüşten sonra etkisini görmek için bekle; düşürülecek basamak kalmadıysa dur.
      if (changed) this._warm = 3;
      else this.enabled = false;
    }
  }
}
