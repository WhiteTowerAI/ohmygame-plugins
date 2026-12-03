---
name: game-playtest
description: Test browser games with game_use across boot, real input, multiplayer sessions, responsive iframe viewports, screenshots, and video capture.
---

# Game Playtest

Select checks proportionate to the change (`smoke` boot + first input, `feature` transitions + edge cases, `regression` reproduction + fix, `visual` layout/clipping/HUD legibility, or measured `performance`) and run project build/test scripts when compilation or packaging changes.

## `game_use` Workflow

1. **Open & inspect**: Call `game_use` `open` (OhMyGame starts/reuses the project preview; never start a persistent dev server or install Playwright/Puppeteer just to playtest), check `inspect` for console errors and failed asset requests, and always `close` the session in the same turn.
2. **Interact & capture**: Drive gameplay with real input (semantic `role`/`name`/`testId`/`text` for DOM UI; playfield coordinates for Canvas/WebGL) and `capture` rendered states — DOM inspection cannot verify canvas pixels, and blank-frame warnings are heuristics rather than proof.
3. **Multiplayer & video**: For multiplayer, open one `game_use` session per player (`session: "p1"`, `"p2"`, ...) and use `actTogether` with `samples` for simultaneous realtime movement. When asked to record a clip, wrap actions in `recordStart` and `recordStop` (≤60s), which saves the video to the project's media assets.
4. **Playtest bridge**: Expose `globalThis.__OHMYGAME_PLAYTEST__` (`snapshot`, `reset`, `setSeed`, `step` — extending any existing SDK object rather than replacing it) only when real input cannot reliably reach or inspect a state; normal gameplay must not depend on it, and resets must protect user saves.

Check representative wide and narrow iframe viewports whenever layout, camera framing, or touch/pointer controls change, and clearly separate verified interactions from unverified gaps.
