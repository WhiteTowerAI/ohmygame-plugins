// Shared v3 host adapter for the Galgame Characters and Story panels.
// Uses `window.omg` (injected by `/_ohmygame/ui/1/index.js`), native `<omg-dialog>` confirmation modals,
// and lightweight in-panel toasts so both panels run cleanly inside OhMyGame's originless sandboxed iframe.

async function waitOmg() {
  if (globalThis.omg) return globalThis.omg;
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 10));
    if (globalThis.omg) return globalThis.omg;
  }
  throw new Error("OhMyGame UI bridge (window.omg) is not loaded.");
}

function detectLocale() {
  const raw = document.documentElement.lang || navigator.language || "en";
  return /^zh/i.test(raw) ? "zh-CN" : "en";
}

async function blobToBase64(data) {
  let bytes;
  if (data instanceof Uint8Array) bytes = data;
  else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
  else if (data && typeof data.arrayBuffer === "function") bytes = new Uint8Array(await data.arrayBuffer());
  else bytes = new TextEncoder().encode(String(data ?? ""));
  const chunk = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
  }
  return btoa(parts.join(""));
}

let toastBox;
let toastTimer;

function showToast(message, tone = "success") {
  if (!message) return;
  if (!toastBox) {
    toastBox = document.createElement("div");
    toastBox.setAttribute("role", "status");
    toastBox.setAttribute("aria-live", "polite");
    toastBox.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:16px",
      "z-index:999",
      "max-width:min(360px, calc(100vw - 32px))",
      "padding:7px 14px",
      "border-radius:999px",
      "font-size:var(--text-xs, 12px)",
      "font-weight:var(--weight-medium, 500)",
      "box-shadow:var(--shadow-float, 0 8px 24px rgba(0,0,0,0.18))",
      "pointer-events:none",
      "opacity:0",
      "transform:translateY(6px)",
      "transition:opacity 150ms ease, transform 150ms ease",
    ].join(";");
    document.body.append(toastBox);
  }
  const isWarn = tone === "warning" || tone === "bad" || tone === "danger";
  toastBox.style.background = isWarn ? "var(--color-danger, #d94343)" : "var(--color-ink, #18181b)";
  toastBox.style.color = isWarn ? "#ffffff" : "var(--color-on-ink, #ffffff)";
  toastBox.textContent = String(message);
  requestAnimationFrame(() => {
    if (!toastBox) return;
    toastBox.style.opacity = "1";
    toastBox.style.transform = "translateY(0)";
  });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (!toastBox) return;
    toastBox.style.opacity = "0";
    toastBox.style.transform = "translateY(6px)";
  }, 2200);
}

function confirmDialog({ title, message, confirmLabel, cancelLabel, locale }) {
  return new Promise((resolve) => {
    const isZh = locale === "zh-CN";
    const dialog = document.createElement("omg-dialog");
    if (title) dialog.setAttribute("heading", title);
    if (message) dialog.setAttribute("description", message);
    dialog.setAttribute("close-label", cancelLabel || (isZh ? "取消" : "Cancel"));
    dialog.setAttribute("open", "");

    const cancelBtn = document.createElement("omg-button");
    cancelBtn.setAttribute("slot", "footer");
    cancelBtn.setAttribute("variant", "ghost");
    cancelBtn.textContent = cancelLabel || (isZh ? "取消" : "Cancel");

    const okBtn = document.createElement("omg-button");
    okBtn.setAttribute("slot", "footer");
    okBtn.setAttribute("variant", "danger");
    okBtn.textContent = confirmLabel || (isZh ? "确认" : "Confirm");

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      dialog.removeAttribute("open");
      dialog.remove();
      resolve(value);
    };

    cancelBtn.addEventListener("click", () => finish(false));
    okBtn.addEventListener("click", () => finish(true));
    dialog.addEventListener("omg-close", () => finish(false));

    dialog.append(cancelBtn, okBtn);
    document.body.append(dialog);
  });
}

export async function connect() {
  const omg = await waitOmg();
  const locale = detectLocale();
  return {
    locale,
    files: {
      async text(file) {
        const res = await omg.call("galgame_panel_read", { file });
        if (!res?.data?.inProject || !res?.data?.exists) {
          throw new Error(`ENOENT: no such file ${file}`);
        }
        return String(res.data.text ?? "");
      },
      async list(folder) {
        const res = await omg.call("galgame_panel_read", { folder });
        return Array.isArray(res?.data?.files) ? res.data.files : [];
      },
      async read(file) {
        const { type, bytes } = await omg.file(file);
        return new Blob([bytes], { type });
      },
      async write(file, content) {
        if (typeof content === "string") {
          await omg.call("galgame_panel_write", { path: file, text: content });
        } else {
          const base64 = await blobToBase64(content);
          await omg.call("galgame_panel_write", { path: file, base64 });
        }
      },
      async delete(file) {
        await omg.call("galgame_panel_delete", { path: file });
      },
    },
    async saveSnapshot(fileName, dataUrl) {
      const base64 = String(dataUrl ?? "").replace(/^data:image\/[\w.+-]+;base64,/, "");
      const res = await omg.call("galgame_panel_write", { path: fileName, base64, saveMedia: true });
      await omg.copy({ imageUrl: dataUrl }).catch(() => {});
      return res?.data?.savedPath ?? fileName;
    },
    async request(method, params = {}) {
      if (method === "ui.toast") {
        showToast(params.message, params.tone);
        return { ok: true };
      }
      if (method === "ui.confirm") {
        return confirmDialog({ ...params, locale });
      }
      return undefined;
    },
    on(event, handler) {
      if (event !== "files") return () => {};
      return omg.subscribe(["job.finished", "chat.finished"], (ev) => {
        if (ev.type === "job.finished") {
          if (ev.data?.status === "succeeded") {
            handler({ paths: Array.isArray(ev.data.files) ? ev.data.files : undefined });
          }
        } else if (ev.type === "chat.finished") {
          handler({});
        }
      });
    },
    state(summary = "", data = undefined) {
      omg.state(summary, data);
    },
  };
}
