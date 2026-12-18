import assert from "node:assert/strict";
import { createHash, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import * as tar from "tar";
import { buildIndex, type CachedRelease, type IndexedVersion } from "../src/builder.ts";
import { judgeArchive, loadAppChecks, type AppChecks } from "../src/checks.ts";
import { githubApi, type FoundRelease, type FoundRepository, type GitHubApi } from "../src/github.ts";
import { DownloadError } from "../src/network.ts";
import { packOfficial } from "../src/pack.ts";
import { signingKey } from "../src/signing.ts";

const APP = process.env.OHMYGAME_APP ?? "app";
const MIRROR = "https://plugins.example/plugins";
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';
const pair = generateKeyPairSync("ed25519");
const key = signingKey("market-test", pair.privateKey.export({ format: "pem", type: "pkcs8" }).toString());
let app: AppChecks;
let scratch: string;

before(async () => {
  app = await loadAppChecks(APP);
  scratch = await mkdtemp(path.join(tmpdir(), "ohmygame-index-v3-test-"));
});
after(() => rm(scratch, { recursive: true, force: true }));

/** A plugin's files packed as a release's .tar.gz, under `top/` when given. */
async function packed(files: Record<string, string>, top = "", links: Record<string, string> = {}): Promise<Buffer> {
  const root = await mkdtemp(path.join(scratch, "pack-"));
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, top, file)), { recursive: true });
    await writeFile(path.join(root, top, file), content);
  }
  for (const [file, target] of Object.entries(links)) await symlink(target, path.join(root, top, file));
  const chunks: Buffer[] = [];
  for await (const chunk of tar.c({ gzip: true, cwd: root }, top ? [top] : await readdir(root)) as AsyncIterable<Buffer>) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const manifest = (name: string, version: string, fields: Record<string, unknown> = {}) =>
  JSON.stringify({ name, version, displayName: "Tiles", description: "Tile maps.", categories: ["art", "nonsense"], icon: "icon.svg", ...fields });

let nextId = 1;
const release = (tag: string, assets: string[] = [], fields: Partial<FoundRelease> = {}): FoundRelease => ({
  id: nextId++,
  tag,
  draft: false,
  publishedAt: `2026-12-${String(nextId).padStart(2, "0")}T00:00:00Z`,
  assets: assets.map((name) => ({ id: nextId++, name, size: 100, url: `https://github.com/assets/${name}` })),
  ...fields,
});
const repo = (owner: string, name: string): FoundRepository => ({ owner, repo: name, stars: 3 });

function world(repositories: { repo: FoundRepository; releases: FoundRelease[] }[], files: Record<string, Buffer>) {
  const downloads: string[] = [];
  const github: GitHubApi = {
    repositories: async () => repositories.map((item) => item.repo),
    releases: async (owner, name) => repositories.find((item) => item.repo.owner === owner && item.repo.repo === name)!.releases,
    commit: async (_owner, _repo, tag) => createHash("sha1").update(tag).digest("hex"),
  };
  const download = async (url: string) => {
    downloads.push(url);
    const file = files[url];
    if (!file) throw new DownloadError("HTTP 404");
    return file;
  };
  return { github, download, downloads };
}

async function folders() {
  const root = await mkdtemp(path.join(scratch, "run-"));
  const lists = path.join(root, "lists");
  await mkdir(lists);
  await writeFile(path.join(lists, "blocked.json"), JSON.stringify([{ repository: "acme/blocked", reason: "spam" }]));
  await writeFile(path.join(lists, "categories.json"), JSON.stringify({ "acme/tiles": ["art", "design"] }));
  await writeFile(path.join(lists, "featured.json"), '["acme/tiles", "ohmygame/godot"]');
  return { out: path.join(root, "out"), images: path.join(root, "images"), archives: path.join(root, "archives"), lists };
}

describe("index v3", () => {
  it("lists what the app installs, signed, with full Discover metadata, and leaves out old-app plugins and unsafe archives", async () => {
    const rich = {
      displayName: { en: "Tiles", "zh-CN": "瓦片" },
      description: { en: "Tile maps.", "zh-CN": "瓦片地图。" },
      about: { en: "Full overview.", "zh-CN": "完整介绍。" },
      homepage: "https://tiles.example.test/docs",
      try: [{ en: "Build a tile map.", "zh-CN": "做一个瓦片地图。" }],
      pages: [{ id: "panel", place: "project", file: "panel.html", title: "Tiles" }],
      templates: "templates",
      skills: "skills",
      agents: [{ id: "tiles-agent", title: "Tiles Agent", driver: "acp", command: "tiles-cli", args: ["acp"], install: { command: "npm i -g tiles-cli", url: "https://tiles.example.test/install", signIn: "tiles-cli login" } }],
      minAppVersion: "0.0.1",
    };
    const good = await packed({
      "omg-plugin.json": manifest("tiles", "1.0.0", rich),
      "icon.svg": ICON,
      "panel.html": "<!doctype html><p>Tiles</p>",
      "templates/starter/template.json": JSON.stringify({ title: "Starter" }),
      "skills/tile-craft/SKILL.md": "---\nname: tile-craft\ndescription: Craft tile maps\n---\n",
    }, "tiles");
    const source = await packed({ "omg-plugin.json": manifest("tiles", "0.9.0", { icon: undefined }) });
    const godot = JSON.parse(await readFile(path.join(APP, "plugins/godot/omg-plugin.json"), "utf8")) as { version: string };
    const { github, download, downloads } = world(
      [
        { repo: repo("Acme", "tiles"), releases: [release("v1.0.0", ["tiles-1.0.0.tar.gz"]), release("v0.9.0"), release("v0.1.0", [], { draft: true })] },
        { repo: repo("acme", "old"), releases: [release("v2.0.0", ["old-2.0.0.zip"])] },
        { repo: repo("acme", "linky"), releases: [release("v0.1.0", ["linky.tar.gz"])] },
        { repo: repo("acme", "odd"), releases: [release("v0.1.0", ["odd.tar.gz"])] },
        { repo: repo("acme", "wrong"), releases: [release("v0.2.0", ["wrong.tar.gz"])] },
        { repo: repo("acme", "blocked"), releases: [release("v0.1.0", ["blocked.tar.gz"])] },
        // Legacy v2 tags (`godot-v9.0.0`) are ignored; only `<name>@<version>` is indexed.
        { repo: repo("WhiteTowerAI", "ohmygame-plugins"), releases: [release(`godot@${godot.version}`, [`godot-${godot.version}.tar.gz`]), release("godot-v9.0.0", ["godot-9.0.0.zip"])] },
      ],
      {
        "https://github.com/assets/tiles-1.0.0.tar.gz": good,
        [`https://codeload.github.com/Acme/tiles/tar.gz/${createHash("sha1").update("v0.9.0").digest("hex")}`]: source,
        [`https://codeload.github.com/acme/old/tar.gz/${createHash("sha1").update("v2.0.0").digest("hex")}`]: await packed({ "omg-plugin.json": manifest("old", "2.0.0", { icon: undefined }) }),
        "https://github.com/assets/linky.tar.gz": await packed({ "omg-plugin.json": manifest("linky", "0.1.0", { icon: undefined }) }, "linky", { "secrets.txt": "/etc/passwd" }),
        // Its icon is a folder: listed without one.
        "https://github.com/assets/odd.tar.gz": await packed({ "omg-plugin.json": manifest("odd", "0.1.0"), "icon.svg/readme.txt": "not an icon" }, "odd"),
        "https://github.com/assets/wrong.tar.gz": await packed({ "omg-plugin.json": manifest("wrong", "0.3.0", { icon: undefined }) }),
        "https://github.com/assets/blocked.tar.gz": await packed({ "omg-plugin.json": manifest("blocked", "0.1.0", { icon: undefined }) }),
        [`https://github.com/assets/godot-${godot.version}.tar.gz`]: (await packOfficial(app, path.join(APP, "plugins/godot"))).archive,
      },
    );
    const dirs = await folders();
    const cache: Record<string, CachedRelease> = {};
    const lines: string[] = [];
    const { index, pointer } = (await buildIndex({ app, github, download, key, mirror: MIRROR, topic: "ohmygame-plugin", cache, ...dirs, log: (line) => lines.push(line) })) as {
      index: { schemaVersion: number; versions: IndexedVersion[]; featured: string[]; repositories: Record<string, unknown> };
      pointer: { latest: string; sha256: string };
    };

    assert.equal(index.schemaVersion, 3);
    assert.deepEqual(index.versions.map((version) => `${version.plugin!.id} ${version.version}`), ["acme/odd 0.1.0", "acme/tiles 1.0.0", "acme/tiles 0.9.0", `ohmygame/godot ${godot.version}`]);
    assert.deepEqual(index.featured, ["acme/tiles", "ohmygame/godot"]);
    assert.deepEqual(Object.keys(index.repositories).sort(), ["Acme/tiles", "WhiteTowerAI/ohmygame-plugins", "acme/odd"]);
    assert.equal(index.versions.find((version) => version.plugin!.id === "acme/odd")!.plugin!.icon, undefined);
    const tiles = index.versions.find((version) => version.version === "1.0.0")!;
    assert.deepEqual(tiles.plugin, {
      id: "acme/tiles",
      name: "tiles",
      minAppVersion: "0.0.1",
      displayName: rich.displayName,
      description: rich.description,
      about: rich.about,
      homepage: rich.homepage,
      categories: ["art", "design"],
      icon: tiles.plugin!.icon,
      pages: [{ id: "panel", place: "project", title: "Tiles" }],
      templates: [{ name: "tiles/starter", title: "Starter" }],
      skills: ["tile-craft"],
      agents: ["tiles-agent"],
      try: rich.try,
      code: false,
    });
    assert.match(tiles.plugin!.icon!, /^assets\/[0-9a-f]{64}\.svg$/);
    assert.equal(tiles.github, "https://github.com/assets/tiles-1.0.0.tar.gz");
    const sha256 = createHash("sha256").update(good).digest("hex");
    assert.deepEqual({ ...tiles.release, signature: "" }, { id: "acme/tiles", version: "1.0.0", url: `${MIRROR}/packages/acme/tiles/1.0.0-${sha256}.tar.gz`, size: good.length, sha256, key: "market-test", signature: "" });
    // Signed as the app checks it (packages/engine/src/plugins/market.ts).
    const message = Buffer.from(`ohmygame-plugin-release:1\nacme/tiles\n1.0.0\n${sha256}`);
    assert.ok(verify(null, message, createPublicKey(pair.publicKey.export({ format: "pem", type: "spki" })), Buffer.from(tiles.release!.signature, "base64")));
    assert.deepEqual(await readFile(path.join(dirs.archives, "packages/acme/tiles", `1.0.0-${sha256}.tar.gz`)), good);
    assert.deepEqual((await readdir(path.join(dirs.out, "assets"))).sort(), index.versions.flatMap((version) => (version.plugin?.icon ? [path.basename(version.plugin.icon)] : [])).filter((file, at, all) => all.indexOf(file) === at).sort());
    const text = await readFile(path.join(dirs.out, pointer.latest));
    assert.equal(createHash("sha256").update(text).digest("hex"), pointer.sha256);

    const why = (repository: string) => lines.find((line) => line.includes(` ${repository} `));
    assert.match(why("acme/old")!, /is for the old app/);
    assert.match(why("acme/linky")!, /secrets\.txt is a SymbolicLink/);
    assert.match(why("acme/wrong")!, /the tag says version 0\.2\.0, and its omg-plugin\.json 0\.3\.0/);
    assert.match(why("acme/blocked")!, /blocked: spam/);
    // Old-app releases aren't downloaded at all.
    assert.ok(!downloads.some((url) => url.includes("/old") || url.endsWith(".zip") || url.includes("godot-9.0.0")));

    // A second run judges nothing again.
    downloads.length = 0;
    await buildIndex({ app, github, download, key, mirror: MIRROR, topic: "ohmygame-plugin", cache, ...dirs });
    assert.deepEqual(downloads, []);

    // Once its .zip is gone, an old-app release is judged again, from its source.
    const old = (await github.releases("acme", "old"))[0]!;
    old.assets = [];
    await buildIndex({ app, github, download, key, mirror: MIRROR, topic: "ohmygame-plugin", cache, ...dirs });
    assert.deepEqual(downloads, [`https://codeload.github.com/acme/old/tar.gz/${createHash("sha1").update("v2.0.0").digest("hex")}`]);
  });

  it("paginates GitHub releases beyond 100 entries and stops once a page is short", async () => {
    const requested: string[] = [];
    const makePage = (start: number, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: start + index,
        tag_name: `plugin-${start + index}@0.1.0`,
        draft: false,
        published_at: "2026-12-18T00:00:00Z",
        assets: [],
      }));
    const api = githubApi(async (url) => {
      requested.push(url);
      const page = Number(new URL(url).searchParams.get("page"));
      const body = page === 1 ? makePage(1, 100) : page === 2 ? makePage(101, 25) : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    const releases = await api.releases("WhiteTowerAI", "ohmygame-plugins");
    assert.equal(releases.length, 125);
    assert.equal(releases[0]!.tag, "plugin-1@0.1.0");
    assert.equal(releases[124]!.tag, "plugin-125@0.1.0");
    assert.deepEqual(requested, [
      "https://api.github.com/repos/WhiteTowerAI/ohmygame-plugins/releases?per_page=100&page=1",
      "https://api.github.com/repos/WhiteTowerAI/ohmygame-plugins/releases?per_page=100&page=2",
    ]);
  });

  it("packs every official plugin as the index would list it, preserving Discover metadata", async () => {
    const names = JSON.parse(await readFile(path.join(APP, "plugins/market.json"), "utf8")) as string[];
    assert.ok(names.length > 0);
    for (const name of names) {
      const folder = path.join(APP, "plugins", name);
      const { archive, version } = await packOfficial(app, folder);
      const manifestData = JSON.parse(await readFile(path.join(folder, "omg-plugin.json"), "utf8")) as { version: string; about?: unknown; homepage?: string };
      assert.equal(version, manifestData.version, name);
      if (name === "taptap-maker") {
        const verdict = await judgeArchive(app, archive, { owner: "WhiteTowerAI", version, name }, async () => {});
        assert.ok(verdict.plugin?.about, "taptap-maker should expose about");
        assert.equal(verdict.plugin?.homepage, manifestData.homepage);
        assert.ok(verdict.plugin?.try?.length, "taptap-maker should expose try prompts");
        assert.ok(verdict.plugin?.pages?.length, "taptap-maker should expose pages");
        assert.ok(verdict.plugin?.skills?.length, "taptap-maker should expose skills");
        assert.ok(verdict.plugin?.templates?.length, "taptap-maker should expose templates");
      }
    }
  });
});
