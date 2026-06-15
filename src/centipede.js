import { COLS, ROWS, PLAYER_ZONE_TOP, Y } from './constants.js';
import { clamp, lerp } from './helpers.js';

// ---------------------------------------------------------------------------
// A Centipede is a chain of segments (head at index 0). It advances one cell
// every `interval` seconds in lockstep "snake" fashion: each body segment takes
// the previous cell of the segment ahead of it, so the body faithfully follows
// the head's path through every turn.
//
// Head turn rule: if the cell ahead is a wall or a mushroom, the head drops one
// row (in its vertical direction) and reverses horizontally. Hitting a POISONED
// mushroom sends it into a straight-down dive. It bounces vertically off the top
// and bottom edges so it keeps pressuring the player until shot apart.
//
// Rendering interpolates each segment from its previous cell to its current cell
// using the fraction of the move timer elapsed, giving smooth gliding motion.
// ---------------------------------------------------------------------------

export class Centipede {
  constructor(gfx, segments, dirX, dirZ, interval) {
    this.gfx = gfx;
    // segments: [{ cx, cz, pcx, pcz, mesh }] head first
    this.segments = segments;
    this.dirX = dirX;
    this.dirZ = dirZ;
    this.interval = interval;
    this.timer = 0;
    this.diving = false;
    this.restyle();
  }

  // Build a fresh centipede of horizontal segments starting at (headCx, cz).
  static spawn(gfx, headCx, cz, length, dirX, interval) {
    const segs = [];
    for (let i = 0; i < length; i++) {
      // Body trails behind the head (opposite the travel direction).
      const cx = clamp(headCx - dirX * i, 0, COLS - 1);
      const mesh = gfx.createSegment(i === 0);
      segs.push({ cx, cz, pcx: cx, pcz: cz, mesh });
    }
    return new Centipede(gfx, segs, dirX, 1, interval);
  }

  // Re-apply head/body styling (index 0 is the head).
  restyle() {
    this.segments.forEach((s, i) => this.gfx.styleSegment(s.mesh, i === 0));
  }

  get length() { return this.segments.length; }

  // Advance the simulation. `field` is the MushroomField (read-only here).
  update(dt, field) {
    this.timer += dt;
    while (this.timer >= this.interval) {
      this.timer -= this.interval;
      this._step(field);
    }
    this._render();
  }

  _step(field) {
    const old = this.segments.map((s) => ({ cx: s.cx, cz: s.cz }));

    // Body follows: each segment inherits the previous cell of the one ahead.
    for (let i = this.segments.length - 1; i > 0; i--) {
      const s = this.segments[i];
      s.pcx = old[i].cx;
      s.pcz = old[i].cz;
      s.cx = old[i - 1].cx;
      s.cz = old[i - 1].cz;
    }

    const head = this.segments[0];
    head.pcx = old[0].cx;
    head.pcz = old[0].cz;

    if (this.diving) {
      head.cz = clamp(head.cz + 1, 0, ROWS - 1);
      if (head.cz >= ROWS - 1) { this.diving = false; this.dirZ = -1; }
      return;
    }

    const nx = head.cx + this.dirX;
    const wall = nx < 0 || nx >= COLS;
    const mush = wall ? null : field.get(nx, head.cz);

    if (wall || mush) {
      // Drop (or rise) a row and reverse horizontally — arcade turn rule.
      head.cz += this.dirZ;
      if (head.cz > ROWS - 1) {
        // Hit the bottom: start climbing so it stays trapped near the player.
        head.cz = ROWS - 1;
        this.dirZ = -1;
      } else if (this.dirZ === -1 && head.cz <= PLAYER_ZONE_TOP) {
        // While climbing, turn back down at the top of the player band so the
        // centipede oscillates in the bottom zone instead of escaping upward.
        head.cz = PLAYER_ZONE_TOP;
        this.dirZ = 1;
      } else if (head.cz < 0) {
        head.cz = 0;
        this.dirZ = 1;
      }
      this.dirX *= -1;
      if (mush && mush.poisoned) this.diving = true;
    } else {
      head.cx = nx;
    }
  }

  // Smoothly interpolate each segment mesh between its prev and current cell.
  _render() {
    const a = clamp(this.timer / this.interval, 0, 1);
    for (const s of this.segments) {
      const x = lerp(s.pcx, s.cx, a) + 0.5;
      const z = lerp(s.pcz, s.cz, a) + 0.5;
      s.mesh.position.set(x, Y.segment, z);
      // Point the head along its travel direction.
      if (s === this.segments[0]) {
        s.mesh.rotation.y = this.diving ? 0 : this.dirX > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
    }
  }

  // Current interpolated board-local position of a segment (for fair hit-tests).
  segmentPos(i) {
    const s = this.segments[i];
    const a = clamp(this.timer / this.interval, 0, 1);
    return { x: lerp(s.pcx, s.cx, a) + 0.5, z: lerp(s.pcz, s.cz, a) + 0.5 };
  }

  // Split at segment index k. The hit segment is removed (the caller turns its
  // cell into a mushroom). Mutates this centipede into the FRONT half and
  // returns the BACK half as a new Centipede (or null).
  splitAt(k) {
    const shot = this.segments[k];
    const shotCell = { cx: shot.cx, cz: shot.cz };
    const wasHead = k === 0;
    this.gfx.remove(shot.mesh);

    const backSegs = this.segments.slice(k + 1);
    this.segments = this.segments.slice(0, k);
    this.restyle();

    let back = null;
    if (backSegs.length) {
      back = new Centipede(this.gfx, backSegs, this.dirX, this.dirZ, this.interval);
      back.timer = this.timer;
      back.diving = this.diving;
    }
    return { shotCell, wasHead, back, frontEmpty: this.segments.length === 0 };
  }

  dispose() {
    for (const s of this.segments) this.gfx.remove(s.mesh);
    this.segments = [];
  }
}
