# The .gal script format

A story is one or more `.gal` files, read in the order `game.json` `"story"` lists them. Each file holds scenes; each scene runs its lines from top to bottom. Lines starting with `#` or `//` are comments; blank lines don't matter.

```
=== scene: rooftop ===
@bg rooftop light=sunset fade=1000
@weather petals
@show 濑名 pos=center expr=smile
濑名: 果然……从这里看，夕阳最漂亮了。
我: 你经常一个人来这里？
@look 濑名 player
@camera zoom=1.15 target=濑名 duration=900
濑名[shy]: 其实，我有一件事……[wait=400]一直想告诉你。
? 我也想听 -> confess { affinity.sena += 10 }
? 天快黑了 -> walk_home
```

## Scenes

`=== scene: name ===` (or `=== name ===`) starts a scene. Names are letters, digits, `_`, `-` and `.`. A scene should end with a jump, a choice or `@end`; one that doesn't runs on into the next scene in the file.

## Lines

- `name: text` - a character speaks. `name` is the character's `name` in `characters.json`, the same name the text box shows, in their `color`. A line that starts with a word and a colon but no character has that name is narration (the checker warns when the word looks like a mistyped name).
- `name[expr]: text` - speaks with that expression (it stays until changed). Expressions are `neutral` and the model's own: LivLiv characters have `smile`, `shy`, `angry`, `sad`.
- `name[expr, voice=file]: text` - also plays `assets/voice/file.mp3`, with the mouth following it.
- `: text` or a line with no speaker - narration.
- `[wait=300]` inside a line pauses the typing for that many milliseconds.

Keep a line short enough for the box: about 90 characters landscape, 70 portrait (the checker warns above that). Split long speeches into several lines.

## Choices

Lines starting with `?` that follow each other form one menu:

```
? 好啊，走吧 -> rooftop { affinity.sena += 10 }
? 抱歉，我还有事 -> excuse
? 我也喜欢你 -> good_end if affinity.sena >= 20
```

`? text -> scene`, then optionally `{ ... }` with assignments separated by `;`, then optionally `if condition` (the choice only shows when it holds).

## Flow and variables

| Line | Does |
| --- | --- |
| `-> scene` or `@jump scene` | go to a scene |
| `@if condition -> scene` | go there when the condition holds, else carry on |
| `@set name = value`, `+=`, `-=` | change a variable |
| `@end id title="…"` | an ending: shows END and the title, records the ending, back to the title screen |

Variables are numbers, `true`/`false` or `"strings"`, named with letters, digits, `_` and dots (`affinity.sena`). Give each one a starting value in `game.json` `"vars"`. Conditions use `== != < <= > >= && || !`, `+ - * / %` and parentheses.

## Stage directions

Settings are `key=value`; a value with spaces goes in quotes. Times are milliseconds. A picture or sound named without a folder or extension is looked up in its usual folder with its usual extension (`rooftop` → `assets/bg/rooftop.webp`); write the extension for another type (`rooftop.png`).

| Command | Does |
| --- | --- |
| `@bg id [fade=600] [light=…] [wait]` | change the background (`off` for black); `wait` holds until the fade ends |
| `@light day\|sunset\|dusk\|night\|indoor\|rain\|none` | tint the characters and the stage for the time and place |
| `@weather petals\|rain\|snow\|off [amount=1]` | falling petals, rain or snow |
| `@show name [pos=center] [expr=…] [fade=350] [zoom=…] [y=…] [fit=…]` | bring a character on stage, looking at the player; `fit=frame\|knee\|whole` frames a full-body character (head and chest, to the knees, all of them; `"fit"` in `characters.json` by default) |
| `@hide name [fade=300]` | take them off |
| `@expr name expr` | change expression without a line |
| `@act name nod\|shake\|tilt\|hop\|shy [strength=1]` | a short move |
| `@look name player\|away\|left\|right\|free\|<other name>` | where they look; `free` lets their eyes wander |
| `@doze name` / `@doze name off` | they doze off (eyes closed, head nodding), or wake up |
| `@move name pos=… [duration=500]` | slide to another place |
| `@camera zoom=1.15 target=name [duration=600]` or `@camera reset` | push in on a character, or back out |
| `@shake [strength=1] [duration=400]` | shake the screen |
| `@flash [color=#fff] [duration=400]` | a flash |
| `@cg id [fade=600]` / `@cg off` | a full-screen event picture over the stage |
| `@bgm id [fade=800] [volume=1]` / `@bgm stop` | music, looped |
| `@bgs id …` / `@bgs stop` | ambient loop |
| `@se id [volume=1]` | a sound effect |
| `@wait 500` | pause |

Directions run at once and don't wait for each other, so lines written together happen together (`@camera` and `@act` on the same beat). Only lines of dialogue, choices, `@wait` and `@bg … wait` hold the story.
