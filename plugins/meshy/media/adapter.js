// The host owns credentials, input bytes, paid-step receipts and shared rigs.
// Every request uses Meshy API v2: v1 and the Text to 3D preview/refine flow
// stop working on 2027-03-15 (https://docs.meshy.ai/api/deprecations).
const BASE = "https://api.meshy.ai/openapi/v2/";
const ENDPOINTS = [
  "text-to-3d",
  "image-to-3d",
  "multi-image-to-3d",
  "remesh",
  "retexture",
  "rigging",
  "animations",
];

function endpoint(name) {
  if (!ENDPOINTS.includes(name)) throw new Error("Invalid Meshy endpoint");
  return BASE + name;
}

// v2 requires a texture model on every textured task. The canvas offers the
// v1 retexture versions, so they map to the v2 model Meshy recommends; Meshy 6
// textures are not on v2.
const TEXTURE_MODELS = {
  latest: "meshy-7",
  "meshy-7": "meshy-7",
  "meshy-6": "meshy-7",
  "meshy-6-lite": "meshy-6-lite",
  "meshy-n1": "meshy-n1",
};

function taskId(value) {
  // IDs are opaque; encode them only when constructing a path.
  if (typeof value !== "string" || !value.trim() || value.length > 512)
    throw new Error("Meshy returned no valid task ID");
  return value;
}

async function read(response) {
  if (!response.ok) {
    // v2 errors carry a message people can act on, such as a retired model.
    const message = await response
      .json()
      .then((body) => (typeof body?.message === "string" ? body.message : ""))
      .catch(() => "");
    throw new Error(
      `Meshy answered HTTP ${response.status}${message ? `: ${message}` : ""}`,
    );
  }
  return response.json();
}

async function submit(host, step, name, json) {
  const answer = await read(
    await host.submit(step, endpoint(name), {
      method: "POST",
      auth: true,
      json,
    }),
  );
  return taskId(answer?.id);
}

// Every v2 task, whichever endpoint created it, is read from /tasks.
async function query(host, id) {
  const answer = await read(
    await host.fetch(BASE + "tasks/" + encodeURIComponent(taskId(id)), {
      auth: true,
    }),
  );
  if (answer?.id !== id)
    throw new Error("Meshy returned a different or missing task");
  if (
    ![
      "PENDING",
      "IN_PROGRESS",
      "SUCCEEDED",
      "COMPLETED",
      "FAILED",
      "CANCELED",
      "CANCELLED",
    ].includes(answer.status)
  )
    throw new Error("Unknown Meshy task status");
  return answer;
}

function failed(answer) {
  return ["FAILED", "CANCELED", "CANCELLED"].includes(answer.status);
}

function pending(answer) {
  return ["PENDING", "IN_PROGRESS"].includes(answer.status);
}

function file(source, model = false) {
  if (!source?.file) throw new Error("Meshy requires a host-owned input file");
  return {
    $mediaFile: source.file,
    ...(model ? { mediaType: "application/octet-stream" } : {}),
  };
}

function output(url, id, forwardAxis) {
  if (typeof url !== "string" || !url)
    throw new Error("Meshy returned no GLB URL");
  // The host checks the download grant and GLB, and never sends API credentials.
  return { url, requestId: id, ...(forwardAxis ? { forwardAxis } : {}) };
}

async function animationBatch(task, host) {
  const index = task.batches.length;
  const id = await submit(host, `animation-${index}`, "animations", {
    rig_task_id: task.rigId,
    action_ids: task.actionIds.slice(index * 10, (index + 1) * 10),
  });
  return { task: { ...task, phase: "animation", id }, retryAfter: 2 };
}

export default {
  "3d": {
    async start(input, host) {
      const refs = input.references ?? [];
      const prompt = input.prompt ?? "";
      let name;
      let body;
      let forwardAxis;
      if (input.operation === "animate") {
        const ids = input.actionIds;
        if (
          !Array.isArray(ids) ||
          ids.length < 1 ||
          ids.length > 30 ||
          ids.some((id) => !Number.isSafeInteger(id) || id < 0) ||
          new Set(ids).size !== ids.length
        )
          throw new Error(
            "Choose 1 to 30 distinct numeric Meshy library actions",
          );
        const rig = await host.reuse("rig");
        return {
          task: {
            phase: "rig",
            rigId: taskId(rig.taskId),
            actionIds: ids,
            batches: [],
          },
          retryAfter: 2,
        };
      }
      if (input.operation === "remesh") {
        name = "remesh";
        body = {
          model_url: file(input.source, true),
          target_polycount: input.targetPolycount,
          topology: "triangle",
          target_formats: ["glb"],
        };
      } else if (input.operation === "retexture") {
        if (refs.length > 1 || Boolean(refs.length) === Boolean(prompt.trim()))
          throw new Error("Choose one style image or enter a texture prompt");
        const model = TEXTURE_MODELS[input.options?.textureModel ?? "latest"];
        if (!model) throw new Error("Unknown Meshy texture model");
        if (model === "meshy-n1" && (!refs.length || input.pbr))
          throw new Error("Meshy N1 textures from a style image, without PBR");
        name = "retexture";
        body = {
          model_url: file(input.source, true),
          texture_model: model,
          enable_pbr: input.pbr,
          ...(refs.length
            ? { texture_image_url: file(refs[0]) }
            : { texture_prompt: prompt }),
        };
      } else {
        const settings = input.modelSettings;
        if (
          !settings ||
          !["standard", "smart-topology"].includes(settings.modelType)
        )
          throw new Error("Configure the Meshy model type");
        forwardAxis = "+Z";
        // One task makes the shape and, with a texture model, paints it.
        const common = {
          ai_model: input.model,
          target_polycount: input.targetPolycount,
          ...(input.options?.pose ? { pose_mode: input.options.pose } : {}),
          should_texture: input.texture,
          ...(input.texture
            ? { texture_model: "meshy-7", enable_pbr: input.pbr }
            : {}),
          ...(settings.modelType === "standard"
            ? { should_remesh: true, topology: "triangle" }
            : {}),
        };
        if (input.operation === "text") {
          if (refs.length || !prompt.trim() || prompt.length > 800)
            throw new Error(
              "Meshy text generation needs a prompt up to 800 characters",
            );
          name = "text-to-3d";
          body = { ...common, prompt };
        } else if (input.operation === "image") {
          name = settings.imageOperation;
          if (
            !["image-to-3d", "multi-image-to-3d"].includes(name) ||
            !refs.length ||
            refs.length > 4 ||
            (name === "image-to-3d" && refs.length !== 1) ||
            (settings.modelType === "smart-topology" && name !== "image-to-3d")
          )
            throw new Error(
              "Invalid Meshy reference images or image operation",
            );
          body = {
            ...common,
            ...(name === "image-to-3d"
              ? { image_url: file(refs[0]) }
              : { image_urls: refs.map((ref) => file(ref)) }),
          };
        } else throw new Error("Unsupported Meshy operation");
      }
      const id = await submit(host, "generate", name, body);
      return {
        task: {
          phase: "generation",
          name,
          id,
          forwardAxis,
        },
        retryAfter: 2,
      };
    },

    async check(task, host) {
      if (task?.phase === "rig") {
        const answer = await query(host, task.rigId);
        if (pending(answer)) return { retryAfter: 2 };
        if (failed(answer))
          return { error: "Meshy rigging failed or was canceled" };
        return animationBatch(task, host);
      }
      if (!["generation", "animation"].includes(task?.phase))
        throw new Error("Invalid Meshy task state");
      const answer = await query(host, task.id);
      if (pending(answer)) return { retryAfter: 2 };
      if (failed(answer))
        return {
          error:
            typeof answer.task_error?.message === "string"
              ? answer.task_error.message
              : `Meshy task ${answer.status.toLowerCase()}`,
        };
      if (task.phase === "animation") {
        const batches = [...task.batches, task.id];
        if (batches.length * 10 < task.actionIds.length)
          return animationBatch({ ...task, batches }, host);
        // Persist task IDs, not signed URLs. A retry must refresh earlier
        // batches too, after a restart or an expired/failed download.
        const outputs = [];
        for (const id of batches) {
          const batch = id === task.id ? answer : await query(host, id);
          if (pending(batch)) return { retryAfter: 2 };
          if (failed(batch))
            return { error: "Meshy animation failed or was canceled" };
          outputs.push(output(batch.output?.animation_glb_url, id, "+Z"));
        }
        return { outputs };
      }
      // A text job saved by 0.1.2 or earlier, still waiting for its refine;
      // the refine route works until 2027-03-15.
      if (task.refine) {
        const id = await submit(host, "refine", "text-to-3d", {
          mode: "refine",
          preview_task_id: task.id,
          enable_pbr: task.pbr,
        });
        return { task: { ...task, id, refine: false }, retryAfter: 2 };
      }
      return {
        outputs: [
          output(answer.output?.model_urls?.glb, task.id, task.forwardAxis),
        ],
      };
    },

    async reuse(id, input, previous, host) {
      if (id !== "rig") throw new Error("Unknown Meshy shared prerequisite");
      if (previous === null) {
        const taskId = await submit(host, "rig", "rigging", {
          model_url: file(input.source, true),
          ...(input.heightMeters !== undefined
            ? { height_meters: input.heightMeters }
            : {}),
        });
        return { value: { taskId } };
      }
      const answer = await query(host, previous.taskId);
      if (failed(answer)) return { valid: false };
      if (pending(answer)) return { valid: true };
      if (!Number.isFinite(answer.expires_at) || answer.expires_at <= 0)
        throw new Error("Meshy returned no valid rig expiry");
      return { valid: answer.expires_at > Date.now() + 60 * 60_000 };
    },

    async actions(_input, host) {
      const items = await read(
        await host.fetch(endpoint("animations") + "/library", { auth: true }),
      );
      if (!Array.isArray(items))
        throw new Error("Meshy returned no animation library");
      return {
        // The library also lists quadruped moves; these rigs are humanoid.
        actions: items
          .filter((item) => (item.rig_type ?? "biped") === "biped")
          .map((item) => ({
            id: item.action_id,
            name: item.name,
            ...(item.category ? { category: item.category } : {}),
            ...(item.sub_category ? { subCategory: item.sub_category } : {}),
            ...(item.preview_url ? { previewUrl: item.preview_url } : {}),
          })),
      };
    },

    async balance(_input, host) {
      const answer = await read(
        await host.fetch(BASE + "balance", { auth: true }),
      );
      return {
        balance: answer?.balance,
        ...(answer?.frozen !== undefined ? { frozen: answer.frozen } : {}),
      };
    },
    // Stop detaches local polling. DELETE would erase paid task records.
  },
};
