import { COLS, ROWS, PLAYER_ZONE_TOP, SPEED, Y, SCORE } from './constants.js';
import { clamp, rand, randInt, choice } from './helpers.js';

// ---------------------------------------------------------------------------
// Spider: like the arcade, it weaves through the bottom of the screen in
// structured diagonal arcs — moving along a steady diagonal, reversing its
// vertical (and occasionally horizontal) direction at deliberate intervals
// rather than jittering every frame, so the player can read it and dodge. It
// eats mushrooms it crosses and kills the player on contact. Worth more the
// closer the gun is when it's shot. It lingers a while, then leaves the screen.
// ---------------------------------------------------------------------------
export class Spider {
  constructor(gfx) {
    this.gfx = gfx;
    this.mesh = gfx.createSpider();
    const fromLeft = Math.random() < 0.5;
    this.px = fromLeft ? -0.5 : COLS + 0.5;
    // Roams a band a couple rows above the player up to the bottom edge.
    this.top = PLAYER_ZONE_TOP - 2;
    this.bot = ROWS - 1.0;
    this.pz = rand(this.top, this.bot);
    this.vx = (fromLeft ? 1 : -1) * SPEED.spider;
    this.vz = choice([-1, 1]) * SPEED.spider * 0.62; // flatter, readable arcs
    this.life = rand(6.5, 9.5);
    this.dead = false;
    this.eatTimer = 0;
    this.turnTimer = rand(0.5, 1.1); // deliberate direction changes
    this._sync();
  }

  update(dt, field) {
    this.life -= dt;

    this.px += this.vx * dt;
    this.pz += this.vz * dt;

    // Bounce off the top/bottom of its band (the main arc reversal).
    if (this.pz < this.top) { this.pz = this.top; this.vz = Math.abs(this.vz); }
    if (this.pz > this.bot) { this.pz = this.bot; this.vz = -Math.abs(this.vz); }

    // Deliberate, timed direction changes give the varied arc heights the
    // arcade spider has — not per-frame noise.
    this.turnTimer -= dt;
    if (this.turnTimer <= 0) {
      this.vz = -this.vz;
      // While it still has time on screen, it sometimes doubles back
      // horizontally and lingers; near the end it commits to leaving.
      if (this.life > 1.5 && Math.random() < 0.35) this.vx = -this.vx;
      this.turnTimer = rand(0.45, 1.15);
    }

    // Once its time is up it stops doubling back and exits the side.
    if (this.life <= 0 && (this.px < -1 || this.px > COLS + 1)) { this.dead = true; return; }
    // Hard cutoff so it can't loiter forever.
    if (this.life <= -3) { this.dead = true; return; }

    // Eat a mushroom it passes over.
    this.eatTimer -= dt;
    if (this.eatTimer <= 0) {
      const cx = Math.floor(this.px);
      const cz = Math.floor(this.pz);
      if (field.has(cx, cz) && rand() < 0.5) field.remove(cx, cz);
      this.eatTimer = 0.12;
    }
    this._sync();
  }

  // Score scales with vertical distance to the player at the moment of the kill.
  scoreFor(playerPz) {
    const d = Math.abs(this.pz - playerPz);
    if (d < 2) return SCORE.spiderNear;
    if (d < 4) return SCORE.spiderMid;
    return SCORE.spiderFar;
  }

  cell() { return { cx: Math.floor(this.px), cz: Math.floor(this.pz) }; }
  pos() { return { x: this.px, z: this.pz }; }

  _sync() {
    // Hover higher with a bigger bob so the body clears the mushrooms and stays
    // visible at the shallow camera angle.
    this.mesh.position.set(this.px, Y.spider + 0.4 + Math.abs(Math.sin(this.pz * 2 + this.px)) * 0.35, this.pz);
    this.mesh.rotation.y += 0.05;
  }

  dispose() { this.gfx.remove(this.mesh); }
}

// ---------------------------------------------------------------------------
// Flea: drops straight down, sprinkling mushrooms in its wake. Takes two hits;
// the first hit makes it fall faster. Appears when the player's zone runs low
// on mushrooms.
// ---------------------------------------------------------------------------
export class Flea {
  constructor(gfx, cx) {
    this.gfx = gfx;
    this.mesh = gfx.createFlea();
    this.px = cx + 0.5;
    this.pz = -0.5;
    this.speed = SPEED.flea;
    this.health = 2;
    this.dead = false;
    this.lastDropRow = -1;
    this._sync();
  }

  update(dt, field) {
    this.pz += this.speed * dt;
    const row = Math.floor(this.pz);
    if (row !== this.lastDropRow && row >= 0 && row < ROWS - 1) {
      this.lastDropRow = row;
      const cx = Math.floor(this.px);
      if (!field.has(cx, row) && rand() < 0.5) field.add(cx, row);
    }
    if (this.pz > ROWS - 0.5) this.dead = true;
    this._sync();
  }

  // Returns true if the flea is destroyed by this hit.
  hit() {
    this.health--;
    if (this.health <= 0) { this.dead = true; return true; }
    this.speed *= 1.8; // speeds up after the first hit
    return false;
  }

  cell() { return { cx: Math.floor(this.px), cz: Math.floor(this.pz) }; }
  pos() { return { x: this.px, z: this.pz }; }

  _sync() {
    this.mesh.position.set(this.px, Y.flea, this.pz);
    this.mesh.rotation.x += 0.2;
    this.mesh.rotation.y += 0.15;
  }

  dispose() { this.gfx.remove(this.mesh); }
}

// ---------------------------------------------------------------------------
// Scorpion: crosses a single row horizontally, poisoning every mushroom it
// touches. A centipede that later hits a poisoned mushroom dives downward.
// Only roams above the player zone. Worth 1000.
// ---------------------------------------------------------------------------
export class Scorpion {
  constructor(gfx) {
    this.gfx = gfx;
    this.mesh = gfx.createScorpion();
    const fromLeft = Math.random() < 0.5;
    this.px = fromLeft ? -0.5 : COLS + 0.5;
    this.row = randInt(3, PLAYER_ZONE_TOP - 3);
    this.pz = this.row + 0.5;
    this.vx = (fromLeft ? 1 : -1) * SPEED.scorpion;
    this.dead = false;
    this.mesh.rotation.z = Math.PI / 2;
    this._sync();
  }

  update(dt, field) {
    this.px += this.vx * dt;
    const cx = Math.floor(this.px);
    if (field.has(cx, this.row)) field.poison(cx, this.row);
    if (this.px < -1 || this.px > COLS + 1) this.dead = true;
    this._sync();
  }

  cell() { return { cx: Math.floor(this.px), cz: this.row }; }
  pos() { return { x: this.px, z: this.pz }; }

  _sync() {
    this.mesh.position.set(this.px, Y.scorpion, this.pz);
    this.mesh.rotation.y = this.vx > 0 ? 0 : Math.PI;
  }

  dispose() { this.gfx.remove(this.mesh); }
}
