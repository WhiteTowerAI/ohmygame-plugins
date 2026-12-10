import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
// @ts-expect-error The engine's script reader is plain JavaScript.
import { emptyStory, parseInto, renameIn, nameProblem } from "../plugins/galgame/templates/galgame/engine/script.js";

// The Galgame plugin: its panels read scripts with the same parser the game
// runs, and the project it creates passes its own checker.

const plugin = new URL("../plugins/galgame/", import.meta.url);

describe("galgame", () => {
  it("panels parse scripts with the engine's own parser", async () => {
    // Panels can't reach templates/, so they carry a copy that must not drift.
    const [engine, panel] = await Promise.all([readFile(new URL("templates/galgame/engine/script.js", plugin), "utf8"), readFile(new URL("panel/script.js", plugin), "utf8")]);
    assert.equal(panel, engine);
  });

  it("reads lines by the characters' names, and renames them where the script names them", () => {
    const names = new Set(["濑名", "我"]);
    const text = ["=== scene: a ===", "濑名[smile]: 你好", "我: 濑名？", "窗外传来声音：喂", "@show 濑名 pos=left", "@look 我 濑名", "@camera target=濑名"].join("\n");
    const story = emptyStory();
    parseInto(story, "a.gal", text, names);
    const [hello, reply, voice] = story.scenes.a.steps;
    assert.deepEqual([hello.who, hello.expr, reply.who, voice.who, voice.speaker], ["濑名", "smile", "我", null, "窗外传来声音"]);
    // What 我 says keeps the old name; only who speaks and who's named changes.
    assert.equal(
      renameIn(text, "濑名", "千夏", names),
      ["=== scene: a ===", "千夏[smile]: 你好", "我: 濑名？", "窗外传来声音：喂", "@show 千夏 pos=left", "@look 我 千夏", "@camera target=千夏"].join("\n"),
    );
    assert.deepEqual(["", "a b", "left", "我", "千夏"].map((n) => nameProblem(n, ["我"])), ["empty", "marks", "reserved", "taken", ""]);
  });

  it("the new project passes its checker", async () => {
    const check = fileURLToPath(new URL("templates/galgame/engine/check.mjs", plugin));
    await promisify(execFile)(process.execPath, [check]);
  });
});
