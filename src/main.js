// main.js
// Starts Phaser and registers the scenes. The first scene in the list runs first.
// (Phaser itself is loaded by a <script> tag in index.html, so it is a global here.)

import BootScene from './scenes/BootScene.js';
import MenuScene from './scenes/MenuScene.js';
import GameScene from './scenes/GameScene.js';

// iPhone Safari: stop pinch-zoom from messing with the page
document.addEventListener('gesturestart', (e) => e.preventDefault());

const game = new Phaser.Game({
  type: Phaser.AUTO,                  // WebGL if the device has it, otherwise Canvas
  parent: 'game',                     // the <div id="game"> in index.html
  backgroundColor: '#3b2a1a',
  scale: {
    mode: Phaser.Scale.RESIZE,        // canvas always fills the window, portrait or landscape
    width: '100%',
    height: '100%',
  },
  render: { antialias: true, powerPreference: 'high-performance' },
  input: { activePointers: 3 },       // allow a few fingers at once
  disableContextMenu: true,           // no right-click / long-press menu on the canvas
  scene: [BootScene, MenuScene, GameScene],
});

window.game = game;                   // handy for poking around in the browser console
