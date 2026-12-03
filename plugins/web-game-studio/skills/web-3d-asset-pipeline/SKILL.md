---
name: web-3d-asset-pipeline
description: Source, prepare, optimize, and integrate browser-game GLB/glTF 2.0 assets, transforms, materials, collision proxies, and runtime checks.
---

# Web 3D Asset Pipeline

Preserve the project's established unit scale, up/forward axes, pivot origins, naming, and material conventions.

## Workflow

1. **Acquire**: Search `asset_search` / `asset_use` first when enabled, or generate via `generate_canvas_media`, `generate_3d_asset`, or installed 3D tool Skills (`blender-assets`).
2. **Normalize & optimize**: Ship GLB/glTF 2.0 (unless the runtime specifies another format) with normalized transforms, ground/center pivots, pruned unused nodes/duplicate materials, screen-appropriate texture sizes (using KTX2/Draco/Meshopt only when the loader already supports them), and simplified collision proxies rather than raw high-poly meshes.
3. **Integrate & verify**: Copy used files out of `.ohmygame/media/` into `src/` or `public/` under stable manifest keys, integrate with [Three WebGL Game](../three-webgl-game/SKILL.md) or [React Three Fiber Game](../react-three-fiber-game/SKILL.md), and verify load, scale, orientation, materials, clip names, and collisions in runtime via [Game Playtest](../game-playtest/SKILL.md).
