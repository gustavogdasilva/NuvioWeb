function normalizeRawUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (/^stremio:\/\//i.test(trimmed)) {
    return `https://${trimmed.slice("stremio://".length)}`;
  }
  return trimmed;
}

function isHttpUrl(value) {
  return /^https?:\/\/\S+/i.test(String(value || "").trim());
}

export function parseStremioAddonBackup(rawInput, canonicalizeUrl = (url) => url) {
  const parsed = typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.addons)
      ? parsed.addons
      : Array.isArray(parsed?.data)
        ? parsed.data
        : null;

  if (!list) {
    throw new Error("Formato de backup inválido. Envie um arquivo JSON exportado do Stremio.");
  }

  const seen = new Set();
  const entries = [];
  for (const item of list) {
    const rawUrl =
      typeof item === "string"
        ? normalizeRawUrl(item)
        : normalizeRawUrl(item?.transportUrl || item?.url || item?.manifestUrl || item?.baseUrl);
    if (!isHttpUrl(rawUrl)) continue;
    const url = String(canonicalizeUrl(rawUrl) || rawUrl).trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const name =
      typeof item === "object" && item
        ? String(
            item.displayName ||
              item.display_name ||
              item.customName ||
              item.name ||
              item.manifest?.name ||
              ""
          ).trim()
        : "";
    entries.push({
      url,
      name,
      enabled: typeof item === "object" && item ? item.enabled !== false : true
    });
  }

  if (!entries.length) {
    throw new Error("Nenhum addon com URL válida foi encontrado neste arquivo JSON.");
  }

  return entries;
}
