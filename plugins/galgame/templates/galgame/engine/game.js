// The Galgame runtime: reads game.json, characters.json and the story files, then
// plays the story on a stage with live characters, a text box, choices,
// saves, a backlog, auto and skip. The story and its pictures and sounds are
// the project's; this folder is the engine and is meant to stay as it is.
import { Player } from "./vendor/livliv-player/index.js";
import { createSpeech } from "./vendor/livliv-player/voice.js";
import { emptyStory, parseInto, evaluate, assign, splitPauses, castOf } from "./script.js";
import { Weather } from "./weather.js";
import { TEXT } from "./text.js";

const params = new URLSearchParams(location.search);
const $ = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.filter((c) => c !== undefined && c !== null && c !== false));
  return el;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------------------
// Loading

async function json(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

const game = await json("game.json");
const castList = await json("characters.json").catch(() => ({ characters: [] }));
// Characters by name: the script writes the name the player reads.
const cast = castOf(castList);
const story = emptyStory();
for (const file of game.story ?? ["story/main.gal"]) {
  const res = await fetch(file, { cache: "no-cache" });
  if (!res.ok) story.problems.push({ file, line: 0, message: `can't load (${res.status})` });
  else parseInto(story, file, await res.text(), new Set(Object.keys(cast)));
}
for (const p of story.problems) console.warn(`[galgame] ${p.file}:${p.line} ${p.message}`);

const lang = (game.language && game.language !== "auto" ? game.language : navigator.language).toLowerCase().startsWith("zh") ? "zh-CN" : "en";
const t = TEXT[lang];
document.documentElement.lang = lang;
document.title = game.title ?? "Galgame";

const portrait = game.orientation === "portrait";
const W = portrait ? 1080 : 1920;
const H = portrait ? 1920 : 1080;
const KEY = `galgame:${game.id ?? game.title ?? "game"}:`;

const store = {
  get(name, fallback) {
    try {
      const v = localStorage.getItem(KEY + name);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(name, value) {
    try {
      localStorage.setItem(KEY + name, JSON.stringify(value));
    } catch {}
  },
};

const config = Object.assign({ textSpeed: 45, autoDelay: 1200, bgm: 0.7, se: 0.8, voice: 1, skipUnread: false }, store.get("config", {}));
const seen = new Set(store.get("seen", []));
const endings = new Set(store.get("endings", []));
let seenDirty = false;
setInterval(() => {
  if (seenDirty) store.set("seen", [...seen]), (seenDirty = false);
}, 2000);

// Paths: an id without an extension gets the folder's usual one.
function asset(folder, id, ext) {
  if (!id) return "";
  if (/^(?:https?:|data:|blob:)/.test(id) || id.includes("/")) return id;
  return `assets/${folder}/${id}${/\.[a-z0-9]+$/i.test(id) ? "" : ext}`;
}

// ---------------------------------------------------------------------------
// The screen: a fixed-size stage scaled to fit the window.

const root = document.getElementById("game") ?? document.body.appendChild($("div", { id: "game" }));
root.classList.add("gal-root");
const screen = $("div", { class: "gal-screen" + (portrait ? " portrait" : "") });
screen.style.width = `${W}px`;
screen.style.height = `${H}px`;
const world = $("div", { class: "gal-world" });
const bgA = $("div", { class: "gal-bg" });
const bgB = $("div", { class: "gal-bg" });
const charsLayer = $("div", { class: "gal-chars" });
const tint = $("div", { class: "gal-tint" });
const weatherCanvas = $("canvas", { class: "gal-weather", width: W, height: H });
world.append(bgA, bgB, charsLayer, tint, weatherCanvas);
const cgLayer = $("div", { class: "gal-cg" });
const flashLayer = $("div", { class: "gal-flash" });
const ui = $("div", { class: "gal-ui" });
const overlay = $("div", { class: "gal-overlay" });
screen.append(world, cgLayer, flashLayer, ui, overlay);
root.append(screen);

function fit() {
  const s = Math.min(root.clientWidth / W, root.clientHeight / H);
  screen.style.transform = `translate(-50%, -50%) scale(${s})`;
}
addEventListener("resize", fit);
fit();

const weather = new Weather(weatherCanvas);

// Text box
const nameEl = $("div", { class: "gal-name" });
const textEl = $("div", { class: "gal-text" });
const nextEl = $("div", { class: "gal-next", "aria-hidden": "true" }, "▼");
const quick = $("div", { class: "gal-quick" });
const box = $("div", { class: "gal-box" }, nameEl, textEl, nextEl, quick);
const menuEl = $("div", { class: "gal-menu" });
ui.append(menuEl, box);

const quickButtons = {};
for (const [id, label] of [
  ["auto", t.auto],
  ["skip", t.skip],
  ["log", t.log],
  ["save", t.save],
  ["load", t.load],
  ["config", t.config],
  ["hide", t.hide],
  ["title", t.title],
]) {
  quickButtons[id] = $("button", { class: "gal-q", type: "button", onclick: (e) => (e.stopPropagation(), quickAction(id)) }, label);
  quick.append(quickButtons[id]);
}

// ---------------------------------------------------------------------------
// State

const state = {
  scene: undefined,
  pc: 0,
  vars: {},
  stage: { bg: "", light: "", weather: "", bgm: "", bgs: "", cg: "", chars: {}, camera: null },
  log: [],
  mode: "title", // title | play | menu | ending
  auto: false,
  skip: false,
  hidden: false,
};
let runToken = 0;
let typing = null;
let waitingVoice = false;
let autoTimer = 0;

function initialVars() {
  return structuredClone(game.vars ?? {});
}

// ---------------------------------------------------------------------------
// Characters

const actors = new Map();

function positionX(pos) {
  if (pos === undefined || pos === "") return 0;
  const n = Number(pos);
  if (Number.isFinite(n)) return clamp(n, -1, 1);
  const named = portrait
    ? { farleft: -0.32, left: -0.22, center: 0, right: 0.22, farright: 0.32 }
    : { farleft: -0.38, left: -0.26, center: 0, right: 0.26, farright: 0.38 };
  return named[String(pos).replace(/[-_]/g, "")] ?? 0;
}

async function actor(id) {
  if (actors.has(id)) return actors.get(id);
  const info = cast[id];
  if (!info?.model) return null;
  const canvas = $("canvas", { class: "gal-char" });
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  charsLayer.append(canvas);
  let player;
  try {
    player = new Player(canvas, { maxPixelRatio: 1, followPointer: false, lang });
  } catch (error) {
    console.warn(`[galgame] ${id}: this browser can't draw live characters`, error);
    canvas.remove();
    return null;
  }
  const a = { id, canvas, player, speech: createSpeech(player), ready: null, x: 0, shown: false };
  if (audioUnlocked) a.speech.unlock();
  a.ready = player
    .load(info.model)
    .then((model) => (a.model = model))
    .catch((error) => console.warn(`[galgame] ${id}: can't load ${info.model}`, error));
  actors.set(id, a);
  return a;
}

function placeActor(a, x, opts = {}) {
  const info = cast[a.id] ?? {};
  a.x = x;
  a.player.view.x = x;
  a.player.view.y = Number(opts.y ?? info.y ?? -0.04);
  a.player.view.zoom = Number(opts.zoom ?? info.scale ?? 0.9);
  a.player.view.fit = opts.fit ?? info.fit ?? "knee";
}

/** Points a character's eyes: at the player, away, left, right, at another character, or free to wander. */
function look(a, to) {
  if (to === "free") a.player.lookAt(null);
  else if (to === "player" || to === "front") a.player.lookAt(0, 0.05);
  else if (to === "away") a.player.lookAt(a.x > 0 ? 1 : -1, -0.3);
  else if (to === "left") a.player.lookAt(-1, 0);
  else if (to === "right") a.player.lookAt(1, 0);
  else if (state.stage.chars[to]) a.player.lookAt(clamp((positionX(state.stage.chars[to].pos) - a.x) * 3, -1, 1), 0);
}

async function showActor(id, opts = {}, instant = false) {
  const a = await actor(id);
  if (!a) return;
  await a.ready;
  const was = state.stage.chars[id];
  const fit = opts.fit ?? was?.fit;
  placeActor(a, positionX(opts.pos ?? was?.pos), { ...opts, fit });
  const expr = opts.expr ?? was?.expr;
  a.player.setExpression(expr && expr !== "neutral" ? expr : null);
  // A saved game brings back where they looked and whether they dozed.
  const gaze = opts.look ?? was?.look ?? "player";
  look(a, gaze);
  const doze = Boolean(opts.doze ?? was?.doze);
  a.player.setAway(doze);
  a.canvas.style.transition = instant ? "none" : `opacity ${Number(opts.fade ?? 350)}ms ease`;
  a.canvas.classList.add("shown");
  a.shown = true;
  state.stage.chars[id] = { pos: opts.pos ?? was?.pos ?? "center", expr: expr ?? null, y: opts.y, zoom: opts.zoom, fit, look: gaze, doze };
}

function hideActor(id, fade = 300, instant = false) {
  const a = actors.get(id);
  delete state.stage.chars[id];
  if (!a) return;
  a.canvas.style.transition = instant ? "none" : `opacity ${fade}ms ease`;
  a.canvas.classList.remove("shown", "dim");
  a.shown = false;
  a.speech.stop();
}

function focus(who) {
  for (const a of actors.values()) a.canvas.classList.toggle("dim", Boolean(who) && a.shown && a.id !== who && cast[who]?.model !== undefined);
}

// ---------------------------------------------------------------------------
// Background, light, CG, camera

let bgFront = bgA;
function setBg(id, fade = 600, instant = false) {
  state.stage.bg = id ?? "";
  const back = bgFront === bgA ? bgB : bgA;
  const off = !id || id === "off" || id === "black";
  back.style.backgroundImage = off ? "none" : `url("${asset("bg", id, ".webp")}")`;
  back.style.transition = instant ? "none" : `opacity ${fade}ms ease`;
  bgFront.style.transition = back.style.transition;
  back.classList.add("shown");
  bgFront.classList.remove("shown");
  bgFront = back;
}

const LIGHTS = ["day", "sunset", "dusk", "night", "indoor", "rain"];
function setLight(name) {
  state.stage.light = LIGHTS.includes(name) ? name : "";
  screen.dataset.light = state.stage.light;
}

function setCg(id, fade = 600) {
  state.stage.cg = !id || id === "off" ? "" : id;
  cgLayer.style.transition = `opacity ${fade}ms ease`;
  if (state.stage.cg) cgLayer.style.backgroundImage = `url("${asset("cg", id, ".webp")}")`;
  cgLayer.classList.toggle("shown", Boolean(state.stage.cg));
}

function setCamera(opts = {}, instant = false) {
  if (opts === null || opts.reset) {
    state.stage.camera = null;
    world.style.transition = instant ? "none" : "transform 600ms ease";
    world.style.transform = "";
    return;
  }
  const zoom = Number(opts.zoom ?? 1);
  let x = Number(opts.x ?? 0);
  let y = Number(opts.y ?? 0);
  if (opts.target && state.stage.chars[opts.target]) {
    x = positionX(state.stage.chars[opts.target].pos);
    y = y || 0.12;
  }
  state.stage.camera = { zoom, x, y };
  const duration = Number(opts.duration ?? 600);
  world.style.transition = instant ? "none" : `transform ${duration}ms cubic-bezier(.3,.1,.2,1)`;
  // Move the point (x, y) — shares of the screen from its centre, y up — to the centre, then zoom.
  world.style.transform = `scale(${zoom}) translate(${(-x * W) / 2}px, ${(y * H) / 2}px)`;
}

function shake(strength = 1, duration = 400) {
  screen.animate(
    Array.from({ length: 8 }, (_, i) => ({ translate: i === 7 ? "0 0" : `${(Math.random() - 0.5) * 24 * strength}px ${(Math.random() - 0.5) * 16 * strength}px` })),
    { duration, easing: "linear" },
  );
}

function flash(color = "#fff", duration = 400) {
  flashLayer.style.background = color;
  flashLayer.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration, easing: "ease-out" });
}

// ---------------------------------------------------------------------------
// Sound

let audioUnlocked = false;
const channels = { bgm: null, bgs: null };

function ramp(audio, to, ms, then) {
  const from = audio.volume;
  const start = performance.now();
  const tick = (now) => {
    const k = ms ? clamp((now - start) / ms, 0, 1) : 1;
    audio.volume = clamp(from + (to - from) * k, 0, 1);
    if (k < 1) requestAnimationFrame(tick);
    else then?.();
  };
  requestAnimationFrame(tick);
}

function setLoop(channel, id, opts = {}) {
  const fade = Number(opts.fade ?? 800);
  const old = channels[channel];
  const off = !id || id === "stop" || id === "off";
  state.stage[channel] = off ? "" : id;
  if (old && old.dataset.id === id) return;
  if (old) ramp(old, 0, fade, () => old.pause());
  channels[channel] = null;
  if (off) return;
  const audio = new Audio(asset(channel, id, ".mp3"));
  audio.dataset.id = id;
  audio.loop = true;
  audio.volume = 0;
  audio.dataset.level = String(Number(opts.volume ?? 1));
  channels[channel] = audio;
  if (audioUnlocked) audio.play().catch(() => {});
  ramp(audio, Number(audio.dataset.level) * config.bgm, fade);
}

function playSe(id, opts = {}) {
  if (!audioUnlocked || state.skip) return;
  const audio = new Audio(asset("se", id, ".mp3"));
  audio.volume = clamp(Number(opts.volume ?? 1) * config.se, 0, 1);
  audio.play().catch(() => {});
}

let loneVoice = null;
function playVoice(who, id) {
  stopVoices();
  if (!audioUnlocked || !id || state.skip) return Promise.resolve();
  const url = asset("voice", id, ".mp3");
  const a = actors.get(who);
  return new Promise((resolve) => {
    waitingVoice = true;
    const done = () => ((waitingVoice = false), resolve());
    if (a?.shown) {
      a.speech.volume = config.voice;
      a.speech.say(url, { onEnd: done, onFail: done });
    } else {
      loneVoice = new Audio(url);
      loneVoice.volume = config.voice;
      loneVoice.onended = loneVoice.onerror = done;
      loneVoice.play().catch(done);
    }
  });
}

function stopVoices() {
  for (const a of actors.values()) a.speech.stop();
  if (loneVoice) loneVoice.pause(), (loneVoice = null);
  waitingVoice = false;
}

function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  for (const a of actors.values()) a.speech.unlock();
  for (const audio of Object.values(channels)) audio?.play().catch(() => {});
}

// ---------------------------------------------------------------------------
// Running the story

function scene() {
  return story.scenes[state.scene];
}

function goto(target) {
  if (!story.scenes[target]) {
    console.warn(`[galgame] no scene "${target}"`);
    return false;
  }
  state.scene = target;
  state.pc = 0;
  return true;
}

async function command(step, token) {
  const { name, args, opts } = step;
  const fade = opts.fade !== undefined ? Number(opts.fade) : undefined;
  switch (name) {
    case "bg":
      if (opts.light !== undefined) setLight(opts.light);
      setBg(args[0], state.skip ? 0 : fade ?? 600);
      if (opts.wait !== undefined && !state.skip) await sleep(fade ?? 600);
      break;
    case "light":
      setLight(args[0]);
      break;
    case "weather":
      state.stage.weather = args[0] === "off" ? "" : args[0];
      weather.set(state.stage.weather, Number(opts.amount ?? 1));
      break;
    case "bgm":
    case "bgs":
      setLoop(name, args[0], opts);
      break;
    case "se":
      playSe(args[0], opts);
      break;
    case "show":
      await showActor(args[0], opts, state.skip);
      break;
    case "hide":
      hideActor(args[0], fade ?? 300, state.skip);
      break;
    case "expr": {
      const a = actors.get(args[0]);
      if (state.stage.chars[args[0]]) state.stage.chars[args[0]].expr = args[1];
      a?.player.setExpression(args[1] === "neutral" ? null : args[1]);
      break;
    }
    case "act":
      if (!state.skip) actors.get(args[0])?.player.act(args[1], Number(opts.strength ?? 1));
      break;
    case "look": {
      const a = actors.get(args[0]);
      if (state.stage.chars[args[0]]) state.stage.chars[args[0]].look = args[1];
      if (a) look(a, args[1]);
      break;
    }
    case "doze": {
      // @doze id, and @doze id off to wake them.
      const on = args[1] !== "off";
      if (state.stage.chars[args[0]]) state.stage.chars[args[0]].doze = on;
      actors.get(args[0])?.player.setAway(on);
      break;
    }
    case "move": {
      const a = actors.get(args[0]);
      if (!a) break;
      const to = positionX(opts.pos);
      const from = a.x;
      const duration = state.skip ? 0 : Number(opts.duration ?? 500);
      if (state.stage.chars[args[0]]) state.stage.chars[args[0]].pos = opts.pos;
      const start = performance.now();
      const tick = (now) => {
        const k = duration ? clamp((now - start) / duration, 0, 1) : 1;
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        placeActor(a, from + (to - from) * e, state.stage.chars[args[0]] ?? {});
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      break;
    }
    case "camera":
      setCamera(args[0] === "reset" ? null : opts, state.skip);
      break;
    case "shake":
      if (!state.skip) shake(Number(opts.strength ?? 1), Number(opts.duration ?? 400));
      break;
    case "flash":
      if (!state.skip) flash(opts.color ?? "#fff", Number(opts.duration ?? 400));
      break;
    case "cg":
      setCg(args[0], state.skip ? 0 : fade ?? 600);
      break;
    case "wait":
      if (!state.skip) await sleep(Number(args[0] ?? 500));
      break;
    default:
      console.warn(`[galgame] ${step.file}:${step.line} unknown command @${name}`);
  }
  return token === runToken;
}

async function run() {
  const token = ++runToken;
  clearTimeout(autoTimer);
  for (let guard = 0; guard < 10000; guard++) {
    const sc = scene();
    if (!sc) return showProblem(t.noScene(state.scene));
    const step = sc.steps[state.pc];
    if (!step) {
      // A scene that ends without -> or @end goes on to the next one in the files.
      const next = story.order[story.order.indexOf(state.scene) + 1];
      if (!next) return showEnding({ id: "end", title: "" });
      goto(next);
      continue;
    }
    switch (step.t) {
      case "say":
        return say(step);
      case "menu":
        return showMenu(step);
      case "end":
        return showEnding(step);
      case "set":
        assign(step.assignment, state.vars);
        state.pc++;
        break;
      case "if":
        if (evaluate(step.when, state.vars)) goto(step.target);
        else state.pc++;
        break;
      case "jump":
        if (!goto(step.target)) return showProblem(t.noScene(step.target));
        break;
      case "cmd":
        if (!(await command(step, token))) return;
        state.pc++;
        break;
    }
  }
}

function lineKey(step) {
  return `${step.file}:${step.line}`;
}

async function say(step) {
  state.mode = "play";
  const info = step.who ? cast[step.who] : undefined;
  const name = step.who ?? "";
  if (step.who && step.expr && state.stage.chars[step.who]) {
    state.stage.chars[step.who].expr = step.expr;
    actors.get(step.who)?.player.setExpression(step.expr === "neutral" ? null : step.expr);
  }
  focus(step.who);
  nameEl.textContent = name;
  nameEl.style.setProperty("--who", info?.color ?? "var(--gal-accent)");
  nameEl.classList.toggle("empty", !name);
  box.classList.toggle("narration", !step.who);
  menuEl.replaceChildren();
  const { plain, pauses } = splitPauses(step.text);
  state.log.push({ name, text: plain, voice: step.voice, who: step.who, color: info?.color });
  if (state.log.length > 200) state.log.shift();
  const wasSeen = seen.has(lineKey(step));
  seen.add(lineKey(step));
  seenDirty = true;
  if (state.skip && !wasSeen && !config.skipUnread) setSkip(false);
  const voice = playVoice(step.who, step.voice);
  await typeText(plain, pauses);
  if (state.skip) return setTimeout(() => state.skip && next(), 60);
  if (state.auto) {
    await voice;
    scheduleAuto(plain);
  }
}

function typeText(text, pauses) {
  textEl.textContent = "";
  nextEl.classList.remove("shown");
  const chars = [...text];
  const fast = state.skip || config.textSpeed >= 100;
  return new Promise((resolve) => {
    let i = 0;
    let timer;
    const finish = () => {
      clearTimeout(timer);
      textEl.textContent = text;
      nextEl.classList.add("shown");
      typing = null;
      resolve();
    };
    typing = { finish };
    if (fast) return finish();
    const step = () => {
      i++;
      textEl.textContent = chars.slice(0, i).join("");
      if (i >= chars.length) return finish();
      const pause = pauses.find((p) => p.at === i);
      timer = setTimeout(step, (pause?.ms ?? 0) + 1000 / config.textSpeed);
    };
    timer = setTimeout(step, 1000 / config.textSpeed);
  });
}

function scheduleAuto(text) {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    if (state.auto && state.mode === "play" && !typing && !waitingVoice && !overlay.childElementCount) next();
  }, config.autoDelay + [...text].length * 25);
}

function next() {
  if (state.mode !== "play") return;
  if (typing) return typing.finish();
  stopVoices();
  state.pc++;
  run();
}

function showMenu(step) {
  state.mode = "menu";
  setSkip(false);
  focus(null);
  const options = step.options.filter((o) => !o.when || evaluate(o.when, state.vars));
  menuEl.replaceChildren(
    ...options.map((o) =>
      $(
        "button",
        {
          class: "gal-choice" + (seen.has(`${lineKey(o)}:chosen`) ? " chosen" : ""),
          type: "button",
          onclick: (e) => {
            e.stopPropagation();
            choose(o);
          },
        },
        o.text,
      ),
    ),
  );
}

function choose(option) {
  menuEl.replaceChildren();
  seen.add(`${lineKey(option)}:chosen`);
  seenDirty = true;
  state.log.push({ name: "", text: `▸ ${option.text}`, choice: true });
  for (const effect of option.effects) assign(effect, state.vars);
  state.mode = "play";
  if (goto(option.target)) run();
  else showProblem(t.noScene(option.target));
}

function showEnding(step) {
  state.mode = "ending";
  setAuto(false);
  setSkip(false);
  stopVoices();
  endings.add(step.id);
  store.set("endings", [...endings]);
  ui.classList.remove("playing");
  const card = $(
    "div",
    { class: "gal-ending" },
    $("div", { class: "gal-ending-mark" }, "END"),
    step.title ? $("div", { class: "gal-ending-title" }, step.title) : undefined,
    credits(),
    $("button", { class: "gal-button", type: "button", onclick: () => toTitle() }, t.backToTitle),
  );
  openOverlay(card, { modal: true }).classList.add("ending");
}

function showProblem(message) {
  console.warn(`[galgame] ${message}`);
  textEl.textContent = message;
  nameEl.classList.add("empty");
}

// ---------------------------------------------------------------------------
// Auto, skip, hide

function setAuto(on) {
  state.auto = on;
  quickButtons.auto.classList.toggle("on", on);
  if (on && !typing && state.mode === "play") scheduleAuto("");
}

function setSkip(on) {
  state.skip = on;
  quickButtons.skip.classList.toggle("on", on);
  if (on) {
    stopVoices();
    if (typing) typing.finish();
    else if (state.mode === "play") next();
  }
}

function setHidden(on) {
  state.hidden = on;
  ui.classList.toggle("hidden", on);
}

function quickAction(id) {
  if (id === "auto") setAuto(!state.auto);
  else if (id === "skip") setSkip(!state.skip);
  else if (id === "log") openLog();
  else if (id === "save") openSlots("save");
  else if (id === "load") openSlots("load");
  else if (id === "config") openConfig();
  else if (id === "hide") setHidden(true);
  else if (id === "title") confirmBox(t.confirmTitle, () => toTitle());
}

// ---------------------------------------------------------------------------
// Overlays: title, backlog, save and load, settings

function openOverlay(content, { modal = false, onClose } = {}) {
  const sheet = $("div", { class: "gal-sheet" + (modal ? " modal" : "") }, content);
  sheet.close = () => {
    sheet.remove();
    onClose?.();
  };
  if (!modal) sheet.addEventListener("click", (e) => e.target === sheet && sheet.close());
  overlay.append(sheet);
  return sheet;
}

function closeTopOverlay() {
  const top = overlay.lastElementChild;
  if (top && !top.classList.contains("modal")) top.close();
  return Boolean(top);
}

function panel(title, body, sheetRef) {
  return $(
    "div",
    { class: "gal-panel" },
    $("div", { class: "gal-panel-head" }, $("h2", {}, title), $("button", { class: "gal-close", type: "button", "aria-label": t.close, onclick: () => sheetRef.sheet?.close() }, "✕")),
    body,
  );
}

function openLog() {
  const ref = {};
  const list = $(
    "div",
    { class: "gal-log" },
    ...state.log.map((entry) =>
      $(
        "div",
        { class: "gal-log-row" + (entry.choice ? " choice" : "") },
        $("div", { class: "gal-log-name", style: entry.color ? `color:${entry.color}` : undefined }, entry.name),
        $("div", { class: "gal-log-text" }, entry.text),
        entry.voice ? $("button", { class: "gal-log-voice", type: "button", "aria-label": t.replay, onclick: () => playVoice(entry.who, entry.voice) }, "♪") : undefined,
      ),
    ),
  );
  ref.sheet = openOverlay(panel(t.log, list, ref));
  list.scrollTop = list.scrollHeight;
}

function snapshot() {
  const current = scene()?.steps[state.pc];
  return {
    time: Date.now(),
    scene: state.scene,
    pc: state.pc,
    vars: state.vars,
    stage: state.stage,
    log: state.log.slice(-60),
    preview: { text: current?.t === "say" ? splitPauses(current.text).plain : "", name: current?.who ?? "", bg: state.stage.bg },
  };
}

async function restore(data) {
  runToken++;
  stopVoices();
  setAuto(false);
  setSkip(false);
  closeAllOverlays();
  state.scene = data.scene;
  state.pc = data.pc;
  state.vars = structuredClone(data.vars ?? {});
  state.log = data.log ?? [];
  await applyStage(data.stage ?? {});
  showGameUi();
  run();
}

async function applyStage(stage) {
  setLight(stage.light ?? "");
  setBg(stage.bg ?? "", 0, true);
  setCg(stage.cg ?? "", 0);
  weather.set(stage.weather ?? "", 1);
  state.stage.weather = stage.weather ?? "";
  setLoop("bgm", stage.bgm ?? "", { fade: 300 });
  setLoop("bgs", stage.bgs ?? "", { fade: 300 });
  for (const id of Object.keys(state.stage.chars)) if (!stage.chars?.[id]) hideActor(id, 0, true);
  state.stage.chars = {};
  for (const [id, c] of Object.entries(stage.chars ?? {})) await showActor(id, c, true);
  setCamera(stage.camera ?? null, true);
}

function slotsData() {
  return store.get("slots", {});
}

function openSlots(mode) {
  const ref = {};
  const slots = slotsData();
  const grid = $("div", { class: "gal-slots" });
  const draw = () => {
    grid.replaceChildren(
      ...Array.from({ length: 9 }, (_, i) => {
        const s = slots[i];
        return $(
          "button",
          {
            class: "gal-slot" + (s ? "" : " empty"),
            type: "button",
            disabled: mode === "load" && !s,
            onclick: () => {
              if (mode === "save") {
                const write = () => {
                  slots[i] = snapshot();
                  store.set("slots", slots);
                  draw();
                };
                if (s) confirmBox(t.overwrite, write);
                else write();
              } else if (s) {
                restore(s);
              }
            },
          },
          $("div", { class: "gal-slot-pic", style: s?.preview?.bg ? `background-image:url("${asset("bg", s.preview.bg, ".webp")}")` : undefined }),
          $(
            "div",
            { class: "gal-slot-info" },
            $("div", { class: "gal-slot-no" }, `${t.slot} ${i + 1}`),
            $("div", { class: "gal-slot-time" }, s ? new Date(s.time).toLocaleString(lang) : t.empty),
            $("div", { class: "gal-slot-text" }, s ? `${s.preview?.name ? s.preview.name + "：" : ""}${s.preview?.text ?? ""}` : ""),
          ),
        );
      }),
    );
  };
  draw();
  ref.sheet = openOverlay(panel(mode === "save" ? t.save : t.load, grid, ref));
}

function openConfig() {
  const ref = {};
  const row = (label, key, min, max, step, format = (v) => v) => {
    const value = $("span", { class: "gal-config-value" }, String(format(config[key])));
    const input = $("input", { type: "range", min, max, step, value: config[key] });
    input.addEventListener("input", () => {
      config[key] = Number(input.value);
      value.textContent = String(format(config[key]));
      store.set("config", config);
      for (const [ch, audio] of Object.entries(channels)) if (audio) audio.volume = clamp(Number(audio.dataset.level) * config.bgm, 0, 1);
    });
    return $("label", { class: "gal-config-row" }, $("span", {}, label), input, value);
  };
  const pct = (v) => `${Math.round(v * 100)}%`;
  const skipUnread = $("input", { type: "checkbox", checked: config.skipUnread });
  skipUnread.addEventListener("change", () => {
    config.skipUnread = skipUnread.checked;
    store.set("config", config);
  });
  const body = $(
    "div",
    { class: "gal-config" },
    row(t.textSpeed, "textSpeed", 10, 100, 5, (v) => (v >= 100 ? t.instant : v)),
    row(t.autoDelay, "autoDelay", 300, 4000, 100, (v) => `${(v / 1000).toFixed(1)}s`),
    row(t.bgmVolume, "bgm", 0, 1, 0.05, pct),
    row(t.seVolume, "se", 0, 1, 0.05, pct),
    row(t.voiceVolume, "voice", 0, 1, 0.05, pct),
    $("label", { class: "gal-config-row check" }, $("span", {}, t.skipUnread), skipUnread),
  );
  ref.sheet = openOverlay(panel(t.config, body, ref));
}

function confirmBox(message, yes) {
  const ref = {};
  ref.sheet = openOverlay(
    $(
      "div",
      { class: "gal-panel small" },
      $("p", {}, message),
      $(
        "div",
        { class: "gal-row" },
        $("button", { class: "gal-button ghost", type: "button", onclick: () => ref.sheet.close() }, t.cancel),
        $("button", { class: "gal-button", type: "button", onclick: () => (ref.sheet.close(), yes()) }, t.ok),
      ),
    ),
  );
}

function closeAllOverlays() {
  overlay.replaceChildren();
}

function credits() {
  const lines = [...(game.credits ?? [])];
  return lines.length ? $("div", { class: "gal-credits" }, ...lines.map((l) => $("div", {}, l))) : undefined;
}

function showGameUi() {
  ui.classList.add("playing");
  setHidden(false);
}

async function newGame(at) {
  runToken++;
  closeAllOverlays();
  state.vars = initialVars();
  state.log = [];
  await applyStage({});
  goto(at && story.scenes[at] ? at : game.start && story.scenes[game.start] ? game.start : story.order[0]);
  showGameUi();
  run();
}

function toTitle() {
  runToken++;
  state.mode = "title";
  setAuto(false);
  setSkip(false);
  stopVoices();
  ui.classList.remove("playing");
  closeAllOverlays();
  for (const id of Object.keys(state.stage.chars)) hideActor(id, 300);
  setCamera(null);
  setCg("");
  setLight(game.titleLight ?? "");
  setBg(game.titleBackground ?? "", 600);
  weather.set(game.titleWeather ?? "", 1);
  setLoop("bgm", game.titleMusic ?? "", { fade: 800 });
  setLoop("bgs", "", {});
  const slots = slotsData();
  const latest = Object.values(slots).sort((a, b) => b.time - a.time)[0];
  const start = (fn) => () => {
    unlockAudio();
    fn();
  };
  const menu = $(
    "div",
    { class: "gal-title" },
    $("div", { class: "gal-title-name" }, game.title ?? ""),
    game.subtitle ? $("div", { class: "gal-title-sub" }, game.subtitle) : undefined,
    $(
      "div",
      { class: "gal-title-menu" },
      $("button", { class: "gal-title-item", type: "button", onclick: start(() => newGame()) }, t.start),
      latest ? $("button", { class: "gal-title-item", type: "button", onclick: start(() => restore(latest)) }, t.continue) : undefined,
      $("button", { class: "gal-title-item", type: "button", onclick: start(() => openSlots("load")) }, t.load),
      $("button", { class: "gal-title-item", type: "button", onclick: () => openConfig() }, t.config),
    ),
    endings.size ? $("div", { class: "gal-title-endings" }, t.endingsSeen(endings.size)) : undefined,
    $("div", { class: "gal-title-credits" }, ...(game.credits ?? []).map((c) => $("span", {}, c))),
  );
  openOverlay(menu, { modal: true });
}

// ---------------------------------------------------------------------------
// Input

screen.addEventListener("click", () => {
  if (overlay.childElementCount) return;
  if (state.hidden) return setHidden(false);
  if (state.skip) return setSkip(false);
  unlockAudio();
  next();
});
screen.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (overlay.childElementCount) return closeTopOverlay();
  if (state.mode === "play" || state.mode === "menu") setHidden(!state.hidden);
});
screen.addEventListener(
  "wheel",
  (e) => {
    if (overlay.childElementCount || state.mode === "title") return;
    if (e.deltaY < 0) openLog();
    else next();
  },
  { passive: true },
);
addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!closeTopOverlay() && state.mode !== "title" && state.mode !== "ending") openConfig();
    return;
  }
  if (overlay.childElementCount || state.mode === "title") return;
  if (e.key === "Control" && !e.repeat) setSkip(true);
  else if (e.key === " " || e.key === "Enter") (e.preventDefault(), state.hidden ? setHidden(false) : next());
  else if (e.key === "a" || e.key === "A") setAuto(!state.auto);
  else if (e.key === "h" || e.key === "H") setHidden(!state.hidden);
  else if (e.key === "l" || e.key === "L" || e.key === "ArrowUp") openLog();
});
addEventListener("keyup", (e) => {
  if (e.key === "Control") setSkip(false);
});

// ---------------------------------------------------------------------------
// For playtests and tools: window.galgame reads the state and drives the game.
// ?scene=name starts that scene at once, with the variables game.json starts with.

window.galgame = {
  state,
  story,
  problems: story.problems,
  next,
  start: (at) => (unlockAudio(), newGame(at)),
  choose: (i) => {
    const sc = scene();
    const step = sc?.steps[state.pc];
    if (step?.t !== "menu") return false;
    const options = step.options.filter((o) => !o.when || evaluate(o.when, state.vars));
    if (!options[i]) return false;
    choose(options[i]);
    return true;
  },
  /** Where the story is: the scene, the line it shows and its choices. */
  where: () => {
    const step = scene()?.steps[state.pc];
    return {
      mode: state.mode,
      scene: state.scene,
      file: step?.file,
      line: step?.line,
      text: step?.t === "say" ? splitPauses(step.text).plain : undefined,
      choices: step?.t === "menu" ? step.options.filter((o) => !o.when || evaluate(o.when, state.vars)).map((o) => o.text) : undefined,
    };
  },
};

if (params.get("scene")) newGame(params.get("scene"));
else toTitle();
