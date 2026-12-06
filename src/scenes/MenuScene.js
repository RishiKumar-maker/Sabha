// MenuScene.js
// The title screen. The buttons are plain HTML (see style.css) shown on top of
// the Phaser canvas. In Stage 2 the Create Room / Join Room buttons come alive.

const NAME_KEY = 'chhoosabha_name';   // where we remember the player's name

// localStorage can throw in private mode, so wrap it
function loadName() {
  try { return localStorage.getItem(NAME_KEY) || ''; } catch (_) { return ''; }
}
function saveName(name) {
  try { localStorage.setItem(NAME_KEY, name); } catch (_) { /* not a big deal */ }
}

export default class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
  }

  create() {
    // Build the HTML menu
    this.screen = document.createElement('div');
    this.screen.className = 'screen menu-bg';
    this.screen.innerHTML = `
      <div class="card">
        <h1 class="title">Chhoo Sabha</h1>
        <p class="subtitle">Secret Tag</p>

        <label for="name-input">Your name</label>
        <input id="name-input" maxlength="12" placeholder="Enter a name" autocomplete="off">

        <button class="btn primary" id="btn-solo">Play Solo (test)</button>
        <div class="row">
          <button class="btn" disabled>Create Room</button>
          <button class="btn" disabled>Join Room</button>
        </div>
        <p class="hint">Rooms arrive in Stage 2.</p>
      </div>`;
    document.getElementById('ui-root').appendChild(this.screen);

    const input = this.screen.querySelector('#name-input');
    input.value = loadName();

    this.screen.querySelector('#btn-solo').addEventListener('click', () => this.startSolo(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.startSolo(input.value);
    });

    // Remove the HTML when this scene stops, so it doesn't sit on top of the game
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.screen.remove());
  }

  startSolo(rawName) {
    const name = (rawName || '').trim().slice(0, 12) || 'Kid';
    saveName(name);
    this.registry.set('playerName', name);   // the registry is shared between scenes
    this.registry.set('playerColor', 0);     // which of the 8 kurta colours
    this.scene.start('GameScene');
  }
}
