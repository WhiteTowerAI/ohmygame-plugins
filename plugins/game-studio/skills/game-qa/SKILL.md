---
name: game-qa
description: Verify games across engines with proportionate boot, input, progression, regression, visual, and performance checks using game_use and engine tools.
---

# Game QA

Match verification to the changed risk (`smoke` boot + first input, `feature` entry/exit/edge cases, `regression` reproduction + fix, `visual` framing/legibility/clipping/HUD overlap, or measured `performance`) and reuse existing project checks.

## Runtime Paths

- **OhMyGame Web preview**: Use `game_use` (`open` -> real input -> `inspect` console/network errors -> `capture` -> `close` in the same turn, even on failure). OhMyGame owns the preview server; never start a persistent dev server.
- **Native engines**: Check supported `game_use` actions (`captureFrame` captures rendered frames only, without input or continuous play) and close the session when done. Run simulation/headless checks with the engine's own tools; never add a Web wrapper or browser test harness just to verify a native project.
- **Test bridge**: Expose a minimal test-only `reset` / `setSeed` / `snapshot` / `step` hook only when real input cannot reliably reach or inspect the target state; gameplay must never depend on it, and test resets must not wipe user saves.

In your summary, separate what was verified by build, simulation, real input, and screenshots from any remaining gaps.
