---
name: taptap-release
description: Prepare and submit a bound TapTap Maker game's TapTap store page with taptap-cli — icon, banners, screenshots, listing text, agreements, Spark version binding, precheck, review, and release time.
---

# TapTap Release

Maker builds Spark packages; `taptap-cli` (`@taptap/cli`) manages the TapTap store page and review submission.

- **CLI & Skills**: Check `taptap-cli version` and `taptap-cli auth status` (ask before installing; log in via `taptap-cli auth login --no-wait --json` and share the verification URL without asking for credentials). Read `taptap-cli skills list` -> `taptap-cli skills read <name>`, `--help`, and `taptap-cli schema` for current field rules.
- **Maker specifics**: Locate the app holding this project's Maker packages (duplicate empty drafts can only be deleted in the web console) and bind the target Spark version (if missing, run Maker's test QR upload only with explicit approval, verify in CLI package list, and `git pull` any follow-up Maker commit before editing files). Use real game captures for screenshots/video, strip watermarks/forbidden text from generated icons/banners, and use ASCII upload filenames to avoid HTTP 500 `ambiguous_outcome` (read back state before retrying).
- **Approval gates**: Preview every write; sign agreements, fill qualifications (including AI disclosure), bind versions, or pass `--yes` / submit review only after explicit user approval, running CLI precheck and setting any scheduled release time first.
