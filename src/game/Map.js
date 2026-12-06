// Map.js
// The courtyard layout and the collision maths.
// There is NO Phaser code in this file on purpose: from Stage 2 the host's
// game logic (HostState.js) imports it too, to decide where players can walk.

import { CONFIG } from '../config.js';

const T = CONFIG.TILE;
export const WORLD_W = CONFIG.MAP_W_TILES * T;   // 1280 px
export const WORLD_H = CONFIG.MAP_H_TILES * T;   // 960 px

// ---------- The bell and the meeting circle (centre of the courtyard) ----------
export const BELL = { x: WORLD_W / 2, y: WORLD_H / 2 };
export const MEETING_RADIUS = 130;

// ---------- 8 spawn points in a ring around the bell ----------
export const SPAWNS = [];
for (let i = 0; i < 8; i++) {
  const angle = -Math.PI / 2 + (i * Math.PI * 2) / 8;   // start at the top, go clockwise
  SPAWNS.push({
    x: Math.round(BELL.x + Math.cos(angle) * 90),
    y: Math.round(BELL.y + Math.sin(angle) * 90),
  });
}

// ---------- Outer mud walls (one tile thick, painted flat on the ground) ----------
export const BORDER = T;
const BORDER_RECTS = [
  { x: 0, y: 0, w: WORLD_W, h: BORDER },                    // top
  { x: 0, y: WORLD_H - BORDER, w: WORLD_W, h: BORDER },     // bottom
  { x: 0, y: 0, w: BORDER, h: WORLD_H },                    // left
  { x: WORLD_W - BORDER, y: 0, w: BORDER, h: WORLD_H },     // right
];

// ---------- Tall boxes: houses and low compound walls ----------
// x,y = top-left corner of the FOOTPRINT on the ground, w = width, d = depth,
// tall = how high the box rises on screen (this is the 2.5D trick).
function house(tx, ty, tw, th, roof, wall) {
  return { x: tx * T, y: ty * T, w: tw * T, d: th * T, tall: 48, roof, wall };
}
export const HOUSES = [
  house(4, 5, 8, 4, 0xb5532f, 0xe9cf9f),
  house(29, 5, 7, 4, 0xa8452a, 0xf0d9a8),
  house(5, 21, 6, 4, 0xc2693a, 0xe5c493),
  house(28, 21, 8, 4, 0x9c4a2e, 0xead2a2),
];
export const LOW_WALLS = [
  { x: 400, y: 192, w: 176, d: 24, tall: 26 },   // top-left "L"
  { x: 400, y: 216, w: 24, d: 88, tall: 26 },
  { x: 704, y: 744, w: 176, d: 24, tall: 26 },   // bottom-right "L" (mirror image)
  { x: 856, y: 656, w: 24, d: 88, tall: 26 },
];

// ---------- Props: [x, y] is the spot where the object touches the ground ----------
export const TREES = [
  [80, 110], [70, 340], [215, 420], [330, 520], [90, 600], [250, 620], [80, 860],
  [330, 830], [440, 90], [560, 140], [760, 120], [870, 100], [1190, 100], [1200, 330],
  [1060, 430], [940, 520], [1190, 600], [880, 640], [500, 800], [720, 850], [420, 890],
  [880, 880], [1190, 860], [350, 310], [1000, 330], [560, 660], [740, 650], [720, 260],
];
export const CARTS = [[400, 420], [880, 380]];
export const WELLS = [[420, 640]];

// ---------- Collision rectangles ----------
// Props only block movement with a small box at their base (the trunk, the wheels...).
// That is why a kid can stand "behind" a tree's leaves.
const TREE_BASE = { w: 18, h: 12 };
const CART_BASE = { w: 64, h: 24 };
const WELL_BASE = { w: 40, h: 20 };
const BELL_BASE = { w: 18, h: 12 };
const baseRect = (x, y, s) => ({ x: x - s.w / 2, y: y - s.h, w: s.w, h: s.h });

export const COLLIDERS = [
  ...BORDER_RECTS,
  ...HOUSES.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.d })),
  ...LOW_WALLS.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.d })),
  ...TREES.map(([x, y]) => baseRect(x, y, TREE_BASE)),
  ...CARTS.map(([x, y]) => baseRect(x, y, CART_BASE)),
  ...WELLS.map(([x, y]) => baseRect(x, y, WELL_BASE)),
  baseRect(BELL.x, BELL.y, BELL_BASE),
];

// ---------- Movement with collision ----------
// Moves a circle (the kid's feet) by dx,dy and pushes it out of anything it touches.
// Because we push straight out, kids SLIDE along walls instead of getting stuck.
// Returns the new { x, y }.
export function moveCircle(x, y, dx, dy, r) {
  x += dx;
  y += dy;

  for (let pass = 0; pass < 2; pass++) {          // 2 passes sort out tight corners
    for (const c of COLLIDERS) {
      // Closest point on this rectangle to the circle's centre
      const nearX = Math.max(c.x, Math.min(x, c.x + c.w));
      const nearY = Math.max(c.y, Math.min(y, c.y + c.h));
      const ox = x - nearX;
      const oy = y - nearY;
      const dist2 = ox * ox + oy * oy;
      if (dist2 >= r * r) continue;               // not touching

      if (dist2 > 1e-6) {
        // Touching from outside: push away along the line from the rectangle
        const dist = Math.sqrt(dist2);
        x += (ox / dist) * (r - dist);
        y += (oy / dist) * (r - dist);
      } else {
        // Centre is inside the rectangle (very rare): leave through the nearest side
        const toLeft = x - c.x, toRight = c.x + c.w - x;
        const toTop = y - c.y, toBottom = c.y + c.h - y;
        const m = Math.min(toLeft, toRight, toTop, toBottom);
        if (m === toLeft) x = c.x - r;
        else if (m === toRight) x = c.x + c.w + r;
        else if (m === toTop) y = c.y - r;
        else y = c.y + c.h + r;
      }
    }
  }

  // Never leave the world
  x = Math.max(r, Math.min(WORLD_W - r, x));
  y = Math.max(r, Math.min(WORLD_H - r, y));
  return { x, y };
}
