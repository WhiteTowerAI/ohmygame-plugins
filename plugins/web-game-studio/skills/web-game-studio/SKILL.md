---
name: web-game-studio
description: Create complete browser games from short ideas, coordinating canvas design, visual direction, production art, implementation, and playtesting; route multi-domain changes.
---

# Web Game Studio

Preserve an existing project's engine, bundler, and structure unless asked to migrate, and keep focused requests scoped to the affected systems. Discussion-only, graybox, no-generation, and procedural-art requests override full asset-creation defaults.

## Runtime Defaults (New Games Only)

- **2D sprites / tilemaps / arcade**: Phaser + TypeScript + Vite (`../phaser-2d-game/SKILL.md`)
- **Imperative 3D**: Plain Three.js + TypeScript + Vite (`../three-webgl-game/SKILL.md`)
- **React-hosted 3D**: React Three Fiber only when React already hosts the app (`../react-three-fiber-game/SKILL.md`)
- **Tiny scope / custom**: Raw Canvas or WebGL when an engine adds no value

## New Game Workflow

1. **Design & canvas**: Call `canvas_initialize` if missing, follow `canvas/AGENTS.md`, and write the main design document (core loop, controls, win/fail/reset, and asset manifest with roles, sizes, and runtime paths), registering it in `canvas/index.json` and on the board.
2. **Visual identity**: Apply `../game-ui-frontend/SKILL.md` for palette, typography, HUD hierarchy, and optional `generate_canvas_media` key-screen mockups (mockups guide style and do not replace gameplay assets).
3. **Playable slice**: Build a working vertical slice connecting real input, rules, feedback, and restart before scaling content.
4. **Production assets**: Source via `asset_search` / `asset_use` or generate via `generate_canvas_media` (`../sprite-pipeline/SKILL.md` or `../web-3d-asset-pipeline/SKILL.md`), copy used files out of `.ohmygame/media/` into `src/` or `public/` with relative URLs (`base: "./"`), and reserve code drawing for simple geometry, particles, or dynamic HUD.
5. **Playtest**: Verify boot, core loop, restart, responsive iframe sizing, and visual legibility via `../game-playtest/SKILL.md`, disclosing any unavailable generation or inspection gaps.

## Specialist Routing

| Domain | Skill |
| --- | --- |
| Architecture, state, saves, multiplayer, economy | [Web Game Foundations](../web-game-foundations/SKILL.md) |
| Visual direction, HUD, menus, touch & responsive UI | [Game UI Frontend](../game-ui-frontend/SKILL.md) |
| Phaser 2D scenes, scale, and overlays | [Phaser 2D Game](../phaser-2d-game/SKILL.md) |
| Plain Three.js loop, camera, physics, WebGL | [Three WebGL Game](../three-webgl-game/SKILL.md) |
| React-hosted 3D scenes & state boundaries | [React Three Fiber Game](../react-three-fiber-game/SKILL.md) |
| 2D sprites, animation strips, anchors | [Sprite Pipeline](../sprite-pipeline/SKILL.md) |
| GLB/glTF normalization, materials, collision | [Web 3D Asset Pipeline](../web-3d-asset-pipeline/SKILL.md) |
| Browser `game_use` verification & visual QA | [Game Playtest](../game-playtest/SKILL.md) |
| Live runtime feel sliders (`tuning.json`) | [Game Tuning](../game-tuning/SKILL.md) |
