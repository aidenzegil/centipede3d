import { COLS, ROWS, MUSH, Y, PLAYER_ZONE_TOP } from './constants.js';
import { cellKey, randInt } from './helpers.js';

// ---------------------------------------------------------------------------
// MushroomField owns the grid occupancy map. A mushroom takes 4 shots to clear
// (each shot shrinks its cap). Mushrooms block the centipede, which turns and
// drops a row whenever it meets one. Poisoned mushrooms (from a scorpion) make
// the centipede dive straight down.
// ---------------------------------------------------------------------------

export class MushroomField {
  constructor(gfx) {
    this.gfx = gfx;
    this.map = new Map(); // cellKey -> { cx, cz, health, poisoned, mesh }
  }

  reset() {
    for (const m of this.map.values()) this.gfx.remove(m.mesh);
    this.map.clear();
  }

  // Scatter the initial field, avoiding the top edge and the player's row.
  populate(count = MUSH.startCount) {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 20) {
      guard++;
      const cx = randInt(0, COLS - 1);
      const cz = randInt(1, ROWS - 3);
      if (cz >= PLAYER_ZONE_TOP) continue; // keep the player's band mostly clear at start
      if (this.has(cx, cz)) continue;
      this.add(cx, cz);
      placed++;
    }
  }

  has(cx, cz) { return this.map.has(cellKey(cx, cz)); }
  get(cx, cz) { return this.map.get(cellKey(cx, cz)) || null; }

  add(cx, cz, poisoned = false) {
    if (cx < 0 || cx >= COLS || cz < 0 || cz >= ROWS) return null;
    if (this.has(cx, cz)) return this.get(cx, cz);
    const mesh = this.gfx.createMushroom();
    mesh.position.set(cx + 0.5, Y.mushroom, cz + 0.5);
    const m = { cx, cz, health: MUSH.health, poisoned, mesh };
    this.map.set(cellKey(cx, cz), m);
    this._render(m);
    return m;
  }

  poison(cx, cz) {
    const m = this.get(cx, cz);
    if (m) { m.poisoned = true; this._render(m); }
  }

  // Returns 'destroyed' | 'damaged' | null.
  damage(cx, cz) {
    const m = this.get(cx, cz);
    if (!m) return null;
    m.health--;
    if (m.health <= 0) {
      this.gfx.remove(m.mesh);
      this.map.delete(cellKey(cx, cz));
      return 'destroyed';
    }
    this._render(m);
    return 'damaged';
  }

  // Remove a mushroom outright (spider eats it).
  remove(cx, cz) {
    const m = this.get(cx, cz);
    if (!m) return;
    this.gfx.remove(m.mesh);
    this.map.delete(cellKey(cx, cz));
  }

  countInPlayerZone() {
    let n = 0;
    for (const m of this.map.values()) if (m.cz >= PLAYER_ZONE_TOP) n++;
    return n;
  }

  // After the player dies, partially-eaten mushrooms heal back to full.
  healAll() {
    for (const m of this.map.values()) {
      if (m.health < MUSH.health) { m.health = MUSH.health; this._render(m); }
    }
  }

  // Reflect health + poison state on the mesh.
  _render(m) {
    const frac = m.health / MUSH.health;
    const cap = m.mesh.userData.cap;
    const stem = m.mesh.userData.stem;
    const s = 0.45 + 0.55 * frac;
    cap.scale.set(1.3 * s, 1.0 * s, 1.3 * s);
    cap.position.y = 0.34 - (1 - frac) * 0.12;
    const matName = m.poisoned ? this.gfx.poisonMaterial : this.gfx.mushroomMaterial;
    cap.material = matName;
    stem.material = matName;
  }

  // Visual idle pulse.
  animate(t) {
    for (const m of this.map.values()) {
      m.mesh.rotation.y = Math.sin(t * 0.5 + m.cx) * 0.08;
    }
  }
}
