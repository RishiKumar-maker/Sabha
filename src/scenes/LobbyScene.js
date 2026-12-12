// LobbyScene.js
// The waiting room. Shows the room code, everyone who has joined (live), and the
// Start button (host only). When the host starts, everybody moves on to the GameScene.

import { CONFIG } from '../config.js';
import { net } from '../net/Network.js';
import { MSG } from '../net/Protocol.js';

// 0xe4572e -> '#e4572e'
function colorCss(index) {
  const c = CONFIG.PLAYER_COLORS[index % CONFIG.PLAYER_COLORS.length];
  return '#' + c.toString(16).padStart(6, '0');
}

// Copy text to the clipboard. The fancy way only works on https or localhost, so we have a fallback.
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) { /* fall through to the old way */ }
  const box = document.createElement('textarea');
  box.value = text;
  box.style.cssText = 'position:fixed;opacity:0;user-select:text;-webkit-user-select:text';
  document.body.appendChild(box);
  box.select();
  box.setSelectionRange(0, 99999);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { /* ignore */ }
  box.remove();
  return ok;
}

// Show a short message on a button, then put the old text back
function flash(button, text) {
  const old = button.dataset.label || button.textContent;
  button.dataset.label = old;
  button.textContent = text;
  clearTimeout(button.flashTimer);
  button.flashTimer = setTimeout(() => { button.textContent = old; }, 1500);
}

export default class LobbyScene extends Phaser.Scene {
  constructor() {
    super('LobbyScene');
  }

  create() {
    this.screen = document.createElement('div');
    this.screen.className = 'screen menu-bg';
    this.screen.innerHTML = `
      <div class="card">
        <p class="label">Room code</p>
        <div class="room-code" id="room-code"></div>
        <div class="row">
          <button class="btn" id="btn-copy">Copy code</button>
          <button class="btn" id="btn-share">Share link</button>
        </div>
        <p class="label list-label" id="count"></p>
        <ul class="players" id="players"></ul>
        <p class="hint" id="status"></p>
        <button class="btn primary" id="btn-start">Start game</button>
        <button class="btn quiet" id="btn-leave">Leave room</button>
      </div>`;
    document.getElementById('ui-root').appendChild(this.screen);

    this.codeEl = this.screen.querySelector('#room-code');
    this.countEl = this.screen.querySelector('#count');
    this.listEl = this.screen.querySelector('#players');
    this.statusEl = this.screen.querySelector('#status');
    this.startBtn = this.screen.querySelector('#btn-start');
    this.codeEl.textContent = net.roomCode;

    const link = `${window.location.origin}${window.location.pathname}?room=${net.roomCode}`;
    const copyBtn = this.screen.querySelector('#btn-copy');
    const shareBtn = this.screen.querySelector('#btn-share');
    copyBtn.addEventListener('click', async () => flash(copyBtn, (await copyText(net.roomCode)) ? 'Copied!' : 'Copy failed'));
    shareBtn.addEventListener('click', async () => {
      if (navigator.share) {
        try { await navigator.share({ title: 'Chhoo Sabha', text: 'Join my game of Chhoo Sabha!', url: link }); return; } catch (_) { /* cancelled */ }
      }
      flash(shareBtn, (await copyText(link)) ? 'Link copied!' : 'Copy failed');
    });
    this.startBtn.addEventListener('click', () => net.send(MSG.START));
    this.screen.querySelector('#btn-leave').addEventListener('click', () => this.leave());

    // Listen to the host. (Each handler is removed again in cleanup.)
    this.onLobby = (lobby) => this.render(lobby);
    this.onPhase = (phase) => { if (phase.phase !== 'lobby') this.scene.start('GameScene'); };
    this.onHostLeft = () => this.leave('The host left the room.');
    net.on(MSG.LOBBY, this.onLobby);
    net.on(MSG.PHASE, this.onPhase);
    net.on('host-left', this.onHostLeft);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      net.off(MSG.LOBBY, this.onLobby);
      net.off(MSG.PHASE, this.onPhase);
      net.off('host-left', this.onHostLeft);
      this.screen.remove();
    });

    // We may have missed messages sent just before this scene started: catch up
    if (net.latest[MSG.LOBBY]) this.render(net.latest[MSG.LOBBY]);
    if (net.latest[MSG.PHASE] && net.latest[MSG.PHASE].phase !== 'lobby') this.scene.start('GameScene');
  }

  // Draw the player list. Names come from other people, so we only ever use textContent (never innerHTML).
  render(lobby) {
    this.listEl.textContent = '';
    for (const p of lobby.players) {
      const row = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = colorCss(p.color);
      const name = document.createElement('span');
      name.className = 'pname';
      name.textContent = p.name;
      row.append(dot, name);
      if (p.id === lobby.hostId) row.append(this.makeTag('Host'));
      if (p.id === net.myId) row.append(this.makeTag('You'));
      this.listEl.append(row);
    }
    this.countEl.textContent = `Players: ${lobby.players.length} of ${CONFIG.MAX_PLAYERS}`;

    const enough = lobby.players.length >= CONFIG.START_MIN_PLAYERS;
    this.startBtn.hidden = !net.isHost;
    this.startBtn.disabled = !enough;
    if (net.isHost) {
      this.statusEl.textContent = enough
        ? 'Everyone here? Press Start.'
        : `Waiting for players. You need at least ${CONFIG.START_MIN_PLAYERS}.`;
    } else {
      this.statusEl.textContent = 'Waiting for the host to start.';
    }
  }

  makeTag(text) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = text;
    return tag;
  }

  leave(notice) {
    net.close();
    this.scene.start('MenuScene', { notice });
  }
}
