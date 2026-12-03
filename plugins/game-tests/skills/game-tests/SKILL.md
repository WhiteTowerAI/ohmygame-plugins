---
name: game-tests
description: Write, run, and fix saved browser game tests in tests/game/, played by game_test in real windows including multiplayer. Use when adding, editing, or running game tests, or after modifying a game that has them.
---

# Game Tests

## Priority & Workflow

1. **Test order**: (1) Player-visible rules (legal/illegal moves, turns, scoring, win/loss, hidden information, and cross-player effects), (2) end-to-end flows from launch to replay, (3) screens and settings last. Pure headless rule math belongs in `package.json` unit tests; `tests/game/` verifies that rules reach the screen and every player.
2. **Authoring**: Read the game and design doc, diff needed coverage against existing `tests/game/*.json`, factor shared room-join steps into `tests/game/setup/<name>.json`, and run `game_test` — fixing game bugs rather than weakening assertions when behavior is wrong.
3. **Naming**: Write `name` in the language the user speaks with you (shown in the Automated tests panel), while keeping filenames, `data-testid`s, and state paths as in code.

## JSON Format (`tests/game/<name>.json`)

```json
{ "schemaVersion": 1, "name": "A played card leaves the hand and tops the pile for both players", "players": 2, "setup": "two-players",
  "steps": [
    { "player": 1, "remember": { "card": "hand.0" } },
    { "player": 1, "expect": { "enabled": [{ "testId": "card-{{card}}" }] } },
    { "player": 1, "action": { "type": "click", "target": { "testId": "card-{{card}}" } },
      "expect": { "state": { "pile.top": "{{card}}", "hand": { "excludes": "{{card}}" } } } },
    { "player": 2, "expect": { "state": { "pile.top": "{{card}}", "myTurn": true }, "hidden": [{ "testId": "opponent-hand-faces" }] } }
  ] }
```

- **Actions (`action`)**: One `game_use` action (`click`, `type`, `press`, `touch`, `wait`, `resize`, `bridge`), `{ "type": "reload" }`, or `{ "type": "offline" }` / `{ "type": "online" }` (cuts/restores network & WebSockets for that player). Prefer `data-testid` targets over coordinates.
- **Assertions (`expect`)**:
  - `visible`, `hidden`, `enabled`, `disabled`: match by `{ "testId" }`, `{ "text" }`, or `{ "role", "name" }`.
  - `state`: dotted paths into `window.__OHMYGAME_PLAYTEST__.snapshot()` (active under `?ohmygamePlaytest`) matched by literal equality or `{ "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "contains" | "excludes" | "exists" }`.
  - `screenChanged`, `notBlank`, and `timeoutMs` (default `2000`, max `10000`). Runs also fail automatically on console errors (`ignoreErrors` allowlists expected text), failed network requests while online, or blank initial/final frames.
- **Dynamic values (`remember`)**: `{ "remember": { "room": "room.code" } }` captures scalar state after `expect` for later `{{room}}` interpolation (preserving original number/boolean types when `"{{name}}"` stands alone).
- **Multiplayer (`players`, `player`, `together`)**: `players` (1–4) opens isolated guest windows against the real server (`player` defaults to `1`). For simultaneous realtime input, use `together`:

```json
{ "together": [
  { "player": 1, "actions": [{ "type": "press", "key": "ArrowRight", "duration": 1000 }] },
  { "player": 2, "actions": [{ "type": "press", "key": "ArrowLeft", "duration": 1000 }] }
] }
```

- **Shared setup & options**: Put reusable preambles in `tests/game/setup/<name>.json` (`{ "schemaVersion": 1, "name", "players", "steps" }`, referenced via `"setup": "<name>"`, carrying over `remember` values). Optional top-level fields: `viewports` (default `1280x720`), `path`, and `seed` (calls bridge `setSeed` + `reset` before step 1).
