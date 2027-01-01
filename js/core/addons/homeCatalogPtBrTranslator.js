const PT_BR_BY_CATALOG_ID = {
  // Nuvio Catalog Addon (catalog.nuvio.tv)
  "trending-movies": "Filmes em Alta",
  "trending-series": "Séries em Alta",
  "popular-movies": "Filmes Populares",
  "popular-series": "Séries Populares",
  "airing-today-series": "Exibindo Hoje",
  "critically-acclaimed-movies": "Filmes Aclamados pela Crítica",
  "critically-acclaimed-series": "Séries Aclamadas pela Crítica",
  "new-and-upcoming-movies": "Lançamentos e Em Breve (Filmes)",
  "new-and-returning-series": "Séries Novas e Retornos",
  "movies-by-year": "Filmes por Ano",
  "series-by-year": "Séries por Ano",
  "movies-by-language": "Filmes por Idioma",
  "series-by-language": "Séries por Idioma",
  "netflix-movies": "Filmes na Netflix",
  "netflix-series": "Séries na Netflix",
  "disney-plus-movies": "Filmes no Disney+",
  "disney-plus-series": "Séries no Disney+",
  "prime-video-movies": "Filmes no Prime Video",
  "prime-video-series": "Séries no Prime Video",
  "international-cinema": "Cinema Internacional",
  "international-series": "Séries Internacionais",
  "independent-and-festival-picks": "Indies e Festivais",
  "limited-series": "Minisséries",
  documentaries: "Documentários",
  "documentary-series": "Séries Documentais",
  "family-movies": "Filmes para a Família",
  "family-series": "Séries para a Família",

  // Asian Drama & Movies (nuvio.putrinaqibah.com)
  "mdl-trending": "Doramas em Alta na Semana",
  "mdl-top": "Doramas Mais Bem Avaliados",
  "kr-airing": "Doramas Coreanos · No Ar",
  "kr-new": "Doramas Coreanos · Lançamentos",
  "kr-upcoming": "Doramas Coreanos · Em Breve",
  "kr-popular": "Doramas Coreanos · Populares",
  "kr-movie-new": "Filmes Coreanos · Lançamentos",
  "kr-movie-upcoming": "Filmes Coreanos · Em Breve",
  "kr-movie-popular": "Filmes Coreanos · Populares",
  "chn-airing": "Doramas Chineses · No Ar",
  "chn-new": "Doramas Chineses · Lançamentos",
  "chn-upcoming": "Doramas Chineses · Em Breve",
  "chn-popular": "Doramas Chineses · Populares",
  "cn-airing": "Doramas Chineses · No Ar",
  "cn-new": "Doramas Chineses · Lançamentos",
  "cn-upcoming": "Doramas Chineses · Em Breve",
  "cn-popular": "Doramas Chineses · Populares",
  "jp-airing": "Doramas Japoneses · No Ar",
  "jp-new": "Doramas Japoneses · Lançamentos",
  "jp-upcoming": "Doramas Japoneses · Em Breve",
  "jp-popular": "Doramas Japoneses · Populares",
  "th-airing": "Doramas Tailandeses · No Ar",
  "th-new": "Doramas Tailandeses · Lançamentos",
  "th-upcoming": "Doramas Tailandeses · Em Breve",
  "th-popular": "Doramas Tailandeses · Populares"
};

const PT_BR_BY_NAME = {
  "trending movies": "Filmes em Alta",
  "trending series": "Séries em Alta",
  "popular movies": "Filmes Populares",
  "popular series": "Séries Populares",
  "airing today": "Exibindo Hoje",
  "critically acclaimed movies": "Filmes Aclamados pela Crítica",
  "critically acclaimed series": "Séries Aclamadas pela Crítica",
  "new and upcoming movies": "Lançamentos e Em Breve (Filmes)",
  "new and returning series": "Séries Novas e Retornos",
  "movies by year": "Filmes por Ano",
  "series by year": "Séries por Ano",
  "movies by language": "Filmes por Idioma",
  "series by language": "Séries por Idioma",
  "netflix movies": "Filmes na Netflix",
  "netflix series": "Séries na Netflix",
  "disney+ movies": "Filmes no Disney+",
  "disney+ series": "Séries no Disney+",
  "prime video movies": "Filmes no Prime Video",
  "prime video series": "Séries no Prime Video",
  "international cinema": "Cinema Internacional",
  "international series": "Séries Internacionais",
  "independent & festival picks": "Indies e Festivais",
  "limited series": "Minisséries",
  documentaries: "Documentários",
  "documentary series": "Séries Documentais",
  "family movies": "Filmes para a Família",
  "family series": "Séries para a Família",
  "asian drama · trending this week": "Doramas em Alta na Semana",
  "asian drama · top rated": "Doramas Mais Bem Avaliados",
  "k-drama · airing now": "Doramas Coreanos · No Ar",
  "k-drama · new releases": "Doramas Coreanos · Lançamentos",
  "k-drama · upcoming": "Doramas Coreanos · Em Breve",
  "k-drama · popular": "Doramas Coreanos · Populares",
  "c-drama · airing now": "Doramas Chineses · No Ar",
  "c-drama · new releases": "Doramas Chineses · Lançamentos",
  "c-drama · upcoming": "Doramas Chineses · Em Breve",
  "c-drama · popular": "Doramas Chineses · Populares",
  "j-drama · airing now": "Doramas Japoneses · No Ar",
  "j-drama · new releases": "Doramas Japoneses · Lançamentos",
  "j-drama · upcoming": "Doramas Japoneses · Em Breve",
  "j-drama · popular": "Doramas Japoneses · Populares",
  featured: "Em Destaque",
  "top rated": "Mais Bem Avaliados",
  "new releases": "Lançamentos",
  trending: "Em Alta"
};

export function translateHomeCatalogTitlePtBr(item = {}) {
  const catalogId = String(item?.catalogId || "")
    .trim()
    .toLowerCase();
  if (catalogId && PT_BR_BY_CATALOG_ID[catalogId]) {
    return PT_BR_BY_CATALOG_ID[catalogId];
  }
  const rawName = String(item?.defaultCatalogName || item?.catalogName || "")
    .trim()
    .toLowerCase();
  if (rawName && PT_BR_BY_NAME[rawName]) {
    return PT_BR_BY_NAME[rawName];
  }
  return null;
}

export function buildPtBrCustomTitles(items = [], existingCustomTitles = {}) {
  const next = { ...(existingCustomTitles || {}) };
  let translatedCount = 0;
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.isCollection || !item.key) continue;
    const translated = translateHomeCatalogTitlePtBr(item);
    if (!translated) continue;
    if (next[item.key] !== translated) {
      next[item.key] = translated;
      translatedCount += 1;
    }
  }
  return { customTitles: next, translatedCount };
}
