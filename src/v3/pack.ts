// Packs an official plugin (the app's plugins/<name>, named in its
// plugins/market.json) for its GitHub release, as `omg plugin
// publish` packs one: a .tar.gz with the plugin's files (hidden ones and
// node_modules aside) under a `<name>/` folder. It is judged as the index will
// judge the release, so none is released that the index would refuse.
//
//   tsx src/v3/pack.ts <folder> <out.tar.gz> [--app DIR]

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as tar from "tar";
import { judgeArchive, loadAppChecks, MANIFEST, type AppChecks } from "./checks.ts";

/** The plugin in `folder`, packed. */
export async function packPlugin(folder: string): Promise<Buffer> {
  const name = path.basename(path.resolve(folder));
  const chunks: Buffer[] = [];
  const stream = tar.c({ gzip: true, portable: true, mtime: new Date(0), cwd: path.dirname(path.resolve(folder)), filter: (file) => !file.split("/").some((part) => part.startsWith(".") || part === "node_modules") }, [name]);
  for await (const chunk of stream as AsyncIterable<Buffer>) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** Packs and judges an official plugin; throws, saying why, when the index would refuse it. */
export async function packOfficial(app: AppChecks, folder: string): Promise<{ archive: Buffer; name: string; version: string }> {
  const manifest = JSON.parse(await readFile(path.join(folder, MANIFEST), "utf8")) as { name?: string; version?: string };
  const name = path.basename(path.resolve(folder));
  if (manifest.name !== name) throw new Error(`${folder}: its ${MANIFEST} names ${manifest.name}; an official plugin's folder has its name`);
  const archive = await packPlugin(folder);
  const verdict = await judgeArchive(app, archive, { owner: "WhiteTowerAI", version: String(manifest.version), name }, async () => {});
  if (!verdict.plugin) throw new Error(`${folder} wouldn't be listed: ${verdict.rejected?.join("; ")}`);
  return { archive, name, version: String(manifest.version) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [folder, out, flag, app = "app-v3"] = process.argv.slice(2);
  if (!folder || !out || (flag !== undefined && flag !== "--app")) throw new Error("Usage: tsx src/v3/pack.ts <folder> <out.tar.gz> [--app DIR]");
  const { archive } = await packOfficial(await loadAppChecks(app), folder);
  await writeFile(out, archive);
}
