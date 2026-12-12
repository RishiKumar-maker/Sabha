// Movement.js
// THE movement rule. The host uses it to move every player, and each player's own
// browser uses it to predict their own movement. Because both sides run exactly the
// same function, their answers match, so the kid doesn't "rubber-band" back.
// No Phaser code here.

import { CONFIG } from '../config.js';
import { moveCircle } from './Map.js';

const MAX_STEP = 6;   // px. Long moves are cut into small steps so nobody can tunnel through a wall

// Move from (x, y) holding direction (dx, dy) for dtMs milliseconds.
// dx, dy are each -1..1 (length at most 1). Returns the new { x, y }.
export function applyMove(x, y, dx, dy, dtMs) {
  const dist = Math.hypot(dx, dy) * CONFIG.PLAYER_SPEED * (dtMs / 1000);
  if (!(dist > 0)) return { x, y };

  const steps = Math.ceil(dist / MAX_STEP);
  const stepX = (dx * CONFIG.PLAYER_SPEED * (dtMs / 1000)) / steps;
  const stepY = (dy * CONFIG.PLAYER_SPEED * (dtMs / 1000)) / steps;

  let px = x;
  let py = y;
  for (let i = 0; i < steps; i++) {
    const p = moveCircle(px, py, stepX, stepY, CONFIG.PLAYER_RADIUS);
    px = p.x;
    py = p.y;
  }
  return { x: px, y: py };
}
