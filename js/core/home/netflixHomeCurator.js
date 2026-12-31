import {
  getEffectiveTmdbApiKey,
  normalizeTmdbLanguageCode,
  TmdbSettingsStore
} from "../../data/local/tmdbSettingsStore.js";
import { TmdbService } from "../tmdb/tmdbService.js";
import { I18n } from "../../i18n/index.js";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const CACHE_TTL_MS = 15 * 60 * 1000;
const smartHomeCache = new Map();

function isPortugueseLocale(lang = "") {
  return String(lang || I18n.getLocale?.() || "")
    .trim()
    .toLowerCase()
    .startsWith("pt");
}

function localizedLabel(ptText, enText, lang = "") {
  return isPortugueseLocale(lang) ? ptText : enText;
}

function tmdbImageUrl(path, size = "w342") {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://image.tmdb.org/t/p/${size}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

function normalizeTmdbItem(item = {}, fallbackMediaType = "movie") {
  const mediaType =
    item.media_type === "tv" || item.media_type === "movie"
      ? item.media_type
      : fallbackMediaType === "tv" || fallbackMediaType === "series"
        ? "tv"
        : "movie";
  const type = mediaType === "tv" ? "series" : "movie";
  const id = item?.id ? `tmdb:${String(item.id)}` : "";
  const name = String(
    mediaType === "tv"
      ? item.name || item.original_name || ""
      : item.title || item.original_title || ""
  ).trim();
  if (!id || !name) return null;
  const rawDate = mediaType === "tv" ? item.first_air_date : item.release_date;
  const year = String(rawDate || "").slice(0, 4);
  return {
    id,
    tmdbId: String(item.id),
    type,
    name,
    poster: tmdbImageUrl(item.poster_path, "w342"),
    background: tmdbImageUrl(item.backdrop_path, "w1280"),
    backdrop: tmdbImageUrl(item.backdrop_path, "w1280"),
    landscapePoster: tmdbImageUrl(item.backdrop_path, "w780"),
    description: String(item.overview || "").trim(),
    releaseInfo: /^\d{4}$/.test(year) ? year : "",
    imdbRating:
      typeof item.vote_average === "number" && item.vote_average > 0
        ? Number(item.vote_average.toFixed(1))
        : null,
    tmdbRating:
      typeof item.vote_average === "number" && item.vote_average > 0
        ? Number(item.vote_average.toFixed(1))
        : null,
    popularity: Number(item.popularity || 0) || 0
  };
}

function buildSmartHomeRow({ id, title, type = "movie", items = [] } = {}) {
  const cleanItems = (Array.isArray(items) ? items : []).filter((item) => item?.id && item?.name);
  if (!cleanItems.length) return null;
  return {
    homeCatalogKey: `smart-home:${id}`,
    homeCatalogDisableKey: `smart-home:${id}`,
    rowKind: "smart-home",
    pinToTop: true,
    addonId: "nuvio-smart-home",
    addonName: "Nuvio",
    addonBaseUrl: "",
    catalogId: id,
    catalogName: title,
    type,
    result: {
      status: "success",
      data: {
        items: cleanItems,
        hasMore: false
      }
    }
  };
}

export function selectRecommendationSeeds({
  continueWatching = [],
  watchedItems = [],
  maxSeeds = 2
} = {}) {
  const combined = [];
  const push = (entry, fallbackTimestamp = 0) => {
    if (!entry) return;
    const rawId = String(entry.contentId || entry.itemId || entry.id || "").trim();
    const title = String(entry.title || entry.name || entry.seriesTitle || "").trim();
    if (!rawId || !title) return;
    const rawType = String(entry.contentType || entry.type || "movie")
      .trim()
      .toLowerCase();
    const type =
      rawType === "series" || rawType === "tv" || rawType === "episode" ? "series" : "movie";
    const updatedAt =
      Number(entry.updatedAt || entry.watchedAt || entry.lastWatched || fallbackTimestamp) || 0;
    combined.push({ id: rawId, title, type, updatedAt });
  };

  (Array.isArray(continueWatching) ? continueWatching : []).forEach((item, index) =>
    push(item, Date.now() - index * 1000)
  );
  (Array.isArray(watchedItems) ? watchedItems : []).forEach((item, index) =>
    push(item, Date.now() - 100_000 - index * 1000)
  );

  combined.sort((left, right) => right.updatedAt - left.updatedAt);

  const seen = new Set();
  const seeds = [];
  for (const seed of combined) {
    const key = `${seed.type}:${seed.id.split(":")[0].toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    seeds.push(seed);
    if (seeds.length >= maxSeeds) break;
  }
  return seeds;
}

function buildWatchedIdLookup(watchedItems = [], continueWatching = []) {
  const ids = new Set();
  for (const entry of [...(watchedItems || []), ...(continueWatching || [])]) {
    const raw = String(entry?.contentId || entry?.itemId || entry?.id || "")
      .trim()
      .toLowerCase()
      .split(":")[0];
    if (raw) ids.add(raw);
    const tmdb = String(entry?.tmdbId || "").trim();
    if (tmdb) ids.add(`tmdb:${tmdb}`);
  }
  return ids;
}

async function fetchTmdbList(
  path,
  apiKey,
  language,
  fallbackType,
  { fetchImpl = fetch, signal } = {}
) {
  const separator = path.includes("?") ? "&" : "?";
  const url = `${TMDB_BASE_URL}${path}${separator}api_key=${encodeURIComponent(apiKey)}&language=${encodeURIComponent(language)}&page=1`;
  const response = await fetchImpl(url, { signal });
  if (!response?.ok) return [];
  const data = await response.json();
  return (Array.isArray(data?.results) ? data.results : [])
    .map((item) => normalizeTmdbItem(item, fallbackType))
    .filter((item) => item && item.poster);
}

/**
 * Fallback Netflix-style curation built from existing addon catalog rows when
 * no TMDB API key is configured.
 */
export function buildFallbackSmartHomeRows({ catalogRows = [], language = "" } = {}) {
  const allItems = [];
  const seen = new Set();
  for (const row of Array.isArray(catalogRows) ? catalogRows : []) {
    if (row?.rowKind === "smart-home" || row?.rowKind === "collection") continue;
    const items = Array.isArray(row?.result?.data?.items) ? row.result.data.items : [];
    for (const item of items) {
      const id = String(item?.id || "").trim();
      if (!id || seen.has(id) || !item?.poster) continue;
      seen.add(id);
      allItems.push({
        ...item,
        type: item.type || row.type || "movie"
      });
    }
  }
  if (allItems.length < 6) return [];

  const topRated = [...allItems]
    .filter((item) => Number(item.imdbRating || item.tmdbRating || 0) >= 7.5)
    .sort(
      (left, right) =>
        Number(right.imdbRating || right.tmdbRating || 0) -
        Number(left.imdbRating || left.tmdbRating || 0)
    )
    .slice(0, 18);

  const rows = [];
  if (topRated.length >= 4) {
    rows.push(
      buildSmartHomeRow({
        id: "top-rated-curated",
        title: localizedLabel("Mais bem avaliados", "Top Rated", language),
        type: "movie",
        items: topRated
      })
    );
  }
  return rows.filter(Boolean);
}

export async function loadNetflixSmartHomeRows({
  profileId = "default",
  continueWatching = [],
  watchedItems = [],
  existingCatalogRows = [],
  signal,
  fetchImpl = globalThis.fetch,
  ensureTmdbId = TmdbService.ensureTmdbId.bind(TmdbService)
} = {}) {
  const settings = TmdbSettingsStore.get();
  const apiKey = getEffectiveTmdbApiKey();
  const language = normalizeTmdbLanguageCode(settings.language || I18n.getLocale?.() || "pt-BR");

  if (!apiKey) {
    return buildFallbackSmartHomeRows({ catalogRows: existingCatalogRows, language });
  }

  const seeds = selectRecommendationSeeds({ continueWatching, watchedItems, maxSeeds: 2 });
  const seedKey = seeds.map((seed) => `${seed.type}:${seed.id}`).join("|");
  const cacheKey = `${profileId}|${language}|${seedKey}`;
  const cached = smartHomeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.rows;
  }

  const watchedLookup = buildWatchedIdLookup(watchedItems, continueWatching);

  const [trendingAll, trendingMovies, trendingTv, topMovies, topTv, becauseRows] =
    await Promise.all([
      fetchTmdbList("/trending/all/week", apiKey, language, "movie", { fetchImpl, signal }).catch(
        () => []
      ),
      fetchTmdbList("/trending/movie/week", apiKey, language, "movie", { fetchImpl, signal }).catch(
        () => []
      ),
      fetchTmdbList("/trending/tv/week", apiKey, language, "tv", { fetchImpl, signal }).catch(
        () => []
      ),
      fetchTmdbList("/movie/top_rated", apiKey, language, "movie", { fetchImpl, signal }).catch(
        () => []
      ),
      fetchTmdbList("/tv/top_rated", apiKey, language, "tv", { fetchImpl, signal }).catch(() => []),
      Promise.all(
        seeds.map(async (seed) => {
          const tmdbId = await ensureTmdbId(seed.id, seed.type, {
            requireEnabled: false,
            signal
          }).catch(() => null);
          if (!tmdbId) return null;
          const tmdbType = seed.type === "series" ? "tv" : "movie";
          let recs = await fetchTmdbList(
            `/${tmdbType}/${encodeURIComponent(String(tmdbId))}/recommendations`,
            apiKey,
            language,
            tmdbType,
            { fetchImpl, signal }
          ).catch(() => []);
          if (recs.length < 4) {
            recs = await fetchTmdbList(
              `/${tmdbType}/${encodeURIComponent(String(tmdbId))}/similar`,
              apiKey,
              language,
              tmdbType,
              { fetchImpl, signal }
            ).catch(() => []);
          }
          const filtered = recs
            .filter(
              (item) =>
                !watchedLookup.has(String(item.id || "").toLowerCase()) &&
                String(item.tmdbId || "") !== String(tmdbId)
            )
            .sort((left, right) => right.popularity - left.popularity)
            .slice(0, 18);
          if (filtered.length < 3) return null;
          return buildSmartHomeRow({
            id: `because-${seed.type}-${tmdbId}`,
            title: localizedLabel(
              `Porque você assistiu ${seed.title}`,
              `Because you watched ${seed.title}`,
              language
            ),
            type: seed.type,
            items: filtered
          });
        })
      )
    ]);

  const interleavedTopRated = [];
  const maxTop = Math.max(topMovies.length, topTv.length);
  for (let index = 0; index < maxTop && interleavedTopRated.length < 18; index += 1) {
    if (topMovies[index]) interleavedTopRated.push(topMovies[index]);
    if (topTv[index] && interleavedTopRated.length < 18) interleavedTopRated.push(topTv[index]);
  }

  const rows = [
    buildSmartHomeRow({
      id: "trending-week",
      title: localizedLabel("Em alta esta semana", "Trending This Week", language),
      type: "movie",
      items: trendingAll.slice(0, 18)
    }),
    ...becauseRows.filter(Boolean),
    buildSmartHomeRow({
      id: "trending-movies",
      title: localizedLabel("Filmes populares da semana", "Popular Movies This Week", language),
      type: "movie",
      items: trendingMovies.slice(0, 18)
    }),
    buildSmartHomeRow({
      id: "trending-series",
      title: localizedLabel("Séries populares da semana", "Popular Series This Week", language),
      type: "series",
      items: trendingTv.slice(0, 18)
    }),
    buildSmartHomeRow({
      id: "top-rated",
      title: localizedLabel("Mais bem avaliados", "Top Rated", language),
      type: "movie",
      items: interleavedTopRated
    })
  ].filter(Boolean);

  if (rows.length) {
    smartHomeCache.set(cacheKey, { at: Date.now(), rows });
  }
  return rows;
}
