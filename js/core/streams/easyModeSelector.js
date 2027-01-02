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

function parseDeviceInfoObject(raw) {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function normalizeTargetResolution(value = "") {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  if (raw === "4k" || raw === "2160p" || raw === "uhd") return "4K";
  if (raw === "1080p" || raw === "fhd") return "1080p";
  if (raw === "720p" || raw === "hd") return "720p";
  return "";
}

export function detectDeviceResolutionInfo(env = globalThis) {
  if (!env || typeof env !== "object") {
    return {
      targetResolution: "1080p",
      label: "Full HD (1080p)",
      dimensions: "",
      source: "Padrão",
      badgeText: "Tela: Full HD (1080p)"
    };
  }

  // 1. LG webOS native device info (UI runs at 1080p even on 4K/8K panels).
  const webosInfo =
    parseDeviceInfoObject(env.webOSSystem?.deviceInfo) ||
    parseDeviceInfoObject(env.PalmSystem?.deviceInfo);
  if (webosInfo) {
    const sw = Number(webosInfo.screenWidth || 0);
    const sh = Number(webosInfo.screenHeight || 0);
    const dims = sw > 0 && sh > 0 ? `${Math.round(sw)}×${Math.round(sh)}` : "";
    if (webosInfo.uhd === true || webosInfo.uhd8K === true || sw >= 3200 || sh >= 1800) {
      const resolvedDims = dims || (webosInfo.uhd8K ? "7680×4320" : "3840×2160");
      return {
        targetResolution: "4K",
        label: "4K UHD",
        dimensions: resolvedDims,
        source: "LG webOS",
        badgeText: `Tela: 4K UHD (${resolvedDims} · LG webOS)`
      };
    }
    if (sw >= 1600 || sh >= 900) {
      const resolvedDims = dims || "1920×1080";
      return {
        targetResolution: "1080p",
        label: "Full HD (1080p)",
        dimensions: resolvedDims,
        source: "LG webOS",
        badgeText: `Tela: Full HD (${resolvedDims} · LG webOS)`
      };
    }
    if (sw > 0 && sw < 1600) {
      return {
        targetResolution: "720p",
        label: "HD (720p)",
        dimensions: dims,
        source: "LG webOS",
        badgeText: `Tela: HD 720p (${dims} · LG webOS)`
      };
    }
  }

  // 2. Samsung Tizen native productinfo API (panel capability is independent of 1080p OSD).
  const productInfo = env.webapis?.productinfo;
  if (productInfo) {
    try {
      if (
        typeof productInfo.is8KPanelSupported === "function" &&
        productInfo.is8KPanelSupported()
      ) {
        return {
          targetResolution: "4K",
          label: "4K UHD",
          dimensions: "7680×4320",
          source: "Samsung Tizen",
          badgeText: "Tela: 8K/4K UHD (Samsung Tizen)"
        };
      }
    } catch {
      // Ignore optional 8K probe failures on older Tizen TVs.
    }
    try {
      if (typeof productInfo.isUdPanelSupported === "function") {
        const is4k = Boolean(productInfo.isUdPanelSupported());
        return is4k
          ? {
              targetResolution: "4K",
              label: "4K UHD",
              dimensions: "3840×2160",
              source: "Samsung Tizen",
              badgeText: "Tela: 4K UHD (3840×2160 · Samsung Tizen)"
            }
          : {
              targetResolution: "1080p",
              label: "Full HD (1080p)",
              dimensions: "1920×1080",
              source: "Samsung Tizen",
              badgeText: "Tela: Full HD (1920×1080 · Samsung Tizen)"
            };
      }
    } catch {
      // Fall through to viewport/screen heuristics.
    }
  }

  // 3. Mobile phones (iPhone/Android) stay on 1080p sweet spot to avoid unnecessary 4K bandwidth/heaviness.
  const ua = String(env.navigator?.userAgent || "").toLowerCase();
  const isTvUa = /\b(webos|web0s|tizen|smart-?tv|vidaa|googletv|android tv|appletv)\b/i.test(ua);
  const rawW = Number(env.screen?.width || env.innerWidth || 0);
  const rawH = Number(env.screen?.height || env.innerHeight || 0);
  const minLogical = rawW > 0 && rawH > 0 ? Math.min(rawW, rawH) : 0;
  const isPhone =
    !isTvUa &&
    (/\b(iphone|ipod|android.*mobile|mobile)\b/i.test(ua) ||
      (minLogical > 0 && minLogical < 768 && Number(env.navigator?.maxTouchPoints || 0) > 0));
  if (isPhone) {
    return {
      targetResolution: "1080p",
      label: "Full HD (1080p)",
      dimensions: rawW > 0 && rawH > 0 ? `${Math.round(rawW)}×${Math.round(rawH)}` : "",
      source: "Celular",
      badgeText: "Tela: Full HD 1080p (Celular)"
    };
  }

  // 4. Desktop monitors, tablets, and generic TVs: measure physical resolution.
  const dpr = Math.max(1, Number(env.devicePixelRatio || 1));
  const physW = Math.round(rawW * dpr);
  const physH = Math.round(rawH * dpr);
  const dims = physW > 0 && physH > 0 ? `${physW}×${physH}` : "";
  const maxPhys = Math.max(physW, physH);
  const minPhys = Math.min(physW, physH);
  if (maxPhys >= 3200 || minPhys >= 1800) {
    return {
      targetResolution: "4K",
      label: "4K UHD",
      dimensions: dims,
      source: "Tela",
      badgeText: dims ? `Tela: 4K UHD (${dims})` : "Tela: 4K UHD"
    };
  }
  if (maxPhys >= 1600 || minPhys >= 900) {
    return {
      targetResolution: "1080p",
      label: "Full HD (1080p)",
      dimensions: dims,
      source: "Tela",
      badgeText: dims ? `Tela: Full HD (${dims})` : "Tela: Full HD (1080p)"
    };
  }
  if (maxPhys > 0 && maxPhys < 1600) {
    return {
      targetResolution: "720p",
      label: "HD (720p)",
      dimensions: dims,
      source: "Tela",
      badgeText: dims ? `Tela: HD 720p (${dims})` : "Tela: HD (720p)"
    };
  }
  return {
    targetResolution: "1080p",
    label: "Full HD (1080p)",
    dimensions: "",
    source: "Padrão",
    badgeText: "Tela: Full HD (1080p)"
  };
}

export function detectDeviceTargetResolution(env = globalThis) {
  return detectDeviceResolutionInfo(env).targetResolution;
}

export function formatDeviceResolutionLabel(targetResolution = "1080p") {
  const normalized = normalizeTargetResolution(targetResolution) || "1080p";
  if (normalized === "4K") return "Tela 4K";
  if (normalized === "720p") return "Tela HD";
  return "Tela Full HD";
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

export function scoreEasyModeStream(
  stream = {},
  mode = "dublado",
  { isSeries = false, targetResolution = "1080p" } = {}
) {
  const { combined } = streamTextParts(stream);
  const classification = classifyStreamAudioMode(stream);
  const desiredResolution = normalizeTargetResolution(targetResolution) || "1080p";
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

  // Match the stream resolution to the device screen capability (e.g. 4K TV -> 4K first).
  const resolution = detectStreamResolution(stream);
  if (desiredResolution === "4K") {
    if (resolution === "4K") score += 195;
    else if (resolution === "1080p") score += 125;
    else if (resolution === "720p") score += 75;
    else if (resolution === "480p") score += 25;
    else score += 55;
  } else if (desiredResolution === "720p") {
    if (resolution === "720p") score += 165;
    else if (resolution === "1080p") score += 120;
    else if (resolution === "4K") score += 70;
    else if (resolution === "480p") score += 40;
    else score += 55;
  } else {
    if (resolution === "1080p") score += 170;
    else if (resolution === "4K") score += 110;
    else if (resolution === "720p") score += 85;
    else if (resolution === "480p") score += 30;
    else score += 60;
  }

  // Prefer compatible codecs and penalize REMUX/TrueHD/DV/CAM rips.
  if (FRIENDLY_CODEC_RE.test(combined)) score += 35;
  if (HEAVY_CODEC_RE.test(combined)) score -= 75;
  if (BAD_SOURCE_RE.test(combined)) score -= 250;
  if (stream?.usenetUnavailable || /unavailable|error|failed/i.test(String(stream?.name || ""))) {
    score -= 500;
  }

  // File size sweet spot adapts to 4K vs 1080p so 4K WEB-DL releases aren't penalized on 4K TVs.
  const sizeGb = parseStreamSizeGb(stream);
  if (sizeGb != null) {
    const is4kStream = resolution === "4K";
    if (isSeries) {
      const minGb = is4kStream ? 0.6 : 0.25;
      const maxSweetGb = is4kStream ? 9 : 3.5;
      const hugeGb = is4kStream ? 18 : 8;
      if (sizeGb >= minGb && sizeGb <= maxSweetGb) score += 30;
      else if (sizeGb > hugeGb) score -= 50;
      else if (sizeGb < 0.1) score -= 25;
    } else {
      const minGb = is4kStream ? 3.5 : 1.2;
      const maxSweetGb = is4kStream ? 30 : 12;
      const hugeGb = is4kStream ? 50 : 25;
      if (sizeGb >= minGb && sizeGb <= maxSweetGb) score += 30;
      else if (sizeGb > hugeGb) score -= 55;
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
    parts.push("Áudio original · Legenda PT-BR");
  } else {
    parts.push("Áudio PT-BR · Sem legenda");
  }
  return parts.join(" · ");
}

export function pickEasyModeOptions(
  streams = [],
  { isSeries = false, targetResolution = "" } = {}
) {
  const list = Array.isArray(streams) ? streams.filter(Boolean) : [];
  const detectedInfo = detectDeviceResolutionInfo();
  const explicitTarget = normalizeTargetResolution(targetResolution);
  const resolvedTargetResolution = explicitTarget || detectedInfo.targetResolution;
  const deviceResolutionBadge = explicitTarget
    ? `Tela: ${formatDeviceResolutionLabel(explicitTarget).replace(/^Tela\s+/i, "")}`
    : detectedInfo.badgeText;
  const dubladoCandidates = [];
  const legendadoCandidates = [];

  for (const stream of list) {
    const info = classifyStreamAudioMode(stream);
    if (info.isDublado) {
      dubladoCandidates.push({
        stream,
        score: scoreEasyModeStream(stream, "dublado", {
          isSeries,
          targetResolution: resolvedTargetResolution
        })
      });
    }
    if (info.isLegendado) {
      legendadoCandidates.push({
        stream,
        score: scoreEasyModeStream(stream, "legendado", {
          isSeries,
          targetResolution: resolvedTargetResolution
        })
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
    targetResolution: resolvedTargetResolution,
    deviceResolutionLabel: formatDeviceResolutionLabel(resolvedTargetResolution),
    deviceResolutionBadge,
    deviceResolutionInfo: detectedInfo,
    dublado: {
      best: bestDub,
      ranked: dubRanked,
      count: dubRanked.length,
      resolution: bestDub ? detectStreamResolution(bestDub) : "",
      summary: formatEasyModeSummary(bestDub, "dublado")
    },
    legendado: {
      best: bestLeg,
      ranked: legRanked,
      count: legRanked.length,
      resolution: bestLeg ? detectStreamResolution(bestLeg) : "",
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

export function getSubtitleOptionIdentity(option = {}) {
  if (!option || typeof option !== "object") return "";
  const url = String(option.entry?.track?.url || option.url || "").trim();
  if (url) return `url:${url}`;
  const id = String(option.id || option.entry?.id || "").trim();
  if (id) return `id:${id}`;
  return [option.sourceType, option.languageKey, option.title, option.label, option.meta]
    .filter(Boolean)
    .join("|");
}

export function pickNextUntriedSubtitleOption(options = [], triedKeys = new Set()) {
  const tried =
    triedKeys instanceof Set
      ? new Set(triedKeys)
      : new Set(Array.isArray(triedKeys) ? triedKeys : []);
  const eligible = (Array.isArray(options) ? options : []).filter(
    (entry) => entry && entry.sourceType !== "off" && !entry.entry?.disabled
  );
  if (!eligible.length) {
    return { option: null, key: "", index: 0, total: 0, wrapped: false, triedKeys: tried };
  }

  const ptOptions = eligible.filter((entry) => isPortugueseSubtitleOption(entry));
  const basePool = ptOptions.length ? ptOptions : eligible;
  // Prefer addon subtitles first because AutoSync can align and retime them automatically.
  const pool = [
    ...basePool.filter((entry) => entry.sourceType === "addon"),
    ...basePool.filter((entry) => entry.sourceType !== "addon")
  ];

  const active = pool.find((entry) => entry.selected) || null;
  const activeKey = active ? getSubtitleOptionIdentity(active) : "";
  if (activeKey) {
    tried.add(activeKey);
  }

  let nextOption = pool.find((entry) => {
    const key = getSubtitleOptionIdentity(entry);
    return key && !tried.has(key);
  });
  let wrapped = false;

  if (!nextOption) {
    wrapped = true;
    tried.clear();
    if (activeKey && pool.length > 1) {
      tried.add(activeKey);
    }
    nextOption =
      pool.find((entry) => {
        const key = getSubtitleOptionIdentity(entry);
        return key && !tried.has(key);
      }) || pool[0];
  }

  const chosenKey = getSubtitleOptionIdentity(nextOption);
  if (chosenKey) {
    tried.add(chosenKey);
  }

  return {
    option: nextOption,
    key: chosenKey,
    index: pool.indexOf(nextOption) + 1,
    total: pool.length,
    wrapped,
    triedKeys: tried
  };
}
