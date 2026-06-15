import {
  COLS, ROWS, CENTI, MUSH, SCORE, LIVES_START,
} from './constants.js';
import { clamp, rand, randInt } from './helpers.js';
import { MushroomField } from './mushroomField.js';
import { Player, Bullet } from './player.js';
import { Centipede } from './centipede.js';
import { Spider, Flea, Scorpion } from './creatures.js';
import { SFX } from './audio.js';

// Distance (in cells) at which a moving creature/segment touches the player.
const HIT_RADIUS = 0.7;

// ---------------------------------------------------------------------------
// Game owns the full simulation: entities, collisions, scoring, lives, waves
// and the high-level state machine. main.js drives it with a fixed timestep and
// reads `state`, `score`, etc. to update the HUD/overlays.
// ---------------------------------------------------------------------------
export class Game {
  constructor(gfx, callbacks = {}) {
    this.gfx = gfx;
    this.cb = callbacks; // { onScore, onLives, onWave, onGameOver, onFlash, onExtraLife }

    this.field = new MushroomField(gfx);
    this.player = new Player(gfx);
    this.bullet = null;
    this.centipedes = [];
    this.spider = null;
    this.flea = null;
    this.scorpion = null;

    this.input = { left: false, right: false, up: false, down: false, fire: false };

    this.state = 'ready'; // ready | playing | dying | gameover | paused
    this.prevState = 'playing';

    this.reset();
  }

  // ---- Lifecycle --------------------------------------------------------
  reset() {
    this.score = 0;
    this.lives = LIVES_START;
    this.wave = 1;
    this.nextExtraLife = SCORE.extraLifeEvery;
    this._clearEntities();
    this.field.reset();
    this.field.populate();
    this.player.reset();
    this.spiderTimer = rand(4, 7);
    this.scorpionTimer = rand(12, 18);
    this.dyingTimer = 0;
    this.emitScore();
    this.emitLives();
    this.cb.onWave?.(this.wave);
  }

  start() {
    this.reset();
    this.spawnWave();
    this.state = 'playing';
  }

  pause() {
    if (this.state !== 'playing') return;
    this.prevState = this.state;
    this.state = 'paused';
  }

  resume() {
    if (this.state === 'paused') this.state = this.prevState;
  }

  _clearEntities() {
    this.bullet?.dispose(); this.bullet = null;
    this.centipedes.forEach((c) => c.dispose()); this.centipedes = [];
    this.spider?.dispose(); this.spider = null;
    this.flea?.dispose(); this.flea = null;
    this.scorpion?.dispose(); this.scorpion = null;
  }

  // ---- Wave management --------------------------------------------------
  spawnWave() {
    const interval = clamp(
      CENTI.baseInterval - (this.wave - 1) * CENTI.perWave,
      CENTI.minInterval,
      CENTI.baseInterval
    );
    // Arcade composition: the total stays ~startLength. Wave 1 is one full
    // chain; each later wave peels one segment off the main chain and sends it
    // in separately as a lone "head", entering from the top.
    const extras = Math.min(this.wave - 1, CENTI.startLength - 1);
    const mainLen = CENTI.startLength - extras;

    const headCx = randInt(8, COLS - 8);
    this.centipedes.push(
      Centipede.spawn(this.gfx, headCx, 0, mainLen, 1, interval)
    );
    for (let i = 0; i < extras; i++) {
      const cx = randInt(0, COLS - 1);
      this.centipedes.push(
        Centipede.spawn(this.gfx, cx, 0, 1, Math.random() < 0.5 ? 1 : -1, interval)
      );
    }
    this.cb.onWave?.(this.wave);
  }

  // ---- Main update (fixed dt) ------------------------------------------
  update(dt) {
    if (this.state === 'paused' || this.state === 'ready' || this.state === 'gameover') return;

    if (this.state === 'dying') {
      this.dyingTimer -= dt;
      // Keep the field & creatures lively but frozen-ish; just count down.
      if (this.dyingTimer <= 0) this._respawnOrEnd();
      return;
    }

    // playing
    this.player.update(dt, this.input);
    this._handleFire();
    if (this.bullet) {
      this.bullet.update(dt);
      this._bulletCollisions();
      if (this.bullet && this.bullet.dead) { this.bullet.dispose(); this.bullet = null; }
    }

    for (const c of this.centipedes) c.update(dt, this.field);
    this._centipedePlayerCollision();

    this._updateCreatures(dt);
    this._spawnLogic(dt);

    if (this.centipedes.length === 0) this._advanceWave();
  }

  _handleFire() {
    // One bullet on screen at a time; holding fire auto-refires the instant the
    // previous shot clears — matching the arcade feel.
    if (this.input.fire && !this.bullet) {
      this.bullet = new Bullet(this.gfx, this.player.px, this.player.pz - 0.6);
      SFX.shoot();
    }
  }

  // ---- Collisions: bullet --------------------------------------------------
  _bulletCollisions() {
    const b = this.bullet;
    if (!b) return;
    const bx = b.px, bz = b.pz;

    // 1) Centipede segments (closest-to-bullet first for fairness).
    for (let ci = 0; ci < this.centipedes.length; ci++) {
      const c = this.centipedes[ci];
      for (let i = 0; i < c.segments.length; i++) {
        const p = c.segmentPos(i);
        if (Math.abs(p.x - bx) < HIT_RADIUS && Math.abs(p.z - bz) < HIT_RADIUS) {
          this._hitCentipede(ci, i);
          b.dead = true;
          return;
        }
      }
    }

    // 2) Flea.
    if (this.flea) {
      const p = this.flea.pos();
      if (Math.abs(p.x - bx) < HIT_RADIUS && Math.abs(p.z - bz) < HIT_RADIUS) {
        const killed = this.flea.hit();
        SFX.flea();
        if (killed) {
          this.addScore(SCORE.flea);
          this.cb.onBurst?.(p.x, p.z, 'flea');
          this.flea.dispose(); this.flea = null;
        }
        b.dead = true;
        return;
      }
    }

    // 3) Spider.
    if (this.spider) {
      const p = this.spider.pos();
      if (Math.abs(p.x - bx) < HIT_RADIUS + 0.1 && Math.abs(p.z - bz) < HIT_RADIUS + 0.1) {
        this.addScore(this.spider.scoreFor(this.player.pz));
        SFX.spider();
        this.cb.onBurst?.(p.x, p.z, 'spider');
        this.spider.dispose(); this.spider = null;
        this.spiderTimer = rand(4, 8);
        b.dead = true;
        return;
      }
    }

    // 4) Scorpion.
    if (this.scorpion) {
      const p = this.scorpion.pos();
      if (Math.abs(p.x - bx) < HIT_RADIUS && Math.abs(p.z - bz) < HIT_RADIUS) {
        this.addScore(SCORE.scorpion);
        SFX.scorpion();
        this.cb.onBurst?.(p.x, p.z, 'scorpion');
        this.scorpion.dispose(); this.scorpion = null;
        b.dead = true;
        return;
      }
    }

    // 5) Mushroom.
    const cell = b.cell();
    const res = this.field.damage(cell.cx, cell.cz);
    if (res) {
      if (res === 'destroyed') {
        this.addScore(SCORE.mushroom); SFX.killMush();
        this.cb.onBurst?.(cell.cx + 0.5, cell.cz + 0.5, 'mushroom');
      } else SFX.hitMush();
      b.dead = true;
    }
  }

  _hitCentipede(ci, i) {
    const c = this.centipedes[ci];
    const res = c.splitAt(i);
    this.addScore(res.wasHead ? SCORE.head : SCORE.body);
    if (res.wasHead) SFX.killHead(); else SFX.hitSegment();
    this.cb.onBurst?.(res.shotCell.cx + 0.5, res.shotCell.cz + 0.5, res.wasHead ? 'head' : 'segment');

    // The hit segment becomes a mushroom.
    this.field.add(res.shotCell.cx, res.shotCell.cz);

    if (res.back) this.centipedes.push(res.back);
    if (res.frontEmpty) {
      c.dispose();
      this.centipedes.splice(ci, 1);
    }
  }

  // ---- Collisions: things that kill the player -------------------------
  _centipedePlayerCollision() {
    if (this.player.invuln > 0) return;
    const px = this.player.px, pz = this.player.pz;
    for (const c of this.centipedes) {
      for (let i = 0; i < c.segments.length; i++) {
        const p = c.segmentPos(i);
        if (Math.abs(p.x - px) < HIT_RADIUS && Math.abs(p.z - pz) < HIT_RADIUS) {
          this._playerDied();
          return;
        }
      }
    }
  }

  _updateCreatures(dt) {
    const px = this.player.px, pz = this.player.pz;
    const touch = (e) => e && Math.abs(e.pos().x - px) < HIT_RADIUS && Math.abs(e.pos().z - pz) < HIT_RADIUS;

    if (this.spider) {
      this.spider.update(dt, this.field);
      if (this.spider.dead) { this.spider.dispose(); this.spider = null; this.spiderTimer = rand(4, 8); }
      else if (this.player.invuln <= 0 && touch(this.spider)) { this._playerDied(); return; }
    }

    if (this.flea) {
      this.flea.update(dt, this.field);
      if (this.flea.dead) { this.flea.dispose(); this.flea = null; }
      else if (this.player.invuln <= 0 && touch(this.flea)) { this._playerDied(); return; }
    }

    if (this.scorpion) {
      this.scorpion.update(dt, this.field);
      if (this.scorpion.dead) { this.scorpion.dispose(); this.scorpion = null; this.scorpionTimer = rand(14, 22); }
    }
  }

  _spawnLogic(dt) {
    // Spider: roughly one on screen, respawns on a timer.
    if (!this.spider) {
      this.spiderTimer -= dt;
      if (this.spiderTimer <= 0) { this.spider = new Spider(this.gfx); }
    }

    // Flea: drops when the player's zone is starved of mushrooms.
    if (!this.flea && this.field.countInPlayerZone() < MUSH.fleaThreshold) {
      const cx = clamp(Math.round(this.player.px), 0, COLS - 1);
      this.flea = new Flea(this.gfx, cx);
    }

    // Scorpion: appears from wave 3 onward on a timer.
    if (!this.scorpion && this.wave >= 3) {
      this.scorpionTimer -= dt;
      if (this.scorpionTimer <= 0) { this.scorpion = new Scorpion(this.gfx); }
    }
  }

  // ---- Death / wave / score --------------------------------------------
  _playerDied() {
    SFX.death();
    this.cb.onFlash?.();
    this.cb.onBurst?.(this.player.px, this.player.pz, 'death');
    this.cb.onShake?.(0.7);
    this.lives--;
    this.emitLives();
    this.state = 'dying';
    this.dyingTimer = 1.1;
    // Clear the bullet and transient creatures immediately.
    this.bullet?.dispose(); this.bullet = null;
    this.spider?.dispose(); this.spider = null;
    this.flea?.dispose(); this.flea = null;
    this.scorpion?.dispose(); this.scorpion = null;
  }

  _respawnOrEnd() {
    if (this.lives < 0) {
      this.state = 'gameover';
      this.cb.onGameOver?.(this.score);
      return;
    }
    this.field.healAll();
    this.player.reset();
    this.spiderTimer = rand(4, 7);
    this.scorpionTimer = rand(12, 18);
    this.state = 'playing';
  }

  _advanceWave() {
    // Arcade: the mushroom field carries over between waves untouched — it only
    // regenerates between lives, not between waves.
    this.wave++;
    SFX.wave();
    this.spawnWave();
  }

  addScore(n) {
    this.score += n;
    if (this.score >= this.nextExtraLife) {
      this.lives++;
      this.nextExtraLife += SCORE.extraLifeEvery;
      this.emitLives();
      SFX.extraLife();
      this.cb.onExtraLife?.();
    }
    this.emitScore();
  }

  emitScore() { this.cb.onScore?.(this.score); }
  emitLives() { this.cb.onLives?.(Math.max(0, this.lives)); }

  // Cosmetic per-frame animation (called from render, not the fixed step).
  animate(t) {
    this.field.animate(t);
  }
}
