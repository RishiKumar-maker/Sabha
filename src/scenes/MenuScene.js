// MenuScene.js
// The title screen: type a name, then create a room, join a friend's room, or practise alone.
// The buttons are plain HTML (see style.css) shown on top of the Phaser canvas.

import { CONFIG } from '../config.js';
import { net } from '../net/Network.js';
import { MSG, cleanRoomCode } from '../net/Protocol.js';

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

  // data.notice = a message to show on arrival (for example "The host left the room.")
  create(data) {
    this.screen = document.createElement('div');
    this.screen.className = 'screen menu-bg';
    this.screen.innerHTML = `
      <div class="card">
        <h1 class="title">Chhoo Sabha</h1>
        <p class="subtitle">Secret Tag</p>

        <label for="name-input">Your name</label>
        <input id="name-input" maxlength="${CONFIG.NAME_MAX}" placeholder="Enter a name" autocomplete="off">

        <button class="btn primary" id="btn-create">Create Room</button>

        <label for="code-input" class="join-label">Join a friend's room</label>
        <div class="row">
          <input id="code-input" class="code" maxlength="${CONFIG.ROOM_CODE_LENGTH}" placeholder="ABCD"
                 autocomplete="off" autocapitalize="characters" spellcheck="false">
          <button class="btn" id="btn-join">Join Room</button>
        </div>

        <button class="btn quiet" id="btn-solo">Practice alone (you are It)</button>
        <p class="message" id="message" hidden></p>
      </div>`;
    document.getElementById('ui-root').appendChild(this.screen);

    this.nameInput = this.screen.querySelector('#name-input');
    this.codeInput = this.screen.querySelector('#code-input');
    this.messageEl = this.screen.querySelector('#message');
    this.buttons = [...this.screen.querySelectorAll('.btn')];
    this.nameInput.value = loadName();

    // A share link looks like  https://.../?room=ABCD  and fills in the code for us
    const fromLink = cleanRoomCode(new URLSearchParams(window.location.search).get('room'));
    if (fromLink) this.codeInput.value = fromLink;

    this.screen.querySelector('#btn-create').addEventListener('click', () => this.createRoom());
    this.screen.querySelector('#btn-join').addEventListener('click', () => this.joinRoom());
    this.screen.querySelector('#btn-solo').addEventListener('click', () => this.practice());
    this.codeInput.addEventListener('input', () => { this.codeInput.value = cleanRoomCode(this.codeInput.value); });
    this.codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.joinRoom(); });
    this.nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') (fromLink ? this.joinRoom() : this.createRoom()); });

    if (data && data.notice) this.showMessage(data.notice, 'notice');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.screen.remove());
  }

  // ---------- the three buttons ----------

  async createRoom() {
    const name = this.readName();
    this.setBusy(true, 'Creating your room...');
    try {
      await net.createRoom();
      await net.handshake(name);          // the host joins its own room like everyone else
      this.scene.start('LobbyScene');
    } catch (err) {
      this.fail(err);
    }
  }

  async joinRoom() {
    const code = cleanRoomCode(this.codeInput.value);
    if (code.length !== CONFIG.ROOM_CODE_LENGTH) {
      this.showMessage(`Type the ${CONFIG.ROOM_CODE_LENGTH}-letter room code first.`, 'error');
      return;
    }
    const name = this.readName();
    this.setBusy(true, 'Joining...');
    try {
      await net.joinRoom(code);
      await net.handshake(name);
      this.scene.start('LobbyScene');
    } catch (err) {
      this.fail(err);
    }
  }

  // Solo practice: a room with no network. You are It, and three dummies stand still to be frozen.
  async practice() {
    const name = this.readName();
    net.createLocalRoom();
    net.host.enablePractice();
    await net.handshake(name);
    net.send(MSG.START);
    this.scene.start('GameScene');
  }

  // ---------- helpers ----------

  readName() {
    const name = this.nameInput.value.trim().slice(0, CONFIG.NAME_MAX) || 'Kid';
    saveName(name);
    return name;
  }

  setBusy(busy, text) {
    this.buttons.forEach((b) => { b.disabled = busy; });
    if (busy) this.showMessage(text, 'notice');
  }

  fail(err) {
    net.close();
    this.setBusy(false);
    this.showMessage(err.message, 'error');
  }

  showMessage(text, kind) {
    this.messageEl.hidden = false;
    this.messageEl.className = `message ${kind}`;
    this.messageEl.textContent = text;     // textContent, never innerHTML
  }
}
