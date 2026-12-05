import { icon } from '../ui/icons.js';

// Başarımlar: localStorage'da kalıcı; açıldığında sağ üstte animasyonlu kart + ses.
const STORAGE_KEY = 'lp_achievements_v1';

export const ACHIEVEMENTS = [
  { id: 'first_blood', icon: 'zombie', title: 'İlk Kan', desc: 'İlk zombiyi araçla ez.' },
  { id: 'combo10', icon: 'combo', title: 'Kombo Ustası', desc: 'Arka arkaya 10 zombi ez.' },
  { id: 'speed_demon', icon: 'nitro', title: 'Hız Şeytanı', desc: '110 km/s hıza çık.' },
  { id: 'shake_off', icon: 'flip', title: 'Silkele!', desc: 'Kaputa yapışan bir Sıçrayanı fırlatıp at.' },
  { id: 'riot_down', icon: 'armor', title: 'Kalkan Kırıcı', desc: 'Zırhlı bir isyan zombisini indir.' },
  { id: 'mechanic', icon: 'wrench', title: 'Saha Tamircisi', desc: 'Saha Garajında araç değiştir ya da parça tak.' },
  { id: 'horde_100', icon: 'horde', title: 'Sürü Biçici', desc: 'Tek seferde 100 zombi indir.' },
  { id: 'rescuer', icon: 'seat', title: 'Kurtarıcı', desc: '3 kurtulanla tahliye ol.' },
  { id: 'evac', icon: 'extract', title: 'Son Nefes', desc: 'Tahliye Tepesi\'nden helikopterle kaç.' },
  { id: 'graduate', icon: 'check', title: 'Çaylak Değil', desc: 'Öğreticiyi baştan sona tamamla.' },
];

export class AchievementManager {
  constructor(sound) {
    this.sound = sound;
    this.unlocked = new Set();
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(raw)) raw.forEach((id) => this.unlocked.add(id));
    } catch {
      /* bozuk kayıt: yok say */
    }
    this.sessionNew = [];
    this._queue = [];
    this._showing = false;
    const el = document.createElement('div');
    el.className = 'lp-ach-stack';
    document.body.appendChild(el);
    this.stack = el;
  }

  has(id) {
    return this.unlocked.has(id);
  }

  /** Yeni açıldıysa true döner */
  unlock(id) {
    if (this.unlocked.has(id)) return false;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return false;
    this.unlocked.add(id);
    this.sessionNew.push(id);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.unlocked]));
    } catch {
      /* depolama kapalı */
    }
    this._queue.push(def);
    this._pump();
    return true;
  }

  _pump() {
    if (this._showing || !this._queue.length) return;
    const def = this._queue.shift();
    this._showing = true;
    const card = document.createElement('div');
    card.className = 'lp-ach';
    card.innerHTML = `<span class="lp-ach__ico">${icon(def.icon, 22)}</span>
      <span class="lp-ach__txt"><small>BAŞARIM AÇILDI · ${this.unlocked.size}/${ACHIEVEMENTS.length}</small><b>${def.title}</b><em>${def.desc}</em></span>`;
    this.stack.appendChild(card);
    this.sound?.playCheckpointUnlock?.();
    setTimeout(() => card.classList.add('is-out'), 3400);
    setTimeout(() => {
      card.remove();
      this._showing = false;
      this._pump();
    }, 3900);
  }

  /** Bitiş ekranı için: bu seferde açılanlar */
  takeSessionNew() {
    const list = this.sessionNew.map((id) => ACHIEVEMENTS.find((a) => a.id === id)).filter(Boolean);
    this.sessionNew = [];
    return list;
  }
}
