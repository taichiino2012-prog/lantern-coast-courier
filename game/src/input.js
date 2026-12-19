// Keyboard and mouse. Arrows or WASD fly, Shift/Ctrl (or R/F) work the
// throttle, Space drops the parcel, C swaps chase/cockpit, P pauses,
// M mutes, Enter starts and restarts. Holding the mouse and dragging
// steers gently for players who prefer it.

export class Input {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.onAction = onAction;
    this.mouse = { down: false, dx: 0, dy: 0, x: 0, y: 0 };
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === ' ' || k === 'enter') this.onAction(k === ' ' ? 'drop' : 'confirm');
        else if (k === 'c') this.onAction('camera');
        else if (k === 'p' || k === 'escape') this.onAction('pause');
        else if (k === 'm') this.onAction('mute');
        else if (k === 'h') this.onAction('help');
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.onAction('pointer');
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    window.addEventListener('pointermove', (e) => {
      if (!this.mouse.down) return;
      this.mouse.dx += e.clientX - this.mouse.x;
      this.mouse.dy += e.clientY - this.mouse.y;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
  }

  controls() {
    const k = this.keys;
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (k.has('arrowup') || k.has('w')) pitch -= 1;    // push: nose down
    if (k.has('arrowdown') || k.has('s')) pitch += 1;  // pull: nose up
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (k.has('shift') || k.has('r') || k.has('+') || k.has('=')) throttleDelta += 1;
    if (k.has('control') || k.has('f') || k.has('-') || k.has('_')) throttleDelta -= 1;
    // Mouse drag adds a gentle, decaying steer on top of the keys.
    roll += Math.max(-0.8, Math.min(0.8, this.mouse.dx / 160));
    pitch += Math.max(-0.8, Math.min(0.8, this.mouse.dy / 160));
    this.mouse.dx *= 0.72;
    this.mouse.dy *= 0.72;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta,
    };
  }
}
