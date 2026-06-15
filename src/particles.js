import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Lightweight GPU particle burst system. A single additively-blended Points
// cloud with a fixed ring-buffer of particles — every kill sprays a short-lived
// shower of glowing sparks that fade to black (= invisible under additive
// blending) and fall under gravity. Cheap enough to fire on every hit.
// ---------------------------------------------------------------------------
export class ParticleSystem {
  constructor(parent, max = 600) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);   // current (faded) colour written to the buffer
    this.base = new Float32Array(max * 3);  // original colour, scaled by remaining life
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.cursor = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = g;
    this.material = new THREE.PointsMaterial({
      size: 0.45,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    parent.add(this.points);
    this._c = new THREE.Color();
  }

  burst(x, y, z, color, count = 12, speed = 6) {
    this._c.set(color);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const i3 = i * 3;
      this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
      // Random direction biased slightly upward.
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const sp = speed * (0.4 + Math.random() * 0.9);
      this.vel[i3] = Math.sin(phi) * Math.cos(theta) * sp;
      this.vel[i3 + 1] = Math.abs(Math.cos(phi)) * sp * 0.7 + 1.5;
      this.vel[i3 + 2] = Math.sin(phi) * Math.sin(theta) * sp;
      this.base[i3] = this._c.r; this.base[i3 + 1] = this._c.g; this.base[i3 + 2] = this._c.b;
      const lf = 0.5 + Math.random() * 0.5;
      this.life[i] = lf; this.maxLife[i] = lf;
    }
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      dirty = true;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.col[i3] = this.col[i3 + 1] = this.col[i3 + 2] = 0;
        continue;
      }
      const t = this.life[i] / this.maxLife[i];
      this.vel[i3 + 1] -= 11 * dt; // gravity
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      // Fade by scaling the colour toward black.
      this.col[i3] = this.base[i3] * t;
      this.col[i3 + 1] = this.base[i3 + 1] * t;
      this.col[i3 + 2] = this.base[i3 + 2] * t;
    }
    if (dirty) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
    }
  }
}
