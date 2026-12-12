// GameScene.js
// The courtyard with other players, secret roles, tagging, freezing, meetings and voting.
//
// How movement works in a room (the same for the host and for everyone else):
//   1. YOU: your own kid moves instantly on your screen ("prediction"), and every 50 ms
//      you send the host a small move command: "I held this direction for this long".
//   2. HOST: replays your commands with the same rules, so it knows where you REALLY are,
//      and sends everyone a snapshot of all positions 15 times a second.
//   3. YOU, on each snapshot: if the host disagrees a little, you slide gently to its answer.
//   4. EVERYONE ELSE'S KIDS: drawn slightly in the past (100 ms), blended between two
//      snapshots, so they glide instead of jumping.
//
// Stage 3: a private ROLE card, the It's Tag button, frozen kids (ice statues) with a "ghost camera".
// Stage 4: Report and Bell buttons, the meeting screen (chat, voting, reveal), voted-out players.
//          When the host TELEPORTS everyone (meeting start / end) the screen jumps instead of gliding.
//
// DEPTH SORTING: every object's depth = the y of its feet, so things lower on the screen draw on top.

import { CONFIG } from '../config.js';
import {
  WORLD_W, WORLD_H, BELL, SPAWNS, HOUSES, LOW_WALLS, TREES, CARTS, WELLS, COLLIDERS,
} from '../game/Map.js';
import { applyMove } from '../game/Movement.js';
import { BOX_OVERHANG, BOX_SHADOW, FOOT_PAD } from '../game/PlaceholderArt.js';
import { ROLES } from '../game/Roles.js';
import { TASK_SPOTS } from '../game/Tasks.js';
import { IceStatue } from '../game/IceStatue.js';
import { Joystick } from '../ui/Joystick.js';
import { RoleCard } from '../ui/RoleCard.js';
import { ActionButtons } from '../ui/ActionButtons.js';
import { MeetingUI } from '../ui/MeetingUI.js';
import { net } from '../net/Network.js';
import { MSG } from '../net/Protocol.js';
import { Fog, canSee } from '../game/Sight.js';
import { MiniMap } from '../ui/MiniMap.js';
import { playSound, setMood } from '../ui/Sfx.js';

// Is the player typing in a text box? Then game keys (Space, Esc, R...) must not fire.
function typing() {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}

// ---------- one kid on screen: the picture, the shadow, the name, and the ice if frozen ----------
class KidView {
  constructor(scene, id, name, isMe) {
    this.scene = scene;
    this.pos = { x: 0, y: 0 };          // where the feet are drawn (the ghost camera can follow this)
    this.shadow = scene.add.image(0, 0, 'blob');
    this.sprite = scene.add.image(0, 0, `kid${id}`).setOrigin(0.5, 1);
    this.tag = scene.add.text(0, 0, name, {
      fontFamily: '"Trebuchet MS", Verdana, sans-serif',
      fontSize: '13px',
      fontStyle: 'bold',
      color: isMe ? '#ffd27a' : '#fff3d6',     // your own name is golden
      stroke: '#3b2a1a',
      strokeThickness: 4,
      resolution: 3,                           // sharper text when the camera zooms in
    }).setOrigin(0.5, 1).setDepth(100000);
    this.lean = 0;
    this.hidden = false;                // voted out: locked out of the courtyard
    this.frozen = false;
    this.statue = null;
  }

  // x,y = feet position. vx = sideways speed as a fraction of full speed (-1..1)
  place(x, y, moving, vx, time) {
    this.pos.x = x;
    this.pos.y = y;
    if (this.frozen) moving = false;                                      // statues don't hop
    const bounce = moving ? Math.abs(Math.sin(time / 90)) * 3 : 0;       // little hop while walking
    this.lean += ((moving ? Phaser.Math.Clamp(vx, -1, 1) * 0.15 : 0) - this.lean) * 0.2;
    const wobble = this.busy && !this.frozen ? Math.sin(time / 80) * 0.12 : 0;   // working on a task
    this.sprite.setPosition(x, y + FOOT_PAD - bounce).setDepth(y).setRotation(this.lean + wobble);
    this.shadow.setPosition(x, y).setDepth(y - 0.1);
    this.tag.setPosition(x, y - 52);
    if (this.statue) {
      this.statue.setPosition(x, y);
      this.statue.update(time);
    }
  }

  setFrozen(frozen) {
    if (frozen === this.frozen) return;
    this.frozen = frozen;
    if (frozen) {
      this.sprite.setTint(0xa9d8ff);                                      // icy blue
      this.statue = new IceStatue(this.scene, this.pos.x, this.pos.y);
    } else {
      this.sprite.clearTint();
      if (this.statue) this.statue.destroy();
      this.statue = null;
    }
    this.applyVisibility();
  }

  // Out of sight (behind a wall or too far away)
  setFogged(fogged) {
    if (fogged === this.fogged) return;
    this.fogged = fogged;
    this.applyVisibility();
  }

  applyVisibility() {
    const seen = !this.hidden && !this.fogged;
    for (const o of [this.sprite, this.shadow, this.tag]) o.setVisible(seen);
    if (this.statue) this.statue.setVisible(seen);
  }

  setNameColor(color) {
    this.tag.setColor(color);
  }

  // A player who was voted out disappears from the courtyard
  setHidden(hidden) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.applyVisibility();
  }
}

export default class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  // init() runs every time the scene starts, so reset per-run values here
  init() {
    this.kids = new Map();          // player id -> KidView
    this.snapshots = [];            // recent snapshots from the host, oldest first
    this.clockOffset = null;        // host clock = our clock - clockOffset
    this.pending = [];              // move commands sent but not yet confirmed by the host
    this.seq = 0;                   // number of the last command we sent
    this.cmd = { dx: 0, dy: 0, dt: 0 };   // the command we are still collecting
    this.hardSync = false;          // next snapshot: jump to the host's position (after a teleport)
    this.phase = 'role';            // role | play | meeting_discuss | meeting_vote | reveal
    this.phaseEndsAt = 0;           // host clock time when the current timed phase ends
    this.meetingReason = null;      // 'report' or 'bell'
    this.role = null;               // OUR role only. We never learn anyone else's.
    this.partnerName = '';          // for an It with a partner
    this.partnerIds = [];
    this.frozen = false;            // we were tagged
    this.out = false;               // we were voted out
    this.bellUsed = false;
    this.tasks = [];                // our task ids (fake ones for an It)
    this.done = new Set();
    this.holding = null;            // { id, start } while we hold Use
    this.markers = new Map();
    this.playStartedAt = null;      // our clock: when play began (the bell is locked for the first 20 s)
    this.watchId = null;            // ghost camera: whose view we are watching
    this.tagReadyAt = 0;            // our clock: when Tag is ready again
    this.tagTotal = 0;              // length of the current cooldown in ms (for the ring)
    this.toastTimer = null;
    this.nextHudUpdate = 0;
    this.debugOn = new URLSearchParams(window.location.search).has('debug');
  }

  // A ghost is a player who can't play any more (frozen or voted out) but can still watch and ghost-chat
  get ghost() {
    return this.frozen || this.out;
  }

  create() {
    const lobby = net.latest[MSG.LOBBY];
    if (!lobby || net.myId === null) {            // should not happen, but never get stuck on a black screen
      net.close();
      this.scene.start('MenuScene');
      return;
    }
    this.myId = net.myId;
    this.players = lobby.players;
    this.names = new Map(lobby.players.map((p) => [p.id, p.name]));

    const first = net.latest[MSG.SNAPSHOT];
    const start = first && first.players.find((p) => p.id === this.myId);
    this.me = start ? { x: start.x, y: start.y } : { x: SPAWNS[this.myId].x, y: SPAWNS[this.myId].y };

    this.buildWorld();
    this.buildKids();
    this.buildCamera();
    this.buildInput();
    this.buildHud();
    this.fog = new Fog(this);
    this.minimap = new MiniMap(this.hud);

    // Listen to the host. (All removed again in cleanup.)
    this.listeners = [
      [MSG.SNAPSHOT, (snap) => this.onSnapshot(snap)],
      [MSG.PHASE, (d) => this.setPhase(d)],
      [MSG.ROLE, (d) => this.applyRole(d)],
      [MSG.TAG_COOLDOWN, (d) => { if (d.ms === CONFIG.TAG_COOLDOWN * 1000) playSound('tag'); this.tagTotal = d.ms; this.tagReadyAt = performance.now() + d.ms; }],
      [MSG.TASK_DONE, ({ taskId }) => {
        playSound('task');
        this.done.add(taskId);
        this.holding = null;
        this.markers.get(taskId)?.setAlpha(0.25);
        this.renderTasks();
        this.toast(this.role === ROLES.IT ? 'Looked busy!' : 'Task done!');
      }],
      [MSG.BELL_USED, () => { this.bellUsed = true; }],
      [MSG.CHAT_BROADCAST, (d) => this.meetingUI.addChat(d)],
      [MSG.VOTE_STATUS, (d) => { if (d.votedIds.length) playSound('vote'); this.meetingUI.setVoted(d.votedIds); }],
      [MSG.VOTE_RESULT, (d) => this.meetingUI.showResult(d)],
      ['host-left', () => this.leave('The host left the room.')],
    ];
    for (const [name, fn] of this.listeners) net.on(name, fn);

    // Catch up on anything that arrived before this scene existed
    if (first) this.onSnapshot(first);
    if (net.latest[MSG.PHASE]) this.setPhase(net.latest[MSG.PHASE]);
    if (net.latest[MSG.ROLE]) this.applyRole(net.latest[MSG.ROLE]);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
  }

  // ---------- building the scene ----------

  buildWorld() {
    this.cameras.main.setBackgroundColor(0x3b2a1a);
    this.add.image(0, 0, 'ground').setOrigin(0, 0).setDepth(-100000);

    HOUSES.forEach((b, i) => this.placeBox(`house${i}`, b));
    LOW_WALLS.forEach((b, i) => this.placeBox(`wall${i}`, b));
    TREES.forEach(([x, y]) => this.placeProp('tree', x, y));
    CARTS.forEach(([x, y]) => this.placeProp('cart', x, y));
    WELLS.forEach(([x, y]) => this.placeProp('well', x, y));
    this.placeProp('bell', BELL.x, BELL.y);

    // Debug drawing (red boxes = what blocks you). Press C, or open the page with ?debug
    this.debugGfx = this.add.graphics().setDepth(99999);
  }

  placeBox(key, b) {
    this.add.image(b.x - BOX_OVERHANG, b.y + b.d + BOX_SHADOW, key).setOrigin(0, 1).setDepth(b.y + b.d);
  }

  placeProp(key, x, y) {
    this.add.image(x, y + FOOT_PAD, key).setOrigin(0.5, 1).setDepth(y);
  }

  buildKids() {
    for (const p of this.players) {
      this.kids.set(p.id, new KidView(this, p.id, p.name, p.id === this.myId));
    }
    this.kids.get(this.myId).place(this.me.x, this.me.y, false, 0, 0);
  }

  buildCamera() {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD_W, WORLD_H);
    this.updateZoom();
    // The camera follows an invisible point. Normally it sits on us; a ghost can slide it onto others.
    this.camTarget = { x: this.me.x, y: this.me.y };
    cam.startFollow(this.camTarget, false, CONFIG.CAMERA_LERP, CONFIG.CAMERA_LERP);
    cam.centerOn(this.me.x, this.me.y);
    this.scale.on('resize', this.updateZoom, this);
  }

  updateZoom() {
    const shortSide = Math.min(this.scale.width, this.scale.height);
    const zoom = Phaser.Math.Clamp(shortSide / CONFIG.VIEW_SHORT_SIDE, CONFIG.ZOOM_MIN, CONFIG.ZOOM_MAX);
    this.cameras.main.setZoom(zoom);
  }

  buildInput() {
    const kb = this.input.keyboard;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,Q,E', false);
    for (const k of ['SPACE', 'C', 'R', 'B']) kb.addKey(k, false);   // registered so HOLDING a key doesn't repeat it
    // One-off actions use "keydown" events. (Checking "was it pressed this frame?" can miss a quick
    // tap on a slow phone, because a key that goes down and up inside one frame looks like nothing.)
    // They are all ignored while the player is typing in the chat box.
    const on = (key, fn) => kb.on(`keydown-${key}`, () => { if (!typing()) fn(); });
    on('ESC', () => this.leave());
    on('SPACE', () => this.tryTag());
    on('R', () => this.tryReport());
    on('B', () => this.tryBell());
    on('C', () => { this.debugOn = !this.debugOn; });
    on('Q', () => { if (this.ghost) this.cycleWatch(-1); });
    on('LEFT', () => { if (this.ghost) this.cycleWatch(-1); });
    on('E', () => { if (this.ghost) this.cycleWatch(1); else this.startTask(); });
    kb.on('keyup-E', () => this.stopTask());
    on('RIGHT', () => { if (this.ghost) this.cycleWatch(1); });

    const root = document.getElementById('ui-root');
    this.joystick = new Joystick(root);
    this.actions = new ActionButtons(root, {
      onTag: () => this.tryTag(),
      onReport: () => this.tryReport(),
      onBell: () => this.tryBell(),
      onTask: () => this.startTask(),
      onTaskEnd: () => this.stopTask(),
    });
    this.roleCard = new RoleCard(root);
    this.meetingUI = new MeetingUI(root, {
      myId: this.myId,
      getPlayers: () => this.players.map((p) => ({ id: p.id, name: p.name, status: this.statusOf(p.id) })),
      drawKid: (canvas, id, frozen) => this.drawKid(canvas, id, frozen),
      onChat: (text) => net.send(MSG.CHAT, { text }),
      onVote: (targetId) => net.send(MSG.VOTE, { targetId }),
    });
  }

  buildHud() {
    this.hud = document.createElement('div');
    this.hud.className = 'hud';
    this.hud.innerHTML = `
      <div class="hud-chip">
        <div id="hud-fps">-- FPS</div>
        <div id="hud-room"></div>
        <div id="hud-ping"></div>
      </div>
      <button class="hud-btn" id="hud-leave" aria-label="Leave the game">Leave</button>
      <div class="taskbar"><div id="task-fill"></div><span>Team tasks</span></div>
      <div class="task-list" id="task-list" hidden></div>
      <div class="hud-banner" id="hud-banner" hidden></div>
      <div class="hud-toast" id="hud-toast"></div>
      <div class="hud-hint" id="hud-hint">WASD to move. R = report, B = bell.</div>
      <div class="spectate" id="spectate" hidden>
        <button class="btn" id="watch-prev" aria-label="Watch the previous player">&lsaquo;</button>
        <div class="spectate-name" id="watch-name"></div>
        <button class="btn" id="watch-next" aria-label="Watch the next player">&rsaquo;</button>
      </div>`;
    document.getElementById('ui-root').appendChild(this.hud);
    const $ = (id) => this.hud.querySelector(id);
    this.fpsEl = $('#hud-fps');
    this.fillEl = $('#task-fill');
    this.taskListEl = $('#task-list');
    this.pingEl = $('#hud-ping');
    this.bannerEl = $('#hud-banner');
    this.toastEl = $('#hud-toast');
    this.hintEl = $('#hud-hint');
    this.spectateEl = $('#spectate');
    this.watchNameEl = $('#watch-name');
    $('#hud-room').textContent = net.roomCode ? `Room ${net.roomCode}` : 'Practice';
    $('#hud-leave').addEventListener('click', () => this.leave());
    $('#watch-prev').addEventListener('click', () => this.cycleWatch(-1));
    $('#watch-next').addEventListener('click', () => this.cycleWatch(1));
  }

  // ---------- messages from the host ----------

  setPhase(data) {
    if (data.phase === 'end') { this.scene.start('ResultScene'); return; }
    this.holding = null;
    setMood({ play: 'play', meeting_vote: 'vote' }[data.phase] || null);
    if (data.phase === 'meeting_discuss') playSound('bell');
    this.phase = data.phase;
    this.phaseEndsAt = data.endsAt;
    if (data.reason) this.meetingReason = data.reason;
    // Players may have been teleported (meeting start or end): forget unconfirmed moves, and take the host's word
    this.pending = [];
    this.cmd = { dx: 0, dy: 0, dt: 0 };
    this.hardSync = true;
    if (data.phase === 'play' && this.playStartedAt === null) this.playStartedAt = performance.now();
    this.syncMeeting();
  }

  // Open, update or close the meeting screen to match the current phase
  syncMeeting() {
    const stage = { meeting_discuss: 'discuss', meeting_vote: 'vote', reveal: 'reveal' }[this.phase];
    if (!stage) { this.meetingUI.close(); return; }
    if (!this.meetingUI.isOpen) this.meetingUI.open(this.meetingReason);
    this.meetingUI.setStage(stage);
  }

  // The host told us our (private) role
  applyRole(data) {
    this.role = data.role;
    this.partnerName = data.partnerName || '';
    this.partnerIds = data.partnerIds || [];
    this.hintEl.textContent = this.role === ROLES.IT
      ? 'WASD to move. Space = tag, hold E = fake task, R = report, B = bell.'
      : 'WASD to move. Hold E = task, R = report, B = bell.';
    this.tasks = data.tasks || [];
    for (const id of this.tasks) {
      if (this.markers.has(id)) continue;
      const s = TASK_SPOTS[id];                           // only OUR spots are drawn
      this.markers.set(id, this.add.text(s.x, s.y, s.icon, { fontSize: '22px', padding: { y: 4 } }).setOrigin(0.5).setDepth(s.y - 8));
    }
    this.renderTasks();
    for (const id of this.partnerIds) {                  // an It sees the other It's name in red
      if (this.kids.has(id)) this.kids.get(id).setNameColor('#ff9a7a');
    }
  }

  onSnapshot(snap) {
    // Learn the difference between the host's clock and ours (smoothed, so network jitter doesn't shake it)
    const offset = performance.now() - snap.t;
    this.clockOffset = this.clockOffset === null ? offset : this.clockOffset + (offset - this.clockOffset) * 0.1;

    this.fillEl.style.width = `${Math.round((snap.taskProgress || 0) * 100)}%`;
    snap.byId = {};
    for (const p of snap.players) snap.byId[p.id] = p;
    this.snapshots.push(snap);
    if (this.snapshots.length > 40) this.snapshots.shift();

    this.reconcile(snap);
    if (this.meetingUI.isOpen) this.meetingUI.refresh();   // somebody may have become frozen or voted out
  }

  // Compare our predicted position with what the host says, and fix small differences gently
  reconcile(snap) {
    const mine = snap.byId[this.myId];
    if (!mine) return;

    if (mine.frozen || mine.ejected) {                   // frozen or voted out: the host's word is final
      if (mine.frozen && !this.frozen) this.onFrozen();
      else if (mine.ejected && !mine.frozen && !this.out) this.onOut();
      this.me.x = mine.x;
      this.me.y = mine.y;
      return;
    }

    if (this.hardSync) {                                 // we were teleported: just go there
      this.me.x = mine.x;
      this.me.y = mine.y;
      this.hardSync = false;
      return;
    }

    // Commands the host has already applied are inside its answer. Forget them.
    this.pending = this.pending.filter((c) => c.seq > mine.seq);

    // Start from the host's position, then replay what the host hasn't seen yet
    let p = { x: mine.x, y: mine.y };
    for (const c of this.pending) p = applyMove(p.x, p.y, c.dx, c.dy, c.dt);
    if (this.cmd.dt > 0) p = applyMove(p.x, p.y, this.cmd.dx, this.cmd.dy, this.cmd.dt);

    const ex = p.x - this.me.x;
    const ey = p.y - this.me.y;
    const error = Math.hypot(ex, ey);
    if (error > CONFIG.RECONCILE_SNAP_DIST) {            // way off: jump
      this.me.x = p.x;
      this.me.y = p.y;
    } else if (error > 0.25) {                           // a little off: slide
      this.me.x += ex * CONFIG.RECONCILE_SMOOTH;
      this.me.y += ey * CONFIG.RECONCILE_SMOOTH;
    }
  }

  // We just got frozen!
  onFrozen() {
    this.frozen = true;
    playSound('freeze');
    this.kids.get(this.myId).setFrozen(true);
    this.becomeGhost('You are frozen! You can still watch everyone.');
  }

  // We were just voted out
  onOut() {
    this.out = true;
    this.kids.get(this.myId).setHidden(true);
    this.becomeGhost('You were voted out. You can still watch everyone.');
    this.cycleWatch(1);                                  // start by watching someone else
  }

  becomeGhost(message) {
    this.pending = [];
    this.cmd = { dx: 0, dy: 0, dt: 0 };
    this.bannerEl.textContent = message;
    this.bannerEl.hidden = false;
    this.spectateEl.hidden = false;
    this.hintEl.hidden = true;
    this.watchId = this.myId;
    this.refreshWatchLabel();
  }

  // ---------- tagging, reporting, ringing the bell ----------

  // The nearest kid we could tag right now, or null. (Just for the button's glow and a friendly message:
  // the host double-checks everything itself.)
  findTagTarget() {
    for (const [id, view] of this.kids) {
      if (id === this.myId || view.hidden || view.fogged || view.frozen || this.partnerIds.includes(id)) continue;
      if (Math.hypot(view.pos.x - this.me.x, view.pos.y - this.me.y) <= CONFIG.TAG_RANGE) return id;
    }
    return null;
  }

  tryTag() {
    if (this.role !== ROLES.IT || this.ghost || this.phase !== 'play') return;
    if (performance.now() < this.tagReadyAt) { this.actions.shake('tag'); return; }
    if (this.findTagTarget() === null) {
      this.actions.shake('tag');
      this.toast('No one is close enough');
      return;
    }
    net.send(MSG.ACTION_TAG);                            // the host decides if it really worked
  }

  // A frozen statue within reach?
  findReportTarget() {
    for (const [id, view] of this.kids) {
      if (id === this.myId || view.hidden || view.fogged || !view.frozen) continue;
      if (Math.hypot(view.pos.x - this.me.x, view.pos.y - this.me.y) <= CONFIG.REPORT_RANGE) return id;
    }
    return null;
  }

  tryReport() {
    if (this.ghost || this.phase !== 'play') return;
    if (this.findReportTarget() === null) {
      this.actions.shake('report');
      this.toast('No frozen friend close enough');
      return;
    }
    net.send(MSG.ACTION_REPORT);
  }

  // Milliseconds until the bell unlocks (it is locked for the first 20 seconds of play)
  bellWait() {
    const lock = CONFIG.BELL_LOCKOUT_SECONDS * 1000;
    if (this.playStartedAt === null) return lock;
    return Math.max(0, lock - (performance.now() - this.playStartedAt));
  }

  nearBell() {
    return Math.hypot(this.me.x - BELL.x, this.me.y - BELL.y) <= CONFIG.BELL_RANGE;
  }

  tryBell() {
    if (this.ghost || this.phase !== 'play') return;
    if (this.bellUsed) { this.toast('You already used your bell'); return; }
    const wait = this.bellWait();
    if (wait > 0) {
      this.actions.shake('bell');
      this.toast(`The bell unlocks in ${Math.ceil(wait / 1000)} s`);
      return;
    }
    if (!this.nearBell()) {
      this.actions.shake('bell');
      this.toast('Walk up to the bell first');
      return;
    }
    net.send(MSG.ACTION_BELL);
  }

  // ---------- tasks ----------

  renderTasks() {
    this.taskListEl.hidden = this.tasks.length === 0;
    this.taskListEl.textContent = this.role === ROLES.IT ? 'Fake tasks' : 'Your tasks';
    for (const id of this.tasks) {
      const row = document.createElement('div');
      row.textContent = `${TASK_SPOTS[id].icon} ${TASK_SPOTS[id].name}`;
      row.className = this.done.has(id) ? 'done' : '';
      this.taskListEl.append(row);
    }
  }

  findTask() {
    return this.tasks.find((id) => !this.done.has(id)
      && Math.hypot(TASK_SPOTS[id].x - this.me.x, TASK_SPOTS[id].y - this.me.y) <= CONFIG.TASK_RANGE) ?? null;
  }

  startTask() {
    if (this.ghost || this.phase !== 'play' || this.holding) return;
    const id = this.findTask();
    if (id === null) { this.actions.shake('task'); this.toast('Walk to one of your task spots'); return; }
    this.sendCommand();                                  // the host needs our latest position first
    this.holding = { id, start: performance.now() };
    net.send(MSG.ACTION_TASK_START, { taskId: id });
  }

  stopTask() {
    if (!this.holding) return;
    this.holding = null;
    net.send(MSG.ACTION_TASK_STOP);
  }

  // ---------- ghost camera ----------

  cycleWatch(step) {
    const ids = [...this.kids.keys()].filter((id) => !this.kids.get(id).hidden).sort((a, b) => a - b);
    let i = ids.indexOf(this.watchId);
    if (i === -1) i = step > 0 ? -1 : 0;
    this.watchId = ids[(i + step + ids.length) % ids.length];
    this.refreshWatchLabel();
  }

  refreshWatchLabel() {
    const name = this.names.get(this.watchId) || '';
    this.watchNameEl.textContent = this.watchId === this.myId ? `${name} (you)` : name;
  }

  // ---------- meeting screen helpers ----------

  // 'alive' | 'frozen' | 'out', from the newest snapshot
  statusOf(id) {
    const newest = this.snapshots[this.snapshots.length - 1];
    const p = newest && newest.byId[id];
    if (!p) return 'alive';
    if (p.frozen) return 'frozen';
    return p.ejected ? 'out' : 'alive';
  }

  // Paint a small portrait (head and shoulders) of a kid into a canvas, using the same art as the courtyard
  drawKid(canvas, id, frozen) {
    const src = this.textures.get(`kid${id}`).getSourceImage();
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(src, 0, 0, 32, 38, 0, 0, canvas.width, canvas.height);
    if (frozen) {
      ctx.globalCompositeOperation = 'source-atop';      // paint only where the kid is
      ctx.fillStyle = 'rgba(150, 210, 255, 0.55)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---------- every frame ----------

  update(time, delta) {
    const dtMs = Math.min(delta, 50);           // capped so a lag spike can't make us jump through a wall

    // 1) Move ourselves right away (only in play, and never as a ghost)
    const canMove = this.phase === 'play' && !this.ghost;
    const dir = canMove ? this.readInput() : { x: 0, y: 0 };
    const moving = dir.x !== 0 || dir.y !== 0;
    if (moving) {
      const next = applyMove(this.me.x, this.me.y, dir.x, dir.y, dtMs);
      this.me.x = next.x;
      this.me.y = next.y;
    }
    if (moving) this.stopTask();
    // 2) Tell the host about it
    this.recordInput(dir, dtMs);

    this.kids.get(this.myId).busy = !!this.holding;
    this.kids.get(this.myId).place(this.me.x, this.me.y, moving, dir.x, time);
    this.updateRemoteKids(time);
    this.updateCamera();
    this.updateSight();
    this.updateRoleCard();
    this.updateActions();
    if (this.meetingUI.isOpen) this.meetingUI.setSeconds(this.secondsLeft());
    this.updateDebug();
    this.updateHud(time);
  }

  // The direction we want to walk: { x, y }, each -1..1, never faster than 1 in total
  readInput() {
    const k = this.keys;
    const x = (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0);
    const y = (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0);
    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    }
    return { x: this.joystick.vector.x, y: this.joystick.vector.y };
  }

  // Collect movement into a command. Send it every 50 ms, or at once when the direction changes.
  recordInput(dir, dtMs) {
    const c = this.cmd;
    if (dir.x !== c.dx || dir.y !== c.dy) this.sendCommand();
    c.dx = dir.x;
    c.dy = dir.y;
    c.dt += dtMs;
    if (c.dt >= 1000 / CONFIG.INPUT_RATE) this.sendCommand();
  }

  sendCommand() {
    const c = this.cmd;
    if (!this.ghost && (c.dx !== 0 || c.dy !== 0) && c.dt > 0) {   // standing still needs no message
      const command = {
        seq: ++this.seq,
        dx: Math.round(c.dx * 1000) / 1000,
        dy: Math.round(c.dy * 1000) / 1000,
        dt: Math.round(c.dt),
      };
      this.pending.push(command);
      if (this.pending.length > 60) this.pending.shift();
      net.send(MSG.INPUT, command);
    }
    c.dt = 0;
  }

  // Draw every other kid at the moment 100 ms ago, blended between two snapshots
  updateRemoteKids(time) {
    if (this.clockOffset === null) return;
    const renderT = performance.now() - this.clockOffset - CONFIG.INTERP_DELAY_MS;
    const newest = this.snapshots[this.snapshots.length - 1];
    for (const [id, view] of this.kids) {
      if (id === this.myId) continue;
      const s = this.sample(id, renderT);
      if (!s) continue;
      const latest = newest.byId[id];
      view.busy = !!(latest && latest.busy);
      if (latest && latest.frozen && !view.frozen && !view.fogged) playSound('freeze');
      view.setFrozen(!!(latest && latest.frozen));                          // freeze the moment the newest snapshot says so
      view.setHidden(!!(latest && latest.ejected && !latest.frozen));       // voted out: gone from the courtyard
      view.place(s.x, s.y, s.speed > 8, s.vx / CONFIG.PLAYER_SPEED, time);
    }
  }

  // Where was player `id` at host time `renderT`?
  sample(id, renderT) {
    const snaps = this.snapshots;
    if (snaps.length === 0) return null;
    let i = snaps.length - 1;
    while (i > 0 && snaps[i].t > renderT) i--;          // newest snapshot at or before renderT
    const a = snaps[i];
    const b = snaps[i + 1];
    const pa = a.byId[id];
    if (!pa) return null;
    const pb = b && b.byId[id];
    const span = b ? b.t - a.t : 0;
    // Nothing newer to blend with, or the host teleported everyone in between: hold still, then jump
    if (!pb || span <= 0 || renderT <= a.t || (a.epoch || 0) !== (b.epoch || 0)) {
      return { x: pa.x, y: pa.y, vx: 0, speed: 0 };
    }
    const k = Math.min(1, (renderT - a.t) / span);
    const vx = ((pb.x - pa.x) / span) * 1000;
    const vy = ((pb.y - pa.y) / span) * 1000;
    return {
      x: pa.x + (pb.x - pa.x) * k,
      y: pa.y + (pb.y - pa.y) * k,
      vx,
      speed: Math.hypot(vx, vy),
    };
  }

  // Camera: stay on ourselves, or (as a ghost) glide towards whoever we are watching
  updateCamera() {
    let target = this.me;
    let ease = 1;
    if (this.ghost) {
      const view = this.kids.get(this.watchId);
      target = this.watchId === this.myId || !view ? this.me : view.pos;
      ease = 0.15;
    }
    this.camTarget.x += (target.x - this.camTarget.x) * ease;
    this.camTarget.y += (target.y - this.camTarget.y) * ease;
  }

  // Ghosts see everything; the living only what is in sight
  updateSight() {
    this.fog.update(this.me.x, this.me.y, !this.ghost);
    for (const [id, view] of this.kids) {
      if (id !== this.myId) view.setFogged(!this.ghost && !canSee(this.me.x, this.me.y, view.pos.x, view.pos.y));
    }
    this.minimap.draw(this.me, this.tasks.filter((id) => !this.done.has(id)));
  }

  secondsLeft() {
    if (this.clockOffset === null) return CONFIG.ROLE_CARD_SECONDS;
    const left = this.phaseEndsAt - (performance.now() - this.clockOffset);
    return Math.max(0, Math.ceil(left / 1000));
  }

  updateRoleCard() {
    if (this.phase === 'role' && this.role !== null) {
      this.roleCard.show(this.role, this.partnerName);
      this.roleCard.setSeconds(this.secondsLeft());
    } else {
      this.roleCard.hide();
    }
  }

  // The round buttons (only for a living player while play is running)
  updateActions() {
    if (this.ghost || this.phase !== 'play' || this.role === null) {
      this.actions.hideAll();
      return;
    }
    const now = performance.now();

    if (this.role === ROLES.IT) {                                           // Tag + its cooldown ring
      const remaining = Math.max(0, this.tagReadyAt - now);
      const progress = this.tagTotal > 0 ? 1 - remaining / this.tagTotal : 1;
      this.actions.set('tag', { visible: true, progress, lit: remaining === 0 && this.findTagTarget() !== null });
    } else {
      this.actions.set('tag', { visible: false });
    }

    const held = this.holding ? Math.min(1, (now - this.holding.start) / (CONFIG.TASK_HOLD_SECONDS * 1000)) : 1;
    this.actions.set('task', { visible: true, progress: held, lit: !this.holding && this.findTask() !== null });
    this.actions.set('report', { visible: true, progress: 1, lit: this.findReportTarget() !== null });

    if (this.bellUsed) {
      this.actions.set('bell', { visible: false });
    } else {                                                                // the ring fills during the 20 s lockout
      const wait = this.bellWait();
      const progress = 1 - wait / (CONFIG.BELL_LOCKOUT_SECONDS * 1000);
      this.actions.set('bell', { visible: true, progress, lit: wait === 0 && this.nearBell() });
    }
  }

  updateDebug() {
    this.debugGfx.clear();
    if (!this.debugOn) return;
    this.debugGfx.lineStyle(1, 0xff0000, 1);
    for (const c of COLLIDERS) this.debugGfx.strokeRect(c.x, c.y, c.w, c.h);
    this.debugGfx.lineStyle(1, 0x00ffff, 1);
    this.debugGfx.strokeCircle(this.me.x, this.me.y, CONFIG.PLAYER_RADIUS);
  }

  updateHud(time) {
    if (time < this.nextHudUpdate) return;              // twice a second is plenty
    this.nextHudUpdate = time + 500;
    this.fpsEl.textContent = `${Math.round(this.game.loop.actualFps)} FPS`;
    if (!net.isHost) this.pingEl.textContent = net.rtt === null ? 'Ping --' : `Ping ${net.rtt} ms`;
  }

  // A short message in the middle of the screen
  toast(text) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1600);
  }

  // ---------- leaving ----------

  leave(notice) {
    net.close();
    this.scene.start('MenuScene', { notice });
  }

  cleanup() {
    setMood(null);
    for (const [name, fn] of this.listeners || []) net.off(name, fn);
    this.scale.off('resize', this.updateZoom, this);
    clearTimeout(this.toastTimer);
    if (this.joystick) this.joystick.destroy();
    if (this.actions) this.actions.destroy();
    if (this.roleCard) this.roleCard.destroy();
    if (this.meetingUI) this.meetingUI.destroy();
    if (this.hud) this.hud.remove();
  }
}
