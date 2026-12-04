# Preinstalled plugins

OhMyGame comes with 17 of the official plugins here:

| Kind | Plugins |
| --- | --- |
| Engines | `godot`, `unity`, `unreal-engine`, `cocos-creator` |
| Platforms | `taptap-maker`, `wechat-minigame`, `douyin-minigame` |
| Art and 3D | `blender`, `aseprite`, `tiled`, `pixellab`, `meshy`, `tripo` |
| AI models | `doubao-voice`, `elevenlabs`, `minimax`, `seedance` |

The app's `config/preinstalled-plugins.json` pins each one to a signed release
from this repository's market index. `bun run prepare:preinstalled-plugins`
downloads those releases when the app is built, and checks each signature,
size and digest, so a new install has them without the network. The app's
[plugin documentation](https://github.com/WhiteTowerAI/ohmygame/blob/dev/docs/plugins.md#preinstalled-packages)
has the lock's format.

The pin only seeds new installs. A copy already installed updates through the
plugin market, like any plugin: an update that asks for something new waits
for the person, and one that runs native code is reviewed first. A plugin the
person removed doesn't come back.

## Moving a pin

1. Release the new version here: raise `version` in the plugin's
   `package.json` and `.ohmygame-plugin/plugin.json`, and merge. The
   [Publish plugins](../.github/workflows/publish.yml) workflow tags
   `<folder>-v<version>` with the package attached.
2. Wait for the [Index](../.github/workflows/index.yml) workflow, at :17 and
   :47, or start it with `gh workflow run index.yml`.
3. Read the version from the index that
   `https://plugins.ohmygame.ai/plugins/v2/index.json` names. Only a version
   with a `release` can be pinned: one that needs a plugin API no released app
   has is listed as `waiting` until an app release brings it.
4. In the app's lock entry, set a new `releaseId`, the `tag`, `commit` and
   `github` URL, and the `release` record as the index has it.
5. Run `bun run prepare:preinstalled-plugins` in the app. It refuses an entry
   whose signature, size or digest doesn't match.

## Web Game Studio and Game Studio

They held only Skills, so since app beta.5.13 they ship as preinstalled Skills
from [ohmygame-skills](https://github.com/WhiteTowerAI/ohmygame-skills). The
app removes the plugins on upgrade, and their folders and releases are gone
from here ([app #1301](https://github.com/WhiteTowerAI/ohmygame/pull/1301)).

## History

These plugins used to be bundled inside the app. They moved here in stage 9 of
[app #809](https://github.com/WhiteTowerAI/ohmygame/issues/809) and were first
published to npm, then to GitHub releases with the market's signature
([app #1065](https://github.com/WhiteTowerAI/ohmygame/issues/1065)). Versions
published to npm stay there for older apps; nothing new is published to npm.
