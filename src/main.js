import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { COLS, ROWS, COLOR, Y } from './constants.js';
import { createGfx } from './meshFactory.js';
import { Game } from './game.js';
import { ParticleSystem } from './particles.js';
import { unlock, SFX } from './audio.js';

// ---------------------------------------------------------------------------
// Renderer + scene + bloom post-processing.
// ---------------------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(COLOR.bg);
scene.fog = new THREE.Fog(COLOR.bg, 40, 78);

// Angled top-down camera: classic readability, modern depth. Pulled back and up
// and aimed slightly toward the player so the whole board — including the bottom
// player band — stays comfortably in frame.
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 200);
const CAM_BASE = new THREE.Vector3(0, 26, ROWS * 0.92);
const LOOK_Z = 3; // aim point ahead of center, toward the near (player) edge
camera.position.copy(CAM_BASE);
camera.lookAt(0, 0, LOOK_Z);

// Post-processing bloom for the neon glow.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.7,  // strength — punchy neon glow
  0.55, // radius
  0.74  // threshold — bright colours bloom, shapes still readable
);
composer.addPass(bloom);

// CRT / tube finishing pass: gentle scanlines, vignette, edge chromatic
// aberration and a barrel curve. Runs last so it grades the composited image.
const CRTShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uScan: { value: 0.10 },       // scanline darkness
    uVignette: { value: 0.55 },   // edge darkening
    uAberration: { value: 0.0022 }, // RGB split at the edges
    uCurve: { value: 0.06 },      // barrel distortion
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime, uScan, uVignette, uAberration, uCurve;
    uniform vec2 uRes;
    varying vec2 vUv;
    void main() {
      // Subtle barrel curvature.
      vec2 c = vUv - 0.5;
      vec2 uv = vUv + c * dot(c, c) * uCurve;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0,0.0,0.0,1.0); return; }
      // Chromatic aberration: split R/B outward from centre.
      vec2 dir = uv - 0.5;
      float amt = uAberration * (1.0 + dot(dir, dir) * 6.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir * amt).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir * amt).b;
      // Scanlines + faint rolling flicker.
      float scan = 0.5 + 0.5 * sin(uv.y * uRes.y * 1.4);
      col *= 1.0 - uScan * (1.0 - scan);
      col *= 1.0 + 0.015 * sin(uTime * 8.0);
      // Vignette.
      float vig = smoothstep(1.15, 0.35, length(dir) * 1.4);
      col *= 1.0 - uVignette * (1.0 - vig);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
const crtPass = new ShaderPass(CRTShader);
composer.addPass(crtPass);

// Starfield backdrop for depth.
addStars(scene);

const gfx = createGfx(scene);

// Particle bursts live in the board group so they share board-local coords.
const particles = new ParticleSystem(gfx.board, 700);

// Maps a kill type -> burst styling (colour / count / speed / height).
const BURST = {
  segment: { color: COLOR.body, count: 10, speed: 5, y: Y.segment },
  head: { color: COLOR.head, count: 18, speed: 7, y: Y.segment },
  mushroom: { color: COLOR.mushroom, count: 8, speed: 4, y: 0.3 },
  spider: { color: COLOR.spider, count: 22, speed: 7, y: Y.spider },
  flea: { color: COLOR.flea, count: 14, speed: 6, y: Y.flea },
  scorpion: { color: COLOR.scorpion, count: 20, speed: 6, y: Y.scorpion },
  death: { color: COLOR.player, count: 46, speed: 10, y: Y.player },
};

// Screen-shake magnitude, decays each frame.
let shake = 0;

// ---------------------------------------------------------------------------
// UI wiring.
// ---------------------------------------------------------------------------
const ui = {
  score: document.getElementById('score'),
  wave: document.getElementById('wave'),
  lives: document.getElementById('lives'),
  hiscore: document.getElementById('hiscore-value'),
  overlay: document.getElementById('overlay'),
  pauseOverlay: document.getElementById('pause-overlay'),
  gameoverOverlay: document.getElementById('gameover-overlay'),
  finalScore: document.getElementById('final-score'),
  newRecord: document.getElementById('new-record'),
  flash: document.getElementById('flash'),
};

const HI_KEY = 'centipede3d.hiscore';
let hiscore = Number(localStorage.getItem(HI_KEY) || 0);
ui.hiscore.textContent = hiscore.toLocaleString();

function flash() {
  ui.flash.classList.add('active');
  setTimeout(() => ui.flash.classList.remove('active'), 90);
}

const game = new Game(gfx, {
  onScore: (s) => {
    ui.score.textContent = s.toLocaleString();
    if (s > hiscore) {
      hiscore = s;
      ui.hiscore.textContent = hiscore.toLocaleString();
    }
  },
  onLives: (l) => {
    ui.lives.textContent = l > 0 ? Array(l).fill('●').join(' ') : '—';
  },
  onWave: (w) => { ui.wave.textContent = w; },
  onFlash: flash,
  onBurst: (x, z, type) => {
    const b = BURST[type] || BURST.segment;
    particles.burst(x, b.y, z, b.color, b.count, b.speed);
  },
  onShake: (m) => { shake = Math.max(shake, m); },
  onGameOver: (s) => {
    if (s >= hiscore) {
      localStorage.setItem(HI_KEY, String(s));
      ui.newRecord.classList.remove('hidden');
    } else {
      ui.newRecord.classList.add('hidden');
    }
    ui.finalScore.textContent = s.toLocaleString();
    ui.gameoverOverlay.classList.remove('hidden');
  },
});

// ---------------------------------------------------------------------------
// Input.
// ---------------------------------------------------------------------------
const keyMap = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'fire',
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyP') { togglePause(); return; }
  const action = keyMap[e.code];
  if (action) {
    game.input[action] = true;
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => {
  const action = keyMap[e.code];
  if (action) { game.input[action] = false; e.preventDefault(); }
});

// Touch / pointer steering for mobile + mouse: drag to move, tap holds fire.
let pointerActive = false;
canvas.addEventListener('pointerdown', (e) => {
  if (game.state !== 'playing') return;
  pointerActive = true;
  game.input.fire = true;
  steerToPointer(e);
});
canvas.addEventListener('pointermove', (e) => { if (pointerActive) steerToPointer(e); });
window.addEventListener('pointerup', () => {
  pointerActive = false;
  game.input.fire = false;
  game.input.left = game.input.right = game.input.up = game.input.down = false;
});

const ndc = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPoint = new THREE.Vector3();
function steerToPointer(e) {
  // Project the pointer onto the board plane and steer the ship toward it.
  ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
  ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  if (!raycaster.ray.intersectPlane(groundPlane, hitPoint)) return;
  const targetX = hitPoint.x + COLS / 2;
  const targetZ = hitPoint.z + ROWS / 2;
  const dx = targetX - game.player.px;
  const dz = targetZ - game.player.pz;
  game.input.left = dx < -0.2;
  game.input.right = dx > 0.2;
  game.input.up = dz < -0.2;
  game.input.down = dz > 0.2;
}

// ---------------------------------------------------------------------------
// Buttons / state transitions.
// ---------------------------------------------------------------------------
function beginGame() {
  unlock();
  SFX.coin();
  ui.overlay.classList.add('hidden');
  ui.gameoverOverlay.classList.add('hidden');
  ui.pauseOverlay.classList.add('hidden');
  game.start();
}

function togglePause() {
  if (game.state === 'playing') {
    game.pause();
    ui.pauseOverlay.classList.remove('hidden');
  } else if (game.state === 'paused') {
    game.resume();
    ui.pauseOverlay.classList.add('hidden');
  }
}

document.getElementById('start-btn').addEventListener('click', beginGame);
document.getElementById('restart-btn').addEventListener('click', beginGame);
document.getElementById('resume-btn').addEventListener('click', togglePause);

// Allow Space/Enter to start from the menus.
window.addEventListener('keydown', (e) => {
  if ((e.code === 'Space' || e.code === 'Enter')) {
    if (game.state === 'ready' || game.state === 'gameover') beginGame();
  }
});

// ---------------------------------------------------------------------------
// Fixed-timestep game loop with render interpolation safety clamp.
// ---------------------------------------------------------------------------
const FIXED = 1 / 120;
const MAX_STEPS = 8;
let acc = 0;
let last = performance.now();
let elapsed = 0;

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25; // tab refocus / long stalls: avoid the spiral of death
  elapsed += dt;
  acc += dt;

  let steps = 0;
  while (acc >= FIXED && steps < MAX_STEPS) {
    game.update(FIXED);
    acc -= FIXED;
    steps++;
  }
  if (steps === MAX_STEPS) acc = 0;

  // Cosmetic animation + subtle camera parallax following the ship.
  game.animate(elapsed);
  particles.update(dt);
  const targetCamX = (game.player.px - COLS / 2) * 0.18;
  camera.position.x += (targetCamX - camera.position.x) * 0.06;
  camera.position.y = CAM_BASE.y + Math.sin(elapsed * 0.4) * 0.25;
  camera.lookAt(camera.position.x * 0.4, 0, LOOK_Z);

  // Screen shake (decays toward 0) jolts the camera after the lookAt so the
  // whole view jitters on big hits / death.
  if (shake > 0.001) {
    shake = Math.max(0, shake - dt * 1.8);
    camera.position.x += (Math.random() * 2 - 1) * shake;
    camera.position.y += (Math.random() * 2 - 1) * shake;
  }

  crtPass.uniforms.uTime.value = elapsed;
  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------------
// Resize.
// ---------------------------------------------------------------------------
function applySize(w, h) {
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  crtPass.uniforms.uRes.value.set(w, h);
}
window.addEventListener('resize', () => applySize(window.innerWidth, window.innerHeight));
applySize(window.innerWidth, window.innerHeight);

// Pause automatically when the tab loses focus.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') togglePause();
});

// ---------------------------------------------------------------------------
function addStars(scene) {
  const N = 600;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 160;
    pos[i * 3 + 1] = Math.random() * 60 - 10;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 160 - 30;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0x6688cc, size: 0.35, transparent: true, opacity: 0.7 });
  scene.add(new THREE.Points(g, m));
}
