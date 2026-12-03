---
name: douyin-minigame
description: Adapt and package games for Douyin Mini Games, diagnose developer-tool or device previews, and perform explicitly requested test uploads.
---

# Douyin Mini Games

Douyin Mini Games require the engine's dedicated Douyin exporter (Cocos Creator Douyin target or Unity's WebGL/native conversion SDK — never raw Web builds or WeChat adapters). Keep edits in engine source/build configs and preserve `project.config.json`, `game.json`, subpackages, `tt` APIs, and AppID.

- **DevTools & CLI**: Verify simulator and device previews in Douyin's game developer tool, and check `npx -y --package=tt-minigame-ide-cli@2.1.1 tmg --help` (`tmg`, not the mini-app CLI) before running CLI commands.
- **Upload gate**: Build/preview never authorizes upload. Upload only on explicit request after confirming AppID, output directory, version, and description via the developer tool's login; keep credentials out of files/chat and inspect unknown outcomes before retrying.
