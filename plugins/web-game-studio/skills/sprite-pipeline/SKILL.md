---
name: sprite-pipeline
description: Source, generate, normalize, and integrate consistent 2D game sprites, animation strips, frame anchors, and atlases.
---

# Sprite Pipeline

Preserve existing character identity, frame dimensions, facing, palette, and anchor conventions (typically bottom-center) without regenerating unrelated sprite sets during focused edits.

## Workflow

1. **Source or generate**: Check `asset_search` / `asset_use` when asset sources are enabled; for bespoke art, generate complete multi-frame strips together (`generate_canvas_media` on canvas with approved frame references, or `generate_image` standalone) to prevent per-frame scale and identity drift. Disclose generator limits if transparency or reference lock is imperfect.
2. **Normalize**: Align every frame to a uniform cell size, constant character scale, transparent background (no scenery, borders, or labels), and shared ground/foot anchor so loop transitions and hit timings read cleanly without jitter or clipped effects.
3. **Integrate & verify**: Copy used files out of `.ohmygame/media/` into `src/` or `public/`, wire stable manifest and animation keys (see [Phaser 2D Game](../phaser-2d-game/SKILL.md)), and inspect animations at actual gameplay scale via [Game Playtest](../game-playtest/SKILL.md).
