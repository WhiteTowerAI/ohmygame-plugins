---
name: aseprite-assets
description: Create or edit Aseprite pixel art and export PNG sprite sheets with JSON frame, tag, and timing metadata for a game engine.
---

# Aseprite Assets

Locate `aseprite` on `PATH`, `/Applications/Aseprite.app/Contents/MacOS/aseprite`, `Aseprite.exe`, Windows Start Menu shortcuts, or Steam libraries (`<Steam>/steamapps/libraryfolders.vdf` -> `steamapps/common/Aseprite`; ask the user for the path if unfound) and check `--version` / `--help`. Keep editable `.aseprite`/`.ase` sources separate from runtime exports, using `--batch --script <FILE.lua>` for repeatable layer/frame/tag/palette edits while preserving unrelated slices and timings.

## Export & Verify

Match the engine loader (packed rectangles vs fixed-grid `--sheet-type rows` without `--trim`; note `--sheet` and `--data` overwrite targets silently):

```text
<ASEPRITE> --batch <SOURCE.aseprite> --sheet-type packed --sheet <OUT.png> --data <OUT.json> --format json-array --list-tags --list-slices
```

Verify that every JSON frame rectangle fits within the PNG bounds, tags reference valid frames, and timing, transparency, and pivots play cleanly in the target engine.
