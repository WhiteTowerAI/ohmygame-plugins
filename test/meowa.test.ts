import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { it, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PluginMediaProviders as Media } from "../app/src/daemon/plugin-media-providers.js";
import type { PluginServices as Services } from "../app/src/daemon/plugin-services.js";

const app = path.resolve(process.env.OHMYGAME_APP ?? "app");
const loadApp = (name: string) =>
  import(pathToFileURL(path.join(app, `src/daemon/${name}.ts`)).href);
const sharp = createRequire(path.join(app, "package.json"))("sharp") as typeof import("../app/node_modules/sharp/lib/index.js");
const pluginRoot = fileURLToPath(new URL("../plugins/meowa", import.meta.url));
const API = "https://api.meowa.ai/api";
const SUBMIT = `${API}/workflows/one_click_pixelate/run`;
const JOB = `${API}/jobs/job_meowa`;
const FINAL = "https://media.meowa.ai/public/one-click-pixelate/output/final.png";
const DOWNLOAD = `${API}/media/content?url=${encodeURIComponent(FINAL)}`;
const KEY = "meowa-test-key";
const finalOutput = { url: FINAL, media_type: "image", mime_type: "image/png", rendering_mode: "pixelated" };
const sprite = await sharp({
  create: { width: 64, height: 64, channels: 4, background: "#0000" },
}).png().toBuffer();

type Call = { url: string; method: string; body?: string; headers: Headers };
type Reply = (call: Call) => Response | Promise<Response> | undefined;

async function setup(t: TestContext, reply?: Reply) {
  const [{ PluginServices }, { PluginMediaProviders }, { mediaTaskJournal, GenerationShutdown }] =
    await Promise.all([loadApp("plugin-services"), loadApp("plugin-media-providers"), loadApp("media-task-journal")]);
  const root = await mkdtemp(path.join(tmpdir(), "ohmygame-meowa-"));
  const services: Services = new PluginServices({ directory: path.join(root, "store") });
  t.after(async () => {
    await services.close();
    await rm(root, { recursive: true, force: true });
  });
  await services.installManaged(pluginRoot, { consent: false });
  await services.configure("ohmygame/meowa", { apiKey: KEY });
  await services.setEveryProject("ohmygame/meowa", true);

  const calls: Call[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const call = {
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : undefined,
      headers: new Headers(init?.headers),
    };
    calls.push(call);
    const override = await reply?.(call);
    if (override) return override;
    if (call.url === SUBMIT) return Response.json({ job_id: "job_meowa" });
    if (call.url === JOB) return Response.json({
      status: "success",
      outputs: [finalOutput],
      result: { preview: "https://unapproved.example/internal.png" },
    });
    if (call.url === DOWNLOAD) return new Response(new Uint8Array(sprite), {
      headers: { "content-type": "image/png" },
    });
    throw new Error(`Unexpected request to ${call.url}`);
  };
  const restart = (): Media => new PluginMediaProviders(services, fetcher, undefined, undefined, root);
  const media = restart();
  const [provider] = await media.imageProviders();
  assert.ok(provider);
  return {
    media, calls, provider, restart, GenerationShutdown,
    journal: (id = "job-1") => mediaTaskJournal(path.join(root, "tasks"), id),
  };
}

it("submits each preset and downloads only its declared final PNG", async (t) => {
  const s = await setup(t);
  assert.deepEqual(s.provider.models.map((model) => model.id), ["pixel-character-64", "pixel-prop-64"]);
  for (const [index, mode] of ["portrait", "other"].entries()) {
    const model = s.provider.models[index]!;
    assert.equal(model.maxReferenceImages, 0);
    assert.equal(model.supportsAspectRatio, false);
    assert.equal(model.supportsResolution, false);
    const prompt = "游侠 & lantern + moss";
    const image = await s.media.generateImage(model, { prompt }, undefined, { journal: await s.journal(model.id) });
    assert.deepEqual(image, { bytes: sprite, mediaType: "image/png" });
    const calls = s.calls.slice(index * 3);
    assert.deepEqual(calls.map(({ method, url }) => [method, url]), [
      ["POST", SUBMIT], ["GET", JOB], ["GET", DOWNLOAD],
    ]);
    assert.ok(calls.every((call) => call.headers.get("authorization") === `Bearer ${KEY}`));
    assert.equal(calls[0]!.headers.get("content-type"), "application/x-www-form-urlencoded");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0]!.body)), {
      prompt, width: "64", height: "64", content_mode: mode, remove_bg_method: "advanced",
    });
  }
});

it("resumes the same paid job after the host shuts down", async (t) => {
  const stop = new AbortController();
  const s = await setup(t, (call) => {
    if (call.url !== JOB || stop.signal.aborted) return;
    stop.abort(new s.GenerationShutdown());
    return Response.json({ status: "running" });
  });
  const model = s.provider.models[0]!;
  const input = { prompt: "a ranger" };
  await assert.rejects(s.media.generateImage(model, input, stop.signal, { journal: await s.journal() }));
  assert.equal(s.calls.at(-1)?.url, JOB);
  const image = await s.restart().generateImage(model, input, undefined, { journal: await s.journal() });
  assert.deepEqual(image.bytes, sprite);
  assert.equal(s.calls.filter((call) => call.method === "POST").length, 1);
});

it("refuses to resend a submission whose response was lost", async (t) => {
  const s = await setup(t, (call) => {
    if (call.url === SUBMIT) throw new Error("connection lost after submission");
    return undefined;
  });
  const model = s.provider.models[0]!;
  const input = { prompt: "a ranger" };
  await assert.rejects(s.media.generateImage(model, input, undefined, { journal: await s.journal() }));
  await assert.rejects(s.restart().generateImage(model, input, undefined, { journal: await s.journal() }),
    /already|lost|uncertain|could not be reached/i);
  assert.deepEqual(s.calls.map((call) => call.url), [SUBMIT]);
});

it("reports authentication, credit and job failures before any download", async (t) => {
  const cases = [
    { url: SUBMIT, response: () => Response.json({ detail: KEY }, { status: 401 }), message: /check your Meowa API key/i },
    { url: SUBMIT, response: () => Response.json({ detail: KEY }, { status: 402 }), message: /not enough Meowa credits/i },
    { url: JOB, response: () => Response.json({ status: "failure", error: KEY }), message: /Meowa generation failed/i },
    { url: JOB, response: () => Response.json({ status: "success", result: { url: FINAL } }), message: /did not return a final PNG/i },
  ];
  for (const { url, response, message } of cases) {
    const s = await setup(t, (call) => call.url === url ? response() : undefined);
    await assert.rejects(s.media.generateImage(s.provider.models[0]!, { prompt: "a lantern" }, undefined,
      { journal: await s.journal() }), (error: Error) => {
      assert.match(error.message, message);
      assert.ok(!error.message.includes(KEY));
      return true;
    });
    assert.equal(s.calls.some((call) => call.url === DOWNLOAD), false);
  }
});

it("rejects non-image downloads without resubmitting when the user retries", async (t) => {
  let valid = false;
  const s = await setup(t, (call) => {
    if (call.url === JOB) return Response.json({ status: "success", outputs: [{ ...finalOutput, mime_type: null }] });
    if (call.url === DOWNLOAD && !valid) return Response.json({ error: "not an image" });
  });
  const model = s.provider.models[0]!;
  const input = { prompt: "a lantern" };
  await assert.rejects(s.media.generateImage(model, input, undefined, { journal: await s.journal() }), /isn't a PNG/);
  valid = true;
  const image = await s.restart().generateImage(model, input, undefined, { journal: await s.journal() });
  assert.deepEqual(image.bytes, sprite);
  assert.equal(s.calls.filter((call) => call.method === "POST").length, 1);
});
