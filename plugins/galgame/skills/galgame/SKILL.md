---
name: galgame
description: Write and direct a Galgame / visual novel in an OhMyGame Galgame project - story scripts in .gal files, the characters in characters.json, backgrounds, CG, music and voices in assets/, then check and playtest every route. Use in a project with characters.json and engine/game.js, or when the person asks for a visual novel, galgame or dating sim.
---

# Galgame

A Galgame project is a web game the engine in `engine/` plays. You write the story and make its pictures and sounds; you don't write game code.

```
game.json        title, start scene, starting variables, story files, title screen, credits
characters.json        the characters: name, model (.livliv), name colour, persona
story/*.gal      the script: scenes of lines, stage directions and choices
theme.css        the look: text box, choices, menus, title (CSS variables)
assets/bg/       backgrounds        assets/cg/     full-screen event pictures
assets/bgm/      music (loops)      assets/bgs/    ambient loops (rain, cicadas)
assets/se/       sound effects      assets/voice/  voiced lines
characters/      .livliv live characters (breathe, blink, lip-sync, expressions)
engine/          the engine: don't edit it
```

The script format is in [references/script.md](references/script.md). Read it before writing a scene. You can also use the bundled `visual-novel` skill for route maps, affection thresholds, pacing and ending reachability, but always author scripts in `.gal` and run on this project's `engine/` (never write Ren'Py, Ink or Yarn Spinner code).

## How to work

1. **Story first.** For a new story, agree on the premise, the characters and the route plan (which choices branch, which endings) with the person before writing many scenes. Keep the plan short: a list of scenes and where each choice leads.
2. **Characters.** Characters are in `characters.json`; the person picks them in the Characters panel. Read each one's `persona` and write their lines in that voice. A character goes by one name, the one the player reads, and the script uses that same name (`濑名: …`, `@show 濑名`); there is no separate id. A name has no spaces and none of `: [ ] @ # ? " = , ; { } ( )`. A character with no `model` (the narrator "我", a teacher off screen) can speak but not appear. Ask the person to add characters in the Characters panel rather than editing models yourself. You may edit `color` and `persona` when asked; to rename someone, change `name` and every line and command that uses it in the same edit (the panel's rename does both). The panel shows what each character can do (their expressions, the moves, where they can look, dozing, and framing for a full-body one); each is something the script can use.
3. **Write scenes.** One `.gal` file per chapter or route is easy to follow; list every file in `game.json` `"story"`. Give every variable a starting value in `game.json` `"vars"`.
4. **Direct.** Galgames feel alive through direction, not only text: change expressions as feelings change (`濑名[shy]: …`), add a move on a beat (`@act 濑名 nod`), turn eyes away when someone hesitates (`@look 濑名 away`), let someone nod off in a dull lesson (`@doze 濑名`), push the camera in for a confession (`@camera zoom=1.15 target=濑名`), set the light to the time of day (`@bg rooftop light=sunset`), and let pauses breathe (`[wait=400]`, `@wait 600`). Don't direct every line; a few beats per scene.
5. **Pictures and sounds.** Make them with OhMyGame's media tools and save them under `assets/`:
   - Backgrounds: 16:9 (9:16 for a portrait game), no people in them, the camera at eye level, consistent art style across scenes. Make day and evening versions of a place from the first one as a reference so they match. Save as `assets/bg/<id>.webp` (or .png/.jpg and write the extension in the script).
   - CG: a full-screen event picture, shown with `@cg <id>`. The LivLiv characters' licence doesn't cover making new pictures from them, so ask the person before making CG of a LivLiv character.
   - Music: loops for `@bgm`, ambience for `@bgs`, short sounds for `@se`.
   - Voices: generate speech for a line, save it as `assets/voice/<id>.mp3` and add `voice=<id>` to the line: `濑名[smile, voice=sena_012]: …`. The character's mouth follows the voice. Give each character one voice and keep it.
6. **Check.** Run `omg galgame check` (or `node engine/check.mjs`) after every change to the story or characters and fix every error. Treat warnings as things to look at: a long line, a scene nothing leads to, a scene that runs on into the next.
7. **Playtest.** Play the game in the preview. Walk each route to its ending and look at the screens: a character cut off badly, text overflowing the box, a choice hiding a face, a background that doesn't match the light. See "Playtesting" below.

## The look

`theme.css` holds the colours, fonts, sizes and shapes of the text box, name plate, choices, menus and title screen. Change the variables there to restyle the game; keep the class names. `game.json` sets the title screen's `titleBackground`, `titleLight`, `titleWeather` and `titleMusic`, and `"orientation": "portrait"` makes a phone-shaped game.

Character placement: `pos=left|center|right|farleft|farright` or a number from -1 to 1. A character's default size and height are `"scale"` (0.9) and `"y"` (-0.04, shares of the screen, up is positive) in `characters.json`; full-body characters show from the head to the knees (`"fit": "knee"`, or `"whole"`, `"frame"`), and `@show <name> fit=whole` changes it for a scene.

## Playtesting

The game exposes `window.galgame` for tests:

- `galgame.start("scene")` starts a new game at a scene (or the start scene without one).
- `galgame.where()` says where the story is: `mode` (`title`, `play`, `menu`, `ending`), `scene`, `file`, `line`, the `text` shown and the `choices` offered.
- `galgame.next()` goes to the next line (or finishes the one being typed); `galgame.choose(i)` picks the i-th choice offered.
- `galgame.problems` lists lines the engine couldn't read.

Opening the game with `?scene=name` starts that scene directly, with the variables `game.json` starts with. Use it to look at one scene without playing from the start.

## Credits

The LivLiv characters are free to use in a game with credit. Keep `"角色：LivLiv（livliv.ai）"` (or an English `"Characters: LivLiv (livliv.ai)"`) in `game.json` `"credits"` while any LivLiv character is in characters.json, and leave the LivLiv mark the player draws in the corner. They may not be used in sexual, violent, discriminatory, fraudulent or political-propaganda content.
