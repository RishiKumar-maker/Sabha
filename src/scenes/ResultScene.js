// ResultScene.js
// Who won, everybody's role, and Rematch (host) or Leave.
import { playSound } from '../ui/Sfx.js';
import { net } from '../net/Network.js';
import { MSG } from '../net/Protocol.js';
import { ROLES, ROLE_INFO } from '../game/Roles.js';

export default class ResultScene extends Phaser.Scene {
  constructor() {
    super('ResultScene');
  }

  create() {
    const end = net.latest[MSG.END];
    const screen = document.createElement('div');
    screen.className = 'screen menu-bg';
    screen.innerHTML = `
      <div class="card">
        <h1 class="title"></h1>
        <p class="subtitle"></p>
        <ul class="players"></ul>
        <p class="hint"></p>
        <button class="btn primary" id="btn-again">Rematch</button>
        <button class="btn quiet" id="btn-leave">Leave</button>
      </div>`;
    document.getElementById('ui-root').appendChild(screen);
    const $ = (q) => screen.querySelector(q);

    $('.title').textContent = end.winner === 'kids' ? 'Kids win!' : 'It wins!';
    const mine = end.roles.find((p) => p.id === net.myId);
    if (mine) {
      const won = (mine.role === ROLES.IT) === (end.winner === 'it');
      $('.subtitle').textContent = won ? 'You won!' : 'You lost this one.';
      playSound(won ? 'win' : 'lose');
    }
    for (const p of end.roles) {
      const row = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'pname';
      name.textContent = p.name;                      // textContent: typed by other people
      const role = document.createElement('span');
      role.className = 'tag';
      role.textContent = ROLE_INFO[p.role].title;
      role.style.color = ROLE_INFO[p.role].color;
      row.append(name, role);
      $('.players').append(row);
    }
    $('#btn-again').hidden = !net.isHost;
    $('.hint').textContent = net.isHost ? '' : 'Waiting for the host to start a rematch.';
    $('#btn-again').addEventListener('click', () => net.send(MSG.REMATCH));

    const leave = (notice) => { net.close(); this.scene.start('MenuScene', { notice }); };
    $('#btn-leave').addEventListener('click', () => leave());
    const onPhase = (d) => { if (d.phase === 'lobby') this.scene.start('LobbyScene'); };
    const onHostLeft = () => leave('The host left the room.');
    net.on(MSG.PHASE, onPhase);
    net.on('host-left', onHostLeft);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      net.off(MSG.PHASE, onPhase);
      net.off('host-left', onHostLeft);
      screen.remove();
    });
    if (net.latest[MSG.PHASE]?.phase === 'lobby') this.scene.start('LobbyScene');
  }
}
