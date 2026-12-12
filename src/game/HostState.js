// HostState.js
// The "referee". It runs ONLY in the host's browser and is the single source of truth:
// who is in the room, who is It, where everyone stands, who is frozen or voted out, what phase we are in,
// and how every meeting and vote turns out.
// Clients send requests ("I want to move", "I want to tag", "I vote for 3"); the host decides what really happens.
// No Phaser code here. It talks through the Network object it is given.
//
// PRIVACY RULES
//  * A role is only ever sent with sendTo() to the one player it belongs to.
//  * Snapshots and everything sent with broadcast() never contain roles or who tagged whom.
//  * While voting, everyone is told WHO has voted but never WHAT they voted. Votes come out together in the reveal.
//  * Ghost chat is sent only to frozen / voted-out players. Living players never receive it.
//
// PHASES:  lobby -> role -> play -> meeting_discuss -> meeting_vote -> reveal -> play -> ...

import { CONFIG } from '../config.js';
import { MSG, LOCAL } from '../net/Protocol.js';
import { BELL, SPAWNS } from './Map.js';
import { applyMove } from './Movement.js';
import { ROLES, assignRoles } from './Roles.js';
import { TASK_SPOTS } from './Tasks.js';

const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Which way is a kid facing? 0 = down, 1 = left, 2 = right, 3 = up
function facing(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 2;
  return dy < 0 ? 3 : 0;
}

export class HostState {
  // options.minPlayers: how many players the Start button needs
  constructor(net, options = {}) {
    this.net = net;
    this.minPlayers = options.minPlayers || CONFIG.START_MIN_PLAYERS;
    this.practice = false;         // practice mode: you are It, with 3 dummies to freeze
    this.phase = 'lobby';
    this.phaseEndsAt = 0;          // host clock (performance.now) when the current timed phase ends
    this.playStartedAt = 0;        // when the match proper began (the bell stays locked for the first 20 s)
    this.epoch = 0;                // goes up every time players are TELEPORTED, so screens don't blend across it
    this.meeting = null;           // during a meeting: { votes: Map(voter id -> target id or 'skip') }
    this.players = new Map();      // player id (0..7) -> player object
    this.byConn = new Map();       // connection id -> player id
    this.tickCount = 0;
    this.timer = null;

    // Saved so we can unplug them again in stop()
    this.onMsg = (connId, type, data) => this.handleMessage(connId, type, data);
    this.onClose = (connId) => this.handleDisconnect(connId);
  }

  start() {
    this.net.on('client-msg', this.onMsg);
    this.net.on('client-close', this.onClose);
    this.timer = setInterval(() => this.tick(), 1000 / CONFIG.TICK_RATE_HOST);
  }

  stop() {
    clearInterval(this.timer);
    this.net.off('client-msg', this.onMsg);
    this.net.off('client-close', this.onClose);
  }

  // Practice mode (a room with no network): you are It, and three dummies stand still for you to freeze
  enablePractice() {
    this.practice = true;
    this.minPlayers = 1;
  }

  // A "living" player is still in the game: connected, not frozen, not voted out
  isLiving(p) {
    return p.connected && !p.frozen && !p.ejected;
  }

  playerOf(connId) {
    return this.players.get(this.byConn.get(connId));
  }

  // ---------- messages from clients ----------

  handleMessage(connId, type, data) {
    switch (type) {
      case MSG.JOIN: this.onJoin(connId, data); break;
      case MSG.START: this.onStart(connId); break;
      case MSG.INPUT: this.onInput(connId, data); break;
      case MSG.ACTION_TAG: this.onTag(connId); break;
      case MSG.ACTION_REPORT: this.onReport(connId); break;
      case MSG.ACTION_BELL: this.onBell(connId); break;
      case MSG.CHAT: this.onChat(connId, data); break;
      case MSG.VOTE: this.onVote(connId, data); break;
      case MSG.ACTION_TASK_START: this.onTaskStart(connId, data); break;
      case MSG.ACTION_TASK_STOP: { const p = this.playerOf(connId); if (p) p.task = null; break; }
      case MSG.REMATCH: this.onRematch(connId); break;
      default: break;              // unknown or later-stage messages are ignored for now
    }
  }

  onJoin(connId, data) {
    if (this.byConn.has(connId)) return;                                  // already in
    if (this.phase !== 'lobby') return this.reject(connId, 'The game has already started.');
    if (this.players.size >= CONFIG.MAX_PLAYERS) return this.reject(connId, 'The room is full.');

    const player = this.addPlayer(connId, data && data.name, false);
    this.net.sendTo(connId, MSG.WELCOME, { id: player.id });
    this.sendLobby();
  }

  addPlayer(connId, rawName, isBot) {
    // The lowest free number 0..7 becomes the player's id (and decides their colour and spawn)
    let id = 0;
    while (this.players.has(id)) id++;

    const player = {
      id,
      connId,
      isBot,                       // dummies in practice mode
      name: this.uniqueName(rawName),
      x: 0, y: 0,
      seq: 0,                      // number of the last move command we applied
      dir: 0,
      connected: true,
      budget: CONFIG.COMMAND_BUDGET_MS,
      lastCmdAt: 0,
      role: null,                  // SECRET. Set when the game starts. Never put in a snapshot.
      frozen: false,               // tagged by an It (or left the game)
      ejected: false,              // voted out (or left the game)
      tagReadyAt: 0,               // when this player's Tag is ready again (host clock)
      bellUsed: false,             // each player may ring the bell once per game
      lastChatAt: 0,
    };
    this.players.set(id, player);
    this.byConn.set(connId, id);
    return player;
  }

  reject(connId, reason) {
    this.net.sendTo(connId, MSG.JOIN_REJECT, { reason });
  }

  // Clean up a name and make sure nobody else in the room has the same one
  uniqueName(raw) {
    const base = String(raw || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, CONFIG.NAME_MAX) || 'Kid';
    const taken = (n) => [...this.players.values()].some((p) => p.name.toLowerCase() === n.toLowerCase());
    let name = base;
    for (let n = 2; taken(name); n++) {
      name = base.slice(0, CONFIG.NAME_MAX - 2) + ' ' + n;
    }
    return name;
  }

  onStart(connId) {
    if (connId !== LOCAL) return;                         // only the host may start the game
    if (this.phase !== 'lobby') return;
    if (this.players.size < this.minPlayers) return;
    this.startGame();
  }

  // A move command: "I held direction (dx,dy) for dt milliseconds". The host replays it.
  onInput(connId, data) {
    if (this.phase !== 'play' || !data) return;
    const p = this.playerOf(connId);
    if (!p || !this.isLiving(p)) return;                  // frozen and voted-out players cannot move

    let dx = Number(data.dx);
    let dy = Number(data.dy);
    let dt = Number(data.dt);
    const seq = Number(data.seq);
    if (![dx, dy, dt, seq].every(Number.isFinite)) return;      // ignore garbage

    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }                      // nobody walks faster than the speed limit
    dt = clamp(dt, 0, CONFIG.MAX_COMMAND_MS);

    // Anti-cheat: the time a player may spend moving can never run ahead of the real clock
    const now = performance.now();
    p.budget = Math.min(CONFIG.COMMAND_BUDGET_MS, p.budget + (now - p.lastCmdAt));
    p.lastCmdAt = now;
    const allowed = Math.min(dt, p.budget);
    p.budget -= allowed;

    const next = applyMove(p.x, p.y, dx, dy, allowed);
    if (len > 0.1) p.task = null;                               // walking away cancels a task
    p.x = next.x;
    p.y = next.y;
    if (len > 0.1) p.dir = facing(dx, dy);
    if (seq > p.seq) p.seq = seq;                               // tells the player "I have applied up to here"
  }

  // "I want to tag someone." The host checks everything itself and never says who was tagged by whom.
  onTag(connId) {
    if (this.phase !== 'play') return;
    const tagger = this.playerOf(connId);
    if (!tagger || tagger.role !== ROLES.IT || !this.isLiving(tagger)) return;   // kids can't tag
    const now = performance.now();
    if (now < tagger.tagReadyAt) return;                        // still recharging

    // The nearest living Kid within reach. A little extra reach makes up for network delay.
    const reach = CONFIG.TAG_RANGE + CONFIG.TAG_LENIENCY;
    let target = null;
    let best = reach;
    for (const q of this.players.values()) {
      if (q.role !== ROLES.KID || !this.isLiving(q)) continue;
      const d = Math.hypot(q.x - tagger.x, q.y - tagger.y);
      if (d <= best) { target = q; best = d; }
    }
    if (!target) return;                                        // nobody close: nothing happens, no cooldown used

    target.frozen = true;                                       // freezes right where they stand
    tagger.tagReadyAt = now + CONFIG.TAG_COOLDOWN * 1000;
    this.net.sendTo(tagger.connId, MSG.TAG_COOLDOWN, { ms: CONFIG.TAG_COOLDOWN * 1000 });   // private
    this.sendSnapshot();                                        // everyone sees the statue right away
    this.checkWin();
  }

  // ---------- tasks and winning ----------

  onTaskStart(connId, data) {
    const p = this.playerOf(connId);
    if (this.phase !== 'play' || !p || !this.isLiving(p) || !data) return;
    const id = data.taskId;
    if (!p.tasks.includes(id) || p.done.has(id)) return;        // only your own unfinished tasks
    const s = TASK_SPOTS[id];
    if (Math.hypot(p.x - s.x, p.y - s.y) > CONFIG.TASK_RANGE + CONFIG.TAG_LENIENCY) return;
    p.task = { id, until: performance.now() + CONFIG.TASK_HOLD_SECONDS * 1000 };
  }

  // Kids' tasks only. A frozen or voted-out kid's finished tasks stay; unfinished ones drop out.
  taskCounts() {
    let done = 0;
    let total = 0;
    for (const p of this.players.values()) {
      if (p.role !== ROLES.KID) continue;
      done += p.done.size;
      total += this.isLiving(p) ? p.tasks.length : p.done.size;
    }
    return { done, total };
  }

  // Ends the game if somebody has won. Returns true if it did.
  checkWin() {
    if (this.practice || this.phase === 'lobby' || this.phase === 'end') return false;
    const living = [...this.players.values()].filter((p) => this.isLiving(p));
    const its = living.filter((p) => p.role === ROLES.IT).length;
    const kids = living.length - its;
    if (its === 0) return this.endGame('kids');
    // A 2-player ?test game starts at 1 v 1, so there the It must freeze the kid
    if (this.players.size < 3 ? kids === 0 : kids <= its) return this.endGame('it');
    const { done, total } = this.taskCounts();
    if (total > 0 && done >= total) return this.endGame('kids');
    return false;
  }

  // The ONLY time everybody's role is sent
  endGame(winner) {
    this.phase = 'end';
    this.meeting = null;
    const roles = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, role: p.role }));
    this.net.broadcast(MSG.END, { winner, roles });
    this.net.broadcast(MSG.PHASE, { phase: 'end', endsAt: 0 });
    return true;
  }

  // Back to the lobby with everyone who is still connected
  onRematch(connId) {
    if (connId !== LOCAL || this.phase !== 'end') return;
    for (const [id, p] of this.players) if (!p.connected) this.players.delete(id);
    this.phase = 'lobby';
    this.sendLobby();
    this.net.broadcast(MSG.PHASE, { phase: 'lobby', endsAt: 0 });
  }

  // ---------- calling a meeting ----------

  // "I found a frozen friend." Works if a living player is close to a frozen statue.
  // The host does NOT tell anyone who reported. "Who found the body?" is part of the game!
  onReport(connId) {
    if (this.phase !== 'play') return;
    const p = this.playerOf(connId);
    if (!p || !this.isLiving(p)) return;
    const reach = CONFIG.REPORT_RANGE + CONFIG.REPORT_LENIENCY;
    // Only statues made by a tag count (a player who simply left the game is not a "body")
    const found = [...this.players.values()].some(
      (q) => q.frozen && !q.ejected && Math.hypot(q.x - p.x, q.y - p.y) <= reach
    );
    if (!found) return;
    this.startMeeting('report');
  }

  // "I ring the emergency bell." Once per player, not in the first 20 seconds, only next to the bell.
  onBell(connId) {
    if (this.phase !== 'play') return;
    const p = this.playerOf(connId);
    if (!p || !this.isLiving(p) || p.bellUsed) return;
    const now = performance.now();
    if (now - this.playStartedAt < CONFIG.BELL_LOCKOUT_SECONDS * 1000) return;
    if (Math.hypot(p.x - BELL.x, p.y - BELL.y) > CONFIG.BELL_RANGE) return;
    p.bellUsed = true;
    this.net.sendTo(p.connId, MSG.BELL_USED, {});                // private: "your bell is spent"
    this.startMeeting('bell');
  }

  startMeeting(reason) {
    this.phase = 'meeting_discuss';
    this.phaseEndsAt = performance.now() + CONFIG.DISCUSS_SECONDS * 1000;
    this.meeting = { votes: new Map() };

    // Everyone still living walks to the meeting circle. Frozen statues stay exactly where they are.
    for (const p of this.players.values()) p.task = null;
    const living = [...this.players.values()].filter((p) => this.isLiving(p)).sort((a, b) => a.id - b.id);
    living.forEach((p, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / living.length;
      p.x = BELL.x + Math.cos(angle) * CONFIG.MEETING_RING_RADIUS;
      p.y = BELL.y + Math.sin(angle) * CONFIG.MEETING_RING_RADIUS;
    });
    this.epoch++;

    this.net.broadcast(MSG.PHASE, { phase: 'meeting_discuss', endsAt: Math.round(this.phaseEndsAt), reason });
    this.net.broadcast(MSG.VOTE_STATUS, { votedIds: [] });
    this.sendSnapshot();
  }

  startVoting() {
    this.phase = 'meeting_vote';
    this.phaseEndsAt = performance.now() + CONFIG.VOTE_SECONDS * 1000;
    this.net.broadcast(MSG.PHASE, { phase: 'meeting_vote', endsAt: Math.round(this.phaseEndsAt) });
    this.checkAllVoted();               // (if nobody living can vote, skip straight on)
  }

  // ---------- chat ----------

  // Living players chat to everybody. Frozen and voted-out players use GHOST chat that only other ghosts get.
  onChat(connId, data) {
    if (this.phase !== 'meeting_discuss' && this.phase !== 'meeting_vote') return;
    const p = this.playerOf(connId);
    if (!p || !p.connected || p.isBot || !data) return;
    const now = performance.now();
    if (now - p.lastChatAt < CONFIG.CHAT_COOLDOWN_MS) return;     // slow down, please
    const text = String(data.text || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CONFIG.CHAT_MAX_CHARS);
    if (!text) return;
    p.lastChatAt = now;

    if (this.isLiving(p)) {
      this.net.broadcast(MSG.CHAT_BROADCAST, { from: p.id, text, ghost: false });
    } else {
      for (const q of this.players.values()) {
        if (q.connected && !q.isBot && !this.isLiving(q)) {       // ghosts only
          this.net.sendTo(q.connId, MSG.CHAT_BROADCAST, { from: p.id, text, ghost: true });
        }
      }
    }
  }

  // ---------- voting ----------

  // VOTE {targetId}: a living player's id, or 'skip'. Votes are final and secret until the reveal.
  onVote(connId, data) {
    if (this.phase !== 'meeting_vote' || !data) return;
    const p = this.playerOf(connId);
    if (!p || p.isBot || !this.isLiving(p) || this.meeting.votes.has(p.id)) return;

    let target = data.targetId;
    if (target !== 'skip') {
      target = Number(target);
      const t = this.players.get(target);
      if (!t || !this.isLiving(t)) return;                        // you can only vote for someone still in the game
    }
    this.meeting.votes.set(p.id, target);
    this.net.broadcast(MSG.VOTE_STATUS, { votedIds: [...this.meeting.votes.keys()] });   // WHO voted, not what
    this.checkAllVoted();
  }

  // If every living player has voted, there is no need to wait for the timer
  checkAllVoted() {
    if (this.phase !== 'meeting_vote') return;
    const voters = [...this.players.values()].filter((p) => this.isLiving(p) && !p.isBot);
    if (voters.every((p) => this.meeting.votes.has(p.id))) this.resolveVotes();
  }

  // Count the votes. Rules: the player with the MOST votes is ejected, but a tie (for first place),
  // or Skip getting as many votes as the leader or more, means nobody is ejected. Not voting counts as nothing.
  resolveVotes() {
    const votes = [...this.meeting.votes].map(([voter, target]) => ({ voter, target }));
    const tally = new Map();
    let skips = 0;
    for (const v of votes) {
      if (v.target === 'skip') skips++;
      else tally.set(v.target, (tally.get(v.target) || 0) + 1);
    }
    let top = 0;
    let leaders = [];
    for (const [id, count] of tally) {
      if (count > top) { top = count; leaders = [id]; }
      else if (count === top) leaders.push(id);
    }

    let ejectedId = null;
    let wasIt = null;
    if (leaders.length === 1 && top > skips) {
      ejectedId = leaders[0];
      const out = this.players.get(ejectedId);
      out.ejected = true;                                         // locked out of the game
      wasIt = out.role === ROLES.IT;                              // the ONLY role ever revealed: the ejected player's
    }

    this.phase = 'reveal';
    this.phaseEndsAt = performance.now() + CONFIG.REVEAL_BASE_SECONDS * 1000 + votes.length * CONFIG.REVEAL_PER_VOTE_MS;
    this.net.broadcast(MSG.VOTE_RESULT, { votes, ejectedId, wasIt });
    this.net.broadcast(MSG.PHASE, { phase: 'reveal', endsAt: Math.round(this.phaseEndsAt) });
    this.sendSnapshot();
  }

  // The meeting is over: everyone still living goes back to their starting spot and play continues
  resumePlay() {
    const now = performance.now();
    for (const p of this.players.values()) {
      p.lastCmdAt = now;
      p.budget = CONFIG.COMMAND_BUDGET_MS;
      if (!this.isLiving(p)) continue;
      p.x = SPAWNS[p.id].x;
      p.y = SPAWNS[p.id].y;
      if (p.role === ROLES.IT && !p.isBot) {                      // Tag is reset to a short wait after every meeting
        p.tagReadyAt = now + CONFIG.TAG_AFTER_MEETING_COOLDOWN * 1000;
        this.net.sendTo(p.connId, MSG.TAG_COOLDOWN, { ms: CONFIG.TAG_AFTER_MEETING_COOLDOWN * 1000 });
      }
    }
    this.meeting = null;
    this.epoch++;
    this.phase = 'play';
    this.net.broadcast(MSG.PHASE, { phase: 'play', endsAt: 0 });
    this.sendSnapshot();
  }

  // ---------- leaving ----------

  handleDisconnect(connId) {
    const id = this.byConn.get(connId);
    if (id === undefined) return;
    this.byConn.delete(connId);

    if (this.phase === 'lobby') {
      this.players.delete(id);          // simply leaves the list
      this.sendLobby();
    } else {
      const p = this.players.get(id);
      p.connected = false;              // in a match: their kid freezes and counts as ejected (section 4.9)
      p.ejected = true;
      p.frozen = true;
      // Their leaving may decide the match (a reveal is allowed to finish first)
      if (this.phase !== 'reveal' && !this.checkWin() && this.phase === 'meeting_vote') this.checkAllVoted();
    }
  }

  // ---------- game flow ----------

  sendLobby() {
    const players = [...this.players.values()]
      .sort((a, b) => a.id - b.id)
      .map((p) => ({ id: p.id, name: p.name, color: p.id }));
    this.net.broadcast(MSG.LOBBY, { players, hostId: this.byConn.get(LOCAL) });
  }

  startGame() {
    if (this.practice) {
      for (let i = 1; i <= 3; i++) this.addPlayer(`bot${i}`, `Dummy ${i}`, true);
      this.sendLobby();                 // so the screen knows the dummies exist
    }

    // Secretly hand out the roles. In practice mode you are always It.
    const roles = assignRoles([...this.players.keys()], this.practice ? this.byConn.get(LOCAL) : null);
    const now = performance.now();
    for (const p of this.players.values()) {
      p.role = roles.get(p.id);
      p.frozen = false;
      p.ejected = false;
      p.bellUsed = false;
      p.seq = 0;                        // a rematch restarts the screen's command numbers
      p.task = null;
      p.done = new Set();
      p.tasks = TASK_SPOTS.map((s) => s.id).sort(() => Math.random() - 0.5).slice(0, CONFIG.TASKS_PER_KID);
      p.x = SPAWNS[p.id].x;
      p.y = SPAWNS[p.id].y;
      p.budget = CONFIG.COMMAND_BUDGET_MS;
      p.lastCmdAt = now;
      p.tagReadyAt = 0;
    }

    this.phase = 'role';                // everybody looks at their role card; nobody can move yet
    this.phaseEndsAt = now + CONFIG.ROLE_CARD_SECONDS * 1000;
    this.net.broadcast(MSG.PHASE, { phase: 'role', endsAt: Math.round(this.phaseEndsAt) });
    this.sendRoles();
    this.sendSnapshot();
  }

  // Each player is told ONLY their own role (sendTo = one person, never broadcast)
  sendRoles() {
    const its = [...this.players.values()].filter((p) => p.role === ROLES.IT);
    for (const p of this.players.values()) {
      if (p.isBot) continue;
      if (p.role === ROLES.IT) {
        const partners = its.filter((o) => o.id !== p.id);    // with 2 It, each one learns the other
        this.net.sendTo(p.connId, MSG.ROLE, {
          role: ROLES.IT,
          tasks: p.tasks,                                     // fake ones
          partnerName: partners.map((o) => o.name).join(' and '),
          partnerIds: partners.map((o) => o.id),
        });
      } else {
        this.net.sendTo(p.connId, MSG.ROLE, { role: ROLES.KID, tasks: p.tasks });
      }
    }
  }

  // The role cards are done: the game proper begins
  beginPlay() {
    const now = performance.now();
    this.playStartedAt = now;
    for (const p of this.players.values()) {
      p.lastCmdAt = now;
      if (p.role === ROLES.IT && !p.isBot) {                   // the It's first tag needs a short wait
        p.tagReadyAt = now + CONFIG.TAG_START_COOLDOWN * 1000;
        this.net.sendTo(p.connId, MSG.TAG_COOLDOWN, { ms: CONFIG.TAG_START_COOLDOWN * 1000 });
      }
    }
    this.phase = 'play';
    this.net.broadcast(MSG.PHASE, { phase: 'play', endsAt: 0 });
  }

  // Runs TICK_RATE_HOST times per second: moves timed phases along, and sends snapshots
  tick() {
    this.tickCount++;
    const now = performance.now();
    if (now >= this.phaseEndsAt) {
      if (this.phase === 'role') this.beginPlay();
      else if (this.phase === 'meeting_discuss') this.startVoting();
      else if (this.phase === 'meeting_vote') this.resolveVotes();
      else if (this.phase === 'reveal' && !this.checkWin()) this.resumePlay();
    }
    if (this.phase === 'play') {
      for (const p of this.players.values()) {
        if (!p.task || !this.isLiving(p) || now < p.task.until) continue;
        const taskId = p.task.id;
        p.task = null;
        if (p.role === ROLES.KID) p.done.add(taskId);           // an It's task counts for nothing
        this.net.sendTo(p.connId, MSG.TASK_DONE, { taskId });
        if (this.checkWin()) break;
      }
    }
    const every = Math.round(CONFIG.TICK_RATE_HOST / CONFIG.SNAPSHOT_RATE);
    if (this.phase !== 'lobby' && this.tickCount % every === 0) this.sendSnapshot();
  }

  // What everyone is told about the world. It must NEVER contain roles or who tagged whom.
  sendSnapshot() {
    this.net.broadcast(MSG.SNAPSHOT, {
      t: Math.round(performance.now()),
      epoch: this.epoch,              // changes when players are teleported, so screens jump instead of gliding
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        x: round1(p.x),
        y: round1(p.y),
        frozen: p.frozen,             // everyone may see WHO is frozen, but never who froze them
        ejected: p.ejected,           // voted out (or left the game)
        dir: p.dir,
        seq: p.seq,                   // "I applied your commands up to this number"
        busy: !!p.task,               // doing (or faking) a task: looks the same for both roles
      })),
      taskProgress: (({ done, total }) => (total ? done / total : 0))(this.taskCounts()),
    });
  }
}
