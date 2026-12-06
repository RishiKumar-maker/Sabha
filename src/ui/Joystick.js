// Joystick.js
// A floating touch joystick built from plain HTML elements.
// Touch the left half of the screen: the stick appears under your thumb.
// Drag to steer, lift to stop. It ignores the mouse, so desktop play is unaffected.
//
// Why HTML and not Phaser? Browsers handle several fingers at once on HTML
// elements, so later you can steer with one thumb and press Tag with the other.

import { CONFIG } from '../config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Joystick {
  constructor(root) {
    this.radius = CONFIG.JOYSTICK_RADIUS;
    this.deadzone = CONFIG.JOYSTICK_DEADZONE;

    // The game reads this every frame. x and y are each between -1 and 1.
    this.vector = { x: 0, y: 0 };

    this.pointerId = null;   // which finger is steering (null = nobody)
    this.cx = 0;             // where the stick's centre currently is (inside the zone)
    this.cy = 0;

    // Build: zone (catches touches) > base (the ring) > knob (the thumb)
    this.zone = document.createElement('div');
    this.zone.className = 'joy-zone';
    this.base = document.createElement('div');
    this.base.className = 'joy-base';
    this.base.style.width = this.base.style.height = `${this.radius * 2}px`;
    this.knob = document.createElement('div');
    this.knob.className = 'joy-knob';
    this.base.appendChild(this.knob);
    this.zone.appendChild(this.base);
    root.appendChild(this.zone);

    // Only show the idle ring on devices that have a touch screen
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    this.base.style.display = this.isTouch ? 'block' : 'none';

    // Same function objects are needed later to remove the listeners
    this.onDown = this.onDown.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onUp = this.onUp.bind(this);
    this.goHome = this.goHome.bind(this);

    this.zone.addEventListener('pointerdown', this.onDown);
    this.zone.addEventListener('pointermove', this.onMove);
    this.zone.addEventListener('pointerup', this.onUp);
    this.zone.addEventListener('pointercancel', this.onUp);
    window.addEventListener('resize', this.goHome);

    this.goHome();
  }

  // Put the ring back in its resting place (bottom-left)
  goHome() {
    if (this.pointerId !== null) return;               // don't move it under a thumb
    const margin = 30;
    this.place(this.radius + margin, this.zone.clientHeight - this.radius - margin);
  }

  // Move the ring so its centre is at (x, y) inside the zone
  place(x, y) {
    this.cx = x;
    this.cy = y;
    this.base.style.transform = `translate(${x - this.radius}px, ${y - this.radius}px)`;
  }

  onDown(e) {
    if (e.pointerType === 'mouse' || this.pointerId !== null) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    try { this.zone.setPointerCapture(e.pointerId); } catch (_) { /* finger already gone */ }

    // The stick appears where the thumb lands (kept fully inside the zone)
    const r = this.zone.getBoundingClientRect();
    const pad = this.radius + 8;
    this.place(
      clamp(e.clientX - r.left, pad, Math.max(pad, r.width - pad)),
      clamp(e.clientY - r.top, pad, Math.max(pad, r.height - pad))
    );
    this.base.style.display = 'block';
    this.base.classList.add('active');
    this.onMove(e);
  }

  onMove(e) {
    if (e.pointerId !== this.pointerId) return;
    const r = this.zone.getBoundingClientRect();
    const dx = e.clientX - r.left - this.cx;
    const dy = e.clientY - r.top - this.cy;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 0 ? dx / dist : 0;               // direction, length 1
    const ny = dist > 0 ? dy / dist : 0;

    // Slide the knob, but never further than the ring's edge
    const reach = Math.min(dist, this.radius);
    this.knob.style.transform = `translate(${nx * reach}px, ${ny * reach}px)`;

    // Turn the thumb distance into a 0..1 push, ignoring the small dead zone in the middle
    const push = reach / this.radius;
    if (push < this.deadzone) {
      this.vector.x = 0;
      this.vector.y = 0;
    } else {
      const power = (push - this.deadzone) / (1 - this.deadzone);
      this.vector.x = nx * power;
      this.vector.y = ny * power;
    }
  }

  onUp(e) {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.vector.x = 0;
    this.vector.y = 0;
    this.knob.style.transform = '';
    this.base.classList.remove('active');
    if (!this.isTouch) this.base.style.display = 'none';
    this.goHome();
  }

  destroy() {
    window.removeEventListener('resize', this.goHome);
    this.zone.remove();
  }
}
