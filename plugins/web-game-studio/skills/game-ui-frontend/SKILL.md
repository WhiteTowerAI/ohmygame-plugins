---
name: game-ui-frontend
description: Design browser-game visual mockups and implement themed HUDs and menus with generated art, responsive iframe layouts, touch controls, and clear feedback.
---

# Game UI Frontend

Build game-native interfaces matching the world's fantasy, materials, palette, and typography (using shared CSS variables) rather than generic SaaS dashboards, landing-page heroes, or heavy card grids. Preserve established visual style when updating an existing game.

## Layout & Art

- **Playfield first**: Keep the center action area clear. Persist only active-decision HUD elements; move secondary stats, settings, and help into pause menus, tooltips, or transient prompts instead of stacking top/side/bottom toolbars.
- **Themed skins + DOM text**: Use generated or sourced art (`asset_search` / `generate_canvas_media`) for custom icons, frames, and button skins checked at actual gameplay scale, while keeping dynamic numbers, text, hitboxes, and layout in crisp DOM overlays (unless in-world diegetic UI is required).

## Responsive Iframe & Input

- Fit wide desktop and narrow mobile iframes cleanly with safe-area padding, readable scale, and zero horizontal overflow.
- Provide comfortable touch targets when mobile is in scope, gate camera/gameplay input and manage pointer-lock/pause explicitly while overlays are open, and honor `prefers-reduced-motion` for nonessential UI transitions.
- Prioritize feedback clarity and lifetime so critical hits, warnings, and rewards stand out without screen-cluttering spam; verify overlays across viewports via [Game Playtest](../game-playtest/SKILL.md).
