---
name: godot-game
description: Create or edit Godot projects, scenes, GDScript, and imported assets, and diagnose Godot import or runtime errors.
---

# Godot Game

Read `project.godot` first, preserving the project's Godot version, renderer, input map, scene layout, `.uid` files (UID tools require Godot 4.4+), and unedited `.godot/` cache.

## Tools

- **`godot_status`**: Check the configured Godot executable, version, and Web export templates first (ask the user to install Godot 4.3+ or set its path in Godot plugin settings if missing).
- **`run_headless` / `run_game`**: Run `run_headless` on edited scenes to catch script/resource errors (raising `frames` only for timing checks). Use `run_game` (`args` via `OS.get_cmdline_user_args()`, `env`, default 60 headless frames, or `headless: false` for native window traces) for project-defined tests.
- **Godot MCP**: Pass the project's absolute path to create scenes/nodes, load sprites, or call `run_project` / `get_debug_output` / `stop_project` (always stop runs you start; MCP cannot capture frames or send input, so note remaining visual checks).

## Project Targets & Assets

- **`godot-game` projects**: Preview runs `.ohmygame/build/web` via `export_web` (or **Run in Godot** for native). Keep the Compatibility renderer, `Web` preset in `export_presets.cfg`, and Web-compatible APIs (no threads/GDExtension); ask the user to install missing Web templates (`Editor > Manage Export Templates`). In `general` projects, keep existing targets without adding Web export unless asked.
- **3D assets**: Prefer GLB, keep editable source files outside imported folders or behind `.gdignore`, attach scripts/collisions on wrapper or inherited scenes so reimports stay non-destructive, and verify scale, pivots, materials, and clip names (glTF handles axis conversion).
