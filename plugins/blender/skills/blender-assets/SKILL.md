---
name: blender-assets
description: Create or refine game assets with a local Blender installation, keep the editable .blend source, and export GLB into the target project.
---

# Blender Assets

Deliver an editable `.blend`, runtime `.glb`, and preview render matching the project's scale, axes, naming, and material conventions (leaving `.blend` untouched for export-only tasks). Locate `blender` on `PATH`, `/Applications/Blender.app/Contents/MacOS/Blender`, `Program Files/Blender Foundation/Blender <VERSION>/blender.exe`, Windows Start Menu shortcuts, or Steam libraries (ask the user if unfound).

## Run & Export

Run `bpy` scripts through Blender with existing `.blend` placed before `--python` (explicitly naming datablocks, selecting shader nodes by type rather than localized label, baking non-glTF procedural shading, and saving new `.blend` files via `bpy.ops.wm.save_as_mainfile`):

```text
<blender> --background [<SOURCE.blend>] --python-exit-code 1 --python <SCRIPT.py>
<blender> --background <SOURCE.blend> --python-exit-code 1 --python <SKILL_DIR>/scripts/export_glb.py -- --output <ASSET.glb> [--collection <NAME>] [--apply-modifiers] [--overwrite]
```

`export_glb.py` exports visible meshes/armatures (or a named collection hierarchy) without cameras/lights or mutating `.blend` (`--apply-modifiers` drops shape keys, so omit it for morph targets; glTF converts axes automatically). Render and inspect a preview image, and verify scale, pivot, materials, and animations in the target engine (or clean Blender reimport if standalone).
