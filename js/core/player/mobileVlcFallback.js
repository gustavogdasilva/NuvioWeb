import { isTransferableExternalMediaUrl } from "../../ui/components/browserExternalPlayer.js";
import { classifyStreamDubSubIntent } from "./ptBrSubtitlePolicy.js";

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
  const lang = String(subtitle?.lang || subtitle?.language || subtitle?.languageKey || "")
    .trim()
    .toLowerCase();
  const label = String(subtitle?.label || subtitle?.title || subtitle?.name || "")
    .trim()
    .toLowerCase();
  if (lang === "pt-br" || lang === "pt_br" || lang === "ptbr" || lang === "pob" || lang === "pb") {
    return 2;
  }
  if (lang === "pt" || lang === "por" || lang.startsWith("pt-")) {
    return 1;
  }
  if (/brazil|brasil|brasileiro|pt[\s._-]*br|portugu/.test(label)) {
    return 2;
  }
  return 0;
}

export function pickBestSubtitleUrlForVlc({
  subtitles = [],
  selectedAddonSubtitleId = "",
  addonSubtitleSelectionId = null,
  streamDescriptor = ""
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

  // Respect dublado rule: do not attach external subtitles if stream is dublado.
  if (classifyStreamDubSubIntent(streamDescriptor) === "dublado") {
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
