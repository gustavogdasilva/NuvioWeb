const DUBLADO_ADDON_RE = /\b(dublado|dub|pt[\s._-]?br|ptbr|portugu[eê]s|nacional)\b|🇧🇷/i;
const LEGENDADO_ADDON_RE = /\b(legendado|leg|subbed|subs?)\b/i;
const DUBLADO_STREAM_RE =
  /\b(dublado|dub|dual[\s._-]?[aá]udio|dual|multi[\s._-]?[aá]udio|pt[\s._-]?br|ptbr|portugu[eê]s|portuguese|bra|nacional)\b|🇧🇷/i;
const DUAL_AUDIO_RE = /\b(dual[\s._-]?[aá]udio|dual|multi[\s._-]?[aá]udio|multi)\b/i;

const CACHED_RE = /(\[(?:tb|rd|ad|pm|ed|dl|oc|pk)\+\]|⚡|cached|instant)/i;
const UNCACHED_RE =
  /(\[(?:tb|rd|ad|pm|ed|dl|oc|pk)\s*(?:download|dl)\]|⏳|uncached|un-cached|p2p)/i;
const BAD_SOURCE_RE = /\b(cam|hdcam|ts|telesync|tc|telecine|screener|scr|sample|3d|sbs|hsbs)\b/i;
const HEAVY_CODEC_RE =
  /\b(remux|truehd|dts[\s._-]?hd|dts[\s._-]?x|\bdts\b|av1|dolby[\s._-]?vision|\bdv\b|dovi)\b/i;
const FRIENDLY_CODEC_RE = /\b(web[\s._-]?dl|webrip|h\.?264|x264|avc|aac|eac3|ddp)\b/i;

function streamTextParts(stream = {}) {
  const addonName = String(stream.addonName || stream.sourceName || stream.source || "").trim();
  const label = String(stream.name || "").trim();
  const title = String(stream.title || "").trim();
  const description = String(stream.description || "").trim();
  const filename = String(stream.behaviorHints?.filename || stream.filename || "").trim();
  const combined = [addonName, label, title, description, filename].filter(Boolean).join(" ");
  return { addonName, label, title, description, filename, combined };
}

export function parseStreamSizeGb(stream = {}) {
  const rawBytes = Number(
    stream?.behaviorHints?.videoSize || stream?.videoSize || stream?.sizeBytes || 0
  );
  if (Number.isFinite(rawBytes) && rawBytes > 0) {
    return rawBytes / (1024 * 1024 * 1024);
  }
  const { combined } = streamTextParts(stream);
  const match = combined.match(/(\d+(?:[.,]\d+)?)\s*(gb|gib|mb|mib)\b/i);
  if (!match) return null;
  const num = Number(String(match[1]).replace(",", "."));
  if (!Number.isFinite(num) || num <= 0) return null;
  return match[2].toLowerCase().startsWith("g") ? num : num / 1024;
}

export function detectStreamResolution(stream = {}) {
  const { combined } = streamTextParts(stream);
  if (/\b(2160p?|4k|uhd)\b/i.test(combined)) return "4K";
  if (/\b(1080p?|fhd|full\s*hd)\b/i.test(combined)) return "1080p";
  if (/\b(720p?|hd)\b/i.test(combined)) return "720p";
  if (/\b(480p?|sd)\b/i.test(combined)) return "480p";
  return "";
}

export function isLikelyCachedStream(stream = {}) {
  const { combined } = streamTextParts(stream);
  if (UNCACHED_RE.test(combined)) return false;
  if (CACHED_RE.test(combined)) return true;
  const hasDirectUrl = typeof stream?.url === "string" && /^https?:\/\//i.test(stream.url.trim());
  const hasInfoHash = Boolean(String(stream?.infoHash || "").trim());
  return hasDirectUrl && !hasInfoHash;
}

export function classifyStreamAudioMode(stream = {}) {
  const { addonName, label, title, description, filename } = streamTextParts(stream);
  const addonSaysDub = DUBLADO_ADDON_RE.test(addonName) && !LEGENDADO_ADDON_RE.test(addonName);
  const addonSaysLeg = LEGENDADO_ADDON_RE.test(addonName) && !DUBLADO_ADDON_RE.test(addonName);
  const body = [label, title, description, filename].filter(Boolean).join(" ");
  const isDualAudio = DUAL_AUDIO_RE.test(body);
  const bodySaysDub = DUBLADO_STREAM_RE.test(body);

  if (addonSaysDub) {
    return {
      primary: "dublado",
      isDublado: true,
      isLegendado: isDualAudio,
      isDualAudio,
      dedicatedAddon: "dublado"
    };
  }
  if (addonSaysLeg) {
    return {
      primary: "legendado",
      isDublado: isDualAudio,
      isLegendado: true,
      isDualAudio,
      dedicatedAddon: "legendado"
    };
  }
  if (bodySaysDub) {
    return {
      primary: "dublado",
      isDublado: true,
      isLegendado: isDualAudio,
      isDualAudio,
      dedicatedAddon: null
    };
  }
  return {
    primary: "legendado",
    isDublado: false,
    isLegendado: true,
    isDualAudio: false,
    dedicatedAddon: null
  };
}

export function scoreEasyModeStream(stream = {}, mode = "dublado", { isSeries = false } = {}) {
  const { combined } = streamTextParts(stream);
  const classification = classifyStreamAudioMode(stream);
  let score = 0;

  // Strongly prefer cached/instant streams over torrents or uncached debrid items.
  if (isLikelyCachedStream(stream)) {
    score += 500;
  } else if (UNCACHED_RE.test(combined) || (stream?.infoHash && !stream?.url)) {
    score -= 400;
  }

  // Dedicated addon match wins ties clearly.
  if (classification.dedicatedAddon === mode) {
    score += 220;
  } else if (mode === "dublado" && classification.isDublado) {
    score += 140;
  } else if (mode === "legendado" && classification.isLegendado) {
    score += 120;
  }

  // Resolution sweet spot: crisp 1080p slightly ahead of heavy 4K for universal TV/mobile smoothness.
  const resolution = detectStreamResolution(stream);
  if (resolution === "1080p") score += 130;
  else if (resolution === "4K") score += 115;
  else if (resolution === "720p") score += 85;
  else if (resolution === "480p") score += 30;
  else score += 60;

  // Prefer compatible codecs and penalize REMUX/TrueHD/DV/CAM rips.
  if (FRIENDLY_CODEC_RE.test(combined)) score += 35;
  if (HEAVY_CODEC_RE.test(combined)) score -= 75;
  if (BAD_SOURCE_RE.test(combined)) score -= 250;
  if (stream?.usenetUnavailable || /unavailable|error|failed/i.test(String(stream?.name || ""))) {
    score -= 500;
  }

  // File size sweet spot: avoid huge buffering files and tiny low-bitrate encodes.
  const sizeGb = parseStreamSizeGb(stream);
  if (sizeGb != null) {
    if (isSeries) {
      if (sizeGb >= 0.25 && sizeGb <= 3.5) score += 30;
      else if (sizeGb > 8) score -= 50;
      else if (sizeGb < 0.1) score -= 25;
    } else {
      if (sizeGb >= 1.2 && sizeGb <= 12) score += 30;
      else if (sizeGb > 25) score -= 55;
      else if (sizeGb < 0.4) score -= 25;
    }
  }

  return score;
}

export function formatEasyModeSummary(stream = null, mode = "dublado") {
  if (!stream) {
    return mode === "dublado"
      ? "Nenhuma opção dublada encontrada"
      : "Nenhuma opção legendada encontrada";
  }
  const parts = [];
  const resolution = detectStreamResolution(stream);
  if (resolution === "4K") parts.push("Ultra HD (4K)");
  else if (resolution === "1080p") parts.push("Full HD (1080p)");
  else if (resolution === "720p") parts.push("HD (720p)");
  else if (resolution === "480p") parts.push("SD (480p)");

  if (isLikelyCachedStream(stream)) {
    parts.push("Início rápido");
  }
  const sizeGb = parseStreamSizeGb(stream);
  if (sizeGb != null) {
    parts.push(`${sizeGb.toFixed(1).replace(".", ",")} GB`);
  }
  if (mode === "legendado") {
    parts.push("Legenda PT-BR");
  } else {
    parts.push("Áudio em Português");
  }
  return parts.join(" · ");
}

export function pickEasyModeOptions(streams = [], { isSeries = false } = {}) {
  const list = Array.isArray(streams) ? streams.filter(Boolean) : [];
  const dubladoCandidates = [];
  const legendadoCandidates = [];

  for (const stream of list) {
    const info = classifyStreamAudioMode(stream);
    if (info.isDublado) {
      dubladoCandidates.push({
        stream,
        score: scoreEasyModeStream(stream, "dublado", { isSeries })
      });
    }
    if (info.isLegendado) {
      legendadoCandidates.push({
        stream,
        score: scoreEasyModeStream(stream, "legendado", { isSeries })
      });
    }
  }

  dubladoCandidates.sort((a, b) => b.score - a.score);
  legendadoCandidates.sort((a, b) => b.score - a.score);

  const dubRanked = dubladoCandidates.map((entry) => entry.stream);
  const legRanked = legendadoCandidates.map((entry) => entry.stream);
  const bestDub = dubRanked[0] || null;
  const bestLeg = legRanked[0] || null;

  return {
    dublado: {
      best: bestDub,
      ranked: dubRanked,
      count: dubRanked.length,
      summary: formatEasyModeSummary(bestDub, "dublado")
    },
    legendado: {
      best: bestLeg,
      ranked: legRanked,
      count: legRanked.length,
      summary: formatEasyModeSummary(bestLeg, "legendado")
    },
    totalCount: list.length
  };
}

export function isPortugueseSubtitleOption(option = {}) {
  if (!option || option.sourceType === "off") return false;
  const langKey = String(option.languageKey || option.lang || option.language || "")
    .trim()
    .toLowerCase();
  const label = [option.languageLabel, option.title, option.label, option.meta, option.sourceLabel]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (/^(pt|pob|por|pt-br|pt_br|ptbr)$/.test(langKey) || langKey.startsWith("pt-")) {
    return true;
  }
  return /\b(portugu[eê]s|portuguese|pt[\s._-]?br|ptbr|brazilian|brasil|pob)\b|🇧🇷/i.test(label);
}
