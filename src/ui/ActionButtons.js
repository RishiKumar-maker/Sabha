// ActionButtons.js
// The round buttons on the right side of the screen:
//   Tag    (only the It)         - ring fills while it recharges
//   Report (everyone living)     - glows when a frozen statue is within reach
//   Ring   (everyone living)     - the emergency bell: once per game, locked for the first 20 seconds
// Use/Task joins in Stage 5.
//
// Each button sits in a ring. For Tag the ring is the cooldown; for Ring it fills during the first
// 20 seconds. A ring that is full means "ready", and a pulsing button means "you could use it right now".

const BUTTONS = [
  { name: 'tag', label: 'Tag', big: true },
  { name: 'task', label: 'Use' },
  { name: 'report', label: 'Report' },
  { name: 'bell', label: 'Ring' },
];

export class ActionButtons {
  // handlers = { onTag, onReport, onBell }
  constructor(root, handlers) {
    this.el = document.createElement('div');
    this.el.className = 'actions';
    this.rings = {};
    this.last = {};                                       // what we drew last time (skip needless updates)

    for (const b of BUTTONS) {
      const ring = document.createElement('div');
      ring.className = `action-ring ${b.big ? '' : 'small'}`;
      ring.hidden = true;
      const btn = document.createElement('button');
      btn.className = 'action-btn';
      btn.textContent = b.label;
      btn.setAttribute('aria-label', b.label);
      // pointerdown reacts the moment a finger lands, which feels better than waiting for a "click"
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        handlers[`on${b.name[0].toUpperCase()}${b.name.slice(1)}`]();
      });
      if (b.name === 'task') {                            // Use is HELD, so letting go matters
        for (const type of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(type, () => handlers.onTaskEnd());
      }
      ring.append(btn);
      this.el.append(ring);
      this.rings[b.name] = ring;
    }
    root.appendChild(this.el);
  }

  // name: 'tag' | 'report' | 'bell'.  visible: show it at all?  progress: 0..1 (1 = ready).  lit: usable right now
  set(name, { visible, progress = 1, lit = false }) {
    const state = `${visible}|${progress.toFixed(2)}|${lit}`;
    if (state === this.last[name]) return;
    this.last[name] = state;
    const ring = this.rings[name];
    ring.hidden = !visible;
    ring.style.setProperty('--p', progress.toFixed(2));
    ring.classList.toggle('ready', progress >= 1);
    ring.classList.toggle('lit', lit);
  }

  hideAll() {
    for (const name of Object.keys(this.rings)) this.set(name, { visible: false });
  }

  // A quick wiggle that says "not now"
  shake(name) {
    const ring = this.rings[name];
    ring.classList.remove('shake');
    void ring.offsetWidth;                                // forces the browser to restart the animation
    ring.classList.add('shake');
  }

  destroy() {
    this.el.remove();
  }
}
