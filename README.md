<div align="center">

<h1>OhMyGame Plugins</h1>

<p><b>The v3 plugin index and official plugin release host for <a href="https://github.com/WhiteTowerAI/ohmygame">OhMyGame</a>.</b></p>

<p>
  <a href="https://github.com/WhiteTowerAI/ohmygame"><img alt="OhMyGame" src="https://img.shields.io/badge/OhMyGame-plugin%20index%20v3-111827?style=flat-square" /></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-Apache%202.0-blue?style=flat-square" /></a>
  <a href="https://discord.gg/TkrgvGQ2Zc"><img alt="Discord" src="https://img.shields.io/badge/discord-join-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
</p>

<p>
  <a href="https://github.com/WhiteTowerAI/ohmygame">OhMyGame</a> ·
  <a href="https://ohmygame.ai/docs/plugins/">Plugin Guide</a> ·
  <a href="https://ohmygame.ai/docs/plugins/make/">Make a Plugin</a> ·
  <a href="https://github.com/WhiteTowerAI/ohmygame/blob/main/docs/plugins.md">Plugin Contract</a> ·
  <a href="https://github.com/WhiteTowerAI/ohmygame-plugins/releases">Releases</a>
</p>

</div>

This repository builds the v3 plugin index, signs each valid release with
Ed25519, and mirrors verified `.tar.gz` archives and icons to
`plugins.ohmygame.ai`. OhMyGame reads the index to populate
**Plugins › Discover** and verifies every index install against its release
signature and SHA-256 digest.

> [!TIP]
> Publishing your own plugin? You don't need to open a pull request here.
> Publish from your own public GitHub repository with topic `ohmygame-plugin`
> (or run `omg plugin publish`) and the index picks up your releases automatically.

```mermaid
flowchart LR
  Official["WhiteTowerAI/ohmygame (plugins/market.json)"] -->|"publish-official.yml"| Releases["GitHub Releases (topic: ohmygame-plugin)"]
  Community["Community repos (topic: ohmygame-plugin)"] -->|"v<version> / name@version"| Releases
  Releases -->|"index-v3.yml (static checks + Ed25519)"| Mirror["plugins.ohmygame.ai (signed v3 index + mirror)"]
  Mirror -->|"SHA-256 + signature verified"| App["OhMyGame (Plugins › Discover & omg CLI)"]
```

## Install plugins

Browse and install plugins from **Plugins › Discover** in OhMyGame, or from the
command line (commands preview permissions and changes first; pass `--yes` to
apply):

```sh
omg plugin add godot --yes        # official plugin (ohmygame/godot)
omg plugin add owner/name --yes   # community plugin from Discover or GitHub
omg plugin update --yes           # update installed plugins
```

## Publish your plugin

### Option 1: From OhMyGame or the CLI (recommended)

For single-plugin repositories:

1. Build and validate your plugin locally with `omg plugin check <folder>`, or
   start from **Plugins › Mine › Create with AI** (`omg new my-plugin --kind plugin`).
2. Sign in to GitHub (`omg github login`) and run `omg plugin publish <folder>`
   to preview, then pass `--yes` to publish.

OhMyGame creates or updates your public repository, adds the `ohmygame-plugin`
topic, and publishes a `v<version>` release with `<name>-<version>.tar.gz`.

### Option 2: Manually on GitHub

1. Put `omg-plugin.json` at the root of your plugin. See the
   [plugin guide](https://ohmygame.ai/docs/plugins/make/) and
   [plugin contract](https://github.com/WhiteTowerAI/ohmygame/blob/main/docs/plugins.md).
2. Add the topic `ohmygame-plugin` to your public, non-fork repository.
3. Publish a non-draft GitHub Release:
   - **Single-plugin repo**: tag `v<version>` (attach one `.tar.gz`/`.tgz`
     asset, or omit archives — with no `.zip` asset — to index the tag's source
     archive).
   - **Multi-plugin repo**: tag `<name>@<version>` and attach one
     `.tar.gz`/`.tgz` asset whose `omg-plugin.json` matches `<name>` and
     `<version>`.

### Indexer validation rules

| Check | Requirement |
| --- | --- |
| **Plugin ID** | `<lowercase-owner>/<name>` (`ohmygame/*` is reserved for `WhiteTowerAI`). If two repositories of the same owner publish the same ID, the one released first holds it. |
| **Version** | `omg-plugin.json` `version` must match the release tag. Bump `version` for updates; if multiple releases claim the same `<id>@<version>`, the first published wins. |
| **Archive** | `.tar.gz`/`.tgz` with regular files and folders only (no symlinks or `..`), at most 5,000 entries and 50 MB (compressed and unpacked), with `omg-plugin.json` at the root or in a single top-level folder. |
| **Static check** | Runs OhMyGame's manifest and folder checks (`src/checks.ts`) without executing plugin code. Failing releases are skipped with reasons logged in the run. |

## Official plugins

Official plugin sources live in
[`WhiteTowerAI/ohmygame/plugins/`](https://github.com/WhiteTowerAI/ohmygame/tree/main/plugins),
organized into three tiers:

| Tier | Examples | Bundled offline | Market updates (`ohmygame/*`) |
| --- | --- | :---: | :---: |
| **Seeded providers** | Official AI model providers in `plugins/market.json` | Yes | Yes |
| **Bundled-only** | Recommended ACP coding agents (`antigravity-cli`, `opencode`) | Yes | No (updates with app) |
| **Market-only** | Game engines, authoring tools, publishing platforms, asset libraries, extra agents | No | Yes |

[`publish-official.yml`](.github/workflows/publish-official.yml) checks out
`WhiteTowerAI/ohmygame` at `OHMYGAME_V3_REF` (`main` by default), packs each
plugin in `plugins/market.json` whose `version` does not yet have a
`<name>@<version>` Release here (`src/pack.ts`), validates it with the same
checks as the indexer, and creates the Release. When any new Release is created,
it immediately triggers `index-v3.yml`.

## How the v3 index works

[`index-v3.yml`](.github/workflows/index-v3.yml) runs on a recurring schedule
(triggered via `workflow_dispatch`, with a daily cron fallback), on demand, and
immediately after `publish-official.yml` creates a Release:

- **Discovery (`src/github.ts`)**: scans public, non-fork GitHub repositories
  with topic `ohmygame-plugin` for `v<version>` and `<name>@<version>`
  releases. Legacy v2 releases (`<name>-v<version>` or `.zip`-only assets) are
  ignored without downloading.
- **Static checks (`src/checks.ts`)**: validates archive structure and size
  limits, unpacks into a temporary directory, and runs OhMyGame's
  `readManifest()`, `folderProblems()`, and `indexedPlugin()` without executing
  plugin code.
- **Signed output (`src/builder.ts`)**: signs each valid release with Ed25519
  over `ohmygame-plugin-release:1\n<id>\n<version>\n<sha256>`, mirrors
  content-addressed icons (`v3/assets/<sha256>.<ext>`) and archives
  (`packages/<id>/<version>-<sha256>.tar.gz`), writes `v3/index.<sha256>.json`,
  and updates the pointer `v3/index.json` (`public, max-age=60`).

> [!NOTE]
> Legacy v1 (`index.json`) and v2 (`v2/index.json`, built for the retired
> Electron app) stay frozen at their final snapshots on R2 so un-upgraded
> clients keep resolving them.

## Curating

All three files are parsed strictly on every run and checked in CI so a typo
cannot silently unblock a repository or break a scheduled build:

- [`blocked.json`](blocked.json): list of `{ "repository": "owner/repo", "plugin"?: "owner/name", "version"?: "1.0.0", "reason": "…" }`.
- [`featured.json`](featured.json): ordered list of plugin IDs (`"owner/name"`).
- [`categories.json`](categories.json): map of plugin IDs to 1–3 known app
  category slugs, overriding what their manifests declare.

## Development

Requires Node.js 22.18+ (required by OhMyGame) and a local checkout of
`WhiteTowerAI/ohmygame` with its dependencies installed.

```sh
npm ci
ln -s ../ohmygame app   # or pass OHMYGAME_APP=../ohmygame to npm test
npm run typecheck
npm test
```

<details>
<summary><b>Local index build &amp; official plugin packing</b></summary>

```sh
# Build a local signed index for one repository:
openssl genpkey -algorithm ed25519 -out dev-key.pem
PLUGIN_RELEASE_KEY="$(cat dev-key.pem)" PLUGIN_RELEASE_KEY_ID=dev \
  npm run build -- --app app --out out --cache cache.json --images images --archives archives \
  --repository owner/repo

# Pack and validate an official market plugin:
npm run pack -- app/plugins/godot godot.tar.gz --app app
```

</details>

<details>
<summary><b>Actions configuration (maintainers)</b></summary>

Repository variables:

| Variable | Example | Purpose |
| --- | --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare account ID | Builds the R2 S3 endpoint |
| `R2_BUCKET` | `ohmygame-plugins` | Destination bucket |
| `R2_PLUGIN_INDEX_PREFIX` | `plugins` | Key prefix without leading/trailing slashes |
| `PLUGIN_MIRROR_URL` | `https://plugins.ohmygame.ai/plugins` | Public mirror base URL for `release.url` |
| `PLUGIN_RELEASE_KEY_ID` | `ohmygame-market-1` | Signing key ID trusted by the app |
| `OHMYGAME_V3_REF` | `main` | `WhiteTowerAI/ohmygame` ref for checks & official plugins |

Repository secrets:

- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`: R2 object write credentials.
- `PLUGIN_RELEASE_KEY`: Ed25519 private key (PKCS#8 PEM).

</details>

## Contributing & Community

- **Official plugin changes** (code, manifests, templates, Skills): open a PR in
  [`WhiteTowerAI/ohmygame`](https://github.com/WhiteTowerAI/ohmygame).
- **Indexer fixes or curation updates** (`blocked.json`, `featured.json`,
  `categories.json`): open an issue or PR in this repository.

[Discord](https://discord.gg/TkrgvGQ2Zc) ·
[Issues](https://github.com/WhiteTowerAI/ohmygame-plugins/issues) ·
[OhMyGame](https://github.com/WhiteTowerAI/ohmygame)

## License

[Apache-2.0](LICENSE).
