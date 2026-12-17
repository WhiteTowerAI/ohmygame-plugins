# Galgame

Make galgames and visual novels in OhMyGame: live `.livliv` characters that breathe, blink and lip-sync (plus multi-expression static sprites), branching `.gal` scripts, investigation hubs, courtroom rebuttals, save slots, a backlog, and one-click web publishing.

## Included

- **Starter template (`galgame/galgame`)**: `omg new my-vn --template galgame/galgame` creates a playable visual novel preloaded with *Witch Trial of the Clocktower* (`钟楼结界的魔女审判`), featuring 4 live magical girls, clue inspection, testimony rebuttals, and 5 endings.
- **Characters panel (`characters`)**: browse and add LivLiv live characters or static expression sprites, preview expressions, moves, gaze, dozing, and lip-sync TTS/voice clips, adjust framing and motion feel, and customize the dialogue box theme (`theme.css`).
- **Story panel (`story`)**: interactive route and ending graph parsed directly from `story/*.gal`, with reachability checks, inline dialogue/choice editing, and per-scene source editing.
- **Story checker (`omg galgame check`)**: validates `game.json`, `characters.json`, and `story/*.gal` for missing scenes, uninitialized variables, unknown expressions, long lines, and missing assets.
- **Bundled Skills (`galgame`, `visual-novel`)**: teaches coding agents the `.gal` script format, camera/light staging, route architecture, and playtesting API (`window.galgame`).

## Local development

```bash
omg plugin check ./plugins/galgame
omg plugin dev ./plugins/galgame --yes
```
