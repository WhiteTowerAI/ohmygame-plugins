// The Characters panel: the story's characters from characters.json. A list, the
// selected character live on a stage, and beside it what they can do (to try
// before the script uses it) and who they are in this story (to edit).
// Characters come from the LivLiv characters that come with the plugin, or
// from .livliv files the person puts in characters/.
import { connect } from "/_ohmygame/plugin-ui.js";
import { Player } from "./vendor/livliv-player/index.js";
import { createSpeech } from "./vendor/livliv-player/voice.js";
import { TEXT, ACTIONS, STANDARD_EXPRESSIONS } from "./i18n.js";
import { readModelJson, readAvatar, describeModel } from "./package.js";
import { nameProblem, renameIn } from "./script.js";

const host = await connect();
const locale = TEXT[host.locale] ? host.locale : "en";
const t = TEXT[locale];
const actionNames = ACTIONS[locale];
const standard = STANDARD_EXPRESSIONS[locale];
const listJoin = locale === "zh-CN" ? "、" : ", ";
document.documentElement.lang = host.locale;

const CHARACTERS = "characters.json";
const COLORS = ["#e7799b", "#6b8fd6", "#e3a33b", "#5fb38a", "#9b7be0", "#d9634f", "#4fb0c6"];
// As the game's @look (engine/game.js): `free` lets the eyes wander; the stage's character stands centre, so "away" is to the right.
const LOOKS = { player: [0, 0.05], away: [1, -0.3], left: [-1, 0], right: [1, 0] };
const app = document.getElementById("app");

const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== undefined && v !== false && v !== null) el.setAttribute(k, v);
  }
  el.append(...children.filter((c) => c !== undefined && c !== null && c !== false));
  return el;
};

const state = {
  file: undefined, // the characters.json object, as read
  error: "",
  selected: undefined,
  found: [],
  featured: [],
  ownWriteAt: 0,
};

// ---------------------------------------------------------------------------
// Files

async function read() {
  try {
    state.file = JSON.parse(await host.files.text(CHARACTERS));
    if (!Array.isArray(state.file.characters)) state.file.characters = [];
    state.error = "";
  } catch (error) {
    state.file = undefined;
    state.error = /not found|ENOENT|no such/i.test(String(error?.message)) ? t.noFile : t.readFailed(error?.message ?? String(error));
  }
  const listed = new Set((state.file?.characters ?? []).map((c) => c.model).filter(Boolean));
  try {
    const entries = await host.files.list("characters");
    state.found = entries
      .map((e) => (typeof e === "string" ? e : e.path ?? e.name))
      .filter((p) => /\.livliv$/i.test(p))
      .map((p) => (p.startsWith("characters/") ? p : `characters/${p}`))
      .filter((p) => !listed.has(p));
  } catch {
    state.found = [];
  }
  const chars = state.file?.characters ?? [];
  if (!chars.some((c) => c.name === state.selected)) state.selected = chars[0]?.name;
}

async function writeCast() {
  state.ownWriteAt = Date.now();
  await host.files.write(CHARACTERS, `${JSON.stringify(state.file, null, 2)}\n`);
}

/** `name`, or name2, name3… when another character has it already. */
function uniqueName(name) {
  const taken = new Set((state.file?.characters ?? []).map((c) => c.name));
  let n = 2;
  let out = name;
  while (taken.has(out)) out = `${name}${n++}`;
  return out;
}

/** A model file in characters/ no other character uses: characters/sena.livliv, sena2.livliv… */
function modelPath(base) {
  const taken = new Set([...(state.file?.characters ?? []).map((c) => c.model), ...state.found]);
  let n = 2;
  let path = `characters/${base}.livliv`;
  while (taken.has(path)) path = `characters/${base}${n++}.livliv`;
  return path;
}

function nextColor() {
  const used = new Set((state.file?.characters ?? []).map((c) => c.color));
  return COLORS.find((c) => !used.has(c)) ?? COLORS[(state.file?.characters?.length ?? 0) % COLORS.length];
}

async function addCharacter({ name: wanted, model, blob, file }) {
  if (!state.file) state.file = { characters: [] };
  const name = uniqueName(wanted);
  let path = model;
  if (blob) {
    path = modelPath(file);
    state.ownWriteAt = Date.now();
    await host.files.write(path, blob);
  }
  state.file.characters.push({ name, model: path, color: nextColor(), persona: "" });
  await writeCast();
  state.selected = name;
  await read();
  render();
  host.request("ui.toast", { message: t.added(name), tone: "success" }).catch(() => {});
}

async function removeCharacter(c) {
  const ok = await host.request("ui.confirm", { title: t.removeTitle(c.name), message: t.removeMessage, confirmLabel: t.remove }).catch(() => false);
  if (!ok) return;
  state.file.characters = state.file.characters.filter((x) => x.name !== c.name);
  await writeCast();
  if (c.model?.startsWith("characters/") && !state.file.characters.some((x) => x.model === c.model)) {
    await host.files.delete(c.model).catch(() => {});
  }
  state.selected = undefined;
  await read();
  render();
}

/**
 * Renames a character in the story files first, then in characters.json, so
 * the script never names someone who isn't there. Story files that can't be
 * read stay as they are.
 */
async function renameCharacter(live, name) {
  const names = new Set(state.file.characters.map((x) => x.name));
  let files = ["story/main.gal"];
  try {
    files = JSON.parse(await host.files.text("game.json")).story ?? files;
  } catch {}
  for (const file of files) {
    let text;
    try {
      text = await host.files.text(file);
    } catch {
      continue;
    }
    const next = renameIn(text, live.name, name, names);
    if (next !== text) {
      state.ownWriteAt = Date.now();
      await host.files.write(file, next);
    }
  }
  live.name = name;
  await writeCast();
}

// ---------------------------------------------------------------------------
// Portraits for the list, read from each package once.

/** Solar's linear "user" icon, at 16px with the app's 1.25px stroke: a character with no portrait. */
function personIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.875");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<circle cx="12" cy="6" r="4"/><path d="M20 17.5C20 19.9853 20 22 12 22C4 22 4 19.9853 4 17.5C4 15.0147 7.58172 13 12 13C16.4183 13 20 15.0147 20 17.5Z"/>';
  return svg;
}

const avatars = new Map(); // model path → Promise<object URL | undefined>

function avatarFor(model) {
  if (!avatars.has(model)) {
    avatars.set(
      model,
      host.files
        .read(model)
        .then(readAvatar)
        .catch(() => undefined),
    );
  }
  return avatars.get(model);
}

// ---------------------------------------------------------------------------
// The live preview: one player, loaded with the selected character.

const stageCanvas = h("canvas", { class: "stage-canvas" });
let player;
let speech;
try {
  player = new Player(stageCanvas, { maxPixelRatio: 2, followPointer: false, lang: host.locale });
  speech = createSpeech(player);
} catch {
  player = undefined;
}

// Clicking the character pokes what's soft there (ears, cheeks, swaying parts).
stageCanvas.addEventListener("pointerdown", (event) => {
  if (!loaded.info) return;
  const [x, y] = player.canvasToModel(event.offsetX, event.offsetY);
  player.poke(x, y);
});

/** What is loaded: the model's path, the player's info, and what model.json adds. */
let loaded = { model: undefined };
/** The preview's state, reset with each character. */
let pose = { expr: null, look: "player", doze: false, fit: "knee" };

function load(c) {
  if (loaded.model === c.model) return loaded.loading;
  const current = { model: c.model };
  loaded = current;
  pose = { expr: null, look: "player", doze: false, fit: c.fit ?? "knee" };
  speech?.stop();
  current.loading = (async () => {
    try {
      const blob = await host.files.read(c.model);
      const [info, json] = await Promise.all([player.load(blob), readModelJson(blob).catch(() => undefined)]);
      if (loaded !== current) return;
      player.setAway(false);
      // On stage they first look at the player, as @show does.
      player.lookAt(...LOOKS.player);
      player.view.fit = pose.fit;
      player.view.zoom = 0.95;
      current.extra = describeModel(json);
      current.info = info;
    } catch (error) {
      if (error?.name === "AbortError" || loaded !== current) return;
      current.error = error?.message ?? String(error);
    }
  })();
  return current.loading;
}

// ---------------------------------------------------------------------------
// Drawing

function render() {
  const chars = state.file?.characters ?? [];
  if (!chars.length) {
    app.replaceChildren(
      h(
        "div",
        { class: "empty" },
        state.error && !state.file ? h("omg-banner", { tone: "warning" }, state.error) : undefined,
        h("omg-empty", { heading: t.noCast, description: t.noCastHint }, h("omg-button", { variant: "primary", onclick: openGallery }, t.add)),
        foundRows(),
      ),
    );
    return;
  }
  const selected = chars.find((c) => c.name === state.selected) ?? chars[0];
  state.selected = selected.name;
  app.replaceChildren(h("div", { class: "panel" }, castList(chars, selected), ...detail(selected)));
}

function castList(chars, selected) {
  const item = (c) => {
    const portrait = h("span", { class: "portrait", style: `--who:${c.color ?? "var(--color-text-tertiary)"}` }, personIcon());
    if (c.model) {
      avatarFor(c.model).then((url) => {
        if (url) portrait.replaceChildren(h("img", { src: url, alt: "" }));
      });
    }
    return h(
      "button",
      {
        class: "cast-item" + (c === selected ? " selected" : ""),
        type: "button",
        "aria-current": c === selected ? "true" : undefined,
        onclick: () => {
          state.selected = c.name;
          render();
        },
      },
      portrait,
      h("span", { class: "cast-name", title: c.name }, c.name),
    );
  };
  return h(
    "nav",
    { class: "cast-list", "aria-label": t.title },
    ...chars.map(item),
    h("button", { class: "cast-item add", type: "button", onclick: openGallery }, h("span", { class: "portrait plus", "aria-hidden": "true" }, "+"), h("span", { class: "cast-name" }, t.add)),
    foundRows(),
  );
}

/** .livliv files in characters/ that aren't in the cast yet. */
function foundRows() {
  if (!state.found.length) return undefined;
  return h(
    "div",
    { class: "found" },
    h("div", { class: "group-label" }, t.found),
    ...state.found.map((p) => {
      const base = p.split("/").pop().replace(/\.livliv$/i, "");
      return h("div", { class: "found-row" }, h("span", { class: "found-name", title: p }, base), h("button", { class: "btn small", type: "button", onclick: () => addCharacter({ name: base, model: p }) }, t.addFound));
    }),
  );
}

function detail(c) {
  const stage = h("div", { class: "stage" });
  const inspector = h("aside", { class: "inspector" });
  const draw = () => {
    if (state.selected !== c.name) return;
    stage.replaceChildren(...stageParts(c));
    inspector.replaceChildren(...inspectorParts(c));
  };
  if (c.model && player && (loaded.model !== c.model || !loaded.info)) load(c)?.then(() => loaded.model === c.model && draw());
  draw();
  return [stage, inspector];
}

function stageParts(c) {
  if (!c.model) return [h("div", { class: "stage-note" }, t.noModel)];
  if (!player) return [h("div", { class: "stage-note" }, t.unsupported)];
  const status = loaded.error ? t.loadFailed(loaded.error) : loaded.info ? "" : t.loading;
  return [stageCanvas, status ? h("div", { class: "stage-note" }, status) : undefined].filter(Boolean);
}

function inspectorParts(c) {
  const info = loaded.model === c.model ? loaded.info : undefined;
  const saved = h("span", { class: "saved-note", "aria-live": "polite" });
  return [saved, storyFields(c, saved), info ? tryRows(info) : undefined, h("div", {}, h("omg-button", { variant: "danger", onclick: () => removeCharacter(c) }, t.remove))].filter(Boolean);
}

/** Buttons of which one is chosen at a time: [[value, label, note]]. */
function choices(options, current, pick) {
  const box = h("div", { class: "chips" });
  for (const [value, label, note] of options) {
    box.append(
      h(
        "button",
        {
          class: "chip" + (value === current ? " on" : ""),
          type: "button",
          "aria-pressed": String(value === current),
          onclick: (event) => {
            pick(value);
            for (const other of box.children) {
              other.classList.toggle("on", other === event.currentTarget);
              other.setAttribute("aria-pressed", String(other === event.currentTarget));
            }
          },
        },
        label,
        note ? h("span", { class: "chip-note" }, note) : undefined,
      ),
    );
  }
  return box;
}

const row = (label, ...controls) => h("div", { class: "row" }, h("span", { class: "row-label" }, label), h("div", { class: "row-body" }, ...controls));

/** What the loaded character can do, each one to try on the stage. */
function tryRows(info) {
  const extra = loaded.extra ?? {};
  const rows = [];

  // Expressions: the model's, its own ones marked.
  const chips = choices(
    [[null, t.neutral], ...info.expressions.map((e) => [e.id, standard[e.id] ?? e.label ?? e.id, e.id.startsWith("x_") ? t.custom : undefined])],
    pose.expr,
    (id) => {
      pose.expr = id;
      player.setExpression(id);
    },
  );
  rows.push(row(t.expressions, chips));

  // Moves are one-off: plain buttons.
  rows.push(row(t.actions, h("div", { class: "buttons" }, ...Object.entries(actionNames).map(([id, label]) => h("button", { class: "btn", type: "button", onclick: () => player.act(id) }, label)))));

  // Where they look, as @look id player|away|left|right|free.
  const look = choices(Object.entries(t.lookAt), pose.look, (id) => {
    pose.look = id;
    const at = LOOKS[id];
    if (at) player.lookAt(...at);
    else player.lookAt(null);
  });
  rows.push(row(t.look, look));

  const doze = h("omg-switch", { "aria-label": t.doze, checked: pose.doze });
  doze.addEventListener("change", () => {
    pose.doze = doze.checked;
    player.setAway(pose.doze);
  });
  rows.push(row(t.doze, doze));

  // The mouth, following a recorded line (the plugin's own files, so the page may fetch them).
  const say = (voice) => () => {
    speech.unlock();
    speech.stop();
    speech.say(new URL(`./voices/sample-${voice}.mp3`, import.meta.url).href);
  };
  rows.push(row(t.mouth, h("div", { class: "buttons" }, ...Object.entries(t.voices).map(([voice, label]) => h("button", { class: "btn", type: "button", onclick: say(voice) }, label)))));

  if (info.fullBody) {
    const fit = choices(Object.entries(t.fit), pose.fit, (id) => {
      pose.fit = id;
      player.view.fit = id;
    });
    rows.push(row(t.framing, fit));
  }

  if (extra.parts?.length) {
    rows.push(row(t.parts, h("span", { class: "text" }, extra.parts.map((k) => t.partNames[k] ?? k).join(listJoin)), h("span", { class: "quiet" }, t.partsHint)));
  }
  return h("div", { class: "rows" }, ...rows);
}

/** Who the character is in this story. The persona and colour save as they
 *  change; the name when it's done (Enter or leaving the field), since the
 *  script uses it and changes with it. */
function storyFields(c, savedNote) {
  let timer;
  let noteTimer;
  const draft = { persona: c.persona ?? "", color: c.color ?? COLORS[0] };
  const saved = () => {
    savedNote.textContent = t.saved;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => (savedNote.textContent = ""), 1600);
  };
  // characters.json may have been read again since this was drawn.
  const liveOf = () => state.file?.characters.find((x) => x.name === c.name);
  const save = (now = false) => {
    clearTimeout(timer);
    const run = async () => {
      const next = { persona: draft.persona.trim(), color: draft.color };
      const live = liveOf();
      if (!live || (next.persona === (live.persona ?? "") && next.color === live.color)) return;
      Object.assign(live, next);
      Object.assign(c, next);
      await writeCast();
      saved();
      app.querySelector(".cast-item.selected .portrait")?.style.setProperty("--who", c.color);
    };
    if (now) run();
    else timer = setTimeout(run, 700);
  };

  const nameInput = h("omg-input", { label: t.name, value: c.name, hint: t.nameHint });
  const others = () => (state.file?.characters ?? []).filter((x) => x.name !== c.name).map((x) => x.name);
  const problemOf = (name) => {
    const why = nameProblem(name, others());
    return why ? t.nameProblems[why] : "";
  };
  nameInput.addEventListener("input", () => {
    const why = problemOf(nameInput.value.trim());
    if (why) nameInput.setAttribute("error", why);
    else nameInput.removeAttribute("error");
  });
  nameInput.addEventListener("change", async () => {
    const name = nameInput.value.trim();
    if (name === c.name || problemOf(name)) return;
    const live = liveOf();
    if (!live) return;
    try {
      await renameCharacter(live, name);
    } catch (error) {
      nameInput.setAttribute("error", t.renameFailed(error?.message ?? String(error)));
      return;
    }
    c.name = name;
    state.selected = name;
    saved();
    const item = app.querySelector(".cast-item.selected .cast-name");
    if (item) (item.textContent = name), item.setAttribute("title", name);
  });
  const colorInput = h("input", { type: "color", class: "color", value: draft.color, "aria-label": t.color, title: t.color });
  colorInput.addEventListener("change", () => ((draft.color = colorInput.value), save(true)));
  const persona = h("omg-textarea", { label: t.persona, rows: "4", value: draft.persona, placeholder: t.personaHint });
  persona.addEventListener("input", () => ((draft.persona = persona.value), save()));
  persona.addEventListener("change", () => save(true));

  return h(
    "div",
    { class: "story" },
    h("div", { class: "name-row" }, nameInput, colorInput),
    persona,
  );
}

async function openGallery() {
  if (!state.featured.length) {
    const res = await fetch(new URL("../assets/characters/index.json", import.meta.url));
    state.featured = (await res.json()).characters;
  }
  const dialog = h("omg-dialog", { heading: t.gallery, description: t.galleryHint, open: true, "close-label": t.close });
  const grid = h(
    "omg-grid",
    { min: "120", gap: "3" },
    ...state.featured.map((f) =>
      h("omg-tile", {
        heading: f.name,
        badge: f.fullBody ? t.fullBodyBadge : undefined,
        src: new URL(`../assets/characters/${f.id}.webp`, import.meta.url).href,
        alt: f.name,
        ratio: "2/3",
        fit: "cover",
        onclick: async () => {
          dialog.removeAttribute("open");
          dialog.remove();
          const blob = await (await fetch(new URL(`../assets/characters/${f.id}.livliv`, import.meta.url))).blob();
          await addCharacter({ name: f.name, blob, file: f.id });
        },
      }),
    ),
  );
  dialog.append(grid);
  dialog.addEventListener("omg-close", () => dialog.remove());
  document.body.append(dialog);
}

// ---------------------------------------------------------------------------

host.on("files", async ({ paths } = {}) => {
  if (!paths && Date.now() - state.ownWriteAt < 3000) return;
  if (paths && !paths.some((p) => p === CHARACTERS || p.startsWith("characters/"))) return;
  const before = JSON.stringify(state.file);
  await read();
  const models = paths?.filter((p) => p.startsWith("characters/")) ?? [];
  for (const p of models) avatars.delete(p);
  if (JSON.stringify(state.file) !== before || models.length) {
    if (models.includes(loaded.model)) loaded = { model: undefined };
    render();
  }
});

await read();
render();
