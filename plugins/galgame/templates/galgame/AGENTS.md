# A Galgame / visual novel project

The game is driven by data files and `.gal` scripts played by `engine/game.js` — edit the story, cast, theme, and assets rather than modifying `engine/`:

- **Config & variables (`game.json`)**: Title screen settings (`titleBackground`, `titleLight`, `titleWeather`, `titleMusic`), ordered `"story"` file list, `"start"` scene, `"credits"`, and initial values for every variable in `"vars"`.
- **Characters (`characters.json`)**: Cast definitions (`name`, `color`, `persona`, `.livliv` live `model` or static expression `sprites`, default `fit` / `scale` / `y`, and optional `ttsVoice` / `ttsPitch` / `ttsRate`). Character names appear directly in `.gal` lines (`艾玛[sad]: …`, `@show 艾玛 pos=center fit=knee`) and cannot contain spaces or `: [ ] @ # ? " = , ; { } ( )`. Keep `"角色：LivLiv（livliv.ai）"` in `game.json` `"credits"` whenever LivLiv models are used.
- **Story scripts (`story/*.gal`)**: Scenes (`=== scene: id ===`), dialogue, choices (`? text -> target { var += 1 } if cond`), flow (`-> target`, `@if cond -> target`, `@set`, `@end id title="…"`), stage directions (`@bg`, `@light`, `@weather`, `@show`, `@hide`, `@expr`, `@act`, `@look`, `@doze`, `@move`, `@camera`, `@cg`), and investigation/trial directives (`@inspect`, `@clue`, `@banner`, `@hud`, `@hotspot`). See the `galgame` skill (`references/script.md`) for full syntax.
- **Visual look (`theme.css`)**: CSS custom properties (`--gal-*`) styling the dialogue box, name plate, choice buttons, HUD, and menus.
- **Media & Canvas (`assets/`, `docs/`, `.ohmygame/canvas/`)**:
  - `assets/bg/*.webp` (16:9 eye-level backgrounds with no humans), `assets/cg/*.webp` (event & evidence close-ups), `assets/bgm/*.mp3`, `assets/bgs/*.mp3`, `assets/se/*.mp3`, `assets/voice/*.mp3`.
  - `.ohmygame/canvas/` holds the `witch-trial-media` board linking `docs/art-and-voice-guide.md`, background style-reference chains, and voice prompts (`omg canvas read`, `omg gen image|audio --save-as assets/...`).

## Checking & playtesting

- Validate scripts, character expressions, variable initialization, route reachability, and asset files after every edit:
  ```bash
  omg galgame check
  ```
- Playtest in headless Chromium with `omg play` (reads `window.__OHMYGAME_PLAYTEST__` for `mode`, `scene`, `file`, `line`, `speaker`, `text`, `choices`, `stage`, `clues`, `vars`, and `problems`, and drives scenes via `window.galgame` or `?scene=<id>`).
