---
name: unity-game
description: Develop Unity scenes, prefabs, C# scripts, and assets, using the official Unity CLI for Editor control, diagnostics, tests, and builds.
---

# Unity Game

Read `ProjectSettings/ProjectVersion.txt` and `Packages/manifest.json` first, preserving the matching Editor version, render pipeline, `.meta` GUIDs, and unedited `Library/` or binary assets.

- **Official CLI**: Run `unity --version`, `unity status`, and `unity --help` (commands vary by experimental CLI version; never run `unity skill install` or `unity mcp configure`). Live Editor control requires Unity 6.0 LTS+ with `com.unity.pipeline` (install via `unity pipeline` only if dependency edits are allowed). Always pass `--project-path <ABSOLUTE_PROJECT>`, verify the connected project, discover subcommands via `unity command`, and reserve `unity eval` for cases no command covers.
- **Batch fallback**: On older Editors without Pipeline, run existing batch-mode scripts using the matching Hub Editor (`Hub/Editor/<VERSION>` under `/Applications/Unity`, `Program Files/Unity`, Hub custom paths, or Windows Start Menu shortcuts under `%ProgramData%` / `%APPDATA%`; ask the user for the path if unfound rather than upgrading or adding community bridges).
- **Edit & verify**: Mutate scenes/prefabs/imported assets via Editor commands and save; edit C# directly and inspect compile/console logs. Confirm frames actually advance in Play Mode (which can pause on focus loss) and inspect captured screenshots when available.
