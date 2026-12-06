// BootScene.js
// The first scene. Its only job (for now) is to prepare the pictures the game
// needs, then hand over to the menu. In Stage 6 it will also load real image
// files and show a loading bar.

import { createPlaceholderTextures } from '../game/PlaceholderArt.js';

export default class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create() {
    createPlaceholderTextures(this);   // draw all placeholder art once
    this.scene.start('MenuScene');
  }
}
