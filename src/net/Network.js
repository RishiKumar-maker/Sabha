// Network.js
// A friendly wrapper around PeerJS (WebRTC). The rest of the game never touches PeerJS directly.
//
// The picture: the HOST's browser is the server. Every other player connects to it (a star).
//   Client  --send()-->  Host         (inputs and requests)
//   Host  --broadcast()-->  Everyone  (lobby list, snapshots)
//
// The host is ALSO a player. Its own messages never go over the network: they take a
// shortcut ("loopback"), so game code is the same for the host and for everyone else.
//
// Events you can listen to with net.on(name, handler):
//   MSG.LOBBY, MSG.SNAPSHOT, MSG.PHASE ...  a message from the host reached me
//   'host-left'                              (client) the host is gone
//   'client-msg' (connId, type, data)        (host) a client sent me something
//   'client-close' (connId)                  (host) a client is gone
//   'error' (Error)                          something went wrong after connecting

import { CONFIG } from '../config.js';
import { MSG, LOCAL, PEER_PREFIX, makeRoomCode } from './Protocol.js';
import { HostState } from '../game/HostState.js';

// ---------- a tiny event emitter ----------
class Emitter {
  constructor() { this.handlers = {}; }
  on(name, fn) {
    if (!this.handlers[name]) this.handlers[name] = [];
    this.handlers[name].push(fn);
  }
  off(name, fn) {
    if (this.handlers[name]) this.handlers[name] = this.handlers[name].filter((h) => h !== fn);
  }
  emit(name, ...args) {
    for (const fn of (this.handlers[name] || []).slice()) {   // slice: handlers may remove themselves
      try { fn(...args); } catch (err) { console.error(`Error in "${name}" handler:`, err); }
    }
  }
}

// Turn a PeerJS error into a message a kid (or parent) can understand
function friendly(err) {
  const type = err && err.type;
  let message;
  if (type === 'peer-unavailable') message = 'Room not found. Check the code and try again.';
  else if (type === 'unavailable-id') message = 'That room code is already taken.';
  else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(type)) {
    message = 'Could not reach the PeerJS server. Check your internet connection.';
  } else if (type === 'browser-incompatible') message = 'This browser cannot do WebRTC.';
  else message = (err && err.message) || 'Connection problem.';
  const error = new Error(message);
  error.type = type;
  return error;
}

class Network extends Emitter {
  constructor() {
    super();
    this.resetState();
    // Closing the tab: say goodbye properly so the others notice quickly
    window.addEventListener('pagehide', () => this.close());
  }

  resetState() {
    this.peer = null;            // our PeerJS object
    this.isHost = false;
    this.roomCode = '';          // '' in practice (solo) mode
    this.myId = null;            // our player number, given by the host in WELCOME
    this.host = null;            // the HostState (host only)
    this.conns = new Map();      // host: client connection id -> { conn, lastSeen }
    this.hostConn = null;        // client: our connection to the host
    this.lastHostMsgAt = 0;
    this.rtt = null;             // round-trip time to the host in ms (clients only)
    this.latest = {};            // newest message of each type, so a scene that starts late can catch up
    this.timer = null;
  }

  // ---------- starting and joining ----------

  // HOST: pick a free 4-letter code and open the room. Returns the code.
  async createRoom() {
    this.close();
    this.isHost = true;
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = makeRoomCode();
      try {
        await this.openPeer(PEER_PREFIX + code);
        this.roomCode = code;
        this.peer.on('connection', (conn) => this.onIncoming(conn));
        this.startHostState({});
        return code;
      } catch (err) {
        if (err.type !== 'unavailable-id') { this.close(); throw err; }   // code taken? try another
      }
    }
    this.close();
    throw new Error('Could not find a free room code. Please try again.');
  }

  // HOST, but with no network at all: for practice and testing alone
  createLocalRoom() {
    this.close();
    this.isHost = true;
    this.startHostState({ minPlayers: 1 });
  }

  // CLIENT: connect to the host of room `code`
  async joinRoom(code) {
    this.close();
    this.isHost = false;
    await this.openPeer(null);                    // null = the server gives us a random id
    this.roomCode = code;

    await new Promise((resolve, reject) => {
      const conn = this.peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
      const onError = (err) => fail(err);           // "peer-unavailable" arrives as a peer error
      const cleanup = () => { clearTimeout(timer); this.off('error', onError); };
      const fail = (err) => {
        cleanup();
        try { conn.close(); } catch (_) { /* already closed */ }
        reject(err instanceof Error ? err : friendly(err));
      };
      const timer = setTimeout(() => fail(new Error('Could not connect to that room.')), CONFIG.CONNECT_TIMEOUT_MS);

      this.on('error', onError);
      conn.on('data', (m) => this.onHostData(conn, m));
      conn.on('close', () => { if (this.hostConn === conn) this.hostGone(); });
      conn.on('error', () => { /* a close event follows */ });
      conn.on('open', () => {
        cleanup();
        this.hostConn = conn;
        this.lastHostMsgAt = performance.now();
        this.timer = setInterval(() => this.heartbeat(), CONFIG.PING_INTERVAL_MS);
        resolve();
      });
    });
  }

  // After connecting: tell the host our name and wait for "WELCOME" (or a rejection). Resolves to our player id.
  handshake(name) {
    return new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        this.off(MSG.WELCOME, onWelcome);
        this.off(MSG.JOIN_REJECT, onReject);
      };
      const onWelcome = (data) => { done(); resolve(data.id); };
      const onReject = (data) => { done(); reject(new Error(data.reason || 'Could not join.')); };
      const timer = setTimeout(() => { done(); reject(new Error('The host did not answer.')); }, CONFIG.CONNECT_TIMEOUT_MS);
      this.on(MSG.WELCOME, onWelcome);
      this.on(MSG.JOIN_REJECT, onReject);
      this.send(MSG.JOIN, { name });
    });
  }

  // ---------- sending ----------

  // ME -> HOST. The host's own messages go straight to its own HostState.
  send(type, data = {}) {
    if (this.isHost) this.emit('client-msg', LOCAL, type, data);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send({ type, data });
  }

  // HOST -> one player
  sendTo(connId, type, data = {}) {
    if (connId === LOCAL) this.receive(type, data);
    else {
      const entry = this.conns.get(connId);
      if (entry && entry.conn.open) entry.conn.send({ type, data });
    }
  }

  // HOST -> everyone (including the host's own player)
  broadcast(type, data = {}) {
    for (const entry of this.conns.values()) {
      if (entry.conn.open) entry.conn.send({ type, data });
    }
    this.receive(type, data);
  }

  // A message from the host has arrived here (over the network, or by loopback)
  receive(type, data) {
    this.latest[type] = data;
    if (type === MSG.PHASE && data.phase === 'lobby') {   // rematch: forget the last match
      delete this.latest[MSG.ROLE];
      delete this.latest[MSG.SNAPSHOT];
      delete this.latest[MSG.END];
    }
    if (type === MSG.WELCOME) this.myId = data.id;
    this.emit(type, data);
  }

  // ---------- host: players connecting ----------

  onIncoming(conn) {
    const id = conn.peer;                          // the other side's unique PeerJS id
    conn.on('open', () => {
      this.conns.set(id, { conn, lastSeen: performance.now() });
    });
    conn.on('data', (m) => {
      const entry = this.conns.get(id);
      if (!entry || entry.conn !== conn || !m || typeof m.type !== 'string') return;
      entry.lastSeen = performance.now();
      if (m.type === MSG.PING) { conn.send({ type: MSG.PONG, data: m.data }); return; }
      this.emit('client-msg', id, m.type, m.data);
    });
    conn.on('close', () => {
      const entry = this.conns.get(id);
      if (entry && entry.conn === conn) this.dropClient(id);
    });
    conn.on('error', () => { /* a close event follows */ });
  }

  dropClient(id) {
    if (this.conns.delete(id)) this.emit('client-close', id);
  }

  // ---------- client: messages from the host ----------

  onHostData(conn, m) {
    if (conn !== this.hostConn || !m || typeof m.type !== 'string') return;
    this.lastHostMsgAt = performance.now();
    if (m.type === MSG.PONG) { this.rtt = Math.round(performance.now() - m.data.t); return; }
    this.receive(m.type, m.data);
  }

  hostGone() {
    const conn = this.hostConn;
    this.hostConn = null;
    try { if (conn) conn.close(); } catch (_) { /* already closed */ }
    this.emit('host-left');
  }

  // ---------- keep-alive ----------
  // Every 2 seconds. A crashed browser never says goodbye, so we notice by silence.
  heartbeat() {
    const now = performance.now();
    if (this.isHost) {
      for (const [id, entry] of this.conns) {
        if (now - entry.lastSeen > CONFIG.CONNECTION_TIMEOUT_MS) {
          try { entry.conn.close(); } catch (_) { /* already closed */ }
          this.dropClient(id);
        }
      }
    } else if (this.hostConn) {
      if (now - this.lastHostMsgAt > CONFIG.CONNECTION_TIMEOUT_MS) { this.hostGone(); return; }
      if (this.hostConn.open) this.hostConn.send({ type: MSG.PING, data: { t: now } });
    }
  }

  // ---------- helpers ----------

  startHostState(options) {
    this.host = new HostState(this, options);
    this.host.start();
    this.timer = setInterval(() => this.heartbeat(), CONFIG.PING_INTERVAL_MS);
  }

  // Open a connection to the PeerJS broker. id = a fixed id (host) or null (random id for a client).
  openPeer(id) {
    return new Promise((resolve, reject) => {
      if (!window.Peer) {
        reject(new Error('PeerJS did not load. Check your internet connection and refresh.'));
        return;
      }
      const peer = id ? new window.Peer(id, CONFIG.PEER_OPTIONS) : new window.Peer(CONFIG.PEER_OPTIONS);
      let opened = false;
      const timer = setTimeout(() => {
        if (opened) return;
        peer.destroy();
        reject(new Error('Could not reach the PeerJS server. Check your internet connection.'));
      }, CONFIG.CONNECT_TIMEOUT_MS);

      peer.on('open', () => { opened = true; clearTimeout(timer); this.peer = peer; resolve(peer); });
      peer.on('error', (err) => {
        if (!opened) { clearTimeout(timer); peer.destroy(); reject(friendly(err)); }
        else this.emit('error', friendly(err));
      });
      // Lost the broker (not the players)? Reconnect quietly so new players can still join.
      peer.on('disconnected', () => {
        if (opened && !peer.destroyed) { try { peer.reconnect(); } catch (_) { /* try again later */ } }
      });
    });
  }

  // Leave the room and forget everything
  close() {
    clearInterval(this.timer);
    if (this.host) this.host.stop();
    const hostConn = this.hostConn;
    const conns = [...this.conns.values()];
    const peer = this.peer;
    this.resetState();                       // first forget, so the close events below do nothing
    try { if (hostConn) hostConn.close(); } catch (_) { /* ignore */ }
    for (const entry of conns) { try { entry.conn.close(); } catch (_) { /* ignore */ } }
    try { if (peer) peer.destroy(); } catch (_) { /* ignore */ }
  }
}

// One shared Network for the whole game
export const net = new Network();
