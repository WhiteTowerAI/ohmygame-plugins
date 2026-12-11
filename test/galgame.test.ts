import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
// @ts-expect-error The engine's script reader is plain JavaScript.
import { assign, castOf, emptyStory, evaluate, nameProblem, parseInto, renameIn } from "../plugins/galgame/templates/galgame/engine/script.js";

// The Galgame plugin: its panels read scripts with the same parser the game
// runs, and its default template passes its own checker and route checks.

const plugin = new URL("../plugins/galgame/", import.meta.url);

describe("galgame", () => {
  it("panels and template share the exact same script parser", async () => {
    // Panels and the template carry their own copies so each project stands alone; they must not drift.
    const [engine, panel] = await Promise.all([
      readFile(new URL("templates/galgame/engine/script.js", plugin), "utf8"),
      readFile(new URL("panel/script.js", plugin), "utf8"),
    ]);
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

  it("the default template passes its checker with no warnings", async () => {
    const check = fileURLToPath(new URL("templates/galgame/engine/check.mjs", plugin));
    const { stdout } = await promisify(execFile)(process.execPath, [check]);
    assert.match(stdout, /No problems found\./, `checker reported issues:\n${stdout}`);
  });

  it("reaches all five endings in the default template through valid player choices", async () => {
    const base = new URL("templates/galgame/", plugin);
    const game = JSON.parse(await readFile(new URL("game.json", base), "utf8"));
    const cast = castOf(JSON.parse(await readFile(new URL("characters.json", base), "utf8")));
    const story = emptyStory();
    for (const file of game.story) {
      parseInto(story, file, await readFile(new URL(file, base), "utf8"), new Set(Object.keys(cast)));
    }
    assert.deepEqual(story.problems, []);

    const walk = (picks: number[]) => {
      const vars = structuredClone(game.vars);
      let sceneId = game.start;
      let pc = 0;
      let cursor = 0;
      for (let guard = 0; guard < 1000; guard++) {
        const sc = story.scenes[sceneId];
        assert.ok(sc, `missing scene ${sceneId}`);
        const step = sc.steps[pc];
        assert.ok(step, `scene ${sceneId} ran off the end`);
        if (step.t === "end") return step.id;
        if (step.t === "set") (assign(step.assignment, vars), pc++);
        else if (step.t === "if") {
          if (evaluate(step.when, vars)) ((sceneId = step.target), (pc = 0));
          else pc++;
        } else if (step.t === "jump") ((sceneId = step.target), (pc = 0));
        else if (step.t === "menu") {
          const visible = step.options.filter((o: { when?: unknown }) => !o.when || evaluate(o.when, vars));
          const choice = visible[picks[cursor++] ?? 0];
          assert.ok(choice, `invalid choice at ${sceneId}`);
          for (const effect of choice.effects) assign(effect, vars);
          sceneId = choice.target;
          pc = 0;
        } else pc++;
      }
      assert.fail("story exceeded step guard");
    };

    // 1. True End (dawn): comfort Emma -> greenhouse (trust Emma) -> corridor -> break shards -> break watch -> all accomplices
    assert.equal(walk([0, 0, 0, 0, 0, 0, 0]), "dawn");
    // 2. Bond End (midnight): comfort Emma -> greenhouse (trust Emma) -> archive -> break shards -> probe Emma -> take the blame
    assert.equal(walk([0, 0, 0, 1, 0, 0, 1]), "midnight");
    // 3. Bittersweet End (watch): calm crowd -> corridor -> archive -> logic rebuttal -> accept Yoha's confession
    assert.equal(walk([1, 1, 1, 0, 2]), "watch");
    // 4. Bad End (thorns): calm crowd -> corridor -> archive -> accuse Lilith immediately
    assert.equal(walk([1, 1, 1, 1]), "thorns");
    // 5. Normal/Sacrifice End (sacrifice): calm crowd -> greenhouse (note) -> corridor -> break shards -> break watch -> convict Emma
    assert.equal(walk([1, 0, 1, 0, 0, 0, 1]), "sacrifice");
  });
});
