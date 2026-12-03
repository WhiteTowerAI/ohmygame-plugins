---
name: wechat-minigame
description: Adapt and package games for WeChat Mini Games, diagnose WeChat DevTools or device issues, and perform explicitly requested test uploads.
---

# WeChat Mini Games

WeChat Mini Games run on WeChat's non-DOM `wx` runtime (distinct from Web builds and mini programs). Identify the engine exporter (`wechatgame` in Cocos Creator or Unity's WeChat conversion SDK), output directory, and AppID, keeping edits in engine source/build configs rather than generated output.

- **Package & DevTools**: Keep `game.json`, `project.config.json`, subpackages, `wx` lifecycle/touch/storage/audio/network calls, domain allowlists, and package-size limits aligned. Locate **WeChat DevTools** CLI (`<install>/Contents/MacOS/cli` on macOS, `<install>/cli.bat` or Windows Start Menu shortcuts; ask the user if unfound, and require Settings -> Security service port enabled) to run `cli open --project <DIR>` and `cli preview --project <DIR>` (mini-program DOM inspectors cannot read game canvases; use device preview for platform-specific touch/audio/storage).
- **Upload gate**: Build/preview never authorizes upload. Run `cli upload --project <DIR> -v <VERSION> -d <DESCRIPTION>` only when explicitly requested after confirming AppID, directory, version, and notes; keep upload keys out of files/chat and inspect unknown upload outcomes before retrying.
