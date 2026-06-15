# Centipede 3D

A neon, browser-based remake of the 1981 Centipede arcade game, built with
[Three.js](https://threejs.org/). Same rules as the original — centipede,
mushrooms, spider, flea, scorpion, poisoned mushrooms, splitting on every hit —
rendered as glowing 3D on an angled board with bloom post-processing.

## Run it

The game uses native ES modules + an import map (Three.js is loaded from a CDN),
so it must be served over HTTP — opening `index.html` from the filesystem won't
work because browsers block module loading over `file://`.

Any static server works:

```bash
cd centipede3d

# Python (already on macOS)
python3 -m http.server 8000

# …or Node
npx serve .
```

Then open <http://localhost:8000>.

## Controls

| Key            | Action                         |
| -------------- | ------------------------------ |
| `← → ↑ ↓` / WASD | Move the blaster (bottom band) |
| `Space`        | Fire (hold to autofire)        |
| `P`            | Pause / resume                 |

You can also drag with the mouse / touch to steer and fire.

## Rules

- **Centipede** weaves down through the mushroom field. Shooting a body segment
  splits the centipede in two and turns that segment into a mushroom; shooting
  the head is worth more.
- **Mushrooms** take 4 shots to destroy and turn the centipede when it meets one.
- **Spider** bounces through your zone eating mushrooms — worth more the closer
  it is when you shoot it.
- **Flea** drops down (seeding mushrooms) when your zone runs low; it takes two
  hits and speeds up after the first.
- **Scorpion** poisons mushrooms; a centipede that hits a poisoned mushroom dives
  straight at you.
- Clear every segment to advance to the next, faster wave. Extra life every
  12,000 points. Three lives.

## Scoring

| Target              | Points        |
| ------------------- | ------------- |
| Centipede body      | 10            |
| Centipede head      | 100           |
| Mushroom destroyed  | 1             |
| Flea                | 200           |
| Spider              | 300 / 600 / 900 (by distance) |
| Scorpion            | 1000          |

## Architecture

```
src/
  main.js          renderer, bloom, camera, fixed-timestep loop, input, UI
  game.js          state machine, collisions, scoring, waves, spawning
  constants.js     grid dims, speeds, scoring, palette
  helpers.js       math + grid utilities
  meshFactory.js   all Three.js meshes, materials, arena, lighting
  mushroomField.js grid occupancy + 4-hit mushrooms + poison
  player.js        player blaster + bullet
  centipede.js     lockstep snake movement + split-on-hit
  creatures.js     spider, flea, scorpion
  audio.js         synthesized WebAudio sound effects
```

The simulation runs on a **fixed 120 Hz timestep** decoupled from rendering, so
gameplay is frame-rate independent and deterministic. Centipede motion is
interpolated between grid cells for smooth gliding.
