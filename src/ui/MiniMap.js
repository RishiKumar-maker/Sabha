// MiniMap.js
// Shows only YOU and YOUR tasks. Showing other kids would defeat the fog.
import { WORLD_W, WORLD_H, BELL, HOUSES, LOW_WALLS } from '../game/Map.js';
import { TASK_SPOTS } from '../game/Tasks.js';

const S = 0.1;   // 1280 x 960 becomes 128 x 96

export class MiniMap {
  constructor(parent) {
    const canvas = document.createElement('canvas');
    canvas.className = 'minimap';
    canvas.width = WORLD_W * S;
    canvas.height = WORLD_H * S;
    parent.append(canvas);
    this.g = canvas.getContext('2d');
  }

  draw(me, taskIds) {
    const g = this.g;
    const box = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x * S, y * S, w * S, h * S); };
    const dot = (color, p, r) => { g.fillStyle = color; g.beginPath(); g.arc(p.x * S, p.y * S, r, 0, 7); g.fill(); };
    box('#4f6f35', 0, 0, WORLD_W, WORLD_H);
    box('#b48f5e', BELL.x - 36, 0, 72, WORLD_H);
    box('#b48f5e', 0, BELL.y - 36, WORLD_W, 72);
    for (const b of [...HOUSES, ...LOW_WALLS]) box('#7a4a2e', b.x, b.y, b.w, b.d);
    dot('#e3b23c', BELL, 4);
    for (const id of taskIds) dot('#ff7a3d', TASK_SPOTS[id], 3.5);
    dot('#fff', me, 4);
  }
}
