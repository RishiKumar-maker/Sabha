// config.js
// Every number you might want to tweak lives here.
// Change a value here instead of hunting for it inside the game code.

// Open the HOST's page with ?test on the end to start games with just 2 players (for testing).
const TEST_MODE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('test');

export const CONFIG = {
  // ---------- World ----------
  TILE: 32,             // size of one tile in pixels
  MAP_W_TILES: 40,      // courtyard width in tiles  (40 * 32 = 1280 px)
  MAP_H_TILES: 30,      // courtyard height in tiles (30 * 32 =  960 px)

  // ---------- Movement ----------
  PLAYER_SPEED: 140,    // pixels per second (same for every kid)
  PLAYER_RADIUS: 10,    // invisible collision circle at a kid's feet

  // ---------- Camera ----------
  VIEW_SHORT_SIDE: 450, // world pixels visible along the SHORTER side of the screen
  ZOOM_MIN: 0.8,
  ZOOM_MAX: 2.5,
  CAMERA_LERP: 0.12,    // 0..1, higher = the camera sticks to the player more tightly

  // ---------- Touch joystick ----------
  JOYSTICK_RADIUS: 52,     // how far (px) the thumb can push the stick
  JOYSTICK_DEADZONE: 0.15, // ignore tiny thumb wobbles (0..1)

  // ---------- Networking ----------
  TICK_RATE_HOST: 30,   // how often the host runs the game logic (per second)
  SNAPSHOT_RATE: 15,    // how often the host sends positions to everyone
  INPUT_RATE: 20,       // how often a client sends its movement to the host
  INTERP_DELAY_MS: 100, // other kids are drawn this far in the past, so we can blend smoothly
  MAX_COMMAND_MS: 120,  // the host never accepts a move longer than this in one message
  COMMAND_BUDGET_MS: 300, // anti-cheat: a player can't move faster than real time (plus this slack)
  RECONCILE_SNAP_DIST: 60, // if we are further than this (px) from the host's idea, jump to it
  RECONCILE_SMOOTH: 0.2,   // otherwise slide 20% of the way to it on every snapshot
  PING_INTERVAL_MS: 2000,        // keep-alive message every 2 seconds
  CONNECTION_TIMEOUT_MS: 8000,   // no news for 8 seconds = that player/host is gone
  CONNECT_TIMEOUT_MS: 10000,     // give up joining after 10 seconds
  ROOM_CODE_LENGTH: 4,
  NAME_MAX: 12,
  // Options for PeerJS. With no host set, the free public PeerJS cloud broker is used.
  // debug: 0 = quiet, 2 = print what PeerJS is doing (handy when a connection won't work).
  // To use your own broker later, add { host: 'your-server.com', port: 443, secure: true }.
  PEER_OPTIONS: { debug: 0 },

  // ---------- Game rules (used from Stage 3 onward, see PROMPT.md section 4) ----------
  MIN_PLAYERS: 4,       // the real rule: 4 to 8 players
  MAX_PLAYERS: 8,
  START_MIN_PLAYERS: TEST_MODE ? 2 : 4,   // the Start button needs this many (2 with ?test)
  ROLE_CARD_SECONDS: 5,
  TAG_RANGE: 40,
  TAG_LENIENCY: 10,     // extra reach the host allows, because you see other kids ~100 ms late
  TAG_COOLDOWN: 20,
  TAG_START_COOLDOWN: 10,
  TAG_AFTER_MEETING_COOLDOWN: 15,
  REPORT_RANGE: 50,
  REPORT_LENIENCY: 10,  // extra reach for reports, for the same network-delay reason as TAG_LENIENCY
  BELL_RANGE: 70,       // how close to the bell you must stand to ring it
  BELL_LOCKOUT_SECONDS: 20,
  DISCUSS_SECONDS: 45,
  VOTE_SECONDS: 20,
  REVEAL_BASE_SECONDS: 4,    // the reveal lasts this long...
  REVEAL_PER_VOTE_MS: 700,   // ...plus this much for every vote shown
  MEETING_RING_RADIUS: 85,   // living players stand in a ring this far from the bell during a meeting
  CHAT_COOLDOWN_MS: 600,     // one chat message per player per 0.6 s
  TASKS_PER_KID: 3,
  TASK_HOLD_SECONDS: 3,
  SIGHT_RADIUS: 220,    // how far a living player can see
  FOG_ALPHA: 0.68,      // how dark the unseen part is (0..1)
  TASK_RANGE: 40,       // how close to a task spot you must stand
  CHAT_MAX_CHARS: 80,

  // ---------- Look ----------
  // Kurta colour for each of the 8 players (0xRRGGBB)
  PLAYER_COLORS: [0xe4572e, 0x2e86ab, 0xf2b134, 0x4c9f38, 0x8e5bb5, 0xef7b45, 0x1fa896, 0xe86fa0],
};
