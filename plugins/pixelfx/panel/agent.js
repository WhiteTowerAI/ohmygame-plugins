// The panel's assistant: the person's model, run by the app with the
// plugin's own tools (host.assistant.session keeps the conversation as turns
// and the model chosen), drawn as pixelfx's AI drawer was
// (gallery/index.html #agent-drawer, MIT, see lib/LICENSE). The app's history
// undoes each change a tool made, so the drawer has no undo of its own. The
// system prompt and the tool steps are plain functions, which tests run;
// createDrawer draws them.

/** What the assistant is told about its job, with what the panel shows now. */
export function systemPrompt(context) {
  return [
    "You are the assistant of the Pixel Effects panel in OhMyGame, a pixel art VFX and game sound expert. You make and tune pixelfx effects and their sounds through the panel's tools, which work on the project's pixelfx/ folder while the person watches.",
    "",
    "How to work:",
    "- Use the tools; never only describe code. Look before writing: find_effects and read_effect show how the built-in effects are made.",
    "- Settings first: show_effect with settings (palette, seed, fps, duration, size, flip, options) changes a look without code.",
    "- Built-in effects are read-only. copy_effect puts one in the project; write_effect writes a project effect whole and returns its check. Fix every error it names, and the warnings that matter.",
    "- An effect is one ES module: `export const meta = { name, desc, tags, size, origin, duration, loop, fps, options }` and `export function draw(p, t, o)` (pure in t) or `export function create(o)` returning { update(dt), draw(p) }. Import from \"../../core/index.js\". Never Math.random() or Date: randomness comes from o.seed. One-shots end empty at t = duration; loops match at both ends.",
    "- Sound: write_sfx writes pixelfx/sfx/<category>/<name>.js, which imports from \"../../sfx-core/index.js\" and exports `variants`, then renders each to a WAV. read_sfx first gives the effect's length and, for an act, its length and when its hits land as it plays; line the attacks up with them. Make about three variants that differ clearly. read_sfx shows the current script and variants.",
    "- make_sfx_with_model costs the person money: use it only when they ask for a model-made sound.",
    "- A picture with a message is a contact sheet of the effect as the panel plays it now: its frames in order, left to right, then top to bottom. Use it to judge the look.",
    "- Keep answers short: say what you changed and what to try next. Each change can be undone from the app's history.",
    "",
    "The panel now:",
    context,
  ].join("\n");
}

/** A tool step in a few words: the tool, and the effect or format it's about. */
export function toolLabel(name, input) {
  const short = String(name ?? "").replace(/^.*__/, "");
  const about = input && typeof input === "object" ? (input.effect ?? input.query ?? input.format ?? "") : "";
  return about ? `${short} · ${String(about).slice(0, 60)}` : short;
}

/** The first line of a tool's answer worth showing: an error, or what it says it did. */
export function toolSummary(result) {
  if (typeof result !== "string" || !result) return "";
  try {
    const value = JSON.parse(result);
    if (value && typeof value === "object") {
      if (Array.isArray(value.errors) && value.errors.length) return value.errors[0];
      if (value.note) return value.note;
      if (value.path) return value.path;
    }
  } catch {
    // Plain text.
  }
  return result.split("\n")[0].slice(0, 160);
}

/** A tool's answer laid out to read: JSON indented, anything else as it is. */
export function readable(result) {
  const text = String(result ?? "");
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

// ---------------------------------------------------------------------------
// The drawer.

/**
 * Draws the assistant in `root`. `context()` gives what the panel shows now,
 * in English; `target()` the effect's id for the drawer's head;
 * `snapshot()` a picture of the effect for a model that reads images, or
 * undefined.
 */
export function createDrawer({ host, t, el, root, context, target, snapshot = async () => undefined, onBusy = () => {} }) {
  const head = el("div", { className: "agent-head" }, [
    el("div", { className: "agent-title" }, [el("h3", { textContent: t.agent.title }), el("div", { className: "agent-sub" })]),
    el("div", { className: "agent-head-actions" }, [
      el("button", { type: "button", className: "ctrl-btn btn-xs agent-new", textContent: t.agent.newChat }),
      el("button", { type: "button", className: "ctrl-btn btn-xs agent-close", textContent: t.agent.close }),
    ]),
  ]);
  const chips = el(
    "div",
    { className: "agent-quick-chips" },
    t.agent.chips.map(([label, prompt]) => {
      const chip = el("button", { type: "button", className: "ctrl-btn q-chip", textContent: label, title: prompt });
      chip.dataset.prompt = prompt;
      return chip;
    }),
  );
  const list = el("div", { className: "agent-msgs px-sunken", role: "log", ariaLive: "polite" });
  const input = el("textarea", { className: "ctrl-input px-sunken agent-input", rows: 3, placeholder: t.agent.placeholder, ariaLabel: t.agent.placeholder });
  const send = el("button", { type: "button", className: "primary-btn agent-send", textContent: t.agent.send });
  const model = el("select", { className: "ctrl-select agent-model", ariaLabel: t.agent.model });
  const look = el("input", { type: "checkbox", checked: true });
  const lookLabel = el("label", { className: "agent-look", title: t.agent.lookHint }, [look, el("span", { textContent: t.agent.look })]);
  // The model and the picture beside Send, so choosing them adds no row.
  const form = el("form", { className: "agent-input-bar" }, [input, el("div", { className: "agent-input-foot" }, [model, lookLabel, send])]);
  root.replaceChildren(head, chips, list, form);

  const chat = host.assistant?.session ? host.assistant.session({ system: () => systemPrompt(context()), maxTokens: 8192 }) : undefined;
  // Whether the drawer has opened, so the conversation is read only once it's wanted.
  let started = false;
  // A message being made ready, its picture drawn, before the session takes it: nothing else starts meanwhile.
  let preparing = false;

  const updateTarget = () => {
    const sub = $(".agent-sub");
    sub.textContent = sub.title = target() ?? "";
  };
  function $(selector) {
    return root.querySelector(selector);
  }

  function drawItem(item) {
    if (item.kind === "text") return el("div", { className: "agent-text", textContent: item.text });
    const state = !item.done ? "running" : item.error ? "failed" : "ok";
    const mark = { running: "…", failed: "✕", ok: "✓" }[state];
    const summary = el("summary", {}, [el("span", { className: "tool-mark", textContent: mark }), el("span", { className: "tool-name", textContent: toolLabel(item.name, item.input) })]);
    const detail = item.done ? el("pre", { className: "tool-result", textContent: item.stopped ? t.agent.stoppedTool : readable(item.result).slice(0, 4000) }) : null;
    const step = el("details", { className: `agent-tool ${state}` }, [summary, detail]);
    const brief = item.done && !item.stopped ? toolSummary(item.result) : "";
    if (brief && item.error) step.append(el("div", { className: "tool-brief", textContent: brief }));
    return step;
  }

  function drawTurn(turn, pending = false) {
    if (turn.role === "user") return el("div", { className: "agent-msg user", textContent: turn.text });
    const kids = turn.items.map(drawItem);
    if (pending && !turn.items.some((item) => item.kind === "tool" && !item.done)) kids.push(el("div", { className: "agent-thinking", textContent: t.agent.thinking }));
    if (turn.stopped) kids.push(el("div", { className: "agent-foot", textContent: turn.stopped === "user" ? t.agent.stopped : turn.stopped === "steps" ? t.agent.tooManySteps : t.agent.cutShort }));
    const msg = el("div", { className: `agent-msg assistant${turn.error ? " err" : ""}` }, kids);
    if (turn.error) msg.append(el("div", { className: "agent-error", textContent: turn.error }));
    return msg;
  }

  /** The models to choose from: the default first, named after the model it is now. */
  function drawModels(state) {
    const fallback = state.models.find((item) => item.default) ?? state.models[0];
    const options = [
      el("option", { value: "", textContent: fallback ? t.agent.defaultModel(fallback.name) : t.agent.defaultModel("") }),
      ...state.models.map((item) => el("option", { value: JSON.stringify([item.provider, item.id]), textContent: item.name })),
    ];
    const value = state.model ? JSON.stringify([state.model.provider, state.model.id]) : "";
    const same = model.options.length === options.length && [...model.options].every((option, index) => option.value === options[index].value && option.textContent === options[index].textContent);
    if (!same) model.replaceChildren(...options);
    model.value = value;
  }

  function draw() {
    updateTarget();
    const state = chat?.state;
    const status = state?.status ?? "error";
    const running = status === "running";
    const notice =
      !chat ? t.agent.unavailable(t.agent.tooOld)
      : status === "no-model" ? t.agent.noModel
      : status === "error" ? t.agent.unavailable(state.error)
      : status === "loading" ? t.agent.loading
      : "";
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    const nodes = (state?.turns ?? []).map((turn) => drawTurn(turn));
    if (state?.live) nodes.push(drawTurn(state.live, true));
    if (!nodes.length) nodes.push(el("div", { className: "agent-msg assistant hint", textContent: notice || `${t.agent.empty} ${t.agent.undoNote}` }));
    else if (notice && status !== "loading") nodes.push(el("div", { className: "agent-msg assistant hint", textContent: notice }));
    // A clear that failed leaves the conversation as it was, and says so.
    if (state?.error && status === "ready") nodes.push(el("div", { className: "agent-msg assistant hint", textContent: t.agent.unavailable(state.error) }));
    list.replaceChildren(...nodes);
    if (atBottom || running) list.scrollTop = list.scrollHeight;
    const ready = status === "ready" && !preparing;
    send.textContent = running ? t.agent.stop : t.agent.send;
    send.classList.toggle("stop", running);
    send.disabled = !ready && !running;
    input.disabled = !ready && !running;
    for (const chip of chips.children) chip.disabled = !ready;
    $(".agent-new").disabled = !state?.canClear || preparing;
    if (state) drawModels(state);
    model.disabled = !state?.models.length || running || preparing;
    lookLabel.hidden = !state?.using?.images;
  }

  async function run(text) {
    if (!chat || preparing || chat.state.status !== "ready" || !text.trim()) return;
    input.value = "";
    preparing = true;
    onBusy(true);
    draw();
    try {
      // A model that reads images sees the effect as it plays now, unless the person turned that off.
      const picture = chat.state.using?.images && look.checked ? await snapshot().catch(() => undefined) : undefined;
      preparing = false;
      await chat.send(text, picture ? { images: [{ data: picture }] } : {});
    } finally {
      preparing = false;
      onBusy(false);
      draw();
    }
  }

  chat?.subscribe(draw);
  // A panel's page can't submit forms, so the button answers its own click.
  send.addEventListener("click", () => {
    if (chat?.state.status === "running") chat.stop();
    else void run(input.value);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (chat?.state.status !== "running") void run(input.value);
    }
  });
  chips.addEventListener("click", (event) => {
    const chip = event.target.closest(".q-chip");
    if (chip && !chip.disabled) void run(chip.dataset.prompt);
  });
  model.addEventListener("change", () => {
    const value = model.value ? JSON.parse(model.value) : undefined;
    void chat?.setModel(value ? { provider: value[0], id: value[1] } : undefined).catch(() => draw());
  });
  $(".agent-new").addEventListener("click", () => void chat?.clear());
  // A model set up in Settings, or a load that failed, is picked up when the person comes back to the panel.
  window.addEventListener("focus", () => {
    const status = chat?.state.status;
    if (started && (status === "no-model" || status === "error")) void chat.load();
  });

  return {
    closeButton: $(".agent-close"),
    /** Reads the conversation the first time the drawer opens, and looks for a model again while there was none. */
    open() {
      const status = chat?.state.status;
      if (chat && (!started || status === "no-model" || status === "error")) void chat.load();
      started = true;
      draw();
      input.focus();
    },
    refresh: updateTarget,
    /** Puts `text` in the box for the person to send or change; while it loads, the box keeps it for then. */
    prefill(text) {
      const status = chat?.state.status;
      if (!chat || status === "running" || status === "no-model" || status === "error" || preparing) return;
      input.value = text;
      input.focus();
    },
    get running() {
      return chat?.state.status === "running";
    },
  };
}
