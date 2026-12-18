// Reading the network for the index job.

/** The archive couldn't be downloaded for now; the next run will try again. */
export class DownloadError extends Error {}

/** The archive is larger than the app allows; kept in the cache as a rejection. */
export class ArchiveTooLarge extends Error {}

/** A fetch that tries again on a network error or a 5xx/429 answer. */
export async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, init);
      if (response.ok || attempt >= 3 || (response.status < 500 && response.status !== 429)) return response;
      await response.body?.cancel();
    } catch (error) {
      if (attempt >= 3) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
  }
}

/** Downloads an archive, stopping past `limit`: one that big can't be installed. */
export async function download(url: string, limit: number): Promise<Buffer> {
  let response: Response;
  try {
    // Five minutes is far longer than the largest archive should take.
    response = await fetchWithRetry(url, { redirect: "follow", signal: AbortSignal.timeout(300_000) });
  } catch (error) {
    throw new DownloadError((error as Error).message);
  }
  if (!response.ok || !response.body) throw new DownloadError(`HTTP ${response.status}`);
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > limit) break;
      chunks.push(Buffer.from(chunk));
    }
  } catch (error) {
    throw new DownloadError((error as Error).message);
  }
  if (size > limit) {
    await response.body.cancel().catch(() => {});
    throw new ArchiveTooLarge();
  }
  return Buffer.concat(chunks);
}
