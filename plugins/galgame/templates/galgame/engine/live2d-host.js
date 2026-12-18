// Single-file HTML Live2D host for Galgame runtime.
// Loads self-contained *_live2d.html players inside transparent same-origin iframes,
// hides the standalone viewer chrome, drives requestAnimationFrame only while on stage,
// and exposes the same actor/player interface as LivLiv & sprite actors.

const EMBED_CSS = `
html, body { background: transparent !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }
.top-bar, .side-panel, .stage-hint, .stage-glow, .stage-tint, .loading-overlay, #overlay-canvas { display: none !important; }
.app-shell { width: 100vw !important; height: 100vh !important; display: block !important; }
.workspace { display: block !important; padding: 0 !important; margin: 0 !important; gap: 0 !important; width: 100vw !important; height: 100vh !important; }
.stage-container { width: 100vw !important; height: 100vh !important; background: none !important; border: 0 !important;
  box-shadow: none !important; border-radius: 0 !important; cursor: default !important; }
`;

const PAD = 18;
const CANVAS_W = 1536;
const CANVAS_H = 2048;
const FACE_PX = 54;
const EYE_LINE = 455;
const BOTTOM_FADE = 0.16;

export const HTML_LIVE2D_EXPRESSIONS = [
  "normal",
  "smile",
  "happy",
  "shy",
  "surprised",
  "sad",
  "angry",
  "wink",
  "closed",
  "talk",
];

export function isHtmlLive2D(modelPath) {
  return Boolean(modelPath && /\.html?$/i.test(String(modelPath)));
}

function hasOldWholeBodyBreath(win) {
  try {
    return Array.prototype.some.call(win.document.scripts, (s) => /breathVal\s*\*\s*11\.5/.test(s.textContent || ""));
  } catch {
    return false;
  }
}

function buildMaskGradient(topFade, bottomFade) {
  const stops = [];
  if (topFade > 0) {
    stops.push("transparent 0%", `black ${(topFade * 100).toFixed(1)}%`);
  } else {
    stops.push("black 0%");
  }
  if (bottomFade > 0) {
    stops.push(`black ${((1 - bottomFade) * 100).toFixed(1)}%`, "transparent 100%");
  } else {
    stops.push("black 100%");
  }
  return `linear-gradient(to bottom, ${stops.join(", ")})`;
}

// Shared rAF driver for all visible HTML Live2D actors.
const liveActors = new Set();
let driverRunning = false;
let lastDriverTime = 0;

function startDriver() {
  if (driverRunning) return;
  driverRunning = true;
  lastDriverTime = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - lastDriverTime) / 1000));
    lastDriverTime = now;
    for (const a of liveActors) {
      if (!a.shown) continue;
      a._drive(dt, now);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function createHtmlLive2DActor(id, info, { charsLayer, W, H, state, clamp, playSpriteAct }) {
  const l2d = info.live2d ?? {};
  const fit = l2d.fit ?? { eye: 510, mouth: 625 };
  const eyeMouth = Math.max(40, (fit.mouth ?? 625) - (fit.eye ?? 510));
  const faceScale = Number(l2d.faceScale ?? 1);
  const eyeOffset = Number(l2d.eyeOffset ?? 0);
  const scale = (FACE_PX * faceScale) / eyeMouth;
  const dispW = CANVAS_W * scale;
  const dispH = CANVAS_H * scale;
  const baseTop = EYE_LINE + eyeOffset - (fit.eye ?? 510) * scale;

  const wrap = document.createElement("div");
  wrap.className = "gal-char gal-l2d";
  wrap.style.width = `${W}px`;
  wrap.style.height = `${H}px`;
  if (Number.isFinite(l2d.z)) wrap.style.setProperty("--l2d-z", String(l2d.z));

  const pos = document.createElement("div");
  pos.className = "gal-l2d-pos";

  const anim = document.createElement("div");
  anim.className = "gal-l2d-anim";

  const crop = document.createElement("div");
  crop.className = "gal-l2d-crop";
  crop.style.width = `${Math.round(dispW)}px`;
  crop.style.height = `${Math.round(dispH)}px`;
  const mask = buildMaskGradient(Number(l2d.topFade ?? 0), BOTTOM_FADE);
  crop.style.webkitMaskImage = mask;
  crop.style.maskImage = mask;

  const frame = document.createElement("iframe");
  frame.className = "gal-l2d-frame";
  frame.setAttribute("title", id);
  frame.setAttribute("scrolling", "no");
  frame.setAttribute("tabindex", "-1");
  frame.setAttribute("aria-hidden", "true");
  frame.style.width = `${Math.round(dispW + PAD * 2)}px`;
  frame.style.height = `${Math.round(dispH + PAD * 2)}px`;
  frame.style.left = `${-PAD}px`;
  frame.style.top = `${-PAD}px`;

  crop.append(frame);
  anim.append(crop);
  pos.append(anim);
  wrap.append(pos);
  charsLayer.append(wrap);

  const view = { x: 0, y: Number(info.y ?? 0), zoom: Number(info.scale ?? 1), fit: info.fit ?? "knee" };
  let win = null;
  let rafQ = [];
  let vts = 0;
  let isReady = false;
  let mouthHeld = false;
  let voiceAudio = null;

  const getApi = () => {
    if (!isReady || !win) return null;
    try {
      return win.L2D || null;
    } catch {
      return null;
    }
  };

  const setMouth = (v) => {
    const L = getApi();
    if (!L) return;
    try {
      if (v == null) {
        if (!mouthHeld) return;
        if (L.setMouthOpen) {
          L.setMouthOpen(null);
          mouthHeld = false;
        } else if (L.params) {
          L.params.mouthOpen = 0;
        }
        return;
      }
      const clamped = clamp(v, 0, 1);
      if (!mouthHeld) {
        if (L.setMouthOpen) L.setMouthOpen(clamped);
        else L.setParam?.("mouthOpen", clamped);
        mouthHeld = true;
      } else if (L.params) {
        L.params.mouthOpen = clamped;
      }
    } catch {}
  };

  const applyView = () => {
    const cx = W * 0.5 + view.x * W * 0.5;
    const left = cx - dispW * 0.5;
    const top = baseTop - view.y * H * 0.35;
    const z = Number.isFinite(view.zoom) && view.zoom > 0 ? view.zoom : 1;
    pos.style.left = `${left.toFixed(1)}px`;
    pos.style.top = `${top.toFixed(1)}px`;
    pos.style.transform = z !== 1 ? `scale(${z.toFixed(3)})` : "";
  };

  const setExpression = (expr) => {
    const L = getApi();
    if (!L) return;
    const defaultExpr = l2d.defaultExpr || "normal";
    let targetExpr = defaultExpr;
    let motion = null;
    if (expr && expr !== "neutral") {
      if (l2d.keepEyesOpen) {
        targetExpr = defaultExpr;
        if ((expr === "happy" || expr === "smile") && !l2d.noNodMotion) motion = "nod";
        else if (expr === "surprised") motion = "tilt";
      } else {
        const alias = {
          normal: "normal",
          smile: "normal",
          happy: "normal",
          shy: "shy",
          surprised: "normal",
          sad: "normal",
          angry: "normal",
          wink: "wink",
          closed: "closed",
          talk: "talk",
        };
        targetExpr = alias[expr] ?? expr;
      }
    }
    try {
      if (!L.setExpression?.(targetExpr)) L.setExpression?.(defaultExpr);
      if (motion && L.playMotion) L.playMotion(motion);
      mouthHeld = false;
    } catch {}
  };

  const act = (name, strength = 1) => {
    const L = getApi();
    if (L?.playMotion) {
      try {
        if (name === "nod" && !l2d.noNodMotion) {
          L.playMotion("nod");
          return;
        }
        if (name === "tilt") {
          L.playMotion("tilt");
          return;
        }
      } catch {}
    }
    playSpriteAct(anim, name, strength);
  };

  const speech = {
    busy: false,
    volume: 1,
    unlock() {},
    stop() {
      if (voiceAudio) {
        voiceAudio.pause();
        voiceAudio = null;
      }
      this.busy = false;
      setMouth(null);
    },
    say(url, { onEnd, onFail } = {}) {
      this.stop();
      const audio = new Audio(url);
      audio.volume = clamp(this.volume, 0, 1);
      voiceAudio = audio;
      this.busy = true;
      const done = (cb) => () => {
        if (voiceAudio === audio) {
          voiceAudio = null;
          this.busy = false;
          setMouth(null);
        }
        cb?.();
      };
      audio.onended = done(onEnd);
      audio.onerror = done(onFail);
      audio.play().catch(done(onFail));
    },
  };

  const actor = {
    id,
    type: "html-live2d",
    canvas: wrap,
    player: {
      view,
      toggles: {},
      setExpression,
      act,
      lookAt() {},
      setAway() {},
      setTuning() {},
      setToggles() {},
      setTimeOfDay(tod) {
        const L = getApi();
        try {
          L?.setTimeOfDay?.(tod);
        } catch {}
      },
    },
    applyView,
    speech,
    ready: null,
    x: 0,
    shown: false,
    talkUntil: 0,
    talkPhase: Math.random() * Math.PI * 2,
    talkLevel: 0,
    talkVowel: 0,
    talkVowelTarget: 0,
    _drive(dt, now) {
      if (!isReady) return;
      // Procedural mouth open when speaking without recorded audio
      const active = this.shown && !state.skip && (speech.busy || now < this.talkUntil);
      let target = 0;
      if (active) {
        this.talkPhase += dt * 13.8;
        const s = Math.sin(this.talkPhase);
        const breath = Math.sin(this.talkPhase * 0.23) > -0.68 ? 1 : 0;
        const amp = 0.52 + 0.28 * Math.sin(this.talkPhase * 0.41);
        target = s > 0.08 && breath ? clamp(Math.pow(s, 0.9) * amp, 0, 0.85) : 0;
      }
      this.talkLevel += (target - this.talkLevel) * Math.min(1, dt * (target > this.talkLevel ? 18 : 15));
      if (this.talkLevel > 0.02) setMouth(this.talkLevel);
      else if (mouthHeld) setMouth(null);

      if (rafQ.length) {
        vts += Math.max(0, dt) * 1000;
        const q = rafQ;
        rafQ = [];
        for (let i = 0; i < q.length; i++) {
          try {
            q[i](vts);
          } catch {}
        }
      }
    },
  };

  let srcUrl = info.model;
  const qp = [];
  if (l2d.headScale !== undefined && l2d.headScale !== null && Number.isFinite(Number(l2d.headScale)) && Number(l2d.headScale) !== 1) {
    qp.push(`headScale=${encodeURIComponent(Number(l2d.headScale))}`);
  }
  if (l2d.bodyScale !== undefined && l2d.bodyScale !== null && Number.isFinite(Number(l2d.bodyScale)) && Number(l2d.bodyScale) !== 1) {
    qp.push(`bodyScale=${encodeURIComponent(Number(l2d.bodyScale))}`);
  }
  if (qp.length) srcUrl += (srcUrl.includes("?") ? "&" : "?") + qp.join("&");

  actor.ready = new Promise((resolve) => {
    let pollTimer = 0;
    let timeoutTimer = 0;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(pollTimer);
      clearTimeout(timeoutTimer);
      resolve();
    };
    timeoutTimer = setTimeout(finish, 30000);
    frame.addEventListener("load", () => {
      try {
        win = frame.contentWindow;
        const doc = win.document;
        if (!doc.getElementById("gal-l2d-embed")) {
          const st = doc.createElement("style");
          st.id = "gal-l2d-embed";
          st.textContent = EMBED_CSS;
          (doc.head || doc.documentElement).appendChild(st);
        }
        rafQ = [];
        vts = win.performance.now();
        win.requestAnimationFrame = (cb) => {
          rafQ.push(cb);
          return rafQ.length;
        };
        win.cancelAnimationFrame = () => {};
        try {
          win.dispatchEvent(new win.Event("resize"));
        } catch {}
      } catch {
        finish();
        return;
      }
      const poll = () => {
        if (settled) return;
        let ok = false;
        try {
          ok = Boolean(win?.L2D?.ready);
        } catch {
          ok = false;
        }
        if (ok) {
          const L = win.L2D;
          try {
            L.setTimeOfDay?.(0);
          } catch {}
          try {
            L.setExpression?.(l2d.defaultExpr || "normal");
          } catch {}
          const lp = { ...(l2d.lockParams ?? {}) };
          if (l2d.breathLock !== undefined && l2d.breathLock !== null) {
            const old = hasOldWholeBodyBreath(win);
            if (l2d.breathLock === true || (l2d.breathLock === "auto" && old)) lp.breath = 0.5;
            else {
              try {
                L.releaseParam?.("breath");
              } catch {}
            }
          }
          for (const [k, v] of Object.entries(lp)) {
            try {
              L.setParam?.(k, v);
            } catch {}
          }
          isReady = true;
          // Advance 2 frames immediately so the WebGL canvas paints before fade-in.
          actor._drive(1 / 60, performance.now());
          actor._drive(1 / 60, performance.now());
          finish();
          return;
        }
        // Pump queued rAF frames during initialization if player needs them to become ready.
        if (rafQ.length) {
          vts += 16.67;
          const q = rafQ;
          rafQ = [];
          for (let i = 0; i < q.length; i++) {
            try {
              q[i](vts);
            } catch {}
          }
        }
        pollTimer = setTimeout(poll, 80);
      };
      poll();
    });
    frame.src = srcUrl;
  });

  applyView();
  liveActors.add(actor);
  startDriver();
  return actor;
}
