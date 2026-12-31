import { PROBE_CLIENT_CONCURRENCY, PROBE_ENDPOINT, PROBE_MODE } from "../../config.js";
import { createStreamProber, streamProbeIdentity } from "../player/streamProbe.js";
import { resolveBrowserOfflineDownloadSource } from "./browserOfflineDownloads.js";

const LANGUAGE_FALLBACK_NAMES = Object.freeze({
  ar: "Arabic",
  ara: "Arabic",
  bg: "Bulgarian",
  bul: "Bulgarian",
  cs: "Czech",
  ces: "Czech",
  cze: "Czech",
  da: "Danish",
  dan: "Danish",
  de: "German",
  deu: "German",
  ger: "German",
  el: "Greek",
  ell: "Greek",
  gre: "Greek",
  en: "English",
  eng: "English",
  es: "Spanish",
  spa: "Spanish",
  fi: "Finnish",
  fin: "Finnish",
  fr: "French",
  fra: "French",
  fre: "French",
  he: "Hebrew",
  heb: "Hebrew",
  hi: "Hindi",
  hin: "Hindi",
  hr: "Croatian",
  hrv: "Croatian",
  hu: "Hungarian",
  hun: "Hungarian",
  id: "Indonesian",
  ind: "Indonesian",
  it: "Italian",
  ita: "Italian",
  ja: "Japanese",
  jpn: "Japanese",
  ko: "Korean",
  kor: "Korean",
  nl: "Dutch",
  nld: "Dutch",
  dut: "Dutch",
  no: "Norwegian",
  nor: "Norwegian",
  pl: "Polish",
  pol: "Polish",
  pt: "Portuguese",
  pob: "Portuguese (BR)",
  ptb: "Portuguese (BR)",
  "pt-br": "Portuguese (BR)",
  por: "Portuguese",
  ro: "Romanian",
  ron: "Romanian",
  rum: "Romanian",
  ru: "Russian",
  rus: "Russian",
  sv: "Swedish",
  swe: "Swedish",
  th: "Thai",
  tha: "Thai",
  tr: "Turkish",
  tur: "Turkish",
  uk: "Ukrainian",
  ukr: "Ukrainian",
  und: "Unknown",
  vi: "Vietnamese",
  vie: "Vietnamese",
  zh: "Chinese",
  zho: "Chinese",
  chi: "Chinese"
});

let displayNamesInstance = null;
function formatLanguageName(code = "") {
  const raw = String(code || "").trim();
  if (!raw) return "Unknown";
  const normalized = raw.toLowerCase().replaceAll("_", "-");
  if (LANGUAGE_FALLBACK_NAMES[normalized]) return LANGUAGE_FALLBACK_NAMES[normalized];
  try {
    if (!displayNamesInstance && typeof Intl?.DisplayNames === "function") {
      displayNamesInstance = new Intl.DisplayNames(["en"], { type: "language" });
    }
    const resolved = displayNamesInstance?.of(normalized);
    if (resolved && resolved.toLowerCase() !== normalized) {
      return resolved.charAt(0).toUpperCase() + resolved.slice(1);
    }
  } catch (_) {}
  return raw.toUpperCase();
}

export function formatAudioChannels(channels = 0, channelLayout = "") {
  const layout = String(channelLayout || "").trim();
  if (/7\.1/i.test(layout)) return "7.1";
  if (/5\.1/i.test(layout)) return "5.1";
  if (/stereo/i.test(layout)) return "Stereo";
  if (/mono/i.test(layout)) return "Mono";
  const count = Number(channels) || 0;
  if (count >= 8) return "7.1";
  if (count === 6) return "5.1";
  if (count === 2) return "Stereo";
  if (count === 1) return "Mono";
  return count > 0 ? `${count}ch` : "";
}

export function formatAudioTrackForDisplay(track = {}, fallbackIndex = 0) {
  const index = Number.isInteger(track?.index) ? track.index : fallbackIndex;
  const languageCode = String(track?.language || track?.languageCode || "").trim();
  const language = formatLanguageName(languageCode);
  const title = String(track?.title || "").trim();
  const codec = String(track?.codec || "")
    .trim()
    .toUpperCase();
  const channelsLabel = formatAudioChannels(track?.channels, track?.channelLayout);
  const tags = [];
  if (track?.default === true) tags.push("Default");
  if (track?.disposition?.original === true) tags.push("Original");
  if (track?.disposition?.dub === true) tags.push("Dub");
  if (track?.disposition?.comment === true) tags.push("Commentary");

  const label =
    title && !title.toLowerCase().includes(language.toLowerCase())
      ? `${language} · ${title}`
      : title || (language !== "Unknown" ? language : `Audio Track ${index + 1}`);
  const meta = [codec, channelsLabel, ...tags].filter(Boolean).join(" · ");

  return {
    index,
    language,
    languageCode,
    title,
    codec,
    channels: Number(track?.channels) || 0,
    channelsLabel,
    isDefault: track?.default === true,
    label,
    meta
  };
}

export function normalizeProbedAudioTracks(probe = null) {
  const streams = Array.isArray(probe?.audioStreams) ? probe.audioStreams : [];
  return streams.map((track, idx) => formatAudioTrackForDisplay(track, idx));
}

function languageMatches(trackLang = "", targetLang = "") {
  const normalize = (val) =>
    String(val || "")
      .trim()
      .toLowerCase()
      .replaceAll("_", "-");
  const a = normalize(trackLang);
  const b = normalize(targetLang);
  if (!a || !b || b === "off" || b === "none" || b === "auto") return false;
  if (a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`)) return true;
  const ptSet = new Set(["pt", "pt-br", "pt-pt", "por", "pob", "ptb", "portuguese"]);
  if (ptSet.has(a) && ptSet.has(b)) return true;
  const enSet = new Set(["en", "en-us", "en-gb", "eng", "english"]);
  if (enSet.has(a) && enSet.has(b)) return true;
  const esSet = new Set(["es", "es-es", "es-419", "spa", "spanish"]);
  if (esSet.has(a) && esSet.has(b)) return true;
  return false;
}

export function pickPreferredAudioTrackIndex(tracks = [], settings = {}) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  const preferredLang =
    settings?.preferredAudioLanguage ||
    settings?.audioLanguage ||
    settings?.subtitleStyle?.preferredLanguage ||
    "";
  if (preferredLang) {
    const match = tracks.find(
      (track) =>
        languageMatches(track.languageCode, preferredLang) ||
        languageMatches(track.language, preferredLang)
    );
    if (match) return match.index;
  }
  const defaultTrack = tracks.find((track) => track.isDefault);
  return defaultTrack ? defaultTrack.index : tracks[0].index;
}

let sharedDownloadAudioProber = null;
function getDownloadAudioProber() {
  if (!sharedDownloadAudioProber) {
    sharedDownloadAudioProber = createStreamProber({
      endpoint: PROBE_ENDPOINT,
      mode: PROBE_MODE,
      clientConcurrency: PROBE_CLIENT_CONCURRENCY,
      timeoutMs: 12000
    });
  }
  return sharedDownloadAudioProber;
}

export async function discoverOfflineDownloadAudioTracks(
  stream = {},
  context = {},
  {
    signal,
    prober = getDownloadAudioProber(),
    resolveSource = resolveBrowserOfflineDownloadSource
  } = {}
) {
  if (!prober?.enabled) return [];
  const identity = streamProbeIdentity(stream);
  let url = String(stream?.url || stream?.raw?.url || "").trim();
  if (!/^https?:\/\//i.test(url)) {
    const resolved = await resolveSource(stream, context, { preferResolver: false }).catch(
      () => null
    );
    url = String(resolved?.url || "").trim();
  }
  if (!/^https?:\/\//i.test(url) || signal?.aborted) return [];
  const probe = await prober
    .probe(url, {
      reason: "tracks",
      identity,
      timeoutMs: 12000,
      signal
    })
    .catch(() => null);
  if (signal?.aborted || !probe) return [];
  return normalizeProbedAudioTracks(probe);
}
