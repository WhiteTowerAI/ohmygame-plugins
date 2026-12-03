---
name: taptap-maker
description: Develop bound TapTap Maker (UrhoX/Lua) projects with the official Maker MCP, run the native Maker preview, and submit explicitly requested Maker builds.
---

# TapTap Maker

Maker projects use UrhoX and Lua. Pass the workspace's absolute path as `target_dir` to Maker MCP tools, start with `maker_status_lite`, and read workspace instructions plus `.agents/skills/*/SKILL.md` when not already loaded.

- **Setup & binding**: Direct the user to the TapTap Maker panel whenever CLI setup, sign-in, project binding, or Maker authorization is missing; never ask for tokens, run installers/CLI upgrades/`init`, create remote projects, or alter existing bindings/Git history/dev-kit files yourself.
- **Preview & frame capture**: Control the native window via `ohmygame__taptap-maker__maker_preview` (`status`, `install`, `start`, `refresh`, `stop`, `logs` — `refresh` reloads files and resets state; never restart a user-stopped preview, and stop previews you start for tests). Use `game_use` `captureFrame` only for isolated validation frames (follow its approval prompt before stopping an active user preview), run the project's Lua validation Skill, and report unverified interactive inputs.
- **Remote builds**: Call `maker_build_current_directory` (`target_dir`) only when explicitly asked to submit/build — it commits and pushes `main` first (inspect unknown outcomes before retrying, share the returned Maker preview link, and use `taptap-release` for store listing and review).
