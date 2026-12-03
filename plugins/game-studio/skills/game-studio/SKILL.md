---
name: game-studio
description: Create complete games across engines by coordinating design, visual direction, production assets, implementation, and playtesting; use for new games or multi-domain game changes.
---

# Game Studio

Preserve the workspace's chosen engine, platform, and project conventions (`general` projects are engine-independent and do not require Web output). Keep focused bug fixes, features, and refactors scoped to the affected systems without redesigning unrelated gameplay or art. Discussion-only, graybox, no-generation, procedural-art, or non-game app/tool requests override full game-creation defaults.

## New Game Workflow

1. **Design & canvas**: Inspect the workspace. When design or asset planning needs a canvas, call `canvas_initialize` if missing, follow `canvas/AGENTS.md`, and record core loop, controls, progression, win/fail/restart states, and an asset manifest (roles, dimensions, sources, runtime paths) in the main design document.
2. **Visual direction**: Establish a cohesive palette, typography, and feedback language; generate optional key-screen mockups via saved canvas nodes (`generate_canvas_media`) when needed as visual references (mockups never substitute for production sprites/models).
3. **Playable slice**: Wire real input, core rules, feedback, and restart in a vertical slice to validate the riskiest gameplay assumption before scaling content.
4. **Production assets**: Search enabled sources (`asset_search` / `asset_use`) or generate missing art (`generate_canvas_media` / media tools), copy used outputs out of `.ohmygame/media/` into the engine's own asset pipeline with consistent sprite anchors or normalized 3D transforms/scales, and reserve procedural drawing for simple geometry, particles, or explicitly requested procedural styles.
5. **Playtest & verify**: Exercise core actions, progression, restart, and target viewports with available runtime tools, checking gameplay screenshots against the asset list and disclosing any fallback or unverified gap.

## Specialists & Services

- **Architecture, state, saves, economy**: [Game Foundations](../game-foundations/SKILL.md)
- **Runtime verification & visual QA**: [Game QA](../game-qa/SKILL.md)
- **Browser multiplayer**: Call `multiplayer_setup` and follow its generated `src/ohmygame/README.md` (`built-in`, `host`, `lockstep`, or `owner` rooms; local testing needs no cloud deploy).
- **Engine workflows**: Prefer installed engine Skills and tools (`godot-game`, `unity-game`, `unreal-game`, `cocos-creator`, `taptap-maker`, etc.) alongside workspace `AGENTS.md`.
