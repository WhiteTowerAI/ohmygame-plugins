// The checks one release must pass to enter index v3. Plugins are folders with
// an `omg-plugin.json`, released as a .tar.gz. The archive is listed first and
// refused if it holds anything but files and folders, or unpacks too large;
// then it is unpacked into a private temporary folder and checked with the
// app's own code (`app/`, a checkout of WhiteTowerAI/ohmygame): its manifest,
// and the files the manifest names. Nothing from a package is run.

import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import * as tar from "tar";
import { publisherIssue } from "./github.ts";

export const MANIFEST = "omg-plugin.json";
/** At most this many files and folders in an archive, as many as a Skill may hold. */
const MAX_ENTRIES = 5000;

/** Text people read: English, or language → text with "en" (the app's `Words`). */
export type Words = string | Record<string, string>;

/** What the app reads from a manifest that the index passes on. */
export interface Manifest {
  name: string;
  version: string;
  /** The oldest OhMyGame it runs on; an older app leaves the version out. */
  minAppVersion?: string;
  displayName?: Words;
  description: Words;
  about?: Words;
  homepage?: string;
  categories?: string[];
  icon?: string;
  secrets: Record<string, { title?: Words; about: Words; hosts: string[] }>;
  uses?: string[];
  programs: Record<string, unknown>;
  pages?: { id: string; place: string; file: string; title?: Words }[];
  templates?: string;
  skills?: string;
  agents?: { id: string }[];
  try?: Words[];
  entries?: string;
}

/** What the index says about one plugin, as the app's `IndexedPlugin`. */
export interface IndexedPlugin {
  /** `<publisher>/<name>`: the owner, lowercased, and `ohmygame` for WhiteTowerAI's. */
  id: string;
  name: string;
  minAppVersion?: string;
  displayName?: Words;
  description: Words;
  about?: Words;
  homepage?: string;
  categories?: string[];
  /** Its icon, beside the index: `assets/<sha256>.<ext>`. */
  icon?: string;
  secrets?: Manifest["secrets"];
  uses?: string[];
  programs?: string[];
  pages?: { id: string; place: string; title?: Words }[];
  templates?: { name: string; title: Words }[];
  skills?: string[];
  agents?: string[];
  try?: Words[];
  /** Whether it has code that runs on the person's computer. */
  code: boolean;
}

/** The app code the checks use (`packages/engine/src/plugins/` in OhMyGame). */
export interface AppChecks {
  readManifest(folder: string): Promise<Manifest>;
  folderProblems(root: string, manifest: Manifest): Promise<{ problems: string[] }>;
  indexedPlugin(root: string, manifest: Manifest, id: string, icon?: string): Promise<IndexedPlugin>;
  categories: readonly string[];
  iconTypes: Record<string, string>;
  maxIconBytes: number;
  maxArchiveBytes: number;
  /** Which app code judged: its commit, so a verdict is redone when the checks change. */
  version: string;
}

/** Loads the checks from an OhMyGame checkout. */
export async function loadAppChecks(appRoot: string): Promise<AppChecks> {
  const load = (relative: string) => import(pathToFileURL(path.resolve(appRoot, "packages/engine/src", relative)).href);
  const [manifestMod, check, market] = await Promise.all([load("plugins/manifest.ts"), load("plugins/check.ts"), load("plugins/market.ts")]);
  const commit = await promisify(execFile)("git", ["-C", appRoot, "rev-parse", "HEAD"]).then(({ stdout }) => stdout.trim());
  let indexedPlugin: AppChecks["indexedPlugin"];
  if (typeof check.indexedPlugin === "function") {
    indexedPlugin = check.indexedPlugin;
  } else {
    // compat: remove once OHMYGAME_V3_REF (main) includes check.ts's indexedPlugin() export (post beta.6.1).
    const [templatesMod, skillsMod] = await Promise.all([load("project/templates.ts"), load("skills/library.ts")]);
    indexedPlugin = async (root, manifest, id, icon) => {
      const categories = manifest.categories?.filter((item) => manifestMod.CATEGORIES.includes(item));
      const pages = manifest.pages?.map(({ id: pageId, place, title }) => ({ id: pageId, place, ...(title ? { title } : {}) }));
      const templates = ((await templatesMod.templatesOf(root, manifest)) as { name: string; title: Words }[]).map(({ name, title }) => ({ name, title }));
      const skills = skillsMod.skillsOf(root, manifest.skills) as string[];
      const agents = manifest.agents?.map((agent) => agent.id);
      return {
        id,
        name: manifest.name,
        ...(manifest.minAppVersion ? { minAppVersion: manifest.minAppVersion } : {}),
        ...(manifest.displayName ? { displayName: manifest.displayName } : {}),
        description: manifest.description,
        ...(manifest.about ? { about: manifest.about } : {}),
        ...(manifest.homepage ? { homepage: manifest.homepage } : {}),
        ...(categories?.length ? { categories } : {}),
        ...(icon ? { icon } : {}),
        ...(Object.keys(manifest.secrets).length ? { secrets: manifest.secrets } : {}),
        ...(manifest.uses?.length ? { uses: manifest.uses } : {}),
        ...(Object.keys(manifest.programs).length ? { programs: Object.keys(manifest.programs) } : {}),
        ...(pages?.length ? { pages } : {}),
        ...(templates.length ? { templates } : {}),
        ...(skills.length ? { skills } : {}),
        ...(agents?.length ? { agents } : {}),
        ...(manifest.try?.length ? { try: manifest.try } : {}),
        code: Boolean(manifest.entries),
      };
    };
  }
  return {
    readManifest: manifestMod.readManifest,
    folderProblems: check.folderProblems,
    indexedPlugin,
    categories: manifestMod.CATEGORIES,
    iconTypes: manifestMod.ICON_TYPES,
    maxIconBytes: manifestMod.MAX_ICON_BYTES,
    maxArchiveBytes: market.MAX_ARCHIVE_BYTES,
    version: commit,
  };
}

/** What one archive's contents say, which never changes for it. */
export interface Verdict {
  plugin?: IndexedPlugin;
  /** Why it can't be installed; absent when it can. */
  rejected?: string[];
}

/** Keeps an image beside the index under the given name. */
export type SaveImage = (file: string, bytes: Buffer) => Promise<void>;

/** The publisher a repository's owner releases as: `ohmygame` is OhMyGame's own, on WhiteTowerAI. */
export const publisherOf = (owner: string) => (owner.toLowerCase() === "whitetowerai" ? "ohmygame" : owner.toLowerCase());

/** Why an archive's entries can't be unpacked as installing would, if they can't. */
async function listingIssue(archive: string, maxBytes: number): Promise<string | undefined> {
  let issue: string | undefined;
  let entries = 0;
  let bytes = 0;
  try {
    await tar.t({
      file: archive,
      strict: true,
      onReadEntry: (entry) => {
        entries++;
        bytes += entry.size ?? 0;
        const parts = entry.path.split("/");
        if (entry.type !== "File" && entry.type !== "Directory" && entry.type !== "OldFile") issue ??= `${entry.path} is a ${entry.type}; a plugin holds only files and folders`;
        else if (path.isAbsolute(entry.path) || parts.includes("..")) issue ??= `${entry.path} reaches outside the plugin`;
        entry.resume();
      },
    });
  } catch (error) {
    return `the archive isn't a .tar.gz that unpacks: ${(error as Error).message}`;
  }
  if (entries > MAX_ENTRIES) return `the archive holds more than ${MAX_ENTRIES} files and folders`;
  if (bytes > maxBytes) return `the archive unpacks to more than ${Math.round(maxBytes / 1024 / 1024)} MB`;
  return issue;
}

/**
 * Judges a release's archive. `owner` is the repository's owner; `name` is the
 * plugin a `<name>@<version>` tag names, in a repository that holds several.
 */
export async function judgeArchive(app: AppChecks, bytes: Buffer, release: { owner: string; version: string; name?: string }, save: SaveImage): Promise<Verdict> {
  const work = await mkdtemp(path.join(tmpdir(), "ohmygame-index-v3-"));
  try {
    const archive = path.join(work, "plugin.tar.gz");
    await writeFile(archive, bytes);
    const issue = await listingIssue(archive, app.maxArchiveBytes);
    if (issue) return { rejected: [issue] };
    const out = path.join(work, "out");
    await mkdir(out);
    await pipeline(Readable.from(bytes), tar.x({ cwd: out, strict: true }));
    // As the app unpacks: the manifest at the top, or in the one folder there.
    const top = await readdir(out, { withFileTypes: true });
    const root = existsSync(path.join(out, MANIFEST)) ? out : top.length === 1 && top[0]!.isDirectory() && existsSync(path.join(out, top[0]!.name, MANIFEST)) ? path.join(out, top[0]!.name) : undefined;
    if (!root) return { rejected: [`no ${MANIFEST} at the top of the archive`] };
    let manifest: Manifest;
    try {
      manifest = await app.readManifest(root);
    } catch (error) {
      return { rejected: [(error as Error).message] };
    }
    const rejected: string[] = [];
    const id = `${publisherOf(release.owner)}/${manifest.name}`;
    const publisher = publisherIssue(release.owner, id);
    if (publisher) rejected.push(publisher);
    if (release.name !== undefined && release.name !== manifest.name) rejected.push(`the tag names ${release.name}, and its ${MANIFEST} ${manifest.name}`);
    if (manifest.version !== release.version) rejected.push(`the tag says version ${release.version}, and its ${MANIFEST} ${manifest.version}`);
    rejected.push(...(await app.folderProblems(root, manifest)).problems);
    if (rejected.length) return { rejected };
    const icon = manifest.icon ? await keepIcon(app, path.join(root, manifest.icon), save) : undefined;
    const plugin = await app.indexedPlugin(root, manifest, id, icon);
    return { plugin };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** An icon of a type the app shows, kept by its contents' hash; undefined for one it wouldn't show. */
async function keepIcon(app: AppChecks, file: string, save: SaveImage): Promise<string | undefined> {
  const extension = path.extname(file).toLowerCase();
  if (!app.iconTypes[extension]) return undefined;
  const bytes = await readFile(file).catch(() => undefined);
  if (!bytes || bytes.length > app.maxIconBytes) return undefined;
  const name = `${createHash("sha256").update(bytes).digest("hex")}${extension}`;
  await save(name, bytes);
  return `assets/${name}`;
}
