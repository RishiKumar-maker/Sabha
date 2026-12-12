// MeetingUI.js
// The meeting screen (plain HTML on top of the game). It shows:
//   * a CIRCLE OF AVATARS: everyone in the game, with speech bubbles above whoever is talking,
//     and a small tick on anyone who has voted
//   * the timer, the chat, and the voting buttons (tap an avatar to vote, or press Skip)
//   * the REVEAL: votes appear one by one above the avatars, then "X was It." / "X was not It."
//
// It never decides anything. It shows what the host says and sends the player's choices through api.

import { CONFIG } from '../config.js';
import { ChatUI } from './ChatUI.js';
import { playSound } from './Sfx.js';

const cssColor = (index) => '#' + CONFIG.PLAYER_COLORS[index % CONFIG.PLAYER_COLORS.length].toString(16).padStart(6, '0');

const REASONS = {
  report: 'A frozen friend was found!',
  bell: 'The emergency bell was rung!',
};

export class MeetingUI {
  // api.getPlayers(): [{ id, name, status }]   status: 'alive' | 'frozen' | 'out'
  // api.myId: our player id          api.drawKid(canvas, id, frozen): paints a kid's portrait
  // api.onChat(text), api.onVote(targetId or 'skip')
  constructor(root, api) {
    this.root = root;
    this.api = api;
    this.el = null;
    this.isOpen = false;
    this.timers = [];
  }

  // ---------- opening and closing ----------

  open(reason) {
    if (this.isOpen) return;
    this.isOpen = true;
    this.stage = 'discuss';
    this.voted = new Set();          // who has voted (we only ever learn WHO, until the reveal)
    this.myChoice = null;
    this.hold = new Set();           // ids whose "out" look is held back until the verdict shows
    this.avatars = new Map();        // id -> { el, canvas, bubble, votes, status, bubbleTimer }

    this.el = document.createElement('div');
    this.el.className = 'meeting';
    this.el.innerHTML = `
      <div class="meeting-main">
        <div class="meeting-head">
          <h2 class="m-title"></h2>
          <p class="m-sub"></p>
        </div>
        <div class="ring">
          <div class="ring-center">
            <div class="m-timer"></div>
          </div>
        </div>
        <div class="verdict" hidden></div>
      </div>
      <div class="meeting-side">
        <p class="m-status"></p>
        <div class="vote-bar" hidden>
          <button class="btn skip-btn">Skip vote</button>
          <div class="skip-pile"></div>
        </div>
      </div>`;
    this.root.append(this.el);

    this.titleEl = this.el.querySelector('.m-title');
    this.subEl = this.el.querySelector('.m-sub');
    this.timerEl = this.el.querySelector('.m-timer');
    this.ringEl = this.el.querySelector('.ring');
    this.verdictEl = this.el.querySelector('.verdict');
    this.statusEl = this.el.querySelector('.m-status');
    this.voteBar = this.el.querySelector('.vote-bar');
    this.skipBtn = this.el.querySelector('.skip-btn');
    this.skipPile = this.el.querySelector('.skip-pile');
    this.reason = REASONS[reason] || 'A meeting was called!';

    // Chat goes in the side panel, above the vote bar
    this.chat = new ChatUI(this.el.querySelector('.meeting-side'), {
      maxLen: CONFIG.CHAT_MAX_CHARS,
      onSend: (text) => this.api.onChat(text),
      getOthers: () => this.api.getPlayers().filter((p) => p.status === 'alive' && p.id !== this.api.myId),
    });
    this.el.querySelector('.meeting-side').insertBefore(this.chat.el, this.voteBar);

    this.skipBtn.addEventListener('click', () => this.cast('skip'));
    this.refresh();
    this.setStage('discuss');
  }

  close() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.avatars) this.avatars.forEach((a) => clearTimeout(a.bubbleTimer));
    if (this.chat) this.chat.destroy();
    if (this.el) this.el.remove();
    this.el = null;
    this.isOpen = false;
  }

  destroy() {
    this.close();
  }

  // ---------- state from the game ----------

  myStatus() {
    const me = this.api.getPlayers().find((p) => p.id === this.api.myId);
    return me ? me.status : 'alive';
  }

  // discuss -> vote -> reveal
  setStage(stage) {
    if (!this.isOpen) return;
    this.stage = stage;
    const canVote = this.myStatus() === 'alive';
    if (stage === 'discuss') {
      this.titleEl.textContent = 'Discussion';
      this.subEl.textContent = this.reason;
    } else if (stage === 'vote') {
      this.titleEl.textContent = 'Vote!';
      this.subEl.textContent = 'Who do you think is It?';
    } else {
      this.titleEl.textContent = 'The votes';
      this.subEl.textContent = '';
    }
    this.timerEl.hidden = stage === 'reveal';               // the countdown means nothing during the reveal
    this.chat.setMode({ quick: canVote, ghost: !canVote, enabled: stage !== 'reveal' });
    this.voteBar.hidden = stage !== 'vote' || !canVote;
    this.updateStatusLine();
    this.updateAvatarButtons();
  }

  setSeconds(n) {
    if (this.isOpen) this.timerEl.textContent = String(n);
  }

  // The host tells us who has voted so far (never what they chose)
  setVoted(ids) {
    if (!this.isOpen) return;
    this.voted = new Set(ids);
    if (this.voted.has(this.api.myId)) this.myChoice = this.myChoice ?? 'cast';
    for (const [id, a] of this.avatars) a.el.classList.toggle('voted', this.voted.has(id));
    this.updateStatusLine();
    this.updateAvatarButtons();
  }

  updateStatusLine() {
    const mine = this.myStatus();
    let text = '';
    if (this.stage === 'reveal') text = '';                 // no spoilers: the verdict comes first
    else if (mine !== 'alive') text = mine === 'frozen' ? 'You are frozen: you can watch and ghost-chat, but not vote.' : 'You were voted out: you can watch and ghost-chat.';
    else if (this.stage === 'discuss') text = 'Talk it over. Voting starts when the timer ends.';
    else if (this.stage === 'vote') text = this.myChoice ? 'Vote sent. Waiting for the others...' : 'Tap who you think is It, or skip.';
    this.statusEl.textContent = text;
  }

  // ---------- the circle of avatars ----------

  // (Re)draw the ring from the latest player list. Safe to call again and again.
  refresh() {
    if (!this.isOpen) return;
    const players = this.api.getPlayers().sort((a, b) => a.id - b.id);
    players.forEach((p, i) => {
      let a = this.avatars.get(p.id);
      if (!a) {
        a = this.makeAvatar(p);
        this.avatars.set(p.id, a);
        this.ringEl.append(a.el);
      }
      // Put everyone on a circle: i-th of n, starting at the top
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / players.length;
      a.el.style.left = `${50 + 40 * Math.cos(angle)}%`;
      a.el.style.top = `${50 + 40 * Math.sin(angle)}%`;

      const status = this.hold.has(p.id) ? 'alive' : p.status;   // hold back "out" until the verdict
      if (status !== a.status) {
        a.status = status;
        this.api.drawKid(a.canvas, p.id, status === 'frozen');
        a.el.classList.toggle('frozen', status === 'frozen');
        a.el.classList.toggle('out', status === 'out');
      }
    });
    this.updateAvatarButtons();
  }

  makeAvatar(p) {
    const el = document.createElement('button');
    el.className = 'avatar';
    el.style.setProperty('--kid', cssColor(p.id));
    el.innerHTML = '<span class="votes"></span><span class="bubble" hidden></span><canvas width="64" height="76"></canvas><span class="tick"></span><span class="aname"></span>';
    el.querySelector('.aname').textContent = p.name;                // textContent: names come from other people
    el.addEventListener('click', () => this.cast(p.id));
    return {
      el,
      canvas: el.querySelector('canvas'),
      bubble: el.querySelector('.bubble'),
      votes: el.querySelector('.votes'),
      status: null,
      bubbleTimer: null,
    };
  }

  // Avatars are only tappable while we are voting, can vote, have not voted, and they are still in the game
  updateAvatarButtons() {
    if (!this.isOpen) return;
    const canTap = this.stage === 'vote' && this.myStatus() === 'alive' && !this.myChoice;
    for (const [id, a] of this.avatars) {
      a.el.disabled = !(canTap && a.status === 'alive');
      a.el.classList.toggle('tappable', !a.el.disabled);
      a.el.classList.toggle('chosen', this.myChoice === id);
    }
    this.skipBtn.disabled = !canTap;
  }

  // Our own vote. It is final, so the buttons lock straight away.
  cast(target) {
    if (this.stage !== 'vote' || this.myStatus() !== 'alive' || this.myChoice) return;
    this.myChoice = target;
    this.api.onVote(target);
    this.updateStatusLine();
    this.updateAvatarButtons();
  }

  // ---------- chat ----------

  addChat({ from, text, ghost }) {
    if (!this.isOpen) return;
    const p = this.api.getPlayers().find((q) => q.id === from);
    this.chat.addMessage({ name: p ? p.name : '?', color: cssColor(from), text, ghost });
    const a = this.avatars.get(from);
    if (!ghost && a) {                                     // a speech bubble above the speaker for a few seconds
      a.bubble.textContent = text;
      a.bubble.hidden = false;
      clearTimeout(a.bubbleTimer);
      a.bubbleTimer = setTimeout(() => { a.bubble.hidden = true; }, 5000);
    }
  }

  // ---------- the reveal ----------

  // result = { votes: [{ voter, target }], ejectedId, wasIt }
  showResult(result) {
    if (!this.isOpen) return;
    const players = this.api.getPlayers();
    const name = (id) => (players.find((p) => p.id === id) || { name: '?' }).name;
    if (result.ejectedId !== null) this.hold.add(result.ejectedId);   // keep them looking normal until the verdict

    // 1) votes appear one by one: a dot in the voter's colour above whoever they picked
    result.votes.forEach((v, i) => {
      this.later(500 + i * CONFIG.REVEAL_PER_VOTE_MS, () => {
        const dot = document.createElement('span');
        dot.className = 'vote-dot';
        dot.style.background = cssColor(v.voter);
        dot.title = name(v.voter);
        const holder = v.target === 'skip' ? this.skipPile : (this.avatars.get(v.target) || {}).votes;
        if (holder) holder.append(dot);
      });
    });

    // 2) then the verdict
    const verdictAt = 500 + result.votes.length * CONFIG.REVEAL_PER_VOTE_MS + 400;
    this.later(verdictAt, () => {
      this.verdictEl.hidden = false;
      if (result.ejectedId === null) {
        this.verdictEl.textContent = 'No one was ejected.';
      } else {
        this.verdictEl.textContent = `${name(result.ejectedId)} was ${result.wasIt ? '' : 'not '}It.`;
        this.verdictEl.classList.toggle('was-it', !!result.wasIt);
        playSound('eject');
        const a = this.avatars.get(result.ejectedId);
        if (a) a.el.classList.add('ejecting');             // spins away
        this.later(900, () => { this.hold.delete(result.ejectedId); this.refresh(); });
      }
    });
  }

  later(ms, fn) {
    this.timers.push(setTimeout(fn, ms));
  }
}
