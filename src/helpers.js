// Small math / utility helpers shared across modules.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Stable string key for a grid cell, used by the mushroom occupancy map.
export const cellKey = (cx, cz) => `${cx},${cz}`;

// Convert a continuous board-local position into the integer cell it sits in.
export const floorCell = (p) => Math.floor(p);
