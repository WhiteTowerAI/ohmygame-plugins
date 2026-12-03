---
name: phaser-2d-game
description: Build and modify Phaser 2D browser games with TypeScript, Vite, clean scene lifecycles, responsive iframe scaling, and DOM overlays.
---

# Phaser 2D Game

Keep an existing project's engine unless asked to migrate; use Phaser for new sprite, tilemap, camera, or arcade 2D browser games.

- **State & scenes**: Keep persistent run state and rules outside `Phaser.Scene` instances (using a compact boot/preload -> menu -> gameplay scene set) so `scene.restart()` cleanly resets disposable sprites, tweens, emitters, and timers without leaking listeners.
- **Iframe scale**: Configure `Phaser.Scale` (`FIT` or `RESIZE`) deliberately for OhMyGame's resizable preview iframe so world coordinates never stretch or overflow horizontally.
- **UI & input**: Render text-heavy HUD, menus, and settings in DOM overlays; gate scene pointer/keyboard input while overlays are open, and pair keyboard controls with pointer/touch where gameplay allows.
- **Assets**: Copy used media out of `.ohmygame/media/` into `src/` or `public/` with relative build paths (`base: "./"` in Vite), load through centralized manifest keys, and verify in-game via [Game Playtest](../game-playtest/SKILL.md).
