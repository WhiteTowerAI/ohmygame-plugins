// Finds the Dora SSR installation and talks to the Dora the person already
// opened. Nothing here starts or owns the engine: the local service is on a
// fixed loopback port, and every request carries the header Dora requires.

import { spawn } from "node:child_process";
import { readFile, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const DORA_PORT = 8866;
export const DORA_URL = `http://127.0.0.1:${DORA_PORT}`;
const OUTPUT_MAX_CHARS = 40_000;
export const MAX_RESPONSE_BYTES = 1024 * 1024;
const STATUS_CACHE_MS = 2_000;

/** An error whose stable code the tools and documentation agree on. */
export function coded(code, message) {
  return Object.assign(new Error(`${code}: ${message}`), { code });
}

/** The stable DORA_* code on an error, from `.code` or its `CODE: message`. */
export function errorCode(cause) {
  if (typeof cause?.code === "string" && /^DORA_[A-Z_]+$/.test(cause.code)) return cause.code;
  const match = cause instanceof Error ? /^(DORA_[A-Z_]+):/.exec(cause.message) : null;
  return match ? match[1] : undefined;
}

/** The message without the `DORA_*: ` prefix callers add when they throw. */
export function errorMessage(cause) {
  return (cause instanceof Error ? cause.message : String(cause)).replace(/^DORA_[A-Z_]+:\s*/, "");
}

function variable(env, name) {
  const key = Object.keys(env).find((candidate) => candidate.toUpperCase() === name);
  return key ? env[key] : undefined;
}

/** The platform's Dora file names. */
function executableNames(platform) {
  return platform === "win32" ? ["Dora.exe", "dora.exe"] : ["Dora", "dora"];
}

/** Executable candidates inside an install directory (or a macOS .app bundle). */
function executableCandidates(folder, platform) {
  const candidates = platform === "darwin"
    ? [path.join(folder, "Dora.app", "Contents", "MacOS", "Dora"), path.join(folder, "Contents", "MacOS", "Dora")]
    : executableNames(platform).map((name) => path.join(folder, name));
  return candidates;
}

function configuredCandidates(setting, platform) {
  if (typeof setting !== "string" || !setting.trim()) return undefined;
  const value = setting.trim().replace(/^"|"$/g, "");
  const candidates = platform === "darwin" && value.toLowerCase().endsWith(".app")
    ? [path.join(value, "Contents", "MacOS", "Dora")]
    : [value, ...executableCandidates(value, platform)];
  return [...new Set(candidates)];
}

/** Folders Dora's official packages use when no setting points at it. */
function usualFolders(env, home, platform) {
  if (platform === "darwin") {
    return [path.join(home, "Applications"), "/Applications"];
  }
  if (platform !== "win32") return [];
  const local = variable(env, "LOCALAPPDATA");
  const programs = variable(env, "PROGRAMFILES");
  const programsX86 = variable(env, "PROGRAMFILES(X86)");
  return [
    ...(local ? [path.join(local, "Programs", "Dora"), path.join(local, "Programs", "Dora SSR")] : []),
    ...(programs ? [path.join(programs, "Dora"), path.join(programs, "Dora SSR")] : []),
    ...(programsX86 ? [path.join(programsX86, "Dora")] : []),
  ];
}

function candidates(setting, { platform, env, home }) {
  const configured = configuredCandidates(setting, platform);
  const doraPath = variable(env, "DORA_PATH");
  // A configured path (including DORA_PATH) is authoritative. Falling through
  // to another installed copy would hide a typo in the setting.
  if (configured) return configured;
  if (typeof doraPath === "string" && doraPath.trim()) return configuredCandidates(doraPath, platform);

  const found = [];
  const folders = [
    ...(variable(env, "PATH") ?? "").split(path.delimiter).filter(Boolean),
    ...usualFolders(env, home, platform),
  ];
  for (const folder of folders) {
    found.push(...executableCandidates(folder, platform));
  }
  return found;
}

/** Reads the version and backend from DoraDistribution.json; absence is not fatal. */
export async function readDistribution(executable) {
  const missing = { version: null, backend: null, architecture: null, problem: "DORA_VERSION_UNKNOWN" };
  if (typeof executable !== "string" || !executable) return missing;
  const folders = [path.dirname(executable)];
  if (executable.endsWith(`Contents${path.sep}MacOS${path.sep}Dora`)) {
    folders.push(path.join(path.dirname(path.dirname(path.dirname(executable))), "Contents", "Resources"));
  }
  for (const folder of folders) {
    try {
      const value = JSON.parse(await readFile(path.join(folder, "DoraDistribution.json"), "utf8"));
      return {
        version: typeof value.version === "string" ? value.version : null,
        backend: typeof value.backend === "string" ? value.backend : null,
        architecture: typeof value.architecture === "string" ? value.architecture : null,
      };
    } catch {
      // Try the next folder.
    }
  }
  return missing;
}

/**
 * The first Dora that exists, from the setting, then DORA_PATH, PATH and the
 * usual install folders. `options` replaces the platform, environment and home
 * so tests need no installation. Never trust `/status.assetPath`: any local
 * process can answer on the loopback port.
 */
export async function findDora(setting, options = {}) {
  const resolved = {
    platform: options.platform ?? process.platform,
    env: options.env ?? process.env,
    home: options.home ?? os.homedir(),
  };
  for (const candidate of candidates(setting, resolved)) {
    if (typeof candidate !== "string" || !candidate) continue;
    let executable;
    try {
      if (!(await stat(candidate)).isFile()) continue;
      executable = await realpath(candidate).catch(() => candidate);
    } catch {
      continue;
    }
    const distribution = await readDistribution(executable);
    return {
      executable,
      version: distribution.version,
      backend: distribution.backend,
      architecture: distribution.architecture,
      problems: distribution.problem ? [{ code: distribution.problem, message: "DoraDistribution.json is missing or unreadable; use an official Dora package to show its version and backend." }] : [],
    };
  }
  return null;
}

export function normalizeProjectPath(folder, platform = process.platform) {
  if (typeof folder !== "string" || !folder) return "";
  const api = platform === "win32" ? path.win32 : path.posix;
  let value = folder;
  if (platform === "win32") {
    if (/^\\\\\?\\UNC\\/i.test(value)) value = `\\\\${value.slice(8)}`;
    else if (/^\\\\\?\\/i.test(value)) value = value.slice(4);
    value = api.resolve(value).replaceAll("\\", "/").toLowerCase();
  } else {
    value = api.resolve(value);
  }
  if (value.length > 1 && value.endsWith("/")) value = value.slice(0, -1);
  return value;
}

/** Whether `/status.running` is this project. Never stats `fileName`. */
export function sameProject(running, folder, platform = process.platform) {
  if (!running || typeof folder !== "string" || !folder) return false;
  const project = normalizeProjectPath(folder, platform);
  if (typeof running.projectRoot === "string" && running.projectRoot) {
    return normalizeProjectPath(running.projectRoot, platform) === project;
  }
  if (typeof running.fileName === "string" && running.fileName) {
    const entry = platform === "win32" ? running.fileName.replaceAll("\\", "/").toLowerCase() : running.fileName;
    // Only this project's own entry. A prefix test would claim a nested
    // project (C:/work/game/b) as its parent (C:/work/game).
    return entry === `${project}/init`;
  }
  return false;
}

let statusCache;

/** Clears the short-lived status cache; used when the host disposes the plugin. */
export function clearServiceCache() {
  statusCache = undefined;
}

/**
 * POSTs JSON to Dora's local service. The `Sec-Fetch-Site` header is not
 * optional: Dora answers 401 without it.
 */
export async function postJson(route, body, { timeoutMs = 5_000, fetchImpl = fetch, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const stop = () => controller.abort();
  signal?.addEventListener("abort", stop, { once: true });
  const unavailable = (cause) => {
    const code = errorCode(cause);
    if (code) return coded(code, errorMessage(cause));
    return coded(
      "DORA_SERVICE_UNAVAILABLE",
      `Dora's local service at ${DORA_URL} did not answer. Open Dora, then try again. (${cause instanceof Error ? cause.message : String(cause)})`,
    );
  };
  try {
    let response;
    try {
      response = await fetchImpl(`${DORA_URL}${route}`, {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify(body ?? {}),
        redirect: "error",
        signal: controller.signal,
      });
    } catch (cause) {
      if (signal?.aborted) throw new Error("Stopped");
      throw unavailable(cause);
    }
    if (response.status === 401) {
      throw coded("DORA_SERVICE_UNAUTHORIZED", "Internal: the Dora service rejected the request (401). Please report this.");
    }
    // The timeout must cover the body too: a listener can send headers and stall.
    let text;
    try {
      const declared = Number(response.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
        throw coded("DORA_RESPONSE_TOO_LARGE", `Dora's local service returned more than ${MAX_RESPONSE_BYTES} bytes for ${route}.`);
      }
      text = await readBounded(response);
    } catch (cause) {
      if (signal?.aborted) throw new Error("Stopped");
      if (controller.signal.aborted) throw coded("DORA_SERVICE_UNAVAILABLE", `Dora's local service at ${DORA_URL} did not finish ${route} within ${timeoutMs} ms. Open Dora, then try again.`);
      throw unavailable(cause);
    }
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      throw coded("DORA_PORT_IN_USE", `Something other than Dora answered ${DORA_URL}${route}. Close the program using port ${DORA_PORT}, or run netstat -ano | findstr :${DORA_PORT}.`);
    }
    if (!response.ok) {
      throw coded("DORA_SERVICE_UNAVAILABLE", `Dora's local service answered ${response.status}: ${String(value?.message ?? value?.error ?? text).slice(0, 500)}`);
    }
    return value;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

async function readBounded(response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {});
        throw coded("DORA_RESPONSE_TOO_LARGE", `Dora's local service returned more than ${MAX_RESPONSE_BYTES} bytes.`);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Reads `/status`, caching a good answer for two seconds. Service failures
 * are returned as `{ok:false, code, message}` so read-only tools do not throw.
 */
export async function readServiceStatus({ fresh = false, fetchImpl = fetch, signal } = {}) {
  if (!fresh && statusCache && Date.now() - statusCache.at < STATUS_CACHE_MS) return statusCache.value;
  let value;
  try {
    const status = await postJson("/status", {}, { fetchImpl, timeoutMs: 1_500, signal });
    value = { ok: true, status };
    if (!fresh) statusCache = { at: Date.now(), value };
  } catch (cause) {
    value = { ok: false, code: errorCode(cause) ?? "DORA_SERVICE_UNAVAILABLE", message: errorMessage(cause) };
  }
  return value;
}

/** `/status.version` is four parts (`1.10.2.12`); Distribution is three. */
export function serviceVersionDiffers(distributionVersion, serviceVersion) {
  if (!distributionVersion || !serviceVersion) return false;
  return serviceVersion !== distributionVersion && !serviceVersion.startsWith(`${distributionVersion}.`);
}

function outputLines(output) {
  return output.split(/\r?\n/).filter((line) => line.trim());
}

/** Error-ish lines from Dora or its TypeScript compiler, newest kept last. */
export function errorLines(output) {
  return outputLines(output)
    .filter((line) => /(?:^|\s)\[error\]|\berror\b|TS\d{4}|Stack Traceback|Request failed|failed:/i.test(line))
    .slice(0, 50)
    .map((line) => line.trim());
}

/**
 * Runs Dora's CLI and waits for the real exit event. Dora.exe is a GUI
 * subsystem program on Windows, so a shell returns before it finishes.
 */
export async function runCli(executable, args, { cwd, timeoutMs = 120_000, signal, onOutput } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Stopped"));
      return;
    }
    let child;
    try {
      child = spawn(executable, ["cli", ...args], { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (cause) {
      reject(coded("DORA_NOT_FOUND", `Could not start ${executable}: ${cause instanceof Error ? cause.message : String(cause)}`));
      return;
    }
    let output = "";
    let timedOut = false;
    const append = (chunk) => {
      const text = chunk.toString("utf8");
      output = (output + text).slice(-OUTPUT_MAX_CHARS);
      const line = text.trim().split(/\r?\n/).pop();
      if (line) onOutput?.(line);
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    let exited = false;
    let closed = false;
    let exitCode;
    let settled = false;
    let drainTimer;
    const finish = (force = false) => {
      if (settled || !exited || (!closed && !force)) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(drainTimer);
      signal?.removeEventListener("abort", stop);
      if (signal?.aborted) {
        reject(new Error("Stopped"));
        return;
      }
      if (timedOut) {
        reject(coded("DORA_CLI_TIMEOUT", `Dora's CLI did not finish within ${Math.round(timeoutMs / 1000)} seconds.`));
        return;
      }
      resolve({ exitCode, output, errors: errorLines(output) });
    };
    const stop = () => {
      if (child.exitCode === null) child.kill();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, timeoutMs);
    signal?.addEventListener("abort", stop, { once: true });
    child.once("error", (cause) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      reject(coded("DORA_NOT_FOUND", `Could not start ${executable}: ${cause.message}`));
    });
    // Dora.exe is a Windows GUI-subsystem program. Wait for its real exit code,
    // then let stdout/stderr drain until close before returning the output.
    child.once("exit", (code) => {
      exited = true;
      exitCode = code;
      // A grandchild can inherit the pipes and keep a normal close from
      // arriving. A short drain keeps the output, then settles anyway.
      if (!timedOut && !signal?.aborted) {
        drainTimer = setTimeout(() => {
          closed = true;
          finish();
        }, 1_000);
        drainTimer.unref?.();
      }
      finish(timedOut || signal?.aborted);
    });
    child.once("close", (code) => {
      closed = true;
      if (exitCode === undefined) exitCode = code;
      finish();
    });
  });
}

export function tail(text, limit) {
  return text.length > limit ? text.slice(-limit) : text;
}

/** Keep at most `limit` UTF-8 bytes without splitting a character. */
export function tailBytes(text, limit) {
  const bytes = Buffer.from(text, "utf8");
  if (bytes.length <= limit) return text;
  let start = bytes.length - limit;
  while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start += 1;
  return bytes.subarray(start).toString("utf8");
}

export function posixPath(folder) {
  const value = path.resolve(folder);
  return process.platform === "win32" ? value.replaceAll("\\", "/") : value;
}
