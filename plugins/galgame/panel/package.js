// Reads files out of a .livliv package (a ZIP): model.json, for what the
// player doesn't report (soft parts), and the avatar.

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One file's bytes out of a .livliv package (a ZIP), or undefined. */
export async function readEntry(blob, wanted) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buf.buffer);
  let end = buf.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return undefined;
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    if (name === wanted) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = buf.subarray(start, start + size);
      return method === 8 ? inflate(data) : data;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return undefined;
}

export async function readModelJson(blob) {
  const bytes = await readEntry(blob, "model.json");
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : undefined;
}

/** The package's small portrait, as an object URL, or undefined. */
export async function readAvatar(blob) {
  const bytes = await readEntry(blob, "avatar.webp");
  return bytes ? URL.createObjectURL(new Blob([bytes], { type: "image/webp" })) : undefined;
}

/** What the panel shows about a model beyond the player's ModelInfo: soft parts & v4.1/v4.3 layer capabilities. */
export function describeModel(model) {
  const layers = Array.isArray(model?.layers) ? model.layers : [];
  const legacyFaceCutout = layers.some((l) => /^eye_[LR]_skin$/i.test(l?.id ?? ""));
  const hasEyeShine = layers.some((l) => /^shine_[LR]$/i.test(l?.role ?? ""));
  return {
    parts: [...new Set((model?.rig?.parts ?? []).map((part) => part.kind).filter(Boolean))],
    legacyFaceCutout,
    hasEyeShine,
  };
}
