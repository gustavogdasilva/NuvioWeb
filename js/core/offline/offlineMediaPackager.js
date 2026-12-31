import { clientRemuxAssets } from "../player/remuxClient.js";
import {
  completeBrowserOfflineDownloadPackaging,
  decodeOfflineSubtitleBytes,
  getBrowserOfflineFile,
  getBrowserOfflineSubtitleFile,
  getOfflineDownload,
  listOfflineDownloads,
  listOfflineSubtitles,
  updateBrowserOfflineDownload
} from "./browserOfflineDownloads.js";
import { normalizeSubtitleForDisplay } from "../../ui/components/browserSubtitleDisplay.js";

let packagingSchedule = null;
let packagingScheduleRerun = false;

function packagingError(error, fallback = "Media packaging failed") {
  return String(error?.message || error || fallback);
}

export function offlinePackagingFileName(downloadId = "") {
  const safe = String(downloadId || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${safe || "offline-download"}-packaged.mkv`;
}

export function offlinePackagingNeedsRun(download = {}) {
  if (download?.status !== "completed") return false;
  // Wait for the post-video subtitle step to finish if subtitles were requested.
  if (
    download?.offlineSubtitleDescriptors?.length > 0 &&
    ["pending", "processing"].includes(String(download?.offlineSubtitleStatus || ""))
  ) {
    return false;
  }
  const wantsEmbedSubtitles =
    download?.embedSubtitlesInVideo === true &&
    Number(download?.offlineSubtitleCompletedCount || 0) > 0;
  const wantsAudioFilter =
    String(download?.offlineAudioMode || "all") === "specific" &&
    Array.isArray(download?.offlineAudioTrackIndexes) &&
    download.offlineAudioTrackIndexes.length > 0;
  if (!wantsEmbedSubtitles && !wantsAudioFilter) return false;
  const status = String(download?.offlinePackagingStatus || "");
  return !status || status === "none" || status === "pending" || status === "processing";
}

function createPackagingWorker() {
  const { assetBase } = clientRemuxAssets();
  return new Worker(new URL("convert-worker.js", assetBase), { type: "module" });
}

function requestPackagingWorker(worker, message, { timeoutMs = 0 } = {}) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve, reject) => {
    let timer = null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onMessageError);
    };
    const onMessage = (event) => {
      const data = event.data || {};
      if (data.id !== id) return;
      cleanup();
      if (!data.ok) {
        reject(new Error(String(data.error || "Packaging worker failed")));
        return;
      }
      resolve(data);
    };
    const onError = (event) => {
      cleanup();
      reject(new Error(String(event?.message || "Packaging worker failed to load")));
    };
    const onMessageError = () => {
      cleanup();
      reject(new Error("Packaging worker could not be read"));
    };
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.addEventListener("messageerror", onMessageError);
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        cleanup();
        reject(new Error("Packaging timed out"));
      }, timeoutMs);
    }
    worker.postMessage({ ...message, id });
  });
}

async function readSubtitlePayloadsForDownload(download) {
  if (download?.embedSubtitlesInVideo !== true) return [];
  const records = await listOfflineSubtitles({
    mediaIdentity: download.mediaIdentity,
    offlineCopyId: download.downloadId
  }).catch(() => []);
  const payloads = [];
  for (const record of records) {
    const entry = await getBrowserOfflineSubtitleFile(record.subtitleId).catch(() => null);
    if (!entry?.file) continue;
    const bytes = await entry.file.arrayBuffer().catch(() => null);
    if (!bytes) continue;
    const decoded = decodeOfflineSubtitleBytes(bytes);
    const text = String(decoded?.text || "").trim();
    if (!text) continue;
    const display = normalizeSubtitleForDisplay(entry.subtitle || record);
    const trackName = [display.language, display.provider].filter(Boolean).join(" · ");
    payloads.push({
      text,
      languageCode: String(record.lang || entry.subtitle?.lang || ""),
      name: trackName || display.release || "Subtitle"
    });
  }
  return payloads;
}

export async function packageOfflineDownloadMedia(
  download,
  { makeWorker = createPackagingWorker } = {}
) {
  const downloadId = String(download?.downloadId || "");
  if (!downloadId) return false;
  const current = await getOfflineDownload(downloadId);
  if (!offlinePackagingNeedsRun(current)) return false;

  const sourceFileName = String(current.fileName || "");
  const outputFileName = offlinePackagingFileName(downloadId);
  await updateBrowserOfflineDownload(downloadId, {
    offlinePackagingStatus: "processing",
    offlinePackagingError: "",
    offlinePackagingStartedAt: Date.now()
  });

  let worker = null;
  try {
    const offline = await getBrowserOfflineFile(downloadId);
    if (!offline?.file) throw new Error("The offline file is unavailable");
    const subtitles = await readSubtitlePayloadsForDownload(current);
    const audioTrackIndexes =
      String(current.offlineAudioMode || "all") === "specific" &&
      Array.isArray(current.offlineAudioTrackIndexes) &&
      current.offlineAudioTrackIndexes.length > 0
        ? current.offlineAudioTrackIndexes
        : null;

    if (!subtitles.length && !audioTrackIndexes) {
      await completeBrowserOfflineDownloadPackaging(downloadId, {
        sourceFileName,
        skipped: true
      });
      return true;
    }

    worker = makeWorker();
    const result = await requestPackagingWorker(worker, {
      type: "package",
      sourceFile: offline.file,
      outputFileName,
      audioTrackIndexes,
      subtitles
    });

    await completeBrowserOfflineDownloadPackaging(downloadId, {
      sourceFileName,
      outputFileName,
      mimeType: result.mimeType || "video/x-matroska",
      embeddedSubtitleCount: Number(result.embeddedSubtitleCount || 0),
      audioTrackCount: Number(result.audioTrackCount || 0)
    });
    return true;
  } catch (error) {
    await completeBrowserOfflineDownloadPackaging(downloadId, {
      sourceFileName,
      outputFileName,
      error: packagingError(error)
    }).catch(() => {});
    return false;
  } finally {
    worker?.terminate?.();
  }
}

export function scheduleOfflineMediaPackaging() {
  if (packagingSchedule) {
    packagingScheduleRerun = true;
    return packagingSchedule;
  }
  packagingSchedule = (async () => {
    const attempted = new Set();
    for (;;) {
      const downloads = await listOfflineDownloads().catch(() => []);
      const next = downloads.find(
        (download) =>
          offlinePackagingNeedsRun(download) && !attempted.has(String(download.downloadId))
      );
      if (!next) break;
      attempted.add(String(next.downloadId));
      await packageOfflineDownloadMedia(next);
    }
  })()
    .catch(() => {})
    .finally(() => {
      packagingSchedule = null;
      if (packagingScheduleRerun) {
        packagingScheduleRerun = false;
        scheduleOfflineMediaPackaging();
      }
    });
  return packagingSchedule;
}
