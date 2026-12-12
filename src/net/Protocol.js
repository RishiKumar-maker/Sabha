// Protocol.js
// The names of all messages sent between the host and the clients, plus room-code helpers.
// Using MSG.INPUT instead of typing 'INPUT' everywhere means a typo is caught immediately.
//
// Every message on the wire looks like:  { type: 'INPUT', data: { ... } }

import { CONFIG } from '../config.js';

export const PEER_PREFIX = 'chhoosabha-';   // the host's PeerJS id is PEER_PREFIX + room code
export const LOCAL = 'local';               // connection id for the host's OWN player (no network)

export const MSG = {
  // ----- client -> host -----
  JOIN: 'JOIN',                         // {name}                   Stage 2
  START: 'START',                       // {}  only the host's own Start button counts   Stage 2
  INPUT: 'INPUT',                       // {seq, dx, dy, dt}        Stage 2
  PING: 'PING',                         // {t}  keep-alive + latency check   Stage 2
  ACTION_TAG: 'ACTION_TAG',             // Stage 3
  ACTION_TASK_START: 'ACTION_TASK_START', // {taskId}  Stage 5
  ACTION_TASK_STOP: 'ACTION_TASK_STOP', // Stage 5
  ACTION_REPORT: 'ACTION_REPORT',       // Stage 4
  ACTION_BELL: 'ACTION_BELL',           // Stage 4
  CHAT: 'CHAT',                         // {text}  Stage 4
  VOTE: 'VOTE',                         // {targetId}  a player id, or 'skip'   Stage 4

  // ----- host -> client -----
  WELCOME: 'WELCOME',                   // {id}  "you are player number id"   Stage 2
  JOIN_REJECT: 'JOIN_REJECT',           // {reason}                 Stage 2
  LOBBY: 'LOBBY',                       // {players:[{id,name,color}], hostId}   Stage 2
  SNAPSHOT: 'SNAPSHOT',                 // {t, players:[...], taskProgress}      Stage 2
  PHASE: 'PHASE',                       // {phase, endsAt, reason?}  'role' 'play' 'meeting_discuss' 'meeting_vote' 'reveal'
  PONG: 'PONG',                         // {t}  answer to PING      Stage 2
  ROLE: 'ROLE',                         // {role, partnerName?, partnerIds?}  PRIVATE, one player only   Stage 3
  TAG_COOLDOWN: 'TAG_COOLDOWN',         // {ms}  PRIVATE, only to an It: "your Tag is ready in ms"   Stage 3
  BELL_USED: 'BELL_USED',               // {}  PRIVATE, only to the player who rang: "your one bell is spent"   Stage 4
  CHAT_BROADCAST: 'CHAT_BROADCAST',     // {from, text, ghost}  ghost chat goes ONLY to frozen/out players   Stage 4
  VOTE_STATUS: 'VOTE_STATUS',           // {votedIds[]}  WHO has voted, never what   Stage 4
  VOTE_RESULT: 'VOTE_RESULT',           // {votes:[{voter,target}], ejectedId, wasIt}   Stage 4
  TASK_DONE: 'TASK_DONE',               // {taskId}  PRIVATE: your hold finished   Stage 5
  REMATCH: 'REMATCH',                   // {}  client -> host, only the host's own button counts
  END: 'END',                           // {winner, roles[]}        Stage 5
};

// ---------- room codes ----------
// 24 letters: A-Z without I and O, because they look like 1 and 0.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function makeRoomCode() {
  let code = '';
  for (let i = 0; i < CONFIG.ROOM_CODE_LENGTH; i++) {
    code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
  }
  return code;
}

// Turn whatever the player typed into a clean code: uppercase, allowed letters only
export function cleanRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .split('')
    .filter((ch) => CODE_LETTERS.includes(ch))
    .join('')
    .slice(0, CONFIG.ROOM_CODE_LENGTH);
}
