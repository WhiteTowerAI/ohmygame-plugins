---
name: cocos-creator
description: Develop Cocos Creator 3.x scenes, TypeScript components, and assets, and build Web or mini-game output with the installed Creator editor.
---

# Cocos Creator

Read `creator.version` from `package.json` (targeting Creator 3.8 LTS) and locate the matching Cocos Dashboard editor (`/Applications/Cocos/Creator/<VERSION>/CocosCreator.app/Contents/MacOS/CocosCreator` on macOS, `ProgramData/cocos/editors/Creator/<VERSION>/CocosCreator.exe` or Windows Start Menu shortcuts under `%ProgramData%` / `%APPDATA%`; ask the user for the path if unfound, and never migrate versions).

- **Edit**: Preserve `.meta` UUIDs, serialized component properties, and version-matched engine APIs; never edit `library/`, `temp/`, or generated build folders as source.
- **Build & verify**:

  ```text
  <CREATOR> --project <ABSOLUTE_PROJECT> --build "platform=web-mobile;debug=true"
  ```

  Exit code `36` = success; `32` (bad params) and `34` (build error) = failure. Prefer exported Build panel configs (`configPath=<FILE>`), keep separate per-platform build configs/directories (standalone `cocos-cli` cannot package mini-games; pair with `wechat-minigame` or `douyin-minigame` Skills when enabled), and verify changed behavior in browser or platform DevTools.
