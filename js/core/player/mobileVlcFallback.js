import { isTransferableExternalMediaUrl } from "../../ui/components/browserExternalPlayer.js";
import { resolveStreamAudioIntent } from "./ptBrSubtitlePolicy.js";

function unwrapRelayMediaUrl(rawUrl = "") {
  const value = String(rawUrl || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value, "https://nuvio.invalid");
    if (/\/api\/(?:remux|transcode|stream|proxy)/i.test(parsed.pathname)) {
      const inner = String(
        parsed.searchParams.get("u") || parsed.searchParams.get("url") || ""
      ).trim();
      if (isTransferableExternalMediaUrl(inner)) {
        return inner;
      }
    }
  } catch (_) {
    /* keep original */
  }
  return value;
}

export function resolveDirectStreamUrlForVlc({
  playbackUrl = "",
  streamCandidate = null,
  params = null
} = {}) {
  const candidates = [
    streamCandidate?.raw?.url,
    streamCandidate?.url,
    playbackUrl,
    params?.streamUrl
  ];
  for (const raw of candidates) {
    const unwrapped = unwrapRelayMediaUrl(raw);
    if (isTransferableExternalMediaUrl(unwrapped)) {
      return unwrapped;
    }
  }
  return "";
}

function isPortugueseSubtitleEntry(subtitle = {}) {
  const lang = String(
    subtitle?.lang || subtitle?.language || subtitle?.languageKey || subtitle?.languageCode || ""
  )
    .trim()
    .toLowerCase();
  const label = String(
    subtitle?.label || subtitle?.title || subtitle?.name || subtitle?.releaseName || ""
  )
    .trim()
    .toLowerCase();
  const forcedPenalty = /forced|for[cç]ad/i.test(label) ? -1 : 0;
  if (lang === "pt-br" || lang === "pt_br" || lang === "ptbr" || lang === "pob" || lang === "pb") {
    return 4 + forcedPenalty;
  }
  if (/brazil|brasil|brasileiro|pt[\s._-]*br/.test(label)) {
    return 4 + forcedPenalty;
  }
  if (lang === "pt" || lang === "por" || lang.startsWith("pt-") || lang.startsWith("pt_")) {
    return 2 + forcedPenalty;
  }
  if (/portugu/.test(label)) {
    return 2 + forcedPenalty;
  }
  return 0;
}

export function pickBestSubtitleUrlForVlc({
  subtitles = [],
  selectedAddonSubtitleId = "",
  addonSubtitleSelectionId = null,
  streamDescriptor = "",
  explicitIntent = null
} = {}) {
  const list = Array.isArray(subtitles) ? subtitles : [];
  if (selectedAddonSubtitleId && typeof addonSubtitleSelectionId === "function") {
    const selected = list.find(
      (entry) => addonSubtitleSelectionId(entry) === selectedAddonSubtitleId
    );
    if (isTransferableExternalMediaUrl(selected?.url)) {
      return String(selected.url).trim();
    }
  }

  // Respect dublado rule: do not attach external subtitles when intent is dublado.
  // Explicit "legendado" from Easy Mode overrides Dual Audio stream labels.
  if (resolveStreamAudioIntent({ explicitIntent, streamDescriptor }) === "dublado") {
    return "";
  }

  let bestUrl = "";
  let bestScore = 0;
  for (const entry of list) {
    if (!isTransferableExternalMediaUrl(entry?.url)) continue;
    const score = isPortugueseSubtitleEntry(entry);
    if (score > bestScore) {
      bestScore = score;
      bestUrl = String(entry.url).trim();
    }
  }
  return bestUrl;
}

function raceWithTimeout(promise, timeoutMs) {
  const limit = Math.max(0, Number(timeoutMs) || 0);
  if (!limit) return Promise.resolve(promise);
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, limit);
    Promise.resolve(promise)
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

export async function waitForExternalSubtitleUrl({
  getSubtitles = null,
  existingSubtitles = [],
  selectedAddonSubtitleId = "",
  addonSubtitleSelectionId = null,
  streamDescriptor = "",
  explicitIntent = null,
  waitForPendingLoad = null,
  fetchSubtitles = null,
  timeoutMs = 3500
} = {}) {
  const readCurrentList = () => {
    const fromGetter = typeof getSubtitles === "function" ? getSubtitles() : null;
    if (Array.isArray(fromGetter) && fromGetter.length > 0) return fromGetter;
    return Array.isArray(existingSubtitles) ? existingSubtitles : [];
  };

  const immediate = pickBestSubtitleUrlForVlc({
    subtitles: readCurrentList(),
    selectedAddonSubtitleId,
    addonSubtitleSelectionId,
    streamDescriptor,
    explicitIntent
  });
  if (immediate) return immediate;

  if (resolveStreamAudioIntent({ explicitIntent, streamDescriptor }) === "dublado") {
    return "";
  }

  if (typeof waitForPendingLoad === "function") {
    await raceWithTimeout(waitForPendingLoad(), timeoutMs);
    const afterWait = pickBestSubtitleUrlForVlc({
      subtitles: readCurrentList(),
      selectedAddonSubtitleId,
      addonSubtitleSelectionId,
      streamDescriptor,
      explicitIntent
    });
    if (afterWait) return afterWait;
  }

  if (typeof fetchSubtitles === "function") {
    const fetched = await raceWithTimeout(fetchSubtitles(), timeoutMs);
    if (Array.isArray(fetched) && fetched.length > 0) {
      return pickBestSubtitleUrlForVlc({
        subtitles: fetched,
        selectedAddonSubtitleId,
        addonSubtitleSelectionId,
        streamDescriptor,
        explicitIntent
      });
    }
  }

  return "";
}

function sanitizeFilenameSegment(value = "") {
  return String(value || "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim();
}

function extractVideoExtension({ rawFilename = "", mediaUrl = "", mimeType = "" } = {}) {
  const candidates = [rawFilename];
  if (mediaUrl) {
    try {
      candidates.push(new URL(String(mediaUrl)).pathname);
    } catch (_) {
      candidates.push(String(mediaUrl));
    }
  }
  for (const candidate of candidates) {
    const match = /\.(mkv|mp4|m4v|webm|mov|avi|ts|m2ts)(?:$|[?#])/i.exec(
      String(candidate || "").trim()
    );
    if (match) {
      return `.${match[1].toLowerCase()}`;
    }
  }
  const mime = String(mimeType || "").toLowerCase();
  if (mime.includes("mp4")) return ".mp4";
  if (mime.includes("matroska") || mime.includes("mkv")) return ".mkv";
  if (mime.includes("webm")) return ".webm";
  if (mime.includes("quicktime")) return ".mov";
  return ".mp4";
}

function extractFourDigitYear(value = "") {
  const match = /\b(19\d{2}|20\d{2})\b/.exec(String(value || ""));
  return match ? match[1] : "";
}

export function formatExternalDownloadFilename({
  itemType = "",
  itemTitle = "",
  episodeTitle = "",
  year = "",
  season = null,
  episode = null,
  rawFilename = "",
  mediaUrl = "",
  mimeType = ""
} = {}) {
  const ext = extractVideoExtension({ rawFilename, mediaUrl, mimeType });
  const normalizedType = String(itemType || "")
    .trim()
    .toLowerCase();
  const seasonNum = Number(season);
  const episodeNum = Number(episode);
  const hasEpisodeNumbers =
    Number.isFinite(seasonNum) && seasonNum > 0 && Number.isFinite(episodeNum) && episodeNum > 0;
  const isSeries =
    normalizedType === "series" ||
    normalizedType === "tv" ||
    normalizedType === "episode" ||
    hasEpisodeNumbers;

  const cleanShowOrMovie = sanitizeFilenameSegment(itemTitle);
  if (isSeries && cleanShowOrMovie && hasEpisodeNumbers) {
    const s = String(Math.trunc(seasonNum)).padStart(2, "0");
    const e = String(Math.trunc(episodeNum)).padStart(2, "0");
    const code = `S${s}E${e}`;
    const cleanEp = sanitizeFilenameSegment(episodeTitle)
      .replace(new RegExp(`^${code}\\s*[-:·•]?\\s*`, "i"), "")
      .trim();
    const includeEp =
      cleanEp && cleanEp.toLowerCase() !== cleanShowOrMovie.toLowerCase() ? ` - ${cleanEp}` : "";
    return `${cleanShowOrMovie} - ${code}${includeEp}${ext}`;
  }

  if (cleanShowOrMovie) {
    const y = extractFourDigitYear(year);
    const hasYear = y && cleanShowOrMovie.includes(y);
    return `${cleanShowOrMovie}${y && !hasYear ? ` (${y})` : ""}${ext}`;
  }

  const fallbackBase = sanitizeFilenameSegment(
    String(rawFilename || "").replace(/\.(mkv|mp4|m4v|webm|mov|avi|ts|m2ts)$/i, "")
  );
  return `${fallbackBase || "video"}${ext}`;
}

export function shouldAutoFallbackToVlcOnMobile({
  platform = "other",
  offlineDownloadId = "",
  mediaUrl = "",
  alreadyAttempted = false,
  cloudSessionToken = ""
} = {}) {
  if (platform !== "ios" && platform !== "android") return false;
  if (offlineDownloadId) return false;
  if (cloudSessionToken) return false;
  if (alreadyAttempted) return false;
  return isTransferableExternalMediaUrl(mediaUrl);
}
