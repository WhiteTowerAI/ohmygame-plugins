---
name: taptap-h5-publish
description: Upload an existing H5 web game to TapTap, bind its package, prepare its store page, and submit review or check release status with the official taptap-cli. Use for TapTap H5 publishing, not Maker development.
---

# TapTap H5 Publishing

Keep the project's existing engine, source, project type, and Web preview. Publish its Web build via `taptap-cli` (never convert to Maker/Lua/Spark or use OhMyGame Community publishing for this workflow). Match the requested scope strictly: status checks are read-only, and upload-only requests stop once the remote package is verified.

## Panel & CLI Setup

- **TapTap panel**: Connects developer/game, edits basic store fields and draft images, uploads H5 ZIPs, and binds ready packages against expected draft snapshots (without auto-binding uploads or submitting review). Call `taptap_status` first to reuse saved target/receipts; after recovering an upload via CLI task history, call `taptap_reconcile_upload` (`uploadId` + `artifactId`, matching recorded ZIP filename).
- **CLI & auth**: Check `taptap-cli version` and `taptap-cli auth status` (install per <https://developer.taptap.cn/v3/cli/> only with user approval; never update mid-write). Sign in via `taptap-cli auth login --no-wait --json` (retaining expiry/polling fields); never ask for tokens or store credentials in the project.
- **Embedded CLI Skills**: Always read `taptap-cli skills read taptap-cli` plus the step's Skill (`taptap-cli skills read <name>[/<rel-path>]`), `schema <service> <method>`, and `--help`:

| Step | Embedded Skill |
| --- | --- |
| Login, developer, and app discovery | `taptap-identity` |
| Create a new H5 app (only when requested) | `taptap-publish-game` |
| Upload ZIP, icon, banners, or captures | `taptap-materials` |
| Parse status, H5 versions, and test entry | `taptap-package-management` |
| Store page, package binding, review, release | `taptap-app-edit` |
| Qualification gaps | `taptap-qualification` |

Reuse an authorized developer/app after verifying H5 capability; if ambiguous, ask the user to choose rather than picking the first match or creating duplicates.

## Build & Package

1. Build the production Web output (`index.html`, scripts, assets) using the project's own export/build script, and verify in preview that relative asset URLs, target phone orientation, and any external backend/SDK dependencies work from a nested path.
2. Package a build directory from the workspace (skip if the user supplied a valid ZIP):

   ```text
   node <skill-directory>/scripts/package-h5.mjs <build-folder> <new-output.zip>
   ```

   Keep both paths inside the workspace with a new ASCII output path (e.g. `.ohmygame/local/taptap/build.zip`) outside `<build-folder>`; review any hidden-file warnings.
3. Check `upload-h5-package --help`, confirm orientation (`0` landscape, `1` portrait), and run `--dry-run` from the workspace. Require `data.archive_preflight` to pass (single top-level `game/` directory containing `index.html`, never root `index.html`).

## Upload, Bind & Review

- **Upload**: Confirm target app, unchanged ZIP, and orientation, then run `upload-h5-package --yes` with a stable idempotency key (never implement custom multipart uploaders). Save `cliTaskId`, `artifactId`, `h5VersionId`, and `h5PackageId`; on readback errors or partial failures, reconcile via `task +get` / `task +resume` or `package-management get-h5-package-upload-status` (`artifact_id = artifactId`) before retrying.
- **Bind**: For release requests, find the ready H5 candidate and `package_slots.main` via `app list-packages`. Preview and run `app select-package` with `slot: main`, `package.type: h5` (even for PC distribution), and exact `expected` snapshot — reread on conflict and never pass `force`.
- **Store & review**: Follow `taptap-app-edit` using real game captures for screenshots/gameplay video, preserving unrelated draft fields, and requiring explicit user approval for legal facts, agreements, or distribution changes. Prepare the review snapshot, run precheck with the chosen `release_schedule`, show blockers/warnings/timing before final submit, and report exact post-submit version and platform states (`uploaded` / `parsed` / `bound` / `submitted` / `scheduled` / `online`).
