const API = "https://api.meowa.ai/api";
const PRESETS = new Map([
  ["pixel-character-64", "portrait"],
  ["pixel-prop-64", "other"],
]);

function requestError(status) {
  switch (status) {
    case 401:
    case 403:
      return { error: "Check your Meowa API key and account access. 请检查 Meowa API 密钥和账号权限。" };
    case 402:
      return { error: "Not enough Meowa credits. Meowa 积分不足。" };
    default:
      return { error: `Meowa API request failed (HTTP ${status}). Meowa API 请求失败（HTTP ${status}）。` };
  }
}

export default {
  image: {
    async start(input, host) {
      const contentMode = PRESETS.get(input.model);
      if (!contentMode) return { error: "Unknown Meowa preset. 未找到对应的 Meowa 预设。" };
      const prompt = input.prompt?.trim();
      if (!prompt) return { error: "Enter a description for Meowa. 请输入要生成的素材描述。" };

      const response = await host.submit("generate-sprite", `${API}/workflows/one_click_pixelate/run`, {
        method: "POST",
        auth: true,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `prompt=${encodeURIComponent(prompt)}&width=64&height=64&content_mode=${contentMode}&remove_bg_method=advanced`,
      });
      if (!response.ok) return requestError(response.status);
      const jobId = (await response.json())?.job_id;
      if (typeof jobId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
        return { error: "Meowa returned no usable job ID. Meowa 未返回有效的任务编号。" };
      }
      return { task: { jobId }, retryAfter: 3 };
    },

    async check(task, host) {
      const response = await host.fetch(`${API}/jobs/${encodeURIComponent(task.jobId)}`, { auth: true });
      if (response.status === 429 || response.status >= 500) return { task, retryAfter: 10 };
      if (!response.ok) return requestError(response.status);

      const job = await response.json();
      switch (job?.status) {
        case "queued":
        case "running":
          return { task, retryAfter: 5 };
        case "success": {
          const final = Array.isArray(job.outputs) && job.outputs.length === 1 ? job.outputs[0] : null;
          if (final?.media_type !== "image" || (final.mime_type != null && final.mime_type !== "image/png") ||
              typeof final.url !== "string" || !final.url) {
            return { error: "Meowa did not return a final PNG. Meowa 未返回最终 PNG 素材。" };
          }
          // The output URL is an asset identity for Meowa's authorized byte
          // endpoint. The host only connects to api.meowa.ai.
          const url = `${API}/media/content?url=${encodeURIComponent(final.url)}`;
          return { outputs: [{ url, auth: true }] };
        }
        case "failure":
          return { error: "Meowa generation failed. Meowa 素材生成失败。" };
        case "cancelled":
          return { error: "Meowa generation was cancelled. Meowa 素材生成已取消。" };
        default:
          return { error: "Meowa returned an unknown job status. Meowa 返回了未知的任务状态。" };
      }
    },
  },
};
