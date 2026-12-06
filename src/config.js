// config.js
// Every number you might want to tweak lives here.
// Change a value here instead of hunting for it inside the game code.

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

  // ---------- Networking (used from Stage 2) ----------
  TICK_RATE_HOST: 30,   // how often the host runs the game logic (per second)
  SNAPSHOT_RATE: 15,    // how often the host sends positions to everyone
  INPUT_RATE: 20,       // how often a client sends its movement to the host

  // ---------- Game rules (used from Stage 3 onward, see PROMPT.md section 4) ----------
  MIN_PLAYERS: 4,
  MAX_PLAYERS: 8,
  ROLE_CARD_SECONDS: 5,
  TAG_RANGE: 40,
  TAG_COOLDOWN: 20,
  TAG_START_COOLDOWN: 10,
  TAG_AFTER_MEETING_COOLDOWN: 15,
  REPORT_RANGE: 50,
  BELL_LOCKOUT_SECONDS: 20,
  DISCUSS_SECONDS: 45,
  VOTE_SECONDS: 20,
  TASKS_PER_KID: 3,
  TASK_HOLD_SECONDS: 3,
  CHAT_MAX_CHARS: 80,

  // ---------- Look ----------
  // Kurta colour for each of the 8 players (0xRRGGBB)
  PLAYER_COLORS: [0xe4572e, 0x2e86ab, 0xf2b134, 0x4c9f38, 0x8e5bb5, 0xef7b45, 0x1fa896, 0xe86fa0],
};
