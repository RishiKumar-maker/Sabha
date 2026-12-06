// GameScene.js
// The courtyard. In Stage 1 you walk around alone.
//
// Two ideas to remember:
//  1. Each kid has a LOGICAL position (this.me). That is the spot at their feet.
//     Collision uses it, and in Stage 2 the host will own it. Sprites just follow it.
//  2. DEPTH SORTING: every object's depth = the y of its feet. Things lower on the
//     screen draw on top, so you can walk behind a tree and in front of a cart.

import { CONFIG } from '../config.js';
import {
  WORLD_W, WORLD_H, BELL, SPAWNS, HOUSES, LOW_WALLS, TREES, CARTS, WELLS, COLLIDERS, moveCircle,
} from '../game/Map.js';
import { BOX_OVERHANG, BOX_SHADOW, FOOT_PAD } from '../game/PlaceholderArt.js';
import { Joystick } from '../ui/Joystick.js';

export default class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  // init() runs every time the scene starts, so reset per-run values here
  init() {
    this.me = { x: SPAWNS[0].x, y: SPAWNS[0].y };   // our kid's feet
    this.lean = 0;                                   // little tilt while walking
    this.nextFpsUpdate = 0;
    this.debugOn = new URLSearchParams(window.location.search).has('debug');
  }

  create() {
    this.buildWorld();
    this.buildPlayer();
    this.buildCamera();
    this.buildInput();
    this.buildHud();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
  }

  // ---------- building the scene ----------

  buildWorld() {
    this.cameras.main.setBackgroundColor(0x3b2a1a);

    // The ground is one big picture, always behind everything
    this.add.image(0, 0, 'ground').setOrigin(0, 0).setDepth(-100000);

    // Houses and low walls. Their picture is anchored at the bottom-left of the footprint.
    // Depth = bottom edge of the footprint.
    HOUSES.forEach((b, i) => this.placeBox(`house${i}`, b));
    LOW_WALLS.forEach((b, i) => this.placeBox(`wall${i}`, b));

    // Props: depth = their y, which is the spot where they touch the ground
    TREES.forEach(([x, y]) => this.placeProp('tree', x, y));
    CARTS.forEach(([x, y]) => this.placeProp('cart', x, y));
    WELLS.forEach(([x, y]) => this.placeProp('well', x, y));
    this.placeProp('bell', BELL.x, BELL.y);

    // Debug drawing (red boxes = what blocks you). Press C, or open the page with ?debug
    this.debugGfx = this.add.graphics().setDepth(99999);
  }

  placeBox(key, b) {
    this.add.image(b.x - BOX_OVERHANG, b.y + b.d + BOX_SHADOW, key)
      .setOrigin(0, 1)
      .setDepth(b.y + b.d);
  }

  placeProp(key, x, y) {
    this.add.image(x, y + FOOT_PAD, key)
      .setOrigin(0.5, 1)
      .setDepth(y);
  }

  buildPlayer() {
    const colorIndex = this.registry.get('playerColor') || 0;
    const name = this.registry.get('playerName') || 'Kid';

    this.shadow = this.add.image(0, 0, 'blob');
    this.kid = this.add.image(0, 0, `kid${colorIndex}`).setOrigin(0.5, 1);
    this.nameTag = this.add.text(0, 0, name, {
      fontFamily: '"Trebuchet MS", Verdana, sans-serif',
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#fff3d6',
      stroke: '#3b2a1a',
      strokeThickness: 4,
      resolution: 3,                 // sharper text when the camera zooms in
    }).setOrigin(0.5, 1).setDepth(100000);

    this.syncVisuals(false, 0, 0);
  }

  buildCamera() {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD_W, WORLD_H);
    this.updateZoom();
    // Follow the logical position (not the sprite) so the walking bounce doesn't shake the camera
    cam.startFollow(this.me, false, CONFIG.CAMERA_LERP, CONFIG.CAMERA_LERP);
    cam.centerOn(this.me.x, this.me.y);
    this.scale.on('resize', this.updateZoom, this);   // phone rotated or window resized
  }

  // Show roughly the same amount of world on every screen size
  updateZoom() {
    const shortSide = Math.min(this.scale.width, this.scale.height);
    const zoom = Phaser.Math.Clamp(shortSide / CONFIG.VIEW_SHORT_SIDE, CONFIG.ZOOM_MIN, CONFIG.ZOOM_MAX);
    this.cameras.main.setZoom(zoom);
  }

  buildInput() {
    // "false" = don't swallow these keys for the whole page (keeps typing in the menu working)
    this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT', false);
    this.debugKey = this.input.keyboard.addKey('C', false);
    this.input.keyboard.on('keydown-ESC', () => this.scene.start('MenuScene'));
    this.joystick = new Joystick(document.getElementById('ui-root'));
  }

  buildHud() {
    this.hud = document.createElement('div');
    this.hud.className = 'hud';
    this.hud.innerHTML = `
      <div class="hud-chip" id="hud-fps">-- FPS</div>
      <button class="hud-btn" id="hud-menu" aria-label="Back to menu">Menu</button>
      <div class="hud-hint">WASD or arrow keys to move</div>`;
    document.getElementById('ui-root').appendChild(this.hud);
    this.fpsEl = this.hud.querySelector('#hud-fps');
    this.hud.querySelector('#hud-menu').addEventListener('click', () => this.scene.start('MenuScene'));
  }

  // ---------- every frame ----------

  update(time, delta) {
    // dt = seconds since last frame. Capped so a lag spike can't make us jump through a wall.
    const dt = Math.min(delta / 1000, 0.05);

    const dir = this.readInput();
    const moving = dir.x !== 0 || dir.y !== 0;
    if (moving) {
      const step = CONFIG.PLAYER_SPEED * dt;
      const next = moveCircle(this.me.x, this.me.y, dir.x * step, dir.y * step, CONFIG.PLAYER_RADIUS);
      this.me.x = next.x;
      this.me.y = next.y;
    }

    this.syncVisuals(moving, dir.x, time);
    this.updateDebug();

    if (time > this.nextFpsUpdate) {            // refresh the FPS label twice a second
      this.fpsEl.textContent = `${Math.round(this.game.loop.actualFps)} FPS`;
      this.nextFpsUpdate = time + 500;
    }
  }

  // Returns the direction we want to walk: { x, y }, each -1..1, never faster than 1 in total
  readInput() {
    const k = this.keys;
    const x = (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0);
    const y = (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0);
    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);             // so walking diagonally isn't faster
      return { x: x / len, y: y / len };
    }
    return { x: this.joystick.vector.x, y: this.joystick.vector.y };
  }

  // Move the pictures to match the logical position
  syncVisuals(moving, dirX, time) {
    const { x, y } = this.me;
    const bounce = moving ? Math.abs(Math.sin(time / 90)) * 3 : 0;   // little hop while walking
    this.lean += ((moving ? dirX * 0.15 : 0) - this.lean) * 0.2;     // lean into the direction

    this.kid.setPosition(x, y + FOOT_PAD - bounce).setDepth(y).setRotation(this.lean);
    this.shadow.setPosition(x, y).setDepth(y - 0.1);                 // just under the kid
    this.nameTag.setPosition(x, y - 52);
  }

  updateDebug() {
    if (Phaser.Input.Keyboard.JustDown(this.debugKey)) this.debugOn = !this.debugOn;
    this.debugGfx.clear();
    if (!this.debugOn) return;
    this.debugGfx.lineStyle(1, 0xff0000, 1);
    for (const c of COLLIDERS) this.debugGfx.strokeRect(c.x, c.y, c.w, c.h);
    this.debugGfx.lineStyle(1, 0x00ffff, 1);
    this.debugGfx.strokeCircle(this.me.x, this.me.y, CONFIG.PLAYER_RADIUS);
  }

  // ---------- leaving ----------

  cleanup() {
    this.scale.off('resize', this.updateZoom, this);
    this.joystick.destroy();
    this.hud.remove();
  }
}
