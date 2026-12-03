---
name: game-foundations
description: Set or repair engine-independent game architecture, including runtime choice, simulation vs presentation ownership, input mapping, assets, versioned saves, and economy balance.
---

# Game Foundations

Preserve the project's existing engine and module boundaries unless they block the requested outcome. For a new game with no chosen stack, pick a runtime proportionate to target platform, camera, controls, and available tools — never default to a browser stack solely because Web preview exists.

## Core Boundaries

- **Simulation vs view**: Keep rules, entity IDs, timers, progression, and saves independent of scene/camera/UI lifetimes so pause, resume, restart, and reconnect share deterministic transitions.
- **Input**: Map supported devices to named actions in one place and gate gameplay input while menus, dialogs, or overlays are open.
- **Assets**: Load through stable manifest keys rather than hardcoded paths scattered in gameplay logic, copying shipped files into the engine's real asset tree.
- **Saves**: Store versioned serializable state; migrate on load, never overwrite unreadable data, and isolate automated test resets from the player's saved session.
- **HUD**: Keep persistent HUD focused on active decisions, leaving the center playfield clear and placing secondary stats in pause or contextual panels.

## Progression & Economy

Before tuning completion speed, verify milestone reachability by tracing sources, sinks, caps, unlocks, and compounding bonuses together across early, mid, and late play (checking worst-case choices and randomness, not averages alone). Measure real bottlenecks with engine diagnostics before adding pooling, LODs, or architectural layers.
