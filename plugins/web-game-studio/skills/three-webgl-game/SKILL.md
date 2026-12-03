---
name: three-webgl-game
description: Build and modify plain Three.js browser games with TypeScript, Vite, explicit camera rigs, GLB assets, physics, DOM HUD, and WebGL safety.
---

# Three WebGL Game

Preserve another working 3D engine unless asked to migrate; use plain Three.js for direct imperative control over scene, camera, renderer, and loop.

- **Simulation vs scene**: Keep rules, AI, timers, and save state outside Three.js `Object3D` nodes, treating the scene graph as a render adapter and fixing movement/collision bugs at the simulation-or-physics boundary (e.g. Rapier) rather than patching mesh transforms.
- **Camera, UI & assets**: Choose an explicit camera rig (orbit, follow, chase, rail, or first-person), keep HUD/menus/inventories in DOM overlays that gate pointer/camera controls, and ship 3D models as GLB/glTF 2.0 via [Web 3D Asset Pipeline](../web-3d-asset-pipeline/SKILL.md).
- **Iframe & WebGL safety**: Handle container resize and capped `devicePixelRatio` cleanly inside OhMyGame's iframe, dispose replaced geometries/materials/textures/listeners, and diagnose blank renders via canvas size, camera frustum, lighting, transforms, asset network requests, and WebGL errors before rewriting scene code. Verify with [Game Playtest](../game-playtest/SKILL.md).
