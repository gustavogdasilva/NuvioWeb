export function normalizeSearchText(value = "") {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractYear(item = {}) {
  const candidates = [
    item.year,
    item.releaseInfo,
    item.released,
    item.releaseDate,
    item.release_date
  ];
  for (const candidate of candidates) {
    const match = String(candidate || "").match(/\b(19|20)\d{2}\b/);
    if (match) return match[0];
  }
  return "";
}

function canonicalItemType(type = "") {
  const normalized = String(type || "")
    .trim()
    .toLowerCase();
  if (normalized === "tv" || normalized === "series" || normalized === "show") {
    return "series";
  }
  if (normalized === "anime") return "series";
  return "movie";
}

function buildDedupeKeys(item = {}) {
  const keys = [];
  const rawId = String(item.id || "").trim();
  const imdbMatch = rawId.match(/^(tt\d+)/i) || String(item.imdbId || "").match(/^(tt\d+)/i);
  if (imdbMatch) {
    keys.push(`imdb:${imdbMatch[1].toLowerCase()}`);
  }
  const tmdbMatch =
    rawId.match(/^tmdb:(\d+)/i) || (item.tmdbId ? [null, String(item.tmdbId).trim()] : null);
  if (tmdbMatch?.[1]) {
    keys.push(`tmdb:${canonicalItemType(item.type)}:${tmdbMatch[1]}`);
  }
  const title = normalizeSearchText(item.name || item.title);
  const year = extractYear(item);
  if (title) {
    keys.push(`title:${canonicalItemType(item.type)}:${title}:${year}`);
  }
  if (!keys.length && rawId) {
    keys.push(`raw:${rawId}`);
  }
  return keys;
}

export function scoreSearchCandidate(
  item = {},
  query = "",
  { positionInCatalog = 0, catalogWeight = 1, occurrenceCount = 1, fromTmdb = false } = {}
) {
  const normalizedQuery = normalizeSearchText(query);
  const title = normalizeSearchText(item.name || item.title);
  if (!title) return -1000;

  let score = 0;

  // 1. Text relevance (strongest signal, just like Netflix)
  if (normalizedQuery) {
    if (title === normalizedQuery) {
      score += 1200;
    } else if (title.startsWith(`${normalizedQuery} `) || title.startsWith(normalizedQuery)) {
      score += 720;
    } else if (new RegExp(`\\b${normalizedQuery.replace(/\s+/g, "\\s+")}\\b`).test(title)) {
      score += 540;
    } else if (title.includes(normalizedQuery)) {
      score += 400;
    } else {
      const queryTokens = normalizedQuery.split(" ").filter(Boolean);
      const titleTokens = new Set(title.split(" ").filter(Boolean));
      if (queryTokens.length) {
        let matched = 0;
        let prefixMatched = 0;
        for (const token of queryTokens) {
          if (titleTokens.has(token)) {
            matched += 1;
          } else if ([...titleTokens].some((candidate) => candidate.startsWith(token))) {
            prefixMatched += 1;
          }
        }
        const ratio = (matched + prefixMatched * 0.7) / queryTokens.length;
        if (matched === queryTokens.length) {
          score += 360;
        } else {
          score += Math.round(ratio * 240);
        }
      }
    }
  }

  // 2. Popularity & rating signal
  const popularity = Number(item.popularity || item.tmdbPopularity || 0);
  if (Number.isFinite(popularity) && popularity > 0) {
    score += Math.min(220, Math.round(Math.log10(popularity + 1) * 85));
  }

  const voteCount = Number(item.voteCount || item.vote_count || 0);
  if (Number.isFinite(voteCount) && voteCount > 0) {
    score += Math.min(110, Math.round(Math.log10(voteCount + 1) * 28));
  }

  const rating = Number(
    item.imdbRating || item.tmdbRating || item.voteAverage || item.vote_average || 0
  );
  if (Number.isFinite(rating) && rating > 0 && rating <= 10) {
    score += Math.round(rating * 9);
  }

  // 3. Recency gentle boost (prevents obscure 1950s items from burying current hits on partial queries)
  const year = Number(extractYear(item));
  if (Number.isFinite(year) && year >= 1950 && year <= 2035) {
    score += Math.max(0, Math.round((year - 1970) * 0.9));
  }

  // 4. Position inside source catalog & multi-catalog consensus
  const positionBonus = Math.max(0, 65 - Math.max(0, Number(positionInCatalog) || 0) * 4);
  score += Math.round(positionBonus * catalogWeight);
  if (occurrenceCount > 1) {
    score += Math.min(180, (occurrenceCount - 1) * 60);
  }
  if (fromTmdb) {
    score += 45;
  }

  // 5. Artwork presence so polished items stay ahead of empty placeholders
  if (item.poster || item.background || item.backdrop) {
    score += 40;
  }

  return score;
}

function mergeSearchEntry(existing, incoming) {
  const existingIsImdb = /^tt\d+/i.test(String(existing.id || ""));
  const incomingIsImdb = /^tt\d+/i.test(String(incoming.id || ""));
  const preferredId = existingIsImdb
    ? existing.id
    : incomingIsImdb
      ? incoming.id
      : existing.id || incoming.id;

  const existingRating = Number(existing.imdbRating || existing.tmdbRating || 0);
  const incomingRating = Number(incoming.imdbRating || incoming.tmdbRating || 0);

  return {
    ...incoming,
    ...existing,
    id: preferredId,
    name: existing.name || incoming.name || existing.title || incoming.title || "Untitled",
    type: existing.type || incoming.type || "movie",
    poster: existing.poster || incoming.poster || "",
    background:
      existing.background || existing.backdrop || incoming.background || incoming.backdrop || "",
    backdrop:
      existing.backdrop || existing.background || incoming.backdrop || incoming.background || "",
    landscapePoster: existing.landscapePoster || incoming.landscapePoster || "",
    description: existing.description || incoming.description || "",
    releaseInfo:
      existing.releaseInfo ||
      incoming.releaseInfo ||
      extractYear(existing) ||
      extractYear(incoming),
    imdbRating:
      incomingRating > existingRating
        ? incoming.imdbRating || incoming.tmdbRating
        : existing.imdbRating || existing.tmdbRating || null,
    popularity: Math.max(
      Number(existing.popularity || 0) || 0,
      Number(incoming.popularity || 0) || 0
    ),
    voteCount: Math.max(Number(existing.voteCount || 0) || 0, Number(incoming.voteCount || 0) || 0),
    addonBaseUrl: existing.addonBaseUrl || incoming.addonBaseUrl || "",
    addonId: existing.addonId || incoming.addonId || "",
    addonName: existing.addonName || incoming.addonName || "",
    catalogType:
      existing.catalogType || incoming.catalogType || existing.type || incoming.type || "movie"
  };
}

/**
 * Merges results from all searchable addon catalogs and TMDB multi-search into
 * one deduplicated, Netflix-style ranked list.
 */
export function mergeAndRankSearchResults({
  query = "",
  catalogRows = [],
  tmdbResults = [],
  filter = "all",
  limit = 60
} = {}) {
  const keyToRecord = new Map();
  const records = [];

  const ingest = (rawItem, meta = {}) => {
    if (!rawItem) return;
    const item = {
      ...rawItem,
      name: String(rawItem.name || rawItem.title || "").trim(),
      type: canonicalItemType(rawItem.type || meta.rowType || "movie"),
      releaseInfo: rawItem.releaseInfo || rawItem.year || extractYear(rawItem)
    };
    if (!item.name || !item.id) return;

    const keys = buildDedupeKeys(item);
    let record = null;
    for (const key of keys) {
      if (keyToRecord.has(key)) {
        record = keyToRecord.get(key);
        break;
      }
    }

    if (!record) {
      record = {
        item,
        bestPosition: meta.position ?? 0,
        catalogWeight: meta.catalogWeight ?? 1,
        occurrences: 1,
        fromTmdb: Boolean(meta.fromTmdb)
      };
      records.push(record);
    } else {
      record.item = mergeSearchEntry(record.item, item);
      record.bestPosition = Math.min(record.bestPosition, meta.position ?? record.bestPosition);
      record.catalogWeight = Math.max(record.catalogWeight, meta.catalogWeight ?? 1);
      record.occurrences += 1;
      record.fromTmdb = record.fromTmdb || Boolean(meta.fromTmdb);
    }

    for (const key of keys) {
      keyToRecord.set(key, record);
    }
  };

  (Array.isArray(catalogRows) ? catalogRows : []).forEach((row, rowIndex) => {
    const rowWeight = rowIndex === 0 ? 1.15 : rowIndex === 1 ? 1.05 : 1.0;
    (Array.isArray(row?.items) ? row.items : []).forEach((item, itemIndex) => {
      ingest(
        {
          ...item,
          addonBaseUrl: item.addonBaseUrl || row.addonBaseUrl || "",
          addonId: item.addonId || row.addonId || "",
          addonName: item.addonName || row.addonName || "",
          catalogType: item.catalogType || row.type || item.type || "movie"
        },
        {
          rowType: row.type,
          position: itemIndex,
          catalogWeight: rowWeight,
          fromTmdb: false
        }
      );
    });
  });

  (Array.isArray(tmdbResults) ? tmdbResults : []).forEach((item, index) => {
    const normalizedType = canonicalItemType(item.type);
    ingest(
      {
        id: /^tmdb:/i.test(String(item.id || ""))
          ? String(item.id)
          : `tmdb:${String(item.id || "")}`,
        tmdbId: String(item.id || "").replace(/^tmdb:/i, ""),
        type: normalizedType,
        name: item.title || item.name || "",
        poster: item.poster || "",
        background: item.backdrop || item.background || "",
        backdrop: item.backdrop || item.background || "",
        landscapePoster: item.backdrop || item.background || "",
        description: item.overview || item.description || "",
        releaseInfo: item.year || "",
        tmdbRating: item.voteAverage ?? null,
        popularity: item.popularity ?? 0,
        voteCount: item.voteCount ?? 0,
        addonName: "TMDB",
        catalogType: normalizedType
      },
      {
        rowType: normalizedType,
        position: index,
        catalogWeight: 1.25,
        fromTmdb: true
      }
    );
  });

  const normalizedFilter = String(filter || "all").toLowerCase();
  return records
    .filter((record) => {
      if (normalizedFilter === "movie") return record.item.type === "movie";
      if (normalizedFilter === "series") return record.item.type === "series";
      return true;
    })
    .map((record) => ({
      ...record.item,
      _searchScore: scoreSearchCandidate(record.item, query, {
        positionInCatalog: record.bestPosition,
        catalogWeight: record.catalogWeight,
        occurrenceCount: record.occurrences,
        fromTmdb: record.fromTmdb
      })
    }))
    .sort((left, right) => right._searchScore - left._searchScore)
    .slice(0, Math.max(1, Number(limit) || 60));
}
