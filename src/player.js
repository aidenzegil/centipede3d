import { COLS, ROWS, PLAYER_ZONE_TOP, SPEED, Y } from './constants.js';
import { clamp } from './helpers.js';

// The player's bug-blaster. Confined to the bottom band of the board.
export class Player {
  constructor(gfx) {
    this.gfx = gfx;
    this.mesh = gfx.createPlayer();
    this.reset();
  }

  reset() {
    this.px = COLS / 2;
    this.pz = ROWS - 1.5;
    this.invuln = 1.2; // brief spawn protection
    this._sync();
  }

  // input: { left, right, up, down }
  update(dt, input) {
    if (this.invuln > 0) this.invuln -= dt;
    const v = SPEED.player * dt;
    if (input.left) this.px -= v;
    if (input.right) this.px += v;
    if (input.up) this.pz -= v;
    if (input.down) this.pz += v;

    this.px = clamp(this.px, 0.6, COLS - 0.6);
    this.pz = clamp(this.pz, PLAYER_ZONE_TOP + 0.5, ROWS - 0.6);
    this._sync();
  }

  cell() { return { cx: Math.floor(this.px), cz: Math.floor(this.pz) }; }

  _sync() {
    this.mesh.position.set(this.px, Y.player, this.pz);
    // Blink while invulnerable.
    this.mesh.visible = this.invuln <= 0 || Math.floor(this.invuln * 12) % 2 === 0;
  }

  dispose() { this.gfx.remove(this.mesh); }
}

// A single fast projectile travelling toward the far edge (decreasing cz).
export class Bullet {
  constructor(gfx, px, pz) {
    this.gfx = gfx;
    this.px = px;
    this.pz = pz;
    this.dead = false;
    this.mesh = gfx.createBullet();
    this._sync();
  }

  update(dt) {
    this.pz -= SPEED.bullet * dt;
    if (this.pz < -0.5) this.dead = true;
    this._sync();
  }

  cell() { return { cx: Math.floor(this.px), cz: Math.floor(this.pz) }; }

  _sync() { this.mesh.position.set(this.px, Y.bullet, this.pz); }

  dispose() { this.gfx.remove(this.mesh); }
}
