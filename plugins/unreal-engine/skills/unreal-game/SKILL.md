---
name: unreal-game
description: Inspect Unreal projects and edit levels or actors through the official experimental Unreal MCP, and diagnose builds and Editor runs.
---

# Unreal Game

Read `.uproject`, `EngineAssociation`, `Config/`, and source modules first, preserving the engine version and enabled plugins without installing community bridges.

- **Unreal MCP connection**: Confirm the Editor includes the experimental **Model Context Protocol** plugin (documented for UE 5.8), enabling only needed toolsets when Editor mutations are required. Start `ModelContextProtocol.StartServer` in the Editor console matching **Local Unreal MCP URL** on `127.0.0.1` / `localhost` (using distinct ports and read-only project/level checks when multiple Editors run).
- **Tool execution**: In tool-search mode (`list_toolsets`, `describe_toolset`, `call_tool`), describe a toolset before calling it and invoke one tool at a time sequentially (game-thread execution). Without official MCP, use project build scripts and report unavailable Editor actions.
- **Edit & verify**: Modify `.uasset` / `.umap` only via Editor tools while editing C++ and configs directly. Read back actor transforms/properties, save and reopen levels to verify persistence, package via existing UAT/BuildCookRun recipes only on request, and stop any server you started (`ModelContextProtocol.StopServer`).
