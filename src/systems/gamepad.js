// Gamepad desteği: standart düzendeki kolu okuyup oyunun zaten dinlediği klavye olaylarına çevirir.
// Böylece sürüş, yetenekler, diyaloglar ve menüler ayrı kod yolu olmadan kolla da çalışır.
//   RT/LT: gaz/fren · Sol çubuk: direksiyon/yürüme · A: drift/kaçınma · B: in/bin · X: etkileşim (F)
//   Y: korna (1) · LB: nitro · RB: enerji (2) · Back: kamera · Start: duraklat · D-pad ↑: öğreticiyi atla

const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13 };

export class GamepadInput {
  constructor(game) {
    this.game = game;
    this.pressed = new Map(); // code → bool (bizim bastığımız sanal tuşlar)
    this.index = null;
    window.addEventListener('gamepadconnected', (e) => {
      this.index = e.gamepad.index;
      game.showToast?.(`Oyun kolu bağlandı: RT gaz · LT fren · A drift · B in/bin · X etkileşim · LB nitro`, 'car');
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this.index) {
        this.index = null;
        this._releaseAll();
      }
    });
  }

  _pad() {
    if (this.index === null || !navigator.getGamepads) return null;
    return navigator.getGamepads()[this.index] || null;
  }

  _emit(code, down) {
    const was = !!this.pressed.get(code);
    if (was === down) return;
    this.pressed.set(code, down);
    const key = code === 'Space' ? ' ' : code === 'Enter' ? 'Enter' : code === 'Escape' ? 'Escape' : code.replace(/^Key|^Digit/, '').toLowerCase();
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key, bubbles: true }));
  }

  _releaseAll() {
    for (const [code, down] of this.pressed) if (down) this._emit(code, false);
  }

  /** A tuşu duruma göre: menüde Enter, bitişte yeniden başla, oyunda Space */
  _codeForA(state) {
    if (state === 'title') return 'Enter';
    if (state === 'ended') return 'KeyR';
    if (state === 'fieldGarage') return 'Enter';
    return 'Space';
  }

  update() {
    const p = this._pad();
    if (!p) return;
    const b = (i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.3);
    const ax = p.axes[0] || 0;
    const ay = p.axes[1] || 0;
    const state = this.game.state;
    this._emit('KeyW', b(BTN.RT) || ay < -0.5);
    this._emit('KeyS', b(BTN.LT) || ay > 0.5);
    this._emit('KeyA', ax < -0.35);
    this._emit('KeyD', ax > 0.35);
    // A'nın kodu durumla değişebilir: önce eski kodu bırak
    const aCode = this._codeForA(state);
    if (this._aCode && this._aCode !== aCode) this._emit(this._aCode, false);
    this._aCode = aCode;
    this._emit(aCode, b(BTN.A));
    this._emit('KeyE', b(BTN.B));
    this._emit('KeyF', b(BTN.X));
    this._emit('Digit1', b(BTN.Y));
    this._emit('ShiftLeft', b(BTN.LB));
    this._emit('Digit2', b(BTN.RB));
    this._emit('KeyC', b(BTN.BACK));
    this._emit('Escape', b(BTN.START));
    this._emit('KeyT', b(BTN.UP));
    this._emit('KeyB', b(BTN.DOWN));
  }

  rumble(strength = 0.5, ms = 90) {
    const p = this._pad();
    const act = p?.vibrationActuator;
    if (!act?.playEffect) return;
    act
      .playEffect('dual-rumble', {
        duration: ms,
        strongMagnitude: Math.min(1, strength),
        weakMagnitude: Math.min(1, strength * 0.7),
      })
      .catch(() => {});
  }
}
