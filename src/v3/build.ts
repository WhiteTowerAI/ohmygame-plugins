// Builds index v3, the plugin index the current app reads.
//
//   tsx src/v3/build.ts [--app DIR] [--out DIR] [--cache FILE] [--images DIR]
//                       [--archives DIR] [--topic T] [--mirror URL]
//                       [--repository OWNER/REPO ...]
//
// --app is a checkout of WhiteTowerAI/ohmygame whose plugin checks it uses
// (app-v3 by default). The signing key comes from the environment as for v2:
// PLUGIN_RELEASE_KEY and PLUGIN_RELEASE_KEY_ID; GITHUB_TOKEN raises GitHub's
// rate limits. See src/v3/builder.ts for what a run does.

import { readFile, writeFile } from "node:fs/promises";
import { githubApi } from "../github.ts";
import { download, fetchWithRetry } from "../network.ts";
import { signingKey } from "../signing.ts";
import { buildIndex } from "./builder.ts";
import { loadAppChecks } from "./checks.ts";

const result = { app: "app-v3", out: "out-v3", cache: undefined as string | undefined, images: "images-v3", archives: "archives-v3", topic: "ohmygame-plugin", mirror: "https://plugins.ohmygame.ai/plugins", repositories: [] as string[] };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const flag = argv[i];
  const value = argv[i + 1];
  if (value === undefined) throw new Error(`${flag} needs a value`);
  if (flag === "--app") result.app = value;
  else if (flag === "--out") result.out = value;
  else if (flag === "--cache") result.cache = value;
  else if (flag === "--images") result.images = value;
  else if (flag === "--archives") result.archives = value;
  else if (flag === "--topic") result.topic = value;
  else if (flag === "--mirror") result.mirror = value.replace(/\/+$/, "");
  else if (flag === "--repository") result.repositories.push(value);
  else throw new Error(`Unknown flag ${flag}`);
}
if (!result.mirror.startsWith("https://")) throw new Error("--mirror must be an https:// address");

const pem = process.env.PLUGIN_RELEASE_KEY;
const keyId = process.env.PLUGIN_RELEASE_KEY_ID;
if (!pem || !keyId) throw new Error("PLUGIN_RELEASE_KEY and PLUGIN_RELEASE_KEY_ID must be set to sign releases");
const saved = result.cache ? JSON.parse(await readFile(result.cache, "utf8").catch(() => "{}")) : {};
const cache = saved.releases ?? {};
await buildIndex({
  app: await loadAppChecks(result.app),
  github: githubApi((url, init) => fetchWithRetry(url, init)),
  download,
  key: signingKey(keyId, pem),
  mirror: result.mirror,
  topic: result.topic,
  out: result.out,
  images: result.images,
  archives: result.archives,
  cache,
  ...(result.repositories.length ? { only: result.repositories } : {}),
  log: (line) => console.log(line),
});
if (result.cache) await writeFile(result.cache, `${JSON.stringify({ releases: cache }, null, 2)}\n`);
