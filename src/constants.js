// ---------------------------------------------------------------------------
// Game-wide constants. All gameplay happens on a COLS x ROWS grid of cells.
// One cell == one world unit. Cell (cx, cz) has its center at (cx+0.5, cz+0.5)
// in board-local space; the board group is centered at the world origin.
// ---------------------------------------------------------------------------

export const COLS = 30;          // board width in cells
export const ROWS = 28;          // board depth in cells (cz=0 is far, cz=ROWS-1 is near the player)
export const CELL = 1;           // world units per cell

// The player may only roam the bottom band of the board.
export const PLAYER_ZONE_TOP = ROWS - 6;

// Heights (world Y) at which each entity floats above the board plane.
export const Y = {
  board: 0,
  mushroom: 0.0,
  player: 0.35,
  bullet: 0.35,
  segment: 0.4,
  spider: 0.5,
  flea: 0.5,
  scorpion: 0.45,
};

// ---------------------------------------------------------------------------
// Arcade-derived motion (Atari Centipede, 1981).
//
// Hardware: MOS 6502 @ 1.512 MHz; raster monitor 240x256 px (rotated vertical);
// playfield = 30 cols x 32 rows of 8x8 px characters; ~60 Hz (NTSC) refresh.
//
// Our board uses 1 world unit = 1 column = 8 px, and COLS=30 matches the
// arcade's 30 columns exactly. The hardware therefore fixes the conversion:
//
//     world_units / sec = pixels_per_frame * (60 fps / 8 px) = px_per_frame * 7.5
//
// Each speed below is annotated with the arcade pixels/frame it was converted
// from. (The gun is trackball-analog in the arcade, so its value is a chosen
// flick cap rather than a fixed delta.)
// ---------------------------------------------------------------------------
export const SPEED = {
  player: 18,    // ~2.4 px/f  -> trackball flick cap (analog in the arcade)
  bullet: 45,    // 6.0 px/f
  spider: 10,    // ~1.33 px/f (moves diagonally)
  flea: 15,      // 2.0 px/f   (vertical drop)
  scorpion: 10,  // ~1.33 px/f (horizontal sweep)
};

// The centipede steps one cell at a time, so its speed is a per-cell interval:
//     seconds_per_cell = 8 / (px_per_frame * 60) = 0.1333 / px_per_frame
// It speeds up each wave, capped at the arcade's fast late-game rate.
export const CENTI = {
  baseInterval: 0.10,  // 1.33 px/f at wave 1
  perWave: 0.006,      // ramps faster each wave...
  minInterval: 0.038,  // ...capped near 3.5 px/f
  startLength: 12,     // 1 head + 11 body
};

// Mushroom field.
export const MUSH = {
  startCount: 38,
  health: 4,
  fleaThreshold: 4, // if fewer than this many mushrooms sit in the player zone, a flea drops
};

// Scoring.
export const SCORE = {
  body: 10,
  head: 100,
  mushroom: 1,
  spiderFar: 300,
  spiderMid: 600,
  spiderNear: 900,
  flea: 200,
  scorpion: 1000,
  extraLifeEvery: 12000,
};

export const LIVES_START = 3;

// Neon palette shared by meshes + post-processing.
export const COLOR = {
  bg: 0x05060c,
  grid: 0x123047,
  border: 0x1f6f8f,
  player: 0x4df0ff,
  bullet: 0xfff7c2,
  body: 0x5dff8f,
  head: 0xff5d5d,
  mushroom: 0x4df0ff,
  mushroomPoison: 0xc04dff,
  spider: 0xff4dcf,
  flea: 0xffe14d,
  scorpion: 0xff9a3c,
};
