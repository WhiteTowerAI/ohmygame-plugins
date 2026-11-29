// The Dora plugin's native entry. It registers the Dora project type, the
// tools that use the person's already-open Dora, and the two explicit
// native-engine commands. Builds are pure file work plus Dora's CLI.

import { readdir, lstat, stat } from "node:fs/promises";
import path from "node:path";
import {
  DORA_URL,
  clearServiceCache,
  coded,
  errorLines,
  findDora,
  postJson,
  readServiceStatus,
  runCli,
  sameProject,
  serviceVersionDiffers,
  tail,
  tailBytes,
  posixPath,
} from "./dora.mjs";
import { inspectRuntime } from "./runtime.mjs";
import { WEB_BUILD_FOLDER, WEB_ENTRY, assertNoLinks, assertNoProjectLinks, exportStats, packWeb, safeRelativePath } from "./pack.mjs";

const LOG_TAIL_BYTES = 200 * 1024;

function messageOf(cause) {
  return cause instanceof Error ? cause.message : String(cause);
}

function codeOf(cause) {
  const message = messageOf(cause);
  const match = /^(DORA_[A-Z_]+):/.exec(message);
  return match ? match[1] : undefined;
}

function problem(code, message) {
  return { code, message };
}

async function listFiles(directory, prefix = "") {
  const result = [];
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await listFiles(absolute, relative)));
    else if (entry.isFile()) result.push({ path: relative, absolute });
  }
  return result;
}

async function apiStats(folder) {
  const files = (await listFiles(path.join(folder, "API"))).filter((file) => file.path.endsWith(".d.ts"));
  let bytes = 0;
  for (const file of files) bytes += (await stat(file.absolute)).size;
  return { files: files.length, bytes };
}

function runningSummary(running, folder) {
  if (!running || typeof running !== "object") return null;
  const mine = sameProject(running, folder);
  return {
    running: running.running === true,
    entryName: mine && typeof running.entryName === "string" ? running.entryName : null,
    fileName: mine && typeof running.fileName === "string" ? running.fileName : null,
    projectRoot: mine && typeof running.projectRoot === "string" ? running.projectRoot : null,
    runId: mine && Number.isInteger(running.runId) ? running.runId : null,
  };
}

async function exists(file) {
  try {
    await lstat(file);
    return true;
  } catch {
    return false;
  }
}

async function webPlayerOf(executable) {
  const root = path.dirname(executable);
  const candidates = path.basename(root) === "MacOS"
    ? [path.join(root, "..", "Resources", "www", "web-player"), path.join(root, "www", "web-player")]
    : [path.join(root, "www", "web-player")];
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate.replaceAll("\\", "/");
  }
  return candidates[0].replaceAll("\\", "/");
}

async function runtimeInfo(found, configuration) {
  const sourceDir = found ? await webPlayerOf(found.executable) : undefined;
  if (!sourceDir) return { sourceDir, info: null, problem: found ? problem("DORA_WEB_RUNTIME_MISSING", "Dora's Web runtime was not found.") : null };
  try {
    const info = await inspectRuntime({ sourceDir, includeGodot: configuration?.includeGodotRuntime === true });
    return { sourceDir, info, problem: null };
  } catch (cause) {
    return { sourceDir, info: null, problem: problem(codeOf(cause) ?? "DORA_WEB_RUNTIME_MISSING", messageOf(cause).replace(/^DORA_[A-Z_]+:\s*/, "")) };
  }
}

export function activate(context) {
  const folder = context.project?.folder;
  const dataFolder = context.dataFolder;
  const disposer = new AbortController();
  context.onDispose?.(() => {
    disposer.abort();
    clearServiceCache();
  });

  const needFolder = () => {
    if (!folder) throw new Error("The Dora plugin works in a project");
    return folder;
  };

  const signalFor = (call) => {
    if (!call?.signal) return disposer.signal;
    try {
      return AbortSignal.any([call.signal, disposer.signal]);
    } catch {
      return call.signal;
    }
  };

  const configurationFor = (call) => call?.configuration ?? {};

  const locate = async (call) => {
    const setting = configurationFor(call).doraPath;
    const found = await findDora(setting);
    if (!found) throw coded("DORA_NOT_FOUND", "Dora SSR was not found. Install Dora 1.10.2 or later, or set its executable in the Dora plugin's settings.");
    return found;
  };

  const service = (call, options = {}) => readServiceStatus({ ...options, signal: signalFor(call) });

  const assertServiceIdentity = (found, status) => {
    if (found.version && status?.version && serviceVersionDiffers(found.version, status.version)) {
      throw coded("DORA_SERVICE_UNTRUSTED", `The service at ${DORA_URL} reports ${status.version}, but ${found.executable} is ${found.version}. Another Dora or program may own port 8866; refusing to use it.`);
    }
  };

  // The preview's automatic builds and the agent's export share one folder, so
  // they take turns instead of writing the same stage at once.
  let building = Promise.resolve();
  const exclusive = (fn) => {
    const turn = building.catch(() => {}).then(fn);
    building = turn;
    return turn;
  };

  const build = async (call) => {
    const project = needFolder();
    const found = await locate(call);
    const runtime = await runtimeInfo(found, configurationFor(call));
    if (!runtime.info) throw coded(runtime.problem?.code ?? "DORA_WEB_RUNTIME_MISSING", runtime.problem?.message ?? "Dora's Web runtime is missing.");
    return packWeb({
      folder: project,
      webPlayerDir: runtime.sourceDir,
      configuration: configurationFor(call),
      dataFolder,
      progress: call?.progress,
      signal: signalFor(call),
    });
  };

  context.registerProjectType("dora-game", {
    buildWeb: async (_input, call) => {
      await exclusive(() => build(call));
      return { folder: WEB_BUILD_FOLDER, entry: WEB_ENTRY };
    },
  });

  context.registerTool("dora_status", async (_input, call) => {
    const current = await service(call);
    let found;
    try {
      found = await locate(call);
    } catch {
      found = null;
    }
    const runtime = await runtimeInfo(found, configurationFor(call));
    const problems = [];
    if (!found) problems.push(problem("DORA_NOT_FOUND", "Dora SSR was not found. Install Dora 1.10.2 or later, or set its executable in the Dora plugin's settings."));
    else for (const item of found.problems ?? []) problems.push(item);
    if (runtime.problem) problems.push(runtime.problem);
    if (!current.ok) problems.push(problem(current.code ?? "DORA_SERVICE_UNAVAILABLE", current.message ?? "Dora's local service did not answer."));
    const serviceStatus = current.ok ? current.status : null;
    if (serviceStatus && found && serviceVersionDiffers(found.version, serviceStatus.version)) {
      problems.push(problem("DORA_SERVICE_VERSION_DIFFERS", `The service at ${DORA_URL} reports ${serviceStatus.version}, but ${found.executable} is ${found.version}. Another Dora or program may own port 8866; doraPath does not change the HTTP target.`));
    }
    if (found?.backend === "d3d12" && !current.ok) {
      problems.push(problem("DORA_NATIVE_CRASH_HINT", "This is Dora's D3D12 build and its service is unavailable. Some integrated GPUs crash it at startup (0xC0000005); install the official windows-x64-opengl package and set doraPath to it."));
    }
    const foreignRunning = Boolean(folder && serviceStatus?.running?.running && !sameProject(serviceStatus.running, folder));
    if (foreignRunning) problems.push(problem("DORA_OTHER_PROJECT_RUNNING", "Another project is running in Dora. Stop it before running this project or reading its log."));
    const running = runningSummary(serviceStatus?.running, folder);
    return {
      ok: Boolean(found && runtime.info),
      executable: found?.executable ?? null,
      version: found?.version ?? null,
      backend: found?.backend ?? null,
      webRuntime: runtime.info ? { engineVersion: runtime.info.engineVersion, files: runtime.info.files, bytes: runtime.info.bytes, godotIncluded: runtime.info.godotIncluded } : null,
      service: {
        reachable: current.ok,
        url: DORA_URL,
        version: serviceStatus?.version ?? null,
        running,
      },
      problems,
    };
  });

  context.registerTool("dora_build", async (input, call) => {
    const project = needFolder();
    await assertNoProjectLinks(project);
    const found = await locate(call);
    const current = await service(call, { fresh: true });
    if (!current.ok) throw coded(current.code ?? "DORA_SERVICE_UNAVAILABLE", current.message ?? "Dora's local service did not answer.");
    assertServiceIdentity(found, current.status);
    const args = ["build", "-p", project];
    if (input?.lang) args.push("--lang", input.lang);
    if (input?.file) {
      const relative = input.file.replaceAll("\\", "/");
      safeRelativePath(relative);
      await assertNoLinks(project, relative);
      args.push("-f", path.join(project, ...relative.split("/")));
    }
    let result;
    try {
      result = await exclusive(() => runCli(found.executable, args, { cwd: project, timeoutMs: 600_000, signal: signalFor(call), onOutput: call?.progress }));
    } catch (cause) {
      if (codeOf(cause) === "DORA_CLI_TIMEOUT") throw cause;
      if (messageOf(cause) === "Stopped") throw cause;
      if (/Request failed|connection closed|ECONNREFUSED/i.test(messageOf(cause))) throw coded("DORA_SERVICE_UNAVAILABLE", "Dora's local service is needed for this build. Open Dora, then try again.");
      throw coded(codeOf(cause) ?? "DORA_BUILD_FAILED", messageOf(cause).replace(/^DORA_[A-Z_]+:\s*/, ""));
    }
    if (result.exitCode === 0) {
      return { ok: true, built: true, exitCode: 0, output: result.output, errors: [] };
    }
    if (!input?.file && (!input?.lang || input.lang === "all") && /No supported source files found/i.test(result.output)) {
      return {
        ok: true,
        built: false,
        exitCode: result.exitCode,
        output: result.output,
        errors: result.errors,
        message: "Nothing to compile; Dora runs init.lua directly.",
      };
    }
    const detail = [result.errors.join("\n"), tail(result.output, 2_000)].filter(Boolean).join("\n");
    if (/Request failed|connection closed|ECONNREFUSED/i.test(result.output)) {
      throw coded("DORA_SERVICE_UNAVAILABLE", `Dora's local service is needed for this build. Open Dora, then try again.\n${tail(detail, 2_000)}`);
    }
    throw coded("DORA_BUILD_FAILED", `Dora's build failed (exit ${result.exitCode}). Fix the reported errors and build again. Run dora_ts_install first for a new TypeScript project.\n${tail(detail, 2_000)}`);
  });

  context.registerTool("dora_ts_install", async (input, call) => {
    const project = needFolder();
    await assertNoProjectLinks(project);
    const tsconfig = path.join(project, "tsconfig.json");
    const api = path.join(project, "API");
    const hasTsconfig = await lstat(tsconfig).then((value) => value.isFile()).catch(() => false);
    const hasApi = await lstat(api).then((value) => value.isDirectory()).catch(() => false);
    if (hasTsconfig && hasApi && input?.force !== true) {
      const stats = await apiStats(project);
      return { ok: true, installed: false, tsconfig, apiFiles: stats.files, bytes: stats.bytes, output: "", errors: [], reason: "Already installed" };
    }
    const current = await service(call);
    if (!current.ok) throw coded(current.code ?? "DORA_SERVICE_UNAVAILABLE", current.message ?? "Dora's local service is needed to install TypeScript types.");
    const found = await locate(call);
    assertServiceIdentity(found, current.status);
    const result = await exclusive(() => runCli(found.executable, ["ts", "install", "-p", project], { cwd: project, timeoutMs: 300_000, signal: signalFor(call), onOutput: call?.progress })).catch((cause) => {
      if (messageOf(cause) === "Stopped") throw cause;
      throw coded(codeOf(cause) ?? "DORA_TS_INSTALL_FAILED", messageOf(cause).replace(/^DORA_[A-Z_]+:\s*/, ""));
    });
    if (result.exitCode !== 0) {
      throw coded("DORA_TS_INSTALL_FAILED", `Dora's TypeScript install failed (exit ${result.exitCode}). Open Dora, then try again; force:true rewrites tsconfig.json.\n${tail(result.errors.join("\n") || result.output, 2_000)}`);
    }
    const stats = await apiStats(project);
    return { ok: true, installed: true, tsconfig, apiFiles: stats.files, bytes: stats.bytes, output: result.output, errors: result.errors };
  });

  context.registerTool("dora_log", async (input, call) => {
    const project = needFolder();
    const count = Number.isInteger(input?.count) ? input.count : 200;
    if (count < 1 || count > 500) throw coded("DORA_CLI_FAILED", "count must be between 1 and 500.");
    const current = await service(call, { fresh: true });
    if (!current.ok) throw coded(current.code ?? "DORA_SERVICE_UNAVAILABLE", current.message ?? "Dora's local service did not answer.");
    const running = current.status?.running;
    if (!running?.running || !sameProject(running, project)) {
      throw coded("DORA_LOG_REFUSED", "Dora's log is engine-wide and is only returned while this project's game is running. Start it with dora_run first.");
    }
    const response = await postJson("/log", { count }, { timeoutMs: 10_000, signal: signalFor(call) });
    if (response?.success !== true) throw coded("DORA_CLI_FAILED", `Dora could not read its log: ${response?.message ?? "unknown error"}`);
    return { ok: true, log: tailBytes(String(response.log ?? ""), LOG_TAIL_BYTES) };
  });

  context.registerTool("dora_docs", async (input, call) => {
    const docLanguage = input?.docLanguage ?? "en";
    if (input?.search) {
      if (!input.search.pattern) throw coded("DORA_CLI_FAILED", "search.pattern is required.");
      const body = {
        docLanguage,
        docType: input.search.source ?? "dora-api",
        programmingLanguage: input.search.lang ?? "ts",
        pattern: input.search.pattern,
        ...(input.search.limit ? { limit: input.search.limit } : {}),
      };
      const response = await postJson("/doc/search", body, { timeoutMs: 60_000, signal: signalFor(call) });
      if (response?.success !== true) throw coded("DORA_CLI_FAILED", `Dora's documentation search failed: ${response?.message ?? "unknown error"}`);
      const raw = Array.isArray(response.results) ? response.results : Array.isArray(response.matches) ? response.matches : [];
      const results = raw.slice(0, 50).map((item) => ({
        file: String(item.file ?? item.path ?? "unknown"),
        ...(Number.isInteger(item.line) ? { line: item.line } : {}),
        ...(typeof item.content === "string" ? { content: tail(item.content, 20_000) } : {}),
      }));
      return { ok: true, results, truncated: response.truncated === true || raw.length > results.length };
    }
    if (input?.read) {
      if (!input.read.file) throw coded("DORA_CLI_FAILED", "read.file is required.");
      const body = {
        docLanguage,
        file: input.read.file,
        ...(input.read.startLine ? { startLine: input.read.startLine } : {}),
        ...(input.read.endLine ? { endLine: input.read.endLine } : {}),
      };
      const response = await postJson("/doc/read", body, { timeoutMs: 60_000, signal: signalFor(call) });
      if (response?.success !== true) throw coded("DORA_CLI_FAILED", `Dora's documentation read failed: ${response?.message ?? "unknown error"}`);
      const text = String(response.content ?? response.text ?? "");
      return { ok: true, text: tail(text, 200_000), truncated: response.truncated === true || text.length > 200_000 };
    }
    throw coded("DORA_CLI_FAILED", "Pass either search or read.");
  });

  context.registerTool("dora_run", async (_input, call) => {
    const project = needFolder();
    const before = await service(call, { fresh: true });
    if (!before.ok) throw coded(before.code ?? "DORA_SERVICE_UNAVAILABLE", before.message ?? "Dora's local service did not answer.");
    if (before.status?.running?.running && !sameProject(before.status.running, project)) {
      throw coded("DORA_RUN_REFUSED", "Another project is running in Dora; stop it there first. This plugin will not replace another project's game.");
    }
    const found = await locate(call);
    assertServiceIdentity(found, before.status);
    const result = await postJson("/run", {
      file: `${posixPath(project)}/__dora_project_root_search__.lua`,
      asProj: true,
      projectRoot: posixPath(project),
    }, { timeoutMs: 30_000, signal: signalFor(call) });
    if (result?.success !== true) throw coded("DORA_RUN_FAILED", `Dora refused the run request: ${result?.message ?? result?.err ?? "unknown error"}`);
    let runId;
    let owned = false;
    try {
      const after = await service(call, { fresh: true });
      if (after.ok && sameProject(after.status?.running, project)) {
        owned = true;
        if (Number.isInteger(after.status.running.runId)) runId = after.status.running.runId;
      }
    } catch {
      // The request was accepted; the next status is diagnostics only.
    }
    let detail = "Dora accepted the run request; read dora_log for load errors.";
    if (owned) {
      try {
        const log = await postJson("/log", { count: 20 }, { timeoutMs: 10_000, signal: signalFor(call) });
        if (errorLines(String(log?.log ?? "")).length) detail += " The log contains an error; read dora_log.";
      } catch {
        // A missing log does not change whether Dora accepted the run.
      }
    }
    return {
      ok: true,
      running: true,
      projectRoot: project,
      ...(runId !== undefined ? { runId } : {}),
      problems: [],
      detail,
    };
  });

  const stopNow = async (call) => {
    const project = needFolder();
    const current = await service(call, { fresh: true });
    if (!current.ok) throw coded(current.code ?? "DORA_SERVICE_UNAVAILABLE", current.message ?? "Dora's local service did not answer.");
    const running = current.status?.running;
    if (!running?.running) return { ok: true, stopped: false, reason: "No running project." };
    if (!sameProject(running, project)) return { ok: true, stopped: false, code: "DORA_STOP_REFUSED", reason: "Another project's game is running" };
    const result = await postJson("/stop", {}, { timeoutMs: 15_000, signal: signalFor(call) });
    if (result?.success !== true) throw coded("DORA_CLI_FAILED", `Dora could not stop the game: ${result?.message ?? "unknown error"}`);
    return { ok: true, stopped: true };
  };

  context.registerTool("dora_stop", (_input, call) => stopNow(call));
  context.registerCommand("stopInDora", (_input, call) => stopNow(call));

  context.registerTool("export_web", async (_input, call) => {
    const result = await exclusive(() => build(call));
    return { ok: true, folder: result.folder, entry: result.entry, files: result.files, bytes: result.bytes, engineVersion: result.engineVersion };
  });

  context.registerCommand("settingsStatus", async (input, call) => {
    const zh = String(input?.locale ?? "").toLowerCase().startsWith("zh");
    const current = await service(call);
    let found;
    try {
      found = await locate(call);
    } catch {
      found = null;
    }
    if (!found) {
      return {
        message: tail(zh ? "未找到 Dora SSR。请安装 Dora 1.10.2 或更高版本，或在设置中指定可执行文件。" : "Dora SSR was not found. Install Dora 1.10.2 or later, or set its executable here.", 500),
        detail: zh ? "留空时会依次查找 DORA_PATH、PATH 和常见安装目录。" : "Empty looks in DORA_PATH, PATH and the usual install folders.",
        actions: [],
      };
    }
    const runtime = await runtimeInfo(found, configurationFor(call));
    const message = `Dora ${found.version ?? "?"} (${found.backend ?? "?"}) - ${found.executable}`;
    if (!runtime.info) {
      return {
        message: tail(message, 500),
        detail: zh ? "缺少 www/web-player；请使用 1.10.2 或更高版本的官方发行版。" : "Missing www/web-player; use an official Dora 1.10.2 or later package.",
        actions: [],
      };
    }
    const runtimeLine = `Web runtime ${runtime.info.engineVersion} - ${runtime.info.files} files (Godot runtime ${runtime.info.godotIncluded ? "on" : "off"})`;
    const running = current.status?.running;
    const serviceLine = current.ok
      ? running?.running
        ? `Dora is reachable at ${DORA_URL}; running ${running.projectRoot ?? running.fileName ?? "another project"}.`
        : `Dora is reachable at ${DORA_URL}; no game is running.`
      : zh ? "原生功能需要先打开 Dora；D3D12 版在部分核显上可能崩溃，可改用官方 -opengl 发行版。" : "Native features need Dora open; the D3D12 build may crash on some integrated GPUs, so the official -opengl package is the fallback.";
    const detail = `${runtimeLine}\n${serviceLine}`;
    return { message: tail(message, 500), detail: tail(detail, 2_000), actions: [] };
  });
}
