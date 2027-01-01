import {
  getEffectiveTmdbApiKey,
  normalizeTmdbLanguageCode,
  TmdbSettingsStore
} from "../../data/local/tmdbSettingsStore.js";
import { TmdbService } from "../tmdb/tmdbService.js";
import { I18n } from "../../i18n/index.js";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const CINEMETA_BASE_URL = "https://v3-cinemeta.strem.io";
const CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const smartHomeCache = new Map();
const cinemetaCatalogCache = new Map();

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

function fetchWithTimeout(fetchImpl, url, { signal, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== "function") {
    return Promise.resolve(null);
  }
  let timer = null;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const onAbort = () => controller?.abort();
  if (signal && controller) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener?.("abort", onAbort, { once: true });
    }
  }
  const effectiveSignal = controller ? controller.signal : signal;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve(null);
    }, timeoutMs);
  });
  return Promise.race([
    fetchImpl(url, effectiveSignal ? { signal: effectiveSignal } : {}).catch(() => null),
    timeoutPromise
  ]).finally(() => {
    if (timer) clearTimeout(timer);
    if (signal && controller) {
      signal.removeEventListener?.("abort", onAbort);
    }
  });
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

function normalizeCinemetaItem(meta = {}, fallbackType = "movie") {
  const id = String(meta?.id || "").trim();
  const name = String(meta?.name || "").trim();
  const poster = String(meta?.poster || "").trim();
  if (!id || !name || !poster) return null;
  const type =
    String(meta?.type || fallbackType || "movie").toLowerCase() === "series" ? "series" : "movie";
  const ratingNum = Number(meta?.imdbRating);
  const genres = Array.isArray(meta?.genres)
    ? meta.genres.map((g) => String(g || "").trim()).filter(Boolean)
    : [];
  return {
    id,
    type,
    name,
    poster,
    background: String(meta?.background || "").trim(),
    backdrop: String(meta?.background || "").trim(),
    logo: String(meta?.logo || "").trim(),
    description: String(meta?.description || "").trim(),
    releaseInfo: String(meta?.releaseInfo || "").trim(),
    genres,
    imdbRating: Number.isFinite(ratingNum) && ratingNum > 0 ? Number(ratingNum.toFixed(1)) : null,
    addonBaseUrl: CINEMETA_BASE_URL,
    addonId: "com.linvo.cinemeta",
    addonName: "Cinemeta"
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
    const genres = Array.isArray(entry.genres)
      ? entry.genres
          .map((g) =>
            String(g || "")
              .trim()
              .toLowerCase()
          )
          .filter(Boolean)
      : [];
    combined.push({ id: rawId, title, type, updatedAt, genres });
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
  const response = await fetchWithTimeout(fetchImpl, url, { signal });
  if (!response?.ok) return [];
  const data = await response.json();
  return (Array.isArray(data?.results) ? data.results : [])
    .map((item) => normalizeTmdbItem(item, fallbackType))
    .filter((item) => item && item.poster);
}

async function fetchCinemetaList(type, catalogId, { fetchImpl = globalThis.fetch, signal } = {}) {
  const cacheKey = `${type}:${catalogId}`;
  const cached = cinemetaCatalogCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.items;
  }
  const url = `${CINEMETA_BASE_URL}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}.json`;
  const response = await fetchWithTimeout(fetchImpl, url, { signal });
  if (!response?.ok) return [];
  const data = await response.json().catch(() => null);
  const items = (Array.isArray(data?.metas) ? data.metas : [])
    .map((meta) => normalizeCinemetaItem(meta, type))
    .filter(Boolean);
  if (items.length) {
    cinemetaCatalogCache.set(cacheKey, { at: Date.now(), items });
  }
  return items;
}

function interleaveUnique(left = [], right = [], limit = 18) {
  const out = [];
  const seen = new Set();
  const maxLen = Math.max(left.length, right.length);
  for (let index = 0; index < maxLen && out.length < limit; index += 1) {
    for (const candidate of [left[index], right[index]]) {
      if (!candidate?.id) continue;
      const key = String(candidate.id).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(candidate);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function buildGenreBasedBecauseRows({
  seeds = [],
  pool = [],
  watchedLookup = new Set(),
  language = ""
} = {}) {
  if (!seeds.length || !pool.length) return [];
  const poolById = new Map(
    pool.map((item) => [
      String(item.id || "")
        .toLowerCase()
        .split(":")[0],
      item
    ])
  );
  const rows = [];
  for (const seed of seeds) {
    const baseId = String(seed.id || "")
      .toLowerCase()
      .split(":")[0];
    const matchedSeed = poolById.get(baseId);
    const seedGenres = new Set(
      (seed.genres?.length ? seed.genres : matchedSeed?.genres || [])
        .map((g) =>
          String(g || "")
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    );
    const candidates = pool
      .filter((item) => {
        const itemBaseId = String(item.id || "")
          .toLowerCase()
          .split(":")[0];
        if (!itemBaseId || itemBaseId === baseId || watchedLookup.has(itemBaseId)) return false;
        return item.type === seed.type;
      })
      .map((item) => {
        const itemGenres = (Array.isArray(item.genres) ? item.genres : []).map((g) =>
          String(g || "")
            .trim()
            .toLowerCase()
        );
        const overlap = seedGenres.size ? itemGenres.filter((g) => seedGenres.has(g)).length : 0;
        const rating = Number(item.imdbRating || item.tmdbRating || 0) || 0;
        return { item, overlap, score: overlap * 10 + rating };
      })
      .filter((entry) => (seedGenres.size ? entry.overlap > 0 : true))
      .sort((a, b) => b.score - a.score)
      .slice(0, 18)
      .map((entry) => entry.item);

    if (candidates.length >= 4) {
      rows.push(
        buildSmartHomeRow({
          id: `because-${seed.type}-${baseId.replace(/[^a-z0-9_-]/g, "")}`,
          title: localizedLabel(
            `Porque você assistiu ${seed.title}`,
            `Because you watched ${seed.title}`,
            language
          ),
          type: seed.type,
          items: candidates
        })
      );
    }
  }
  return rows.filter(Boolean);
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

async function loadPublicCinemetaSmartHomeRows({
  language = "pt-BR",
  seeds = [],
  watchedLookup = new Set(),
  existingCatalogRows = [],
  fetchImpl = globalThis.fetch,
  signal
} = {}) {
  const [topMovies, topSeries, ratedMovies, ratedSeries] = await Promise.all([
    fetchCinemetaList("movie", "top", { fetchImpl, signal }).catch(() => []),
    fetchCinemetaList("series", "top", { fetchImpl, signal }).catch(() => []),
    fetchCinemetaList("movie", "imdbRating", { fetchImpl, signal }).catch(() => []),
    fetchCinemetaList("series", "imdbRating", { fetchImpl, signal }).catch(() => [])
  ]);

  const combinedPool = [];
  const poolSeen = new Set();
  const pushPool = (items = []) => {
    for (const item of items) {
      const id = String(item?.id || "").trim();
      if (!id || !item?.poster || poolSeen.has(id)) continue;
      poolSeen.add(id);
      combinedPool.push(item);
    }
  };
  pushPool(topMovies);
  pushPool(topSeries);
  pushPool(ratedMovies);
  pushPool(ratedSeries);
  for (const row of Array.isArray(existingCatalogRows) ? existingCatalogRows : []) {
    if (row?.rowKind === "smart-home" || row?.rowKind === "collection") continue;
    pushPool(row?.result?.data?.items || []);
  }

  if (!combinedPool.length) {
    return buildFallbackSmartHomeRows({ catalogRows: existingCatalogRows, language });
  }

  const trendingWeek = interleaveUnique(topMovies, topSeries, 18);
  const topRatedCandidates = interleaveUnique(
    [...ratedMovies, ...topMovies]
      .filter((item) => Number(item.imdbRating || 0) >= 7.2)
      .sort((a, b) => Number(b.imdbRating || 0) - Number(a.imdbRating || 0)),
    [...ratedSeries, ...topSeries]
      .filter((item) => Number(item.imdbRating || 0) >= 7.2)
      .sort((a, b) => Number(b.imdbRating || 0) - Number(a.imdbRating || 0)),
    18
  );
  const becauseRows = buildGenreBasedBecauseRows({
    seeds,
    pool: combinedPool,
    watchedLookup,
    language
  });

  const rows = [
    buildSmartHomeRow({
      id: "trending-week",
      title: localizedLabel("Em alta esta semana", "Trending This Week", language),
      type: "movie",
      items: trendingWeek
    }),
    ...becauseRows,
    buildSmartHomeRow({
      id: "trending-movies",
      title: localizedLabel("Filmes populares da semana", "Popular Movies This Week", language),
      type: "movie",
      items: topMovies.slice(0, 18)
    }),
    buildSmartHomeRow({
      id: "trending-series",
      title: localizedLabel("Séries populares da semana", "Popular Series This Week", language),
      type: "series",
      items: topSeries.slice(0, 18)
    }),
    buildSmartHomeRow({
      id: "top-rated",
      title: localizedLabel("Mais bem avaliados", "Top Rated", language),
      type: "movie",
      items: topRatedCandidates
    })
  ].filter(Boolean);

  return rows.length
    ? rows
    : buildFallbackSmartHomeRows({ catalogRows: existingCatalogRows, language });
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

  const seeds = selectRecommendationSeeds({ continueWatching, watchedItems, maxSeeds: 2 });
  const seedKey = seeds.map((seed) => `${seed.type}:${seed.id}`).join("|");
  const cacheKey = `${profileId}|${apiKey ? "tmdb" : "public"}|${language}|${seedKey}`;
  const cached = smartHomeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.rows;
  }

  const watchedLookup = buildWatchedIdLookup(watchedItems, continueWatching);

  if (!apiKey) {
    const publicRows = await loadPublicCinemetaSmartHomeRows({
      language,
      seeds,
      watchedLookup,
      existingCatalogRows,
      fetchImpl,
      signal
    });
    if (publicRows.length) {
      smartHomeCache.set(cacheKey, { at: Date.now(), rows: publicRows });
    }
    return publicRows;
  }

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

  const interleavedTopRated = interleaveUnique(topMovies, topTv, 18);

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
    return rows;
  }

  const publicFallbackRows = await loadPublicCinemetaSmartHomeRows({
    language,
    seeds,
    watchedLookup,
    existingCatalogRows,
    fetchImpl,
    signal
  });
  if (publicFallbackRows.length) {
    smartHomeCache.set(cacheKey, { at: Date.now(), rows: publicFallbackRows });
  }
  return publicFallbackRows;
}
