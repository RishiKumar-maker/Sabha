// Sight.js
// Line of sight and the fog. Each screen works this out for itself from positions it already has.
import { CONFIG } from '../config.js';
import { WORLD_W, WORLD_H, COLLIDERS } from './Map.js';

const BLOCKERS = COLLIDERS.slice(0, -1);   // everything solid except the bell (the last one)
const S = 0.25;        // the fog is drawn small and stretched: cheap, with soft edges
const RAYS = 180;
const PEEK = 8;        // light reaches this far into a wall, so you can see its face

// Distance along the ray (dx, dy are a unit vector) to rectangle r, or Infinity if it misses
function hit(x, y, dx, dy, r) {
  const ax = (r.x - x) / dx, bx = (r.x + r.w - x) / dx;
  const ay = (r.y - y) / dy, by = (r.y + r.h - y) / dy;
  const near = Math.max(Math.min(ax, bx), Math.min(ay, by), 0);
  const far = Math.min(Math.max(ax, bx), Math.max(ay, by));
  return far >= near ? near : Infinity;
}

export function canSee(x, y, tx, ty) {
  const d = Math.hypot(tx - x, ty - y);
  if (d > CONFIG.SIGHT_RADIUS) return false;
  if (d < 1) return true;
  return BLOCKERS.every((r) => hit(x, y, (tx - x) / d, (ty - y) / d, r) >= d);
}

export class Fog {
  constructor(scene) {
    this.tex = scene.textures.exists('fog') ? scene.textures.get('fog')
      : scene.textures.createCanvas('fog', WORLD_W * S, WORLD_H * S);
    this.image = scene.add.image(0, 0, 'fog').setOrigin(0, 0).setScale(1 / S).setDepth(90000);
    this.last = '';
  }

  update(x, y, on) {
    this.image.setVisible(on);
    const key = `${Math.round(x)},${Math.round(y)}`;
    if (!on || key === this.last) return;            // standing still: nothing to redraw
    this.last = key;
    const g = this.tex.context;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, WORLD_W * S, WORLD_H * S);
    g.fillStyle = `rgba(24, 14, 34, ${CONFIG.FOG_ALPHA})`;
    g.fillRect(0, 0, WORLD_W * S, WORLD_H * S);
    g.globalCompositeOperation = 'destination-out';  // now cut out what we can see
    g.fillStyle = '#000';
    g.beginPath();
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2;
      const dx = Math.cos(a), dy = Math.sin(a);
      let d = CONFIG.SIGHT_RADIUS;
      for (const r of BLOCKERS) d = Math.min(d, hit(x, y, dx, dy, r) + PEEK);
      g.lineTo((x + dx * d) * S, (y + dy * d) * S);
    }
    g.fill();
    this.tex.refresh();
  }
}
