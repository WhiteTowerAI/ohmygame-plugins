import assert from "node:assert/strict";
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, truncate, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { Check, Errors } from "typebox/value";
// @ts-expect-error The plugin's native code is plain JavaScript.
import { activate, beforeCall } from "../plugins/dora/native/index.mjs";
// @ts-expect-error The plugin's native code is plain JavaScript.
import { DORA_URL, MAX_RESPONSE_BYTES, clearServiceCache, discoverDora, findDora, isLocalPath, normalizeProjectPath, parseLocatorOutput, postJson, powershellPath, readDistribution, readServiceStatus, runCli, sameProject, serviceVersionDiffers } from "../plugins/dora/native/dora.mjs";
// @ts-expect-error The plugin's native code is plain JavaScript.
import { assertNoLinks, assertNoProjectLinks, assetUrl, buildManifest, collectProjectFiles, packWeb, publish, renderPlayer, safeRelativePath, selfCheck, storageId } from "../plugins/dora/native/pack.mjs";
// @ts-expect-error The plugin's native code is plain JavaScript.
import { inspectRuntime, materializeRuntime, sha256 } from "../plugins/dora/native/runtime.mjs";

const PLUGIN = fileURLToPath(new URL("../plugins/dora/", import.meta.url));
const scratch: string[] = [];
const realFetch = globalThis.fetch;

afterEach(async () => {
  globalThis.fetch = realFetch;
  clearServiceCache();
  await Promise.all(scratch.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

async function temp(prefix = "dora-test-"): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), prefix));
  scratch.push(folder);
  return folder;
}

type Handler = (input: unknown, call: unknown) => Promise<unknown>;

async function trySymlink(target: string, link: string, kind: "dir" | "file" = "dir"): Promise<boolean> {
  try {
    await symlink(target, link, process.platform === "win32" ? (kind === "dir" ? "junction" : "file") : kind);
    return true;
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "EPERM") return false;
    throw cause;
  }
}

function activatePlugin(folder: string, root: string, executable: string, progress: string[] = []) {
  const tools = new Map<string, Handler>();
  const commands = new Map<string, Handler>();
  let buildWeb: Handler | undefined;
  activate({
    project: { folder },
    dataFolder: path.join(root, "data"),
    onDispose: () => {},
    registerTool: (name: string, handler: Handler) => tools.set(name, handler),
    registerCommand: (name: string, handler: Handler) => commands.set(name, handler),
    registerProjectType: (_id: string, definition: { buildWeb: Handler }) => { buildWeb = definition.buildWeb; },
  } as never);
  const call = { configuration: { doraPath: executable }, signal: new AbortController().signal, progress: (line: string) => progress.push(line) };
  return { tools, commands, buildWeb, call };
}

interface RuntimeOptions {
  engineVersion?: string;
  jsEngineVersion?: string;
  features?: Record<string, unknown>;
  extra?: Record<string, string>;
  tamper?: string;
}

/** A tiny installation whose runtime.json, .gz and plain files follow Dora's layout. */
async function runtimeFixture(root: string, options: RuntimeOptions = {}): Promise<string> {
  const engineVersion = options.engineVersion ?? "1.10.2";
  const source = path.join(root, "www", "web-player");
  await mkdir(source, { recursive: true });
  const files: Record<string, Buffer> = {
    "dora-player-runtime.js": Buffer.from(`const DoraWebLoader=1;if(input.engineVersion!=="${options.jsEngineVersion ?? engineVersion}"){}`),
    "dora-player-runtime.wasm": Buffer.from("wasm-runtime"),
    "dora-player-runtime.data": Buffer.from("data-runtime"),
    "dora-web-features.json": Buffer.from(JSON.stringify(options.features ?? {
      format: "dora-web-features",
      activeProfile: "dora-preset",
      profiles: { "dora-preset": {} },
      modules: { threads: false, crossOriginIsolationRequired: false },
    })),
    "dora-logo.png": Buffer.from("png"),
    "LICENSE-Dora.txt": Buffer.from("Dora license"),
    "godot/dora-godot.wasm": Buffer.from("godot-wasm"),
    ...Object.fromEntries(Object.entries(options.extra ?? {}).map(([name, value]) => [name, Buffer.from(value)])),
  };
  const meta: Record<string, { size: number; sha256: string }> = {};
  for (const [name, bytes] of Object.entries(files)) {
    meta[name] = { size: bytes.length, sha256: sha256(bytes) };
    const target = path.join(source, ...name.split("/"));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, name.endsWith(".json") || name.endsWith(".js") || name.endsWith(".png") || name.endsWith(".txt") ? bytes : gzipSync(bytes));
    if (!name.endsWith(".json") && !name.endsWith(".js") && !name.endsWith(".png") && !name.endsWith(".txt")) {
      await rm(target, { force: true });
      await writeFile(`${target}.gz`, gzipSync(bytes));
    }
  }
  if (options.tamper && meta[options.tamper]) meta[options.tamper].sha256 = "0".repeat(64);
  const runtime = { version: 1, engineVersion, files: meta };
  await writeFile(path.join(source, "runtime.json.gz"), gzipSync(Buffer.from(JSON.stringify(runtime))));
  return source;
}

async function projectFixture(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, "init.lua"), "local _ENV = Dora\n");
  await mkdir(path.join(folder, "Script"));
  await writeFile(path.join(folder, "Script", "util.lua"), "return {}");
  await mkdir(path.join(folder, "Image"));
  await writeFile(path.join(folder, "Image", "测试 空格.png"), "png");
  await mkdir(path.join(folder, ".ohmygame"), { recursive: true });
  await writeFile(path.join(folder, ".ohmygame", "old"), "old");
  await mkdir(path.join(folder, "node_modules"));
  await writeFile(path.join(folder, "node_modules", "x.js"), "x");
  await mkdir(path.join(folder, "dist"));
  await writeFile(path.join(folder, "dist", "x.js"), "x");
  await mkdir(path.join(folder, "assets", "build"), { recursive: true });
  await writeFile(path.join(folder, "assets", "build", "keep.png"), "png");
  await mkdir(path.join(folder, "Audio", "vendor"), { recursive: true });
  await writeFile(path.join(folder, "Audio", "vendor", "keep.wav"), "wav");
  await mkdir(path.join(folder, "API"));
  await writeFile(path.join(folder, "API", "Dora.d.ts"), "export {}");
  await writeFile(path.join(folder, "API", "notes.txt"), "generated types");
  await writeFile(path.join(folder, "init.ts"), "const x = 1;");
  await writeFile(path.join(folder, "tsconfig.json"), "{}");
}

async function fakeDora(root: string, version = "1.10.2", backend = "wgl"): Promise<{ executable: string; source: string }> {
  const install = path.join(root, "dora");
  await mkdir(install, { recursive: true });
  const executable = path.join(install, "Dora.exe");
  await writeFile(executable, "not a real executable; findDora only checks the file");
  await writeFile(path.join(install, "DoraDistribution.json"), JSON.stringify({ schema: 1, version, architecture: "x64", backend }));
  const source = await runtimeFixture(install);
  return { executable, source };
}

function schema(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(PLUGIN, "tools", `${name}.json`), "utf8")) as Record<string, unknown>;
}

function valid(name: string, value: unknown): void {
  const compiled = schema(name);
  assert.equal(Check(compiled, value), true, `${name}: ${JSON.stringify(Errors(compiled, value))}\n${JSON.stringify(value)}`);
}

describe("Dora discovery and service", () => {
  it("prefers the setting, then DORA_PATH and reports a missing distribution without failing", async () => {
    const root = await temp();
    const first = await fakeDora(path.join(root, "first"));
    const second = await fakeDora(path.join(root, "second"));
    assert.equal((await findDora(first.executable, { platform: "win32", env: {}, home: root }))?.executable, first.executable);
    assert.equal((await findDora("", { platform: "win32", env: { DORA_PATH: second.executable }, home: root }))?.executable, second.executable);
    const bare = path.join(root, "bare");
    await mkdir(bare);
    await writeFile(path.join(bare, "Dora.exe"), "x");
    const found = await findDora(path.join(bare, "Dora.exe"), { platform: "win32", env: {}, home: root });
    assert.equal(found?.version, null);
    assert.equal(found?.problems?.[0]?.code, "DORA_VERSION_UNKNOWN");
    assert.equal(await findDora("", { platform: "win32", env: { PATH: "" }, home: root, system: false }), null);
    assert.equal((await findDora(path.dirname(first.executable), { platform: "win32", env: {}, home: root }))?.executable, first.executable);
    assert.equal(await findDora(path.join(root, "missing", "Dora.exe"), { platform: "win32", env: { DORA_PATH: second.executable, PATH: path.dirname(second.executable) }, home: root }), null);
  });

  it("finds a macOS app bundle and an executable inside a configured folder", async () => {
    const root = await temp();
    const app = path.join(root, "Dora.app");
    const executable = path.join(app, "Contents", "MacOS", "Dora");
    await mkdir(path.dirname(executable), { recursive: true });
    await writeFile(executable, "x");
    await writeFile(path.join(path.dirname(executable), "DoraDistribution.json"), JSON.stringify({ version: "1.10.2", backend: "metal", architecture: "arm64" }));
    const found = await findDora(app, { platform: "darwin", env: {}, home: root });
    assert.equal(found?.executable, executable);
    assert.equal(found?.backend, "metal");
  });

  it("follows a symlink to the Dora executable", async () => {
    const root = await temp();
    const fake = await fakeDora(root);
    const link = path.join(root, "dora-link");
    if (!(await trySymlink(fake.executable, link, "file"))) return;
    const found = await findDora(link, { platform: process.platform === "win32" ? "win32" : "linux", env: {}, home: root });
    assert.equal(found?.executable, await realpath(fake.executable));
    assert.equal(found?.version, "1.10.2");
  });

  it("uses a saved discovery path and lets dora_locate apply and forget one", async () => {
    const root = await temp();
    const fake = await fakeDora(path.join(root, "install"));
    const executable = await realpath(fake.executable);
    assert.equal((await findDora("", { platform: "win32", env: { PATH: "" }, home: root, saved: fake.executable, system: false }))?.executable, executable);
    globalThis.fetch = (async (url: string) => new URL(url).pathname === "/status" ? new Response(JSON.stringify({ version: "1.10.2.12", running: { running: false } })) : new Response("{}")) as typeof fetch;
    const { tools, call } = activatePlugin(path.join(root, "game"), root, "");
    const doraPath = process.env.DORA_PATH;
    process.env.DORA_PATH = "";
    try {
      const result = await tools.get("dora_locate")!({ path: fake.executable, apply: true }, call);
      valid("locate-output", result);
      assert.equal(JSON.parse(await readFile(path.join(root, "data", "dora-path.json"), "utf8")).executable, executable);
      const status = await tools.get("dora_status")!({}, call) as { executable: string; source: string };
      assert.equal(status.executable, executable);
      assert.equal(status.source, "saved");
      await tools.get("dora_locate")!({ forget: true }, call);
      await assert.rejects(stat(path.join(root, "data", "dora-path.json")));
    } finally {
      if (doraPath === undefined) delete process.env.DORA_PATH;
      else process.env.DORA_PATH = doraPath;
    }
  });

  it("lists dropped copies without running them, and never touches a network path", async () => {
    const root = await temp();
    const home = path.join(root, "home");
    const dropped = path.join(home, "Desktop", "Dora");
    await mkdir(dropped, { recursive: true });
    await writeFile(path.join(dropped, "Dora.exe"), "x");
    await writeFile(path.join(dropped, "DoraDistribution.json"), JSON.stringify({ version: "1.10.2", backend: "wgl", architecture: "x64" }));
    const options = { platform: "win32", env: { PATH: "", USERPROFILE: home }, home, system: false };
    assert.equal(await findDora("", options), null);
    const listed = await discoverDora(options);
    assert.deepEqual(listed.map((found: { executable: string; source: string }) => [found.executable, found.source]), [[path.join(dropped, "Dora.exe"), "nearby"]]);
    const stale = await discoverDora({ ...options, env: { ...options.env, DORA_PATH: path.join(root, "missing", "Dora.exe") } });
    assert.deepEqual(stale.map((found: { source: string }) => found.source), ["nearby"]);
    assert.equal((await findDora("", { ...options, env: { PATH: dropped, USERPROFILE: "" } }))?.source, "PATH");
    assert.equal((await findDora(path.join(dropped, "Dora.exe"), options))?.source, "setting");
    assert.equal(await findDora("\\\\server\\share\\Dora.exe", options), null);
    assert.equal(isLocalPath("\\\\server\\share", "win32"), false);
    assert.equal(isLocalPath("D:\\Tools\\Dora.exe", "win32"), true);
  });

  it("rejects a project-local Dora, a network path and a setting override", async () => {
    const root = await temp();
    const project = path.join(root, "game");
    const inside = await fakeDora(project);
    const { tools, call } = activatePlugin(project, root, "");
    globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
    await assert.rejects(tools.get("dora_locate")!({ path: inside.executable, apply: true }, call), /inside this project/);
    const tricky = await fakeDora(path.join(project, "..payload"));
    await assert.rejects(tools.get("dora_locate")!({ path: tricky.executable }, call), /inside this project/);
    await assert.rejects(tools.get("dora_locate")!({ path: "\\\\server\\share\\Dora.exe" }, call), /DORA_LOCATE_INVALID/);
    await assert.rejects(tools.get("dora_locate")!({ apply: true }, call), /path is required/);
    await mkdir(path.join(root, "data"), { recursive: true });
    await writeFile(path.join(root, "data", "dora-path.json"), JSON.stringify({ executable: inside.executable }));
    assert.notEqual((await tools.get("dora_status")!({}, call) as { executable: string | null }).executable, await realpath(inside.executable));
    const configured = activatePlugin(root, root, inside.executable);
    await assert.rejects(configured.tools.get("dora_locate")!({ path: inside.executable, apply: true }, configured.call), /DORA_LOCATE_SETTING_WINS/);
  });

  it("keeps only Dora executables from shortcut and registry output, and asks before applying", async () => {
    const output = '"D:\\Tools\\Dora.exe"\r\nC:\\Games\\Dora\\unins000.exe\r\nC:\\Program Files\\Dora SSR\\Dora.exe\r\nD:\\Tools\\Dora.exe\r\n';
    assert.deepEqual(parseLocatorOutput(output), ["D:\\Tools\\Dora.exe", "C:\\Program Files\\Dora SSR\\Dora.exe"]);
    assert.equal(powershellPath({ SystemRoot: "C:\\Windows" }), path.join("C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"));
    assert.equal(powershellPath({ WINDIR: "c:/windows" }), path.join("c:/windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"));
    assert.equal(powershellPath({ SystemRoot: "\\\\server\\share" }), undefined);
    assert.equal(powershellPath({}), undefined);
    const locate = "ohmygame__dora__dora_locate";
    assert.equal((await beforeCall({ tool: locate, args: { path: "D:/Dora/Dora.exe" } })).decision, "allow");
    const asked = await beforeCall({ tool: locate, args: { path: "D:/Dora/Dora.exe", apply: true } });
    assert.equal(asked.decision, "ask");
    assert.match(asked.reason, /Dora\.exe/);
    assert.equal((await beforeCall({ tool: "ohmygame__dora__dora_build", args: { apply: true } })).decision, "allow");
  });

  it("reads distribution metadata and treats a broken file as unknown", async () => {
    const root = await temp();
    const good = await fakeDora(root, "1.10.2", "d3d12");
    assert.deepEqual(await readDistribution(good.executable), { version: "1.10.2", backend: "d3d12", architecture: "x64" });
    await writeFile(path.join(path.dirname(good.executable), "DoraDistribution.json"), `{"version":"${"0".repeat(70 * 1024)}"}`);
    assert.equal((await readDistribution(good.executable)).problem, "DORA_VERSION_UNKNOWN");
    await writeFile(path.join(path.dirname(good.executable), "DoraDistribution.json"), "{");
    assert.deepEqual(await readDistribution(good.executable), { version: null, backend: null, architecture: null, problem: "DORA_VERSION_UNKNOWN" });
  });

  it("sends Sec-Fetch-Site and maps 401 and non-JSON answers", async () => {
    let headers: Headers | undefined;
    let redirect: RequestRedirect | undefined;
    await postJson("/status", {}, { fetchImpl: async (_url: string, init: RequestInit) => { headers = new Headers(init.headers); redirect = init.redirect; return new Response("{\"ok\":true}"); } });
    assert.equal(headers?.get("sec-fetch-site"), "same-origin");
    assert.equal(redirect, "error");
    await assert.rejects(postJson("/status", {}, { fetchImpl: async () => new Response("no", { status: 401 }) }), /DORA_SERVICE_UNAUTHORIZED/);
    await assert.rejects(postJson("/status", {}, { fetchImpl: async () => new Response("<html>") }), /DORA_PORT_IN_USE/);
  });

  it("refuses a response larger than the local service budget", async () => {
    const body = "x".repeat(MAX_RESPONSE_BYTES + 1);
    await assert.rejects(postJson("/status", {}, { fetchImpl: async () => new Response(body) }), /DORA_RESPONSE_TOO_LARGE/);
    await assert.rejects(postJson("/status", {}, { fetchImpl: async () => new Response("{}", { headers: { "content-length": String(MAX_RESPONSE_BYTES + 1) } }) }), /DORA_RESPONSE_TOO_LARGE/);
  });

  it("caches a good status for two seconds and compares four-part versions", async () => {
    let calls = 0;
    const fetchImpl = async () => { calls += 1; return new Response(JSON.stringify({ version: "1.10.2.12" })); };
    assert.equal((await readServiceStatus({ fetchImpl })).ok, true);
    assert.equal((await readServiceStatus({ fetchImpl })).ok, true);
    assert.equal(calls, 1);
    assert.equal((await readServiceStatus({ fetchImpl, fresh: true })).ok, true);
    assert.equal(calls, 2);
    assert.equal(serviceVersionDiffers("1.10.2", "1.10.2.12"), false);
    assert.equal(serviceVersionDiffers("1.10.2", "1.9.0.1"), true);
    assert.equal(DORA_URL, "http://127.0.0.1:8866");
  });

  it("waits for the real CLI exit code and times out", async () => {
    const root = await temp();
    await writeFile(path.join(root, "cli"), 'console.log("out"); console.error("[error] boom"); process.exit(3);');
    const result = await runCli(process.execPath, ["log"], { cwd: root, timeoutMs: 5_000 });
    assert.equal(result.exitCode, 3);
    assert.match(result.output, /out/);
    assert.ok(result.errors.some((line: string) => line.includes("[error]")));
    await writeFile(path.join(root, "cli"), "setInterval(() => {}, 1000);");
    await assert.rejects(runCli(process.execPath, ["log"], { cwd: root, timeoutMs: 100 }), /DORA_CLI_TIMEOUT/);
  });

  it("identifies a project without touching the entry file", async () => {
    assert.equal(normalizeProjectPath("C:\\Work\\Game\\", "win32"), "c:/work/game");
    assert.equal(sameProject({ projectRoot: "C:/Work/Game" }, "C:\\work\\game", "win32"), true);
    assert.equal(sameProject({ fileName: "C:/work/game/init" }, "C:\\work\\game", "win32"), true);
    assert.equal(sameProject({ fileName: "C:/work/other/init" }, "C:\\work\\game", "win32"), false);
    assert.equal(sameProject({}, "C:\\work\\game", "win32"), false);
    assert.equal(normalizeProjectPath("/work/Game/", "linux"), "/work/Game");
    assert.equal(sameProject({ projectRoot: "/work/Game" }, "/work/game", "linux"), false);
    assert.equal(sameProject({ fileName: "/work/game/init" }, "/work/game", "linux"), true);
  });
});

describe("Dora runtime", () => {
  it("reads .gz and plain files and filters the Godot runtime by default", async () => {
    const root = await temp();
    const source = await runtimeFixture(root);
    const minimal = await inspectRuntime({ sourceDir: source });
    assert.equal(minimal.engineVersion, "1.10.2");
    assert.equal(minimal.godotIncluded, false);
    const full = await inspectRuntime({ sourceDir: source, includeGodot: true });
    assert.equal(full.files, minimal.files + 1);
    assert.ok(full.bytes > minimal.bytes);
    assert.equal(full.godotIncluded, true);
  });

  it("rejects a wrong size or hash, unsafe names, isolation, and mismatched engines", async () => {
    const bad = await temp();
    const badSource = await runtimeFixture(bad, { tamper: "dora-player-runtime.wasm" });
    await assert.rejects(materializeRuntime({ sourceDir: badSource }), /DORA_WEB_RUNTIME_INVALID/);
    const isolate = await temp();
    const isolateSource = await runtimeFixture(isolate, { features: { format: "dora-web-features", modules: { threads: true } } });
    await assert.rejects(materializeRuntime({ sourceDir: isolateSource }), /DORA_WEB_ISOLATION_REQUIRED/);
    const mismatch = await temp();
    const mismatchSource = await runtimeFixture(mismatch, { engineVersion: "1.10.1", jsEngineVersion: "1.10.2" });
    await assert.rejects(materializeRuntime({ sourceDir: mismatchSource }), /DORA_RUNTIME_INCONSISTENT/);
    const unsafe = await temp();
    const unsafeSource = await runtimeFixture(unsafe);
    const runtime = JSON.parse((await import("node:zlib")).gunzipSync(await readFile(path.join(unsafeSource, "runtime.json.gz"))).toString("utf8"));
    runtime.files["../escape"] = { size: 1, sha256: "0".repeat(64) };
    await writeFile(path.join(unsafeSource, "runtime.json.gz"), gzipSync(Buffer.from(JSON.stringify(runtime))));
    await assert.rejects(inspectRuntime({ sourceDir: unsafeSource }), /DORA_WEB_RUNTIME_INVALID/);
    const missing = await temp();
    const missingSource = await runtimeFixture(missing);
    await rm(path.join(missingSource, "dora-player-runtime.data.gz"));
    await assert.rejects(materializeRuntime({ sourceDir: missingSource }), /DORA_WEB_RUNTIME_INVALID/);
  });

  it("reuses a verified cache when the source archive is unavailable", async () => {
    const root = await temp();
    const source = await runtimeFixture(root);
    const cache = path.join(root, "data");
    const first = await materializeRuntime({ sourceDir: source, cacheDir: cache });
    assert.equal(first.fromCache, false);
    assert.equal(first.dir, path.join(cache, "runtime", `${first.runtime.engineVersion}-${first.runtimeSha256}-minimal`));
    await rm(path.join(source, "dora-player-runtime.wasm.gz"));
    const second = await materializeRuntime({ sourceDir: source, cacheDir: cache });
    assert.equal(second.fromCache, true);
    assert.equal(second.dir, first.dir);
  });
});

describe("Dora Web build", () => {
  it("packs the official layout, content-addressed assets, and a startup-only manifest", async () => {
    const root = await temp();
    const folder = path.join(root, "My Game");
    const source = await runtimeFixture(root);
    await projectFixture(folder);
    const result = await packWeb({ folder, webPlayerDir: source, dataFolder: path.join(root, "data") });
    assert.deepEqual({ folder: result.folder, entry: result.entry }, { folder: ".ohmygame/build/web", entry: "player.html" });
    const web = path.join(folder, ".ohmygame", "build", "web");
    const manifest = JSON.parse(await readFile(path.join(web, "dora-web-manifest.json"), "utf8"));
    assert.equal(manifest.format, "dora-web-game");
    assert.equal(manifest.entry, "init.lua");
    assert.equal(manifest.profile, "dora-preset");
    assert.ok(manifest.files.every((file: { startup: boolean }) => file.startup === true));
    assert.deepEqual(manifest.files.map((file: { path: string }) => file.path), ["Audio/vendor/keep.wav", "Image/测试 空格.png", "Script/util.lua", "assets/build/keep.png", "init.lua"]);
    const image = manifest.files.find((file: { path: string }) => file.path === "Image/测试 空格.png");
    assert.equal(decodeURIComponent(image.url.split("/").slice(2).join("/")), "Image/测试 空格.png");
    assert.ok(await stat(path.join(web, ...image.url.split("/").map((part: string) => decodeURIComponent(part)))).then((value) => value.isFile()));
    assert.equal((await readdir(web)).includes("godot"), false);
    const runtime = JSON.parse(await readFile(path.join(web, "runtime.json"), "utf8"));
    assert.equal(runtime.omittedGodot, true);
    assert.equal(Object.keys(runtime.files).some((name) => name.startsWith("godot/")), false);
    const player = await readFile(path.join(web, "player.html"), "utf8");
    assert.ok(player.includes("dora-player-runtime.js"));
    for (const forbidden of ["arguments", "locateFile", "FS_createDataFile", "preload"]) assert.equal(player.includes(forbidden), false);
    assert.match(storageId(await import("node:fs/promises").then((fs) => fs.realpath(folder))), /^ohmygame-dora-[a-z0-9]{12}$/);
  });

  it("includes Godot only when asked and rejects a missing entry", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    const source = await runtimeFixture(root);
    await projectFixture(folder);
    await packWeb({ folder, webPlayerDir: source, configuration: { includeGodotRuntime: true } });
    assert.ok(await stat(path.join(folder, ".ohmygame", "build", "web", "godot", "dora-godot.wasm")).then((value) => value.isFile()));
    const empty = path.join(root, "empty");
    await mkdir(empty);
    await assert.rejects(packWeb({ folder: empty, webPlayerDir: source }), /DORA_ENTRY_MISSING/);
    await writeFile(path.join(empty, "init.ts"), "");
    await assert.rejects(packWeb({ folder: empty, webPlayerDir: source }), /DORA_BUILD_REQUIRED/);
  });

  it("refuses links, unsafe paths, and case-only duplicates", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    const source = await runtimeFixture(root);
    await projectFixture(folder);
    const outside = path.join(root, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "x"), "x");
    if (await trySymlink(outside, path.join(folder, "linked"))) {
      await assert.rejects(packWeb({ folder, webPlayerDir: source }), /DORA_LINK_REFUSED/);
      await assert.rejects(assertNoProjectLinks(folder), /DORA_LINK_REFUSED/);
      await rm(path.join(folder, "linked"), { recursive: true, force: true });
    }
    for (const value of ["../x", "/x", "a\\b", "\u0000", "a/../b"]) assert.throws(() => safeRelativePath(value), /DORA_INVALID_PATH/);
    if (process.platform !== "win32") {
      await writeFile(path.join(folder, "A.png"), "x");
      await writeFile(path.join(folder, "a.png"), "x");
      await assert.rejects(packWeb({ folder, webPlayerDir: source }), /DORA_INVALID_PATH/);
    }
  });

  it("uses the runtime's active Web profile and refuses directory-case collisions", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    const source = await runtimeFixture(root, {
      features: {
        format: "dora-web-features",
        activeProfile: "custom",
        profiles: { custom: {} },
        modules: { threads: false, crossOriginIsolationRequired: false },
      },
    });
    await projectFixture(folder);
    await packWeb({ folder, webPlayerDir: source });
    const manifest = JSON.parse(await readFile(path.join(folder, ".ohmygame", "build", "web", "dora-web-manifest.json"), "utf8"));
    assert.equal(manifest.profile, "custom");
    if (process.platform !== "win32") {
      await mkdir(path.join(folder, "image"));
      await writeFile(path.join(folder, "image", "b.png"), "png");
      await assert.rejects(packWeb({ folder, webPlayerDir: source }), /DORA_INVALID_PATH/);
    }
  });

  it("refuses a too-large manifest and encodes special characters", () => {
    const records = Array.from({ length: 1_200 }, (_, index) => ({ path: `${"a".repeat(900)}/${index}.png`, size: 1, sha256: "a".repeat(64), url: "assets/x" }));
    assert.throws(() => buildManifest(records, "1.10.2"), /DORA_WEB_MANIFEST_TOO_LARGE/);
    assert.equal(assetUrl("abc", "Image/a#b %25.txt"), "assets/abc/Image/a%23b%20%2525.txt");
    assert.equal(renderPlayer("<title>__DORA_TITLE__</title><i>__DORA_STORAGE_ID__</i>", { title: "<x>", storageId: "ohmygame-dora-abc" }), "<title>&lt;x&gt;</title><i>ohmygame-dora-abc</i>");
  });

  it("sizes the canvas in pixels before Dora reads it", async () => {
    const template = await readFile(new URL("../plugins/dora/templates/player.html", import.meta.url), "utf8");
    assert.match(template, /canvas\.style\.width/);
    assert.match(template, /addEventListener\("resize", fit, true\)/);
    assert.match(template, /object-fit:contain/);
    assert.doesNotMatch(template, /#canvas\{[^}]*height:100%/);
  });

  it("collects only Web files and keeps paths stable", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    await projectFixture(folder);
    const files = await collectProjectFiles(folder);
    assert.deepEqual(files.map((file: { path: string }) => file.path), ["Audio/vendor/keep.wav", "Image/测试 空格.png", "Script/util.lua", "assets/build/keep.png", "init.lua"]);
  });

  it("skips linked dependency folders in packing and the link preflight", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    await projectFixture(folder);
    const deps = path.join(root, "deps");
    await mkdir(deps);
    await writeFile(path.join(deps, "keep.js"), "x");
    await rm(path.join(folder, "node_modules"), { recursive: true, force: true });
    if (!(await trySymlink(deps, path.join(folder, "node_modules")))) return;
    await mkdir(path.join(folder, "pkg"));
    if (!(await trySymlink(deps, path.join(folder, "pkg", "node_modules")))) return;
    const files = await collectProjectFiles(folder);
    assert.ok(!files.some((file: { path: string }) => file.path.includes("node_modules")));
    await assertNoProjectLinks(folder);
  });

  it("refuses links behind names the packer skips", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    await projectFixture(folder);
    const deps = path.join(root, "deps");
    await mkdir(deps);
    if (!(await trySymlink(deps, path.join(folder, "build")))) return;
    await assert.rejects(assertNoProjectLinks(folder), /DORA_LINK_REFUSED/);
    await assert.rejects(assertNoLinks(folder, "build/evil.ts"), /DORA_LINK_REFUSED/);
  });

  it("refuses links inside dot and canvas folders the CLI still scans", async () => {
    const root = await temp();
    const deps = path.join(root, "deps");
    await mkdir(deps);
    for (const parent of [".config", "canvas"]) {
      const folder = path.join(root, parent.replace(".", "dot-"));
      await projectFixture(folder);
      await mkdir(path.join(folder, parent), { recursive: true });
      if (!(await trySymlink(deps, path.join(folder, parent, "link")))) return;
      await assert.rejects(assertNoProjectLinks(folder), /DORA_LINK_REFUSED/);
    }
  });

  it("enforces the file-count and project-size limits", async () => {
    const root = await temp();
    const source = await runtimeFixture(root);
    const many = path.join(root, "many");
    await mkdir(many);
    await writeFile(path.join(many, "init.lua"), "");
    for (let index = 0; index < 4096; index += 1) await writeFile(path.join(many, `${index}.bin`), "");
    await assert.rejects(packWeb({ folder: many, webPlayerDir: source }), /DORA_WEB_TOO_LARGE/);

    const large = path.join(root, "large");
    await mkdir(large);
    await writeFile(path.join(large, "init.lua"), "");
    await writeFile(path.join(large, "large.bin"), "");
    await truncate(path.join(large, "large.bin"), 64 * 1024 * 1024 + 1);
    await assert.rejects(packWeb({ folder: large, webPlayerDir: source }), /DORA_WEB_TOO_LARGE/);

    const total = path.join(root, "total");
    await mkdir(total);
    await writeFile(path.join(total, "init.lua"), "");
    for (let index = 0; index < 5; index += 1) {
      const file = path.join(total, `${index}.bin`);
      await writeFile(file, "");
      await truncate(file, 52 * 1024 * 1024);
    }
    await assert.rejects(packWeb({ folder: total, webPlayerDir: source }), /DORA_WEB_TOO_LARGE/);
  });

  it("preserves the old output before publishing and rejects bad manifest URLs", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    const source = await runtimeFixture(root);
    await projectFixture(folder);
    await packWeb({ folder, webPlayerDir: source });
    const web = path.join(folder, ".ohmygame", "build", "web");
    const before = await readFile(path.join(web, "dora-web-manifest.json"));
    await rm(path.join(folder, "init.lua"));
    await rm(path.join(folder, "init.ts"));
    await assert.rejects(packWeb({ folder, webPlayerDir: source }), /DORA_ENTRY_MISSING/);
    assert.deepEqual(await readFile(path.join(web, "dora-web-manifest.json")), before);

    const manifest = JSON.parse(before.toString("utf8"));
    const declared = JSON.parse(await readFile(path.join(web, "runtime.json"), "utf8"));
    const runtime = { runtime: { engineVersion: declared.engineVersion }, filtered: { files: declared.files } };
    const records = manifest.files.map((file: { path: string; size: number; sha256: string }) => ({ ...file }));
    let counter = 0;
    const rejects = async (mutate: (value: typeof manifest, stage: string) => Promise<void> | void) => {
      const stage = path.join(root, `bad-${counter++}`);
      await cp(web, stage, { recursive: true });
      const value = JSON.parse(await readFile(path.join(stage, "dora-web-manifest.json"), "utf8"));
      await mutate(value, stage);
      await writeFile(path.join(stage, "dora-web-manifest.json"), `${JSON.stringify(value, null, 2)}\n`);
      await assert.rejects(selfCheck({ stage, runtime, records, manifest: { value } }), /DORA_WEB_SELF_CHECK_FAILED/);
    };

    await selfCheck({ stage: web, runtime, records, manifest: { value: manifest } });
    await rejects((value, stage) => rm(path.join(stage, ...value.files[0].url.split("/").map((part: string) => decodeURIComponent(part)))));
    await rejects((value) => { value.files.find((file: { path: string }) => file.path === "init.lua").startup = false; });
    await rejects((value) => { value.files[0].url = `assets/${value.files[0].sha256}/..%2Fescape`; });
    await rejects((value) => { value.files[0].sha256 = "0".repeat(64); });
  });

  it("maps publish and stage-write failures to stable codes", async () => {
    const root = await temp();
    const source = await runtimeFixture(root);
    const targetParent = path.join(root, "not-a-folder");
    await writeFile(targetParent, "x");
    const stage = path.join(root, "stage");
    await mkdir(stage);
    await assert.rejects(publish(stage, path.join(targetParent, "web")), /DORA_WEB_PUBLISH_FAILED/);

    const broken = path.join(root, "broken");
    await mkdir(broken);
    await writeFile(path.join(broken, "init.lua"), "");
    await writeFile(path.join(broken, ".ohmygame"), "not a folder");
    await assert.rejects(packWeb({ folder: broken, webPlayerDir: source }), /DORA_WEB_WRITE_FAILED/);
  });

  it("publishes over the old Web build and removes its backup", async () => {
    const root = await temp();
    const target = path.join(root, "web");
    const stage = path.join(root, "stage");
    await mkdir(target);
    await mkdir(stage);
    await writeFile(path.join(target, "old.txt"), "old");
    await writeFile(path.join(stage, "new.txt"), "new");

    await publish(stage, target);

    assert.equal(await readFile(path.join(target, "new.txt"), "utf8"), "new");
    assert.equal(await stat(path.join(target, "old.txt")).then(() => true, () => false), false);
    assert.equal((await readdir(root)).includes("web.previous"), false);
  });

  it("serializes concurrent builds and leaves no stage behind", async () => {
    const root = await temp();
    const folder = path.join(root, "game");
    const source = await runtimeFixture(root);
    await projectFixture(folder);
    const [minimal, full] = await Promise.all([
      packWeb({ folder, webPlayerDir: source }),
      packWeb({ folder, webPlayerDir: source, configuration: { includeGodotRuntime: true } }),
    ]);
    assert.ok(minimal.bytes < full.bytes);
    const build = path.join(folder, ".ohmygame", "build");
    assert.ok(await stat(path.join(build, "web", "godot", "dora-godot.wasm")).then((value) => value.isFile()));
    assert.equal((await readdir(build)).some((name) => name.startsWith(".web-tmp-")), false);
  });
});

describe("Dora tools", () => {
  it("returns schema-valid outputs for status, build, ts install, log, docs, run, stop, and export", async () => {
    const root = await temp();
    const project = path.join(root, "game");
    await projectFixture(project);
    const fake = await fakeDora(root);
    await copyFile(process.execPath, fake.executable);
    await writeFile(path.join(project, "cli"), `
      const fs = require("node:fs");
      const path = require("node:path");
      const args = process.argv.slice(2);
      const record = path.join(process.cwd(), ".ohmygame", "cli-args.log");
      fs.mkdirSync(path.dirname(record), { recursive: true });
      fs.appendFileSync(record, JSON.stringify(args) + "\\n");
      if (args.includes("ts") && args.includes("install")) {
        fs.writeFileSync(path.join(process.cwd(), "tsconfig.json"), "{}");
        fs.mkdirSync(path.join(process.cwd(), "API"), { recursive: true });
        fs.writeFileSync(path.join(process.cwd(), "API", "Dora.d.ts"), "export {}");
        console.log("installed");
      } else if (args.includes("build")) {
        console.log("built");
      }
    `);
    const requests: string[] = [];
    const docBodies: Array<Record<string, unknown>> = [];
    let running: Record<string, unknown> = { running: false };
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const route = new URL(url).pathname;
      requests.push(route);
      const body = JSON.parse(String(init.body ?? "{}"));
      if (route === "/status") return new Response(JSON.stringify({ success: true, version: "1.10.2.12", running }));
      if (route === "/run") { running = { running: true, projectRoot: project, runId: 7, fileName: `${project}/init` }; return new Response(JSON.stringify({ success: true, target: "init.lua" })); }
      if (route === "/stop") { running = { running: false }; return new Response(JSON.stringify({ success: true })); }
      if (route === "/log") return new Response(JSON.stringify({ success: true, log: "[info] ready" }));
      if (route === "/doc/search") { docBodies.push(body); return new Response(JSON.stringify({ success: true, results: [{ file: "Node.md", line: 3, content: "Node" }] })); }
      if (route === "/doc/read") { docBodies.push(body); return new Response(JSON.stringify({ success: true, content: "Node API" })); }
      return new Response(JSON.stringify({ success: true, echo: body }));
    }) as typeof fetch;
    const progress: string[] = [];
    const { tools, commands, buildWeb, call } = activatePlugin(project, root, fake.executable, progress);
    const status = await tools.get("dora_status")!({}, call);
    valid("status-output", status);
    assert.equal((status as { webRuntime: { files: number } }).webRuntime.files, 6);
    const built = await tools.get("dora_build")!({ lang: "ts", file: "init.ts" }, call);
    valid("build-output", built);
    const ts = await tools.get("dora_ts_install")!({ force: true }, call);
    valid("ts-install-output", ts);
    assert.equal((ts as { installed: boolean }).installed, true);
    const skipped = await tools.get("dora_ts_install")!({}, call);
    valid("ts-install-output", skipped);
    assert.equal((skipped as { installed: boolean }).installed, false);
    const cliCalls = (await readFile(path.join(project, ".ohmygame", "cli-args.log"), "utf8")).trim().split(/\r?\n/).map((line) => JSON.parse(line) as string[]);
    const buildArgs = cliCalls.find((args) => args[0] === "build")!;
    assert.deepEqual(buildArgs.slice(0, 3), ["build", "-p", project]);
    assert.ok(buildArgs.includes("--lang") && buildArgs.includes("ts"));
    assert.equal(buildArgs[buildArgs.indexOf("-f") + 1], path.join(project, "init.ts"));
    assert.deepEqual(cliCalls.find((args) => args[0] === "ts"), ["ts", "install", "-p", project]);
    await assert.rejects(tools.get("dora_log")!({ count: 20 }, call), /DORA_LOG_REFUSED/);
    const docsInput = schema("docs-input");
    assert.equal(docsInput.oneOf, undefined);
    const docsProperties = docsInput.properties as Record<string, unknown>;
    assert.ok(docsProperties.pattern && docsProperties.file);
    const search = await tools.get("dora_docs")!({ pattern: "Node", source: "dora-api", lang: "lua" }, call);
    valid("docs-output", search);
    const read = await tools.get("dora_docs")!({ file: "Node.md", startLine: 1 }, call);
    valid("docs-output", read);
    await tools.get("dora_docs")!({ file: "@dora-doc\\dora-tutorial\\lua\\adapting-to-screen.md" }, call);
    assert.equal(docBodies.at(-1)?.file, "@dora-doc/dora-tutorial/lua/adapting-to-screen.md");
    await assert.rejects(tools.get("dora_docs")!({ pattern: "Node", file: "Node.md" }, call), /pass either pattern or file/i);
    await assert.rejects(tools.get("dora_docs")!({ pattern: "  " }, call), /non-empty string/);
    await assert.rejects(tools.get("dora_docs")!({ file: "../Node.md" }, call), /documentation path/);
    await assert.rejects(tools.get("dora_docs")!({ file: "C:\\Node.md" }, call), /documentation path/);
    await assert.rejects(tools.get("dora_docs")!({ file: "Node.md", endLine: 0 }, call), /endLine/);
    await assert.rejects(tools.get("dora_docs")!({ pattern: "Node", limit: 0 }, call), /limit/);
    const run = await tools.get("dora_run")!({}, call);
    valid("run-output", run);
    assert.equal((run as { runId: number }).runId, 7);
    const log = await tools.get("dora_log")!({ count: 20 }, call);
    valid("log-output", log);
    const stop = await tools.get("dora_stop")!({}, call);
    valid("stop-output", stop);
    assert.equal((stop as { stopped: boolean }).stopped, true);
    const stoppedAgain = await tools.get("dora_stop")!({}, call);
    assert.equal((stoppedAgain as { stopped: boolean }).stopped, false);
    assert.equal((stoppedAgain as { reason: string }).reason, "No running project.");
    await assert.rejects(tools.get("dora_log")!({ count: 0 }, call), /DORA_CLI_FAILED/);
    await assert.rejects(tools.get("dora_docs")!({}, call), /DORA_CLI_FAILED/);
    const exported = await tools.get("export_web")!({}, call);
    valid("export-output", exported);
    assert.ok((exported as { files: number }).files > 6);
    progress.length = 0;
    const preview = await buildWeb!({}, call);
    assert.deepEqual(preview, { folder: ".ohmygame/build/web", entry: "player.html" });
    assert.ok(progress.some((line) => line.includes("Published")));
    const settings = await commands.get("settingsStatus")!({ locale: "zh-CN" }, call);
    assert.ok((settings as { message: string }).message.length > 0);
    assert.ok((settings as { message: string }).message.length <= 500);
    assert.deepEqual((settings as { actions: string[] }).actions, []);
    assert.ok(requests.includes("/run"));
  });

  it("refuses another project's run and stop", async () => {
    const root = await temp();
    const project = path.join(root, "game");
    await mkdir(project);
    await writeFile(path.join(project, "init.lua"), "");
    const fake = await fakeDora(root);
    globalThis.fetch = (async (url: string) => {
      const route = new URL(url).pathname;
      if (route === "/status") return new Response(JSON.stringify({ version: "1.10.2.12", running: { running: true, projectRoot: path.join(root, "other"), runId: 1 } }));
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch;
    const { tools, call } = activatePlugin(project, root, fake.executable);
    const status = await tools.get("dora_status")!({}, call);
    valid("status-output", status);
    assert.equal((status as { service: { running: { projectRoot: string | null } } }).service.running.projectRoot, null);
    assert.ok((status as { problems: Array<{ code: string }> }).problems.some((item) => item.code === "DORA_OTHER_PROJECT_RUNNING"));
    await assert.rejects(tools.get("dora_run")!({}, call), /DORA_RUN_REFUSED/);
    await assert.rejects(tools.get("dora_log")!({ count: 20 }, call), /DORA_LOG_REFUSED/);
    const stop = await tools.get("dora_stop")!({}, call);
    valid("stop-output", stop);
    assert.equal((stop as { stopped: boolean }).stopped, false);
    assert.equal((stop as { code: string }).code, "DORA_STOP_REFUSED");
  });

  it("refuses a service whose version does not match the configured Dora", async () => {
    const root = await temp();
    const project = path.join(root, "game");
    await projectFixture(project);
    const fake = await fakeDora(root);
    globalThis.fetch = (async (url: string) => {
      const route = new URL(url).pathname;
      if (route === "/status") return new Response(JSON.stringify({ success: true, version: "9.9.9", running: { running: false } }));
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch;
    const { tools, call } = activatePlugin(project, root, fake.executable);
    await assert.rejects(tools.get("dora_build")!({ lang: "all" }, call), /DORA_SERVICE_UNTRUSTED/);
    await assert.rejects(tools.get("dora_run")!({}, call), /DORA_SERVICE_UNTRUSTED/);
  });

  it("keeps edge outputs schema-valid without a distribution or sources", async () => {
    const root = await temp();
    const project = path.join(root, "game");
    await projectFixture(project);
    const fake = await fakeDora(root);
    await rm(path.join(path.dirname(fake.executable), "DoraDistribution.json"));
    await copyFile(process.execPath, fake.executable);
    await writeFile(path.join(project, "cli"), 'console.error("No supported source files found"); process.exit(1);');
    globalThis.fetch = (async (url: string) => {
      const route = new URL(url).pathname;
      if (route === "/status") return new Response(JSON.stringify({ success: true, version: "1.10.2.12", running: { running: false } }));
      if (route === "/run") return new Response(JSON.stringify({ success: true }));
      if (route === "/log") return new Response(JSON.stringify({ success: true, log: "[info] start\\n[error] bad entry" }));
      return new Response(JSON.stringify({ success: true }));
    }) as typeof fetch;
    const { tools, call } = activatePlugin(project, root, fake.executable);

    const status = await tools.get("dora_status")!({}, call);
    valid("status-output", status);
    assert.equal((status as { version: string | null }).version, null);
    assert.ok((status as { problems: Array<{ code: string }> }).problems.some((item) => item.code === "DORA_VERSION_UNKNOWN"));

    const built = await tools.get("dora_build")!({ lang: "all" }, call);
    valid("build-output", built);
    assert.equal((built as { built: boolean }).built, false);
    assert.equal((built as { exitCode: number }).exitCode, 1);
    await assert.rejects(tools.get("dora_build")!({ lang: "yue" }, call), /DORA_BUILD_FAILED/);
    await assert.rejects(tools.get("dora_build")!({ file: "init.lua" }, call), /DORA_BUILD_FAILED/);

    const run = await tools.get("dora_run")!({}, call);
    valid("run-output", run);
    assert.deepEqual((run as { problems: unknown[] }).problems, []);
    assert.match((run as { detail: string }).detail, /accepted the run request/);
    assert.equal("runId" in (run as object), false);
  });
});

describe("Dora robustness regressions", () => {
  it("does not claim a nested project through fileName", () => {
    assert.equal(sameProject({ fileName: "C:/work/game/init" }, "C:\\work\\game"), true);
    assert.equal(sameProject({ fileName: "C:/work/game/b/init" }, "C:\\work\\game"), false);
  });

  it("keeps the service code out of problem messages", async () => {
    globalThis.fetch = (async () => { throw new Error("DORA_SERVICE_UNAVAILABLE: down"); }) as typeof fetch;
    const status = await readServiceStatus({ fresh: true }) as { ok: boolean; code: string; message: string };
    assert.equal(status.ok, false);
    assert.equal(status.code, "DORA_SERVICE_UNAVAILABLE");
    assert.equal(status.message, "down");
  });

  it("times out a response body that never finishes", async () => {
    globalThis.fetch = (async (_url: string, init: RequestInit) => ({
      status: 200,
      ok: true,
      headers: new Headers(),
      body: new ReadableStream({
        start(controller) {
          init.signal?.addEventListener("abort", () => controller.error(new Error("aborted")));
        },
      }),
    })) as unknown as typeof fetch;
    await assert.rejects(postJson("/status", {}, { timeoutMs: 100 }), /did not finish \/status/);
  });

  it("settles when a grandchild keeps the CLI pipes open", async () => {
    const root = await temp();
    const pidFile = path.join(root, "grandchild.pid");
    await writeFile(path.join(root, "cli"), `
const { spawn } = require("node:child_process");
const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" });
require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
process.exit(0);
`);
    const started = Date.now();
    const result = await runCli(process.execPath, ["log"], { cwd: root, timeoutMs: 10_000 });
    assert.equal(result.exitCode, 0);
    assert.ok(Date.now() - started < 4_000);
    const pid = Number(await readFile(pidFile, "utf8"));
    try { process.kill(pid); } catch {}
  });

  it("refuses names Windows cannot store and substitutes the player once", () => {
    for (const value of ["CON", "nul.txt", "a.", "a ", "a:b", "a?b"]) {
      assert.throws(() => safeRelativePath(value), /DORA_INVALID_PATH/);
    }
    assert.equal(
      renderPlayer("__DORA_TITLE__|__DORA_STORAGE_ID__", { title: "__DORA_STORAGE_ID__", storageId: "ohmygame-dora-abc" }),
      "__DORA_STORAGE_ID__|ohmygame-dora-abc",
    );
  });

  it("serializes concurrent cache creation and leaves no lock", async () => {
    const root = await temp();
    const source = await runtimeFixture(root);
    const cache = path.join(root, "data");
    const results = await Promise.all(Array.from({ length: 6 }, () => materializeRuntime({ sourceDir: source, cacheDir: cache })));
    const folder = results[0].dir;
    assert.ok(results.every((result: { dir: string }) => result.dir === folder));
    assert.ok((await stat(path.join(folder, "runtime.json"))).isFile());
    assert.equal((await readdir(path.join(cache, "runtime"))).includes(".runtime-lock"), false);
  });
});
