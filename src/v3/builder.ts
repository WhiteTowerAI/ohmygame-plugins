// Builds index v3, the one the current app reads (`plugins.url`), from the same
// GitHub search as v2: public repositories with the topic. Each release whose
// tag names a version (`v<version>`, or `<name>@<version>` in a repository of
// several: parseV3Tag) is judged once (src/v3/checks.ts): its one .tar.gz
// asset, else, for a `v<version>` tag without a .zip, the tag's source. Old-app
// releases (a .zip) are left out here, as v2 leaves out these. What can be
// installed is kept for the mirror, named by its digest, and signed with the
// market's key; blocked.json, categories.json and featured.json apply as in
// v2. Writes `index.<sha256>.json`, `index.json`, which names it, and
// `assets/`, the icons it lists. Only installable versions are listed.

import { createHash } from "node:crypto";
import { access, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyBlocks, applyCategories, applyClaims, applyVersionClaims, featuredPlugins, parseBlocked, parseCategories, parseFeatured, type RepositoryFacts } from "../catalog.ts";
import { GitHubError, parseV3Tag, type FoundRelease, type FoundRepository, type GitHubApi } from "../github.ts";
import { ArchiveTooLarge, DownloadError } from "../index-builder.ts";
import { signRelease, type SignedRelease, type SigningKey } from "../signing.ts";
import { judgeArchive, type AppChecks, type IndexedPlugin, type SaveImage, type Verdict } from "./checks.ts";

export interface BuildOptions {
  app: AppChecks;
  github: GitHubApi;
  /** Downloads an archive, at most `limit` bytes; throws `DownloadError` when it can't for now. */
  download(url: string, limit: number): Promise<Buffer>;
  key: SigningKey;
  /** Where the mirror's base is served, such as `https://plugins.ohmygame.ai/plugins`. */
  mirror: string;
  topic: string;
  out: string;
  /** Kept between runs: icons, and archives under their mirror paths. */
  images: string;
  archives: string;
  cache: Record<string, CachedRelease>;
  /** Only these repositories (`owner/repo`), for a local run. */
  only?: string[];
  /** blocked.json, categories.json and featured.json; this repository's by default. */
  lists?: string;
  log?: (line: string) => void;
}

/** A cached verdict on one release's archive. */
export interface CachedRelease {
  release: number;
  version: string;
  /** `asset:<id>`, or `source` for the tag's source. */
  archive: string;
  commit: string;
  /** The checks that gave it: the app commit and this indexer's source. */
  checks: string;
  sha256?: string;
  size?: number;
  verdict: Verdict;
}

/** One version in the index, as the app's `IndexedVersion`. */
export interface IndexedVersion {
  repository: string;
  tag: string;
  commit: string;
  version: string;
  publishedAt?: string;
  plugin?: IndexedPlugin;
  release?: SignedRelease;
  /** The same archive on GitHub, for a release that attaches it. */
  github?: string;
  rejected?: string[];
}

/** Where the mirror keeps an archive, below its base: named by version and digest, so it never changes. */
export const mirrorPath = (id: string, version: string, sha256: string) => `packages/${id}/${version}-${sha256}.tar.gz`;

const TARBALL = /\.(tar\.gz|tgz)$/i;
const exists = (file: string) => access(file).then(() => true, () => false);

/** The app commit and this indexer's source: a verdict holds while they do. */
async function checksVersion(app: AppChecks): Promise<string> {
  const hash = createHash("sha256").update(app.version).update("\0");
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const file of ["checks.ts", "builder.ts", "../github.ts"]) hash.update(await readFile(path.join(here, file))).update("\0");
  return hash.digest("hex");
}

/** Where a release's archive comes from: its one .tar.gz asset, else the source of a `v<version>` tag. */
function archiveOf(repository: FoundRepository, release: FoundRelease, commit: string, named: boolean): { key: string; url: string; size?: number } | { issue: string } {
  const tarballs = release.assets.filter((asset) => TARBALL.test(asset.name));
  if (tarballs.length > 1) return { issue: `release ${release.tag} has more than one .tar.gz asset` };
  const [asset] = tarballs;
  if (asset) return { key: `asset:${asset.id}`, url: asset.url, size: asset.size };
  // A .zip and no .tar.gz is the old app's package: left out without downloading it.
  if (release.assets.some((item) => item.name.toLowerCase().endsWith(".zip"))) return { issue: `release ${release.tag} is for the old app (a .zip, no .tar.gz)` };
  if (named) return { issue: `release ${release.tag} has no .tar.gz asset` };
  return { key: "source", url: `https://codeload.github.com/${repository.owner}/${repository.repo}/tar.gz/${commit}` };
}

export async function buildIndex(options: BuildOptions): Promise<{ index: unknown; pointer: unknown }> {
  const { app, github, cache } = options;
  const log = options.log ?? (() => {});
  const checks = await checksVersion(app);
  const at = (file: string) => path.join(options.images, path.basename(file));
  const save: SaveImage = (file, bytes) => writeFile(at(file), bytes);
  const archiveAt = (cached: CachedRelease) => path.join(options.archives, ...mirrorPath(cached.verdict.plugin!.id, cached.version, cached.sha256!).split("/"));
  const iconOf = (verdict: Verdict) => verdict.plugin?.icon;
  await mkdir(options.images, { recursive: true });
  await mkdir(options.archives, { recursive: true });

  const only = options.only?.map((item) => item.toLowerCase());
  const repositories = (await github.repositories(options.topic)).filter((item) => !only || only.includes(`${item.owner}/${item.repo}`.toLowerCase()));
  const facts: Record<string, RepositoryFacts> = {};
  const firstReleased = new Map<string, string>();
  let versions: IndexedVersion[] = [];
  const kept = new Set<string>();
  const seen = new Set<string>();

  for (const repository of repositories) {
    const full = `${repository.owner}/${repository.repo}`;
    if (seen.has(full.toLowerCase())) continue;
    let releases: FoundRelease[];
    try {
      releases = await github.releases(repository.owner, repository.repo);
    } catch (error) {
      if (!(error instanceof GitHubError && error.status === 404)) throw error;
      log(`left out ${full}: GitHub doesn't have it any more`);
      continue;
    }
    seen.add(full.toLowerCase());
    for (const release of releases) {
      const tag = parseV3Tag(release.tag);
      if (release.draft || !tag) continue;
      if (release.publishedAt && (firstReleased.get(full) ?? "￿") > release.publishedAt) firstReleased.set(full, release.publishedAt);
      const key = `${full.toLowerCase()}@${release.tag}`;
      kept.add(key);
      try {
        const cached = await judged(repository, release, tag, cache[key]);
        cache[key] = cached;
        const base = { repository: full, tag: release.tag, commit: cached.commit, version: tag.version, ...(release.publishedAt ? { publishedAt: release.publishedAt } : {}) };
        const plugin = cached.verdict.plugin;
        if (!plugin) {
          versions.push({ ...base, rejected: cached.verdict.rejected ?? [] });
          continue;
        }
        facts[full] = { stars: repository.stars, ...(repository.avatar ? { avatar: repository.avatar } : {}), ...(repository.createdAt ? { createdAt: repository.createdAt } : {}) };
        const asset = cached.archive.startsWith("asset:") ? release.assets.find((item) => `asset:${item.id}` === cached.archive) : undefined;
        versions.push({
          ...base,
          plugin,
          release: signRelease(options.key, { id: plugin.id, version: tag.version, url: `${options.mirror}/${mirrorPath(plugin.id, tag.version, cached.sha256!)}`, size: cached.size!, sha256: cached.sha256! }),
          ...(asset ? { github: asset.url } : {}),
        });
      } catch (error) {
        if (!(error instanceof DownloadError)) throw error;
        log(`left out ${full} ${release.tag} for now: its archive didn't download (${error.message})`);
      }
    }
  }

  /** The verdict on a release's archive: from the cache when nothing it rests on changed and what it keeps is there. */
  async function judged(repository: FoundRepository, release: FoundRelease, tag: { version: string; name?: string }, cached: CachedRelease | undefined): Promise<CachedRelease> {
    const tarballs = release.assets.filter((asset) => TARBALL.test(asset.name));
    const zipOnly = !tarballs.length && release.assets.some((item) => item.name.toLowerCase().endsWith(".zip"));
    const archiveKey = tarballs.length === 1 ? `asset:${tarballs[0]!.id}` : tarballs.length ? "many" : zipOnly ? "zip" : "source";
    const same = cached?.release === release.id && cached.archive === archiveKey && cached.version === tag.version;
    if (cached && same && cached.checks === checks) {
      const icon = iconOf(cached.verdict);
      const present = await Promise.all([...(icon ? [exists(at(icon))] : []), ...(cached.verdict.plugin ? [exists(archiveAt(cached))] : [])]);
      if (present.every(Boolean)) return cached;
    }
    // A release judged before keeps its commit and, once signed, its bytes, so a moved tag can't change a signed version.
    const stored = same && cached.verdict.plugin ? await readFile(archiveAt(cached)).catch(() => undefined) : undefined;
    let commit: string;
    if (same) commit = cached.commit;
    else {
      try {
        commit = await github.commit(repository.owner, repository.repo, release.tag);
      } catch (error) {
        if (error instanceof GitHubError && (error.status === 404 || error.status === 422))
          return { release: release.id, version: tag.version, archive: archiveKey, commit: "", checks, verdict: { rejected: [`tag ${release.tag} doesn't point to a commit`] } };
        throw error;
      }
    }
    const base = { release: release.id, version: tag.version, archive: archiveKey, commit, checks };
    const source = archiveOf(repository, release, commit, tag.name !== undefined);
    if ("issue" in source) return { ...base, verdict: { rejected: [source.issue] } };
    const tooLarge = { ...base, verdict: { rejected: [`the archive is larger than ${Math.round(app.maxArchiveBytes / 1024 / 1024)} MB`] } };
    if (source.size !== undefined && source.size > app.maxArchiveBytes) return tooLarge;
    let bytes: Buffer;
    if (stored && createHash("sha256").update(stored).digest("hex") === cached!.sha256) bytes = stored;
    else {
      try {
        bytes = await options.download(source.url, app.maxArchiveBytes);
      } catch (error) {
        if (error instanceof ArchiveTooLarge) return tooLarge;
        throw error;
      }
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    // Whatever a release holds, it only leaves itself out: one odd archive can't stop the run.
    const verdict = await judgeArchive(app, bytes, { owner: repository.owner, version: tag.version, ...(tag.name ? { name: tag.name } : {}) }, save).catch(
      (error: unknown): Verdict => ({ rejected: [`it couldn't be checked: ${(error as Error).message}`] }),
    );
    const result: CachedRelease = { ...base, sha256, size: bytes.length, verdict };
    if (verdict.plugin) {
      await mkdir(path.dirname(archiveAt(result)), { recursive: true });
      await writeFile(archiveAt(result), bytes);
    }
    return result;
  }

  const lists = options.lists ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
  versions = applyBlocks(applyVersionClaims(applyClaims(versions, firstReleased)), parseBlocked(await readFile(path.join(lists, "blocked.json"), "utf8")));
  // categories.json is shared with v2, whose app knows other categories: here only the ones this app knows count.
  const categories = Object.fromEntries(
    Object.entries(JSON.parse(await readFile(path.join(lists, "categories.json"), "utf8")) as Record<string, unknown>)
      .map(([id, list]) => [id, Array.isArray(list) ? list.filter((item) => app.categories.includes(item)) : list] as const)
      .filter(([, list]) => !Array.isArray(list) || list.length),
  );
  versions = applyCategories(versions, parseCategories(JSON.stringify(categories), app.categories));
  for (const item of versions) log(`${item.rejected ? "rejected" : "ok      "} ${item.repository} ${item.tag}${item.rejected ? `: ${item.rejected.join("; ")}` : ` -> ${item.plugin?.id}`}`);
  const listed = versions.filter((version) => !version.rejected?.length && version.plugin && version.release);
  const featured = featuredPlugins(parseFeatured(await readFile(path.join(lists, "featured.json"), "utf8")), listed);
  listed.sort((a, b) => a.repository.localeCompare(b.repository) || (a.publishedAt ?? "").localeCompare(b.publishedAt ?? "") || a.tag.localeCompare(b.tag));
  const repositoriesListed = Object.fromEntries(Object.entries(facts).filter(([full]) => listed.some((version) => version.repository === full)));
  const index = { schemaVersion: 3, versions: listed, repositories: repositoriesListed, featured };
  const text = `${JSON.stringify(index, null, 2)}\n`;
  const digest = createHash("sha256").update(text).digest("hex");
  const pointer = { schemaVersion: 3, latest: `index.${digest}.json`, sha256: digest, generatedAt: new Date().toISOString() };
  await mkdir(path.join(options.out, "assets"), { recursive: true });
  await writeFile(path.join(options.out, `index.${digest}.json`), text);
  await writeFile(path.join(options.out, "index.json"), `${JSON.stringify(pointer)}\n`);

  // Only a release still on GitHub keeps its cache entry, icon and archive; one of a repository this run didn't read is kept for the next.
  for (const key of Object.keys(cache)) if (seen.has(key.slice(0, key.indexOf("@"))) && !kept.has(key)) delete cache[key];
  const held = Object.values(cache);
  const icons = new Set(listed.flatMap((version) => (version.plugin?.icon ? [path.basename(version.plugin.icon)] : [])));
  for (const file of icons) await copyFile(at(file), path.join(options.out, "assets", file));
  const heldIcons = new Set([...icons, ...held.flatMap(({ verdict }) => (iconOf(verdict) ? [path.basename(iconOf(verdict)!)] : []))]);
  for (const file of await readdir(options.images)) if (!heldIcons.has(file)) await rm(path.join(options.images, file), { force: true });
  const heldArchives = new Set(held.filter((item) => item.verdict.plugin).map(archiveAt));
  for (const file of await readdir(options.archives, { recursive: true, withFileTypes: true }))
    if (file.isFile() && !heldArchives.has(path.join(file.parentPath, file.name))) await rm(path.join(file.parentPath, file.name), { force: true });
  return { index, pointer };
}
