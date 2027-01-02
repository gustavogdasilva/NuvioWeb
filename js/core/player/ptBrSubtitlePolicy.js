function normalizePolicyText(value = "") {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export const NON_PORTUGUESE_AUDIO_TARGET = "__non_pt__";

const LEGENDADO_PATTERN =
  /(?:^|[^a-z0-9])(legendado|legendada|leg|subbed|subtitled|pt[\s._-]*br[\s._-]*sub|legenda[\s._-]*pt(?:[\s._-]*br)?)(?:$|[^a-z0-9])/i;

const DUBLADO_PATTERN =
  /(?:^|[^a-z0-9])(dublado|dublada|dub|nacional|audio[\s._-]*pt[\s._-]*br|audio[\s._-]*portugues)(?:$|[^a-z0-9])/i;

const DUAL_AUDIO_PATTERN = /(?:^|[^a-z0-9])(dual[\s._-]*audio|dual)(?:$|[^a-z0-9])/i;

const PT_AUDIO_CODE_SET = new Set(["pt", "pt-br", "pt_br", "ptbr", "por", "pob", "pb", "bra"]);
const PT_AUDIO_LABEL_PATTERN =
  /(?:^|[^a-z0-9])(pt[\s._-]*br|ptbr|pob|portuguese|portugues|brazil|brasil|brasileiro|dublado|dublada|nacional)(?:$|[^a-z0-9])/i;

export function buildStreamPolicyDescriptor(stream = null, fallbackText = "") {
  const parts = [];
  if (typeof stream === "string") {
    parts.push(stream);
  } else if (stream && typeof stream === "object") {
    parts.push(
      stream.label,
      stream.title,
      stream.name,
      stream.description,
      stream.subtitle,
      stream.filename,
      stream.addonName,
      stream.behaviorHints?.filename,
      stream.raw?.title,
      stream.raw?.name,
      stream.raw?.description,
      stream.raw?.behaviorHints?.filename
    );
  }
  if (fallbackText) {
    parts.push(fallbackText);
  }
  return parts
    .map((entry) => String(entry || "").trim())
    .filter(Boolean)
    .join(" ");
}

export function classifyStreamDubSubIntent(descriptor = "") {
  const text = normalizePolicyText(descriptor);
  if (!text) return "neutral";
  const hasDual = DUAL_AUDIO_PATTERN.test(text);
  const hasLegendado = LEGENDADO_PATTERN.test(text);
  const hasDublado = DUBLADO_PATTERN.test(text);
  if (hasDual || (hasLegendado && hasDublado)) {
    return "dual";
  }
  if (hasLegendado) {
    return "legendado";
  }
  if (hasDublado) {
    return "dublado";
  }
  return "neutral";
}

export function resolveStreamAudioIntent({ explicitIntent = null, streamDescriptor = "" } = {}) {
  const explicit = normalizePolicyText(explicitIntent).trim();
  if (explicit === "dublado" || explicit === "legendado") {
    return explicit;
  }
  const classified = classifyStreamDubSubIntent(streamDescriptor);
  if (classified === "dublado" || classified === "legendado") {
    return classified;
  }
  return "neutral";
}

export function resolvePreferredAudioTargetsForIntent({
  explicitIntent = null,
  streamDescriptor = "",
  originalLanguage = ""
} = {}) {
  const intent = resolveStreamAudioIntent({ explicitIntent, streamDescriptor });
  if (intent === "dublado") {
    return ["pt-br", "pt"];
  }
  if (intent === "legendado") {
    const normalizedOriginal = String(originalLanguage || "")
      .trim()
      .toLowerCase();
    return Array.from(
      new Set([normalizedOriginal, "original", NON_PORTUGUESE_AUDIO_TARGET].filter(Boolean))
    );
  }
  return null;
}

export function isPortugueseAudioTrack(track = null) {
  if (!track || typeof track !== "object") {
    return null;
  }
  const codeCandidates = [
    track.languageKey,
    track.language,
    track.lang,
    track.track?.language,
    track.track?.lang
  ]
    .map((value) => normalizePolicyText(value).trim())
    .filter((value) => value && value !== "und" && value !== "unknown" && value !== "default");

  for (const code of codeCandidates) {
    if (PT_AUDIO_CODE_SET.has(code) || code.startsWith("pt-") || code.startsWith("pt_")) {
      return true;
    }
  }

  const labelCandidates = [
    track.languageLabel,
    track.title,
    track.label,
    track.name,
    track.track?.label,
    track.track?.name
  ]
    .map((value) => normalizePolicyText(value).trim())
    .filter(Boolean);

  for (const label of labelCandidates) {
    if (PT_AUDIO_LABEL_PATTERN.test(label)) {
      return true;
    }
  }

  if (codeCandidates.length > 0 || labelCandidates.length > 0) {
    return false;
  }
  return null;
}

/**
 * Enforces user's PT-BR audio & subtitle policy:
 * - Selected "dublado" (or dual-audio with PT-BR audio) => force PT-BR audio and NO subtitle (off).
 * - Selected "legendado" (or dual-audio with non-PT-BR audio) => force original/non-PT-BR audio and PT-BR subtitle.
 * - Otherwise => defer to default player preferences.
 */
export function resolvePtBrSubtitlePolicy({
  explicitIntent = null,
  streamDescriptor = "",
  selectedAudioTrack = null,
  audioTracks = []
} = {}) {
  const explicit = normalizePolicyText(explicitIntent).trim();
  const intent =
    explicit === "dublado" || explicit === "legendado"
      ? explicit
      : classifyStreamDubSubIntent(streamDescriptor);
  if (intent === "neutral") {
    return { action: "default", intent, audioIsPtBr: null, targets: null };
  }

  let audioIsPtBr = isPortugueseAudioTrack(selectedAudioTrack);
  if (audioIsPtBr === null && Array.isArray(audioTracks) && audioTracks.length === 1) {
    audioIsPtBr = isPortugueseAudioTrack(audioTracks[0]);
  }

  if (intent === "dublado" && (audioIsPtBr === true || audioIsPtBr === null)) {
    return { action: "force_off", intent, audioIsPtBr, targets: [] };
  }
  if (intent === "dual" && audioIsPtBr === true) {
    return { action: "force_off", intent, audioIsPtBr, targets: [] };
  }

  if (intent === "legendado" && (audioIsPtBr === false || audioIsPtBr === null)) {
    return { action: "force_ptbr", intent, audioIsPtBr, targets: ["pt-br", "pt"] };
  }
  if (intent === "dual" && audioIsPtBr === false) {
    return { action: "force_ptbr", intent, audioIsPtBr, targets: ["pt-br", "pt"] };
  }

  return { action: "default", intent, audioIsPtBr, targets: null };
}
