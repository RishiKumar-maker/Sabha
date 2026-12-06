// PlaceholderArt.js
// Stage 1 has no image files. Instead we DRAW every picture with code once,
// at startup, and save it as a texture. Stage 6 swaps these for real sprites,
// and the rest of the game will not need to change because it only uses texture keys.

import { CONFIG } from '../config.js';
import { WORLD_W, WORLD_H, BELL, MEETING_RADIUS, BORDER, HOUSES, LOW_WALLS } from './Map.js';

// How the textures line up with the world (GameScene uses these too)
export const BOX_OVERHANG = 6;   // a roof sticks out this many px left and right of its footprint
export const BOX_SHADOW = 10;    // soft shadow strip painted under a house or wall
export const FOOT_PAD = 6;       // extra px below an object's "feet" inside its texture

// ---------- small helpers ----------

// A tiny seeded random number generator, so the ground looks the same every time.
function makeRandom(seed) {
  let a = seed;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Make a colour darker (factor < 1) or lighter (factor > 1)
function shade(color, factor) {
  const r = Math.min(255, Math.round(((color >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((color & 255) * factor));
  return (r << 16) | (g << 8) | b;
}

// Draw something with a Graphics object, then save it as a texture called `key`.
function bake(scene, key, width, height, draw) {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0, add: false });   // add:false = not shown on screen
  draw(g);
  g.generateTexture(key, width, height);
  g.destroy();
}

// Mud-brick pattern: rows of short vertical seams
function bricks(g, x, y, w, h, color, alpha) {
  g.lineStyle(1, color, alpha);
  for (let yy = y + 8; yy < y + h; yy += 8) g.lineBetween(x, yy, x + w, yy);
  for (let yy = y, row = 0; yy < y + h; yy += 8, row++) {
    for (let xx = x + (row % 2 ? 10 : 0); xx < x + w; xx += 20) {
      g.lineBetween(xx, yy, xx, Math.min(yy + 8, y + h));
    }
  }
}

// ---------- the ground (one big picture, drawn once) ----------
function makeGround(scene) {
  bake(scene, 'ground', WORLD_W, WORLD_H, (g) => {
    const rand = makeRandom(7);

    // Grass, with big soft light/dark patches
    g.fillStyle(0x7aa84c, 1);
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    for (let i = 0; i < 70; i++) {
      g.fillStyle(rand() < 0.5 ? 0x88b858 : 0x6c9a42, 0.45);
      g.fillEllipse(rand() * WORLD_W, rand() * WORLD_H, 80 + rand() * 140, 40 + rand() * 80);
    }

    // Two dirt lanes that cross in the middle
    g.fillStyle(0xc9a06a, 1);
    g.fillRect(BELL.x - 36, 0, 72, WORLD_H);
    g.fillRect(0, BELL.y - 36, WORLD_W, 72);
    for (let i = 0; i < 320; i++) {                 // little pebbles on the lanes
      const vertical = rand() < 0.5;
      const x = vertical ? BELL.x - 36 + rand() * 72 : rand() * WORLD_W;
      const y = vertical ? rand() * WORLD_H : BELL.y - 36 + rand() * 72;
      g.fillStyle(0xb08650, 0.7);
      g.fillCircle(x, y, 1 + rand() * 1.5);
    }

    // Meeting circle with a ring of stones
    g.fillStyle(0xdcb980, 1);
    g.fillCircle(BELL.x, BELL.y, MEETING_RADIUS);
    g.lineStyle(5, 0xa07a48, 1);
    g.strokeCircle(BELL.x, BELL.y, MEETING_RADIUS);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      g.fillStyle(0xa8a39a, 1);
      g.fillCircle(BELL.x + Math.cos(a) * (MEETING_RADIUS + 2), BELL.y + Math.sin(a) * (MEETING_RADIUS + 2), 5);
    }

    // Grass tufts (not on the lanes)
    for (let i = 0; i < 900; i++) {
      const x = rand() * WORLD_W;
      const y = rand() * WORLD_H;
      if (Math.abs(x - BELL.x) < 44 || Math.abs(y - BELL.y) < 44) continue;
      g.fillStyle(0x4d8a38, 0.8);
      g.fillTriangle(x - 3, y, x - 1, y - 7, x, y);
      g.fillTriangle(x, y, x + 1, y - 9, x + 3, y);
    }

    // Outer mud-brick walls
    const strips = [
      [0, 0, WORLD_W, BORDER], [0, WORLD_H - BORDER, WORLD_W, BORDER],
      [0, 0, BORDER, WORLD_H], [WORLD_W - BORDER, 0, BORDER, WORLD_H],
    ];
    for (const [x, y, w, h] of strips) {
      g.fillStyle(0x8a5e3b, 1);
      g.fillRect(x, y, w, h);
      bricks(g, x, y, w, h, 0x6f4a2d, 0.8);
    }
    g.fillStyle(0x000000, 0.18);                     // shadow cast onto the grass
    g.fillRect(BORDER, BORDER, WORLD_W - BORDER * 2, 7);
    g.fillRect(BORDER, BORDER, 7, WORLD_H - BORDER * 2);
  });
}

// ---------- houses and low walls: a "box" seen from the front, 2.5D style ----------
// Picture (top to bottom): roof, front wall, shadow.
function makeBox(scene, key, b, kind) {
  const OV = BOX_OVERHANG;
  const W = b.w + OV * 2;
  const H = b.d + b.tall + BOX_SHADOW;
  bake(scene, key, W, H, (g) => {
    // Soft shadow under the front of the box
    g.fillStyle(0x000000, 0.22);
    g.fillRoundedRect(OV - 2, b.d + b.tall - 3, b.w + 4, BOX_SHADOW + 3, 4);

    if (kind === 'house') {
      // Roof (we look at it from above): tiles, a ridge and a dark front edge
      g.fillStyle(b.roof, 1);
      g.fillRect(0, 0, W, b.d);
      g.lineStyle(2, shade(b.roof, 0.8), 1);
      for (let y = 12; y < b.d; y += 12) g.lineBetween(0, y, W, y);
      g.fillStyle(shade(b.roof, 1.18), 1);
      g.fillRect(0, b.d / 2 - 3, W, 6);
      g.fillStyle(shade(b.roof, 0.65), 1);
      g.fillRect(0, b.d - 6, W, 6);

      // Front wall, door and two windows
      g.fillStyle(b.wall, 1);
      g.fillRect(OV, b.d, b.w, b.tall);
      bricks(g, OV, b.d, b.w, b.tall, shade(b.wall, 0.85), 0.8);
      g.fillStyle(shade(b.wall, 0.72), 1);
      g.fillRect(OV, b.d + b.tall - 4, b.w, 4);
      const doorX = OV + b.w / 2 - 12;
      g.fillStyle(0x4a2e1a, 1);
      g.fillRect(doorX, b.d + b.tall - 28, 24, 28);
      g.fillCircle(doorX + 12, b.d + b.tall - 28, 12);
      for (const f of [0.2, 0.8]) {
        const wx = OV + b.w * f - 8;
        g.fillStyle(0x4a2e1a, 1);
        g.fillRect(wx - 2, b.d + 7, 20, 18);
        g.fillStyle(0xf6d58a, 1);
        g.fillRect(wx, b.d + 9, 16, 14);
        g.lineStyle(2, 0x4a2e1a, 1);
        g.lineBetween(wx + 8, b.d + 9, wx + 8, b.d + 23);
      }
    } else {
      // Low compound wall: stone cap on top, mud bricks on the front
      g.fillStyle(0xb89a78, 1);
      g.fillRect(OV, 0, b.w, b.d);
      g.fillStyle(0x8a5e3b, 1);
      g.fillRect(OV, b.d, b.w, b.tall);
      bricks(g, OV, b.d, b.w, b.tall, 0x6f4a2d, 0.8);
      g.fillStyle(0x000000, 0.15);
      g.fillRect(OV, b.d, b.w, 4);
    }
  });
}

// ---------- trees, carts, wells, the bell ----------
// Each picture is drawn so the object's "feet" sit FOOT_PAD pixels above the bottom edge.
// GameScene places the image with its origin at the bottom centre.

function makeTree(scene) {
  const W = 72, H = 92, fy = H - FOOT_PAD;
  bake(scene, 'tree', W, H, (g) => {
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(36, fy, 46, 12);                       // shadow on the ground
    g.fillStyle(0x7b4f2a, 1);
    g.fillRect(30, fy - 36, 12, 36);                     // trunk
    g.fillStyle(0x5e3a1c, 1);
    g.fillRect(36, fy - 36, 6, 36);                      // darker right half of the trunk
    g.fillStyle(0x3f7a35, 1);                            // leaves: dark base blobs...
    g.fillCircle(36, 34, 28);
    g.fillCircle(18, 44, 17);
    g.fillCircle(54, 44, 17);
    g.fillStyle(0x4f9140, 1);                            // ...lighter blobs...
    g.fillCircle(32, 30, 22);
    g.fillCircle(50, 38, 14);
    g.fillStyle(0x6bab4e, 1);                            // ...and a sunny highlight
    g.fillCircle(28, 24, 12);
  });
}

function makeCart(scene) {
  const W = 88, H = 66, fy = H - FOOT_PAD;
  bake(scene, 'cart', W, H, (g) => {
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(44, fy - 2, 78, 12);
    g.fillStyle(0x7b4f2a, 1);
    g.fillRect(2, 32, 14, 4);                            // two handles on the left
    g.fillRect(2, 42, 14, 4);
    g.fillStyle(0xb98550, 1);
    g.fillRect(14, 10, 60, 24);                          // cart bed (top view)
    g.lineStyle(1, 0x8a5a2e, 1);
    for (let y = 18; y < 34; y += 8) g.lineBetween(14, y, 74, y);
    g.fillStyle(0xe6c35a, 1);                            // hay
    g.fillCircle(28, 18, 9);
    g.fillCircle(44, 15, 10);
    g.fillCircle(60, 18, 9);
    g.fillStyle(0xf2d77a, 1);
    g.fillCircle(42, 12, 5);
    g.lineStyle(2, 0x7b4f2a, 1);
    g.strokeRect(14, 10, 60, 24);
    g.fillStyle(0x8a5a2e, 1);
    g.fillRect(14, 34, 60, 14);                          // front of the cart
    g.lineStyle(1, 0x6a4220, 1);
    g.lineBetween(14, 41, 74, 41);
    for (const cx of [28, 60]) {                         // two wheels
      g.fillStyle(0x4a2e1a, 1);
      g.fillCircle(cx, 51, 9);
      g.fillStyle(0x9a6a3a, 1);
      g.fillCircle(cx, 51, 6.5);
      g.lineStyle(2, 0x4a2e1a, 1);
      g.lineBetween(cx - 6, 51, cx + 6, 51);
      g.lineBetween(cx, 45, cx, 57);
      g.fillStyle(0x4a2e1a, 1);
      g.fillCircle(cx, 51, 2);
    }
  });
}

function makeWell(scene) {
  const W = 56, H = 78, fy = H - FOOT_PAD;
  bake(scene, 'well', W, H, (g) => {
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(28, fy - 1, 50, 12);
    g.fillStyle(0x7b4f2a, 1);                            // wooden frame behind the ring
    g.fillRect(9, 14, 5, 34);
    g.fillRect(42, 14, 5, 34);
    g.fillRect(8, 12, 40, 5);
    g.fillStyle(0xb5532f, 1);                            // tiny roof
    g.fillTriangle(3, 14, 28, 0, 53, 14);
    g.lineStyle(2, 0xd9c9a0, 1);                         // rope
    g.lineBetween(28, 17, 28, 38);
    g.fillStyle(0x8f8a80, 1);                            // stone ring
    g.fillRect(8, 44, 40, 22);
    g.fillEllipse(28, 66, 40, 12);
    bricks(g, 8, 44, 40, 22, 0x6f6a60, 0.7);
    g.fillStyle(0xb3aea3, 1);
    g.fillEllipse(28, 44, 40, 14);                       // top rim
    g.fillStyle(0x2f5d7a, 1);
    g.fillEllipse(28, 44, 28, 8);                        // water
    g.fillStyle(0x7b4f2a, 1);
    g.fillRect(24, 36, 8, 8);                            // bucket
  });
}

function makeBell(scene) {
  const W = 56, H = 92, fy = H - FOOT_PAD;
  bake(scene, 'bell', W, H, (g) => {
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(28, fy - 1, 46, 12);
    g.fillStyle(0x9a958a, 1);
    g.fillRoundedRect(12, 68, 32, 16, 5);                // stone base
    g.fillStyle(0xb3aea3, 1);
    g.fillRoundedRect(12, 68, 32, 6, 3);
    g.fillStyle(0x7b4f2a, 1);
    g.fillRect(24, 14, 8, 58);                           // pole
    g.fillRect(24, 12, 28, 7);                           // arm
    g.lineStyle(3, 0x7b4f2a, 1);
    g.lineBetween(28, 34, 40, 19);                       // brace
    g.lineStyle(2, 0xd9c9a0, 1);
    g.lineBetween(46, 19, 46, 28);                       // rope
    g.fillStyle(0xe3b23c, 1);
    g.fillCircle(46, 36, 9);                             // the bell itself
    g.fillRect(37, 36, 18, 9);
    g.fillStyle(0xb98a1f, 1);
    g.fillRect(35, 44, 22, 4);
    g.fillStyle(0x4a2e1a, 1);
    g.fillCircle(46, 51, 3);
    g.fillStyle(0xf6dc86, 1);
    g.fillCircle(42, 33, 3);                             // shine
  });
}

// ---------- the kids ----------
function makeKid(scene, index, color) {
  const W = 32, H = 54, fy = H - FOOT_PAD;
  bake(scene, `kid${index}`, W, H, (g) => {
    g.fillStyle(0x5a3a1c, 1);
    g.fillRect(10, fy - 10, 5, 10);                      // legs
    g.fillRect(17, fy - 10, 5, 10);
    g.fillStyle(0xe0a878, 1);
    g.fillRoundedRect(2, fy - 30, 6, 16, 3);             // arms
    g.fillRoundedRect(24, fy - 30, 6, 16, 3);
    g.fillStyle(color, 1);
    g.fillRoundedRect(6, fy - 32, 20, 24, 6);            // kurta
    g.fillStyle(shade(color, 0.78), 1);
    g.fillRect(6, fy - 14, 20, 4);                       // hem
    g.fillStyle(0x2b1b12, 1);
    g.fillCircle(16, fy - 36, 9.5);                      // hair
    g.fillStyle(0xf0b98a, 1);
    g.fillCircle(16, fy - 33, 8.5);                      // face
    g.fillStyle(0x2b1b12, 1);
    g.fillCircle(12.5, fy - 32, 1.3);                    // eyes
    g.fillCircle(19.5, fy - 32, 1.3);
  });
}

function makeBlobShadow(scene) {
  bake(scene, 'blob', 30, 14, (g) => {
    g.fillStyle(0x000000, 0.28);
    g.fillEllipse(15, 7, 28, 12);
  });
}

// ---------- the one function other files call ----------
export function createPlaceholderTextures(scene) {
  makeGround(scene);
  HOUSES.forEach((b, i) => makeBox(scene, `house${i}`, b, 'house'));
  LOW_WALLS.forEach((b, i) => makeBox(scene, `wall${i}`, b, 'wall'));
  makeTree(scene);
  makeCart(scene);
  makeWell(scene);
  makeBell(scene);
  CONFIG.PLAYER_COLORS.forEach((color, i) => makeKid(scene, i, color));
  makeBlobShadow(scene);
}
