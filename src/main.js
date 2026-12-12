// main.js
// Starts Phaser and registers the scenes. The first scene in the list runs first.
// (Phaser and PeerJS are loaded by <script> tags in index.html, so they are globals here.)

import BootScene from './scenes/BootScene.js';
import MenuScene from './scenes/MenuScene.js';
import LobbyScene from './scenes/LobbyScene.js';
import GameScene from './scenes/GameScene.js';
import ResultScene from './scenes/ResultScene.js';
import { initSound } from './ui/Sfx.js';

initSound(document.getElementById('ui-root'));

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
  scene: [BootScene, MenuScene, LobbyScene, GameScene, ResultScene],
});

window.game = game;                   // handy for poking around in the browser console
