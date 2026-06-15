import * as THREE from 'three';
import { COLS, ROWS, CELL, COLOR, Y } from './constants.js';

// ---------------------------------------------------------------------------
// meshFactory builds every 3D object in the game and owns the shared geometry/
// material caches. Entities receive a `gfx` instance and use it to spawn and
// remove their meshes, so all Three.js bookkeeping lives in one place.
// ---------------------------------------------------------------------------

// Neon-but-readable material: the object has a real, lit base colour so its
// FORM is defined by the scene lighting, plus a *gentle* emissive glow on top.
// Keeping emissive low (and the bloom threshold high in main.js) means only the
// brightest cores bloom instead of the whole shape washing out.
function neon(color, intensity = 1.0, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity * 0.72,
    roughness: 0.45,
    metalness: 0.2,
    ...opts,
  });
}

export function createGfx(scene) {
  const board = new THREE.Group();
  // Center the board on the world origin.
  board.position.set(-COLS / 2, 0, -ROWS / 2);
  scene.add(board);

  // ---- Shared materials -------------------------------------------------
  const mat = {
    bodyA: neon(COLOR.body, 1.7),
    bodyB: neon(COLOR.body, 0.7),
    head: neon(COLOR.head, 1.9),
    bullet: new THREE.MeshBasicMaterial({ color: COLOR.bullet }),
    player: neon(COLOR.player, 1.3),
    mushroom: neon(COLOR.mushroom, 0.9),
    mushroomPoison: neon(COLOR.mushroomPoison, 1.1),
    spider: neon(COLOR.spider, 0.85),
    flea: neon(COLOR.flea, 1.8),
    scorpion: neon(COLOR.scorpion, 1.3),
    eye: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  };

  // ---- Shared geometry --------------------------------------------------
  const geo = {
    segment: new THREE.SphereGeometry(0.42, 18, 14),
    eye: new THREE.SphereGeometry(0.08, 8, 8),
    stem: new THREE.CylinderGeometry(0.16, 0.2, 0.34, 10),
    cap: new THREE.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    bullet: new THREE.CapsuleGeometry(0.08, 0.5, 4, 8),
    spiderBody: new THREE.IcosahedronGeometry(0.4, 0),
    leg: new THREE.BoxGeometry(0.07, 0.07, 0.55),
    flea: new THREE.OctahedronGeometry(0.36, 0),
    scorpion: new THREE.ConeGeometry(0.34, 0.8, 6),
  };

  // ---- Static scene dressing: floor grid + neon border ------------------
  buildArena(board);

  function add(obj) { board.add(obj); return obj; }
  function remove(obj) { if (obj && obj.parent) obj.parent.remove(obj); }

  // ---- Factories --------------------------------------------------------
  function createSegment(isHead) {
    const m = new THREE.Mesh(geo.segment, isHead ? mat.head : mat.bodyA);
    m.castShadow = true;
    if (isHead) {
      const eyeL = new THREE.Mesh(geo.eye, mat.eye);
      const eyeR = new THREE.Mesh(geo.eye, mat.eye);
      eyeL.position.set(-0.16, 0.18, 0.3);
      eyeR.position.set(0.16, 0.18, 0.3);
      m.add(eyeL, eyeR);
    }
    return add(m);
  }

  // Restyle an existing segment mesh when a body part becomes a new head.
  function styleSegment(mesh, isHead) {
    mesh.material = isHead ? mat.head : mat.bodyA;
    if (isHead && mesh.children.length === 0) {
      const eyeL = new THREE.Mesh(geo.eye, mat.eye);
      const eyeR = new THREE.Mesh(geo.eye, mat.eye);
      eyeL.position.set(-0.16, 0.18, 0.3);
      eyeR.position.set(0.16, 0.18, 0.3);
      mesh.add(eyeL, eyeR);
    } else if (!isHead && mesh.children.length > 0) {
      [...mesh.children].forEach((c) => mesh.remove(c));
    }
  }

  function createMushroom() {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(geo.stem, mat.mushroom);
    stem.position.y = 0.17;
    const cap = new THREE.Mesh(geo.cap, mat.mushroom);
    cap.position.y = 0.34;
    cap.scale.set(1.3, 1.0, 1.3);
    g.add(stem, cap);
    g.userData.cap = cap;
    g.userData.stem = stem;
    return add(g);
  }

  function createPlayer() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 4), mat.player);
    body.rotation.x = -Math.PI / 2;
    body.rotation.y = Math.PI / 4;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.22), mat.player);
    fin.position.z = 0.18;
    const glow = new THREE.PointLight(COLOR.player, 1.4, 6);
    glow.position.y = 0.3;
    g.add(body, fin, glow);
    return add(g);
  }

  function createBullet() {
    const m = new THREE.Mesh(geo.bullet, mat.bullet);
    m.rotation.x = Math.PI / 2;
    const glow = new THREE.PointLight(COLOR.bullet, 1.2, 4);
    m.add(glow);
    return add(m);
  }

  function createSpider() {
    const g = new THREE.Group();
    g.scale.setScalar(1.35); // bigger so it reads at the shallow camera angle
    const body = new THREE.Mesh(geo.spiderBody, mat.spider);
    g.add(body);
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(geo.leg, mat.spider);
      const side = i < 2 ? 1 : -1;
      leg.position.set(side * 0.3, 0, (i % 2 ? 0.2 : -0.2));
      leg.rotation.y = side * 0.6;
      g.add(leg);
    }
    // Its own glow so it stands out from the floor + a ground marker so you can
    // always track its column even when the body dips low on screen.
    const glow = new THREE.PointLight(COLOR.spider, 1.1, 7);
    glow.position.y = 0.4;
    g.add(glow);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 24),
      new THREE.MeshBasicMaterial({
        color: COLOR.spider, transparent: true, opacity: 0.7, side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.45;
    g.add(ring);
    g.userData.body = body;
    return add(g);
  }

  function createFlea() {
    const m = new THREE.Mesh(geo.flea, mat.flea);
    return add(m);
  }

  function createScorpion() {
    const m = new THREE.Mesh(geo.scorpion, mat.scorpion);
    m.rotation.z = Math.PI / 2;
    return add(m);
  }

  return {
    THREE,
    board,
    mat,
    add,
    remove,
    createSegment,
    styleSegment,
    createMushroom,
    createPlayer,
    createBullet,
    createSpider,
    createFlea,
    createScorpion,
    // expose mushroom material swap for poisoning
    poisonMaterial: mat.mushroomPoison,
    mushroomMaterial: mat.mushroom,
  };
}

// Builds the floor grid, a glowing border frame, and a line marking the
// player's defensive zone.
function buildArena(board) {
  // Dark floor.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(COLS, ROWS),
    new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.9, metalness: 0.1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(COLS / 2, -0.02, ROWS / 2);
  floor.receiveShadow = true;
  board.add(floor);

  // Grid lines.
  const grid = new THREE.GridHelper(COLS, COLS, COLOR.grid, COLOR.grid);
  grid.position.set(COLS / 2, 0.0, ROWS / 2);
  grid.material.opacity = 0.28;
  grid.material.transparent = true;
  // GridHelper is square; squash Z to match ROWS.
  grid.scale.z = ROWS / COLS;
  board.add(grid);

  // Glowing border frame.
  const borderMat = new THREE.MeshBasicMaterial({ color: COLOR.border });
  const t = 0.18;
  const frame = [
    [COLS / 2, COLS, t, 0],          // top
    [COLS / 2, COLS, t, ROWS],       // bottom
    [0, t, ROWS, ROWS / 2],          // left
    [COLS, t, ROWS, ROWS / 2],       // right
  ];
  frame.forEach(([x, w, d, z]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), borderMat);
    bar.position.set(x, 0.05, z);
    board.add(bar);
  });

  // Player-zone divider line.
  const zoneY = 0.02;
  const line = new THREE.Mesh(
    new THREE.BoxGeometry(COLS, 0.04, 0.05),
    new THREE.MeshBasicMaterial({ color: COLOR.player, transparent: true, opacity: 0.4 })
  );
  line.position.set(COLS / 2, zoneY, ROWS - 6);
  board.add(line);

  // Ambient + key + rim lighting.
  board.add(new THREE.AmbientLight(0x223044, 0.7));
  const key = new THREE.DirectionalLight(0xaecbff, 0.8);
  key.position.set(COLS * 0.3, 22, ROWS * 0.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -COLS;
  key.shadow.camera.right = COLS;
  key.shadow.camera.top = ROWS;
  key.shadow.camera.bottom = -ROWS;
  board.add(key);
  const rim = new THREE.DirectionalLight(0x4df0ff, 0.35);
  rim.position.set(COLS * 0.6, 8, -ROWS * 0.3);
  board.add(rim);
}
