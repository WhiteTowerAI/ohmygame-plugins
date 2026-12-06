import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
// @ts-expect-error The plugin's native code is plain JavaScript.
import { ensureWebPreset } from "../plugins/godot/native/index.mjs";

it("gives the new Web preset an empty include filter and keeps the desktop preset", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "godot-presets-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, "export_presets.cfg");
  const desktop = '[preset.0]\nname="Desktop"\nplatform="Linux"\ninclude_filter="*.csv"';
  await writeFile(file, desktop);
  await ensureWebPreset(folder);
  const [before, web] = (await readFile(file, "utf8")).split("[preset.1]");
  assert.equal(before.trimEnd(), desktop);
  const section = web.split("[preset.1.options]")[0];
  assert.match(section, /^name="Web"$/m);
  assert.match(section, /^include_filter=""$/m);
});
