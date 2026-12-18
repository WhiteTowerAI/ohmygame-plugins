# ohmygame-plugins

Builds the signed v3 index of [OhMyGame](https://github.com/WhiteTowerAI/ohmygame)
plugins released on GitHub, mirrors their verified `.tar.gz` archives to R2, and
publishes OhMyGame's official market plugins (`ohmygame/*`). The app reads the
index to populate **Plugins › Discover** and verifies every download against its
signed record.

## How official plugins are organized

Official plugins live in [`WhiteTowerAI/ohmygame`](https://github.com/WhiteTowerAI/ohmygame)
under `plugins/`, split into two tiers:

- **Bundled**: model providers and recommended coding agents that ship inside
  the app bundle so they work offline and update with the app.
- **Market** (`plugins/market.json`): game engines, authoring tools, mini-game
  bridges, external asset libraries, and extra agents released independently as
  `ohmygame/<name>`.

`publish-official.yml` checks out `WhiteTowerAI/ohmygame` at `OHMYGAME_V3_REF`
(`main` by default), packs each plugin listed in `plugins/market.json` whose
`version` does not yet have a `<name>@<version>` GitHub Release here, validates
it with the exact same checks as the indexer (`src/pack.ts`), and creates the
Release. Whenever one or more new Releases are published, it immediately invokes
`index-v3.yml` so the update goes live without waiting for the next cron tick.

## How the v3 index works

`index-v3.yml` scans public, non-fork GitHub repositories with topic
`ohmygame-plugin` every 30 minutes (and on demand / after official publishes):

- **Accepted tags**: `v<version>` for single-plugin repositories, or
  `<name>@<version>` for multi-plugin repositories. Legacy v2 releases
  (`<name>-v<version>` or `.zip`-only assets) are ignored without downloading.
- **Static checks (`src/checks.ts`)**: refuses symlinks, path traversal, and
  oversized archives, then unpacks into a temporary directory and runs
  OhMyGame's `readManifest()`, `folderProblems()`, and `indexedPlugin()`
  without executing any plugin code.
- **Signed output (`src/builder.ts`)**: signs each valid release with Ed25519
  over `ohmygame-plugin-release:1\n<id>\n<version>\n<sha256>`, copies its
  content-addressed icon (`v3/assets/<sha256>.<ext>`) and `.tar.gz` mirror
  (`packages/<id>/<version>-<sha256>.tar.gz`), writes `v3/index.<sha256>.json`,
  and finally updates the pointer `v3/index.json` (`public, max-age=60`).

Legacy v1 (`index.json`) and v2 (`v2/index.json`, built for the retired
Electron app) stay frozen at their final snapshots on R2 so un-upgraded clients
keep resolving them.

## Curating

All three files are parsed strictly on every run and checked in CI so a typo
cannot silently unblock a repository or break a scheduled build:

- `blocked.json`: list of `{ "repository": "owner/repo", "plugin"?: "owner/name", "version"?: "1.0.0", "reason": "…" }`.
- `featured.json`: ordered list of plugin ids (`"owner/name"`).
- `categories.json`: map of plugin ids to 1–3 known app category slugs,
  overriding what their manifests declare.

## Configuration

Repository variables:

| Variable | Example | Purpose |
| --- | --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare account ID | Builds the R2 S3 endpoint |
| `R2_BUCKET` | `ohmygame-plugins` | Destination bucket |
| `R2_PLUGIN_INDEX_PREFIX` | `plugins` | Key prefix without leading/trailing slashes |
| `PLUGIN_MIRROR_URL` | `https://plugins.ohmygame.ai/plugins` | Public mirror base URL for `release.url` |
| `PLUGIN_RELEASE_KEY_ID` | `ohmygame-market-1` | Signing key id trusted by the app |
| `OHMYGAME_V3_REF` | `main` | `WhiteTowerAI/ohmygame` ref for checks & official plugins |

Repository secrets:

- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`: R2 object write credentials.
- `PLUGIN_RELEASE_KEY`: Ed25519 private key (PKCS#8 PEM).

## Development

```sh
npm ci
ln -s ../ohmygame app   # an OhMyGame checkout with its dependencies installed
npm run typecheck
npm test

# Build a local signed index for one repository:
openssl genpkey -algorithm ed25519 -out dev-key.pem
PLUGIN_RELEASE_KEY="$(cat dev-key.pem)" PLUGIN_RELEASE_KEY_ID=dev \
  npm run build -- --app app --out out --cache cache.json --images images --archives archives \
  --repository owner/repo

# Pack and validate an official market plugin:
npm run pack -- app/plugins/godot godot.tar.gz --app app
```
