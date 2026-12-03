---
name: web-game-foundations
description: Set or repair browser-game architecture, including engine choice, state ownership, input mapping, DOM HUD, manifest assets, saves, multiplayer, and economy balance.
---

# Web Game Foundations

Preserve working architecture in established projects. For new browser games, choose Phaser (2D), plain Three.js (imperative 3D), React Three Fiber (only when React state/UI hosting is required), or raw Canvas/WebGL (small scope).

## Core Boundaries

- **Simulation vs view**: Keep rules, timers, progression, and saves independent of scene/component teardown so pause, resume, restart, and reconnect share clean state transitions.
- **Input & UI**: Map keyboard, pointer, touch, and gamepad inputs to named actions in one module; render text-heavy HUD, menus, and settings in DOM overlays while gating underlying canvas/camera input.
- **Assets & saves**: Reference shipped assets in `src/` or `public/` via stable manifest keys. Store versioned JSON saves, migrating on load and never overwriting unreadable data (use `game_sdk_setup` only when cloud saves, leaderboards, or OhMyGame sign-in are requested).

## Multiplayer (`multiplayer_setup`)

Use OhMyGame's Colyseus service and follow the `src/ohmygame/README.md` written by `multiplayer_setup` rather than custom WebRTC/PeerJS stacks:
- **Execution & trust**: Built-in adapters run on the service; `host` (turn-based or `playerView`), `lockstep` (deterministic realtime), and `owner` (per-page casual/physics, optional `{ p2p: true }`) run in browsers and never submit to `game.leaderboard`.
- **Identity & lifecycle**: Keep default `localStorage` identity (tabs in one browser share one player; test extra seats in private windows or separate `game_use` sessions). Separate transport status from room `phase`, handle command rejections and `reconnect()`, and note that local daemon rooms reset when OhMyGame quits.

## Progression & Economy

Verify milestone reachability before tuning pace by tracing sources, sinks, caps, unlocks, and feedback loops across early, mid, and late play under both optimal and poor player choices.
