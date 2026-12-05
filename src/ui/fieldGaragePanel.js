import { icon } from './icons.js';

// Saha Garajı paneli (sefer ortasında): araç değiştir, parça tak/çıkar/satın al, bakım.
// Yalnızca DOM çizer; tüm kararlar main.js'teki geri çağırmalarla verilir.

const COST_META = {
  parts: { icon: 'parts', name: 'Parça' },
  scrap: { icon: 'scrap', name: 'Tamir' },
  battery: { icon: 'battery', name: 'Enerji' },
  medkit: { icon: 'medkit', name: 'Medkit' },
};

export function formatCost(cost, inv) {
  const chips = Object.keys(COST_META)
    .filter((k) => cost && cost[k] > 0)
    .map((k) => {
      const ok = (inv?.[k] || 0) >= cost[k];
      return `<span class="fg-cost ${ok ? 'ok' : 'no'}">${icon(COST_META[k].icon, 11)}${cost[k]}</span>`;
    });
  return chips.length ? chips.join('') : '<span class="fg-cost free">ÜCRETSİZ</span>';
}

export class FieldGaragePanel {
  constructor({ onClose, onSwap, onUpgrade, onService }) {
    this.cb = { onClose, onSwap, onUpgrade, onService };
    const el = document.createElement('div');
    el.className = 'fg-overlay hidden';
    el.innerHTML = `
      <div class="fg-panel lp-card">
        <header class="fg-head">
          <div class="fg-title-wrap">
            <span class="fg-tag">${icon('wrench', 14)} KONTROL NOKTASI</span>
            <h2 class="fg-title">SAHA GARAJI</h2>
            <p class="fg-sub">Sürü bekliyor — zaman durdu. Aracını hazırla, sonra bas gaza.</p>
          </div>
          <div class="fg-wallet"></div>
        </header>
        <div class="fg-status"></div>
        <div class="fg-tabs" role="tablist">
          <button type="button" data-tab="cars" class="is-on">ARAÇLAR</button>
          <button type="button" data-tab="mods">GELİŞTİRMELER</button>
          <button type="button" data-tab="service">BAKIM</button>
        </div>
        <div class="fg-list"></div>
        <footer class="fg-foot">
          <span class="fg-hint"><span class="lp-kbd">ESC</span> / <span class="lp-kbd">F</span> çık · <span class="lp-kbd">1</span><span class="lp-kbd">2</span><span class="lp-kbd">3</span> sekme</span>
          <button type="button" class="fg-go">YOLA DEVAM ${icon('car', 15)}</button>
        </footer>
      </div>`;
    document.body.appendChild(el);
    this.el = el;
    this.tab = 'cars';
    el.querySelector('.fg-go').addEventListener('click', () => this.cb.onClose?.());
    el.querySelectorAll('.fg-tabs button').forEach((b) =>
      b.addEventListener('click', () => {
        this.setTab(b.dataset.tab);
      })
    );
    el.querySelector('.fg-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn || btn.disabled) return;
      const { act, id } = btn.dataset;
      if (act === 'swap') this.cb.onSwap?.(id);
      else if (act === 'mod') this.cb.onUpgrade?.(id);
      else if (act === 'svc') this.cb.onService?.(id);
    });
  }

  get open() {
    return !this.el.classList.contains('hidden');
  }

  show(data) {
    this.tab = 'cars';
    this.el.classList.remove('hidden');
    this.render(data);
  }

  hide() {
    this.el.classList.add('hidden');
  }

  setTab(tab) {
    if (!['cars', 'mods', 'service'].includes(tab)) return;
    this.tab = tab;
    if (this._data) this.render(this._data);
  }

  render(data) {
    this._data = data;
    const el = this.el;
    el.querySelectorAll('.fg-tabs button').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === this.tab));
    const inv = data.inventory;
    el.querySelector('.fg-wallet').innerHTML = Object.keys(COST_META)
      .map((k) => `<span class="fg-pill" title="${COST_META[k].name}">${icon(COST_META[k].icon, 13)}<b>${inv[k] || 0}</b></span>`)
      .join('');
    const st = data.status;
    const bar = (label, v, max, color) =>
      `<div class="fg-bar"><span>${label}</span><i><b style="width:${Math.round((100 * v) / Math.max(1, max))}%;background:${color}"></b></i><em>${Math.round(v)}/${Math.round(max)}</em></div>`;
    el.querySelector('.fg-status').innerHTML = `
      <div class="fg-car-name">${icon('car', 16)} ${st.name}<small>${st.seats} koltuk · ${st.passengers} yolcu</small></div>
      ${bar('GÖVDE', st.hull, st.maxHull, 'var(--lp-ochre)')}
      ${bar('ENERJİ', st.battery, st.maxBattery, 'var(--lp-teal)')}
      ${bar('NİTRO', st.nitro, st.maxNitro, '#38bdf8')}`;

    const list = el.querySelector('.fg-list');
    let html = '';
    if (this.tab === 'cars') {
      html = data.vehicles
        .map((v) => {
          const stats = `<span class="fg-chip">${v.speedKmh} KM/S</span><span class="fg-chip">${v.hull} GÖVDE</span><span class="fg-chip">${v.seats} KİŞİ</span>`;
          let right;
          if (v.state === 'current') right = '<span class="fg-badge on">KULLANIMDA</span>';
          else
            right = `<div class="fg-cost-row">${v.state === 'owned' ? '<span class="fg-cost free">SENİN</span>' : formatCost(v.cost, inv)}</div>
              <button type="button" data-act="swap" data-id="${v.id}" ${v.reason ? 'disabled' : ''}>${v.reason || (v.state === 'owned' ? 'DEĞİŞTİR' : 'ÖDÜNÇ AL')}</button>`;
          return `<div class="fg-item ${v.state === 'current' ? 'is-current' : ''}">
            <div class="fg-item-main"><div class="fg-item-name">${v.name}${v.state === 'borrow' ? ' <small>· bu sefer için</small>' : ''}</div>
            <div class="fg-item-desc">${v.desc}</div><div class="fg-chips">${stats}</div></div>
            <div class="fg-item-side">${right}</div></div>`;
        })
        .join('');
    } else if (this.tab === 'mods') {
      html = data.upgrades
        .map((u) => {
          let right;
          if (u.state === 'on') right = `<button type="button" data-act="mod" data-id="${u.id}" class="ghost">SÖK</button>`;
          else if (u.state === 'off') right = `<button type="button" data-act="mod" data-id="${u.id}">TAK</button>`;
          else
            right = `<div class="fg-cost-row">${formatCost(u.cost, inv)}</div><button type="button" data-act="mod" data-id="${u.id}" ${u.affordable ? '' : 'disabled'}>${u.affordable ? 'SATIN AL' : 'EKSİK'}</button>`;
          return `<div class="fg-item ${u.state === 'on' ? 'is-current' : ''}">
            <span class="fg-ico">${icon(u.icon, 18)}</span>
            <div class="fg-item-main"><div class="fg-item-name">${u.name} ${u.badge ? `<span class="fg-chip">${u.badge}</span>` : ''}</div>
            <div class="fg-item-desc">${u.desc}</div></div>
            <div class="fg-item-side">${u.state === 'on' ? '<span class="fg-badge on">TAKILI</span>' : ''}${right}</div></div>`;
        })
        .join('');
    } else {
      html = data.services
        .map(
          (s) => `<div class="fg-item ${s.highlight ? 'is-free' : ''}">
            <span class="fg-ico">${icon(s.icon, 18)}</span>
            <div class="fg-item-main"><div class="fg-item-name">${s.title}</div><div class="fg-item-desc">${s.desc}</div></div>
            <div class="fg-item-side"><div class="fg-cost-row">${formatCost(s.cost, inv)}</div>
            <button type="button" data-act="svc" data-id="${s.id}" ${s.reason ? 'disabled' : ''}>${s.reason || 'YAP'}</button></div></div>`
        )
        .join('');
    }
    list.innerHTML = html;
  }
}
