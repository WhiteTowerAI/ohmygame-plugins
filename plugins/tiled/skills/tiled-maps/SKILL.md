---
name: tiled-maps
description: Create or edit Tiled TMX/TMJ maps and TSX/TSJ tilesets, including collision and gameplay object layers, and export them for the game engine.
---

# Tiled Maps

Match the target engine's map loader (format, orientation, finite vs chunked infinite layers, compression, tile size, and typed object properties; propose a minimal custom parser rather than heavy dependencies if the engine has none).

- **Edit**: Preserve layer/object IDs, custom classes/properties, animations, external tileset splits, and relative paths; keep gameplay markers (spawns, triggers, collision) on named object layers, and mask high-bit flip/rotation flags before resolving global GIDs via `firstgid` (`0` = empty).
- **Export & verify**: Locate Tiled on `PATH`, `/Applications/Tiled.app/Contents/MacOS/Tiled`, `Program Files/Tiled/tiled.exe`, Windows Start Menu shortcuts, or Steam libraries (ask the user if unfound), and export to a distinct output path:

  ```text
  <TILED> --export-map json <SOURCE.tmx> <OUTPUT.json>
  ```

  Add `--embed-tilesets`, `--detach-templates`, or `--resolve-types-and-properties` when required by the loader, and verify tiles, flips, collisions, and spawns in the running game (converting unsupported shapes explicitly).
