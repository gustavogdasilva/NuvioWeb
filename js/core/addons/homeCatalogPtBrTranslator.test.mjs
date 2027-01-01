import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPtBrCustomTitles,
  translateHomeCatalogTitlePtBr
} from "./homeCatalogPtBrTranslator.js";

test("translates Nuvio Catalog Addon and Asian Drama catalog ids to PT-BR", () => {
  assert.equal(
    translateHomeCatalogTitlePtBr({ catalogId: "trending-movies", catalogName: "Trending Movies" }),
    "Filmes em Alta"
  );
  assert.equal(
    translateHomeCatalogTitlePtBr({
      catalogId: "critically-acclaimed-series",
      catalogName: "Critically Acclaimed Series"
    }),
    "Séries Aclamadas pela Crítica"
  );
  assert.equal(
    translateHomeCatalogTitlePtBr({ catalogId: "kr-popular", catalogName: "K-Drama · Popular" }),
    "Doramas Coreanos · Populares"
  );
  assert.equal(
    translateHomeCatalogTitlePtBr({ catalogId: "unknown-id", catalogName: "Custom User Row" }),
    null
  );
});

test("buildPtBrCustomTitles merges with existing custom titles without clobbering unrelated rows", () => {
  const { customTitles, translatedCount } = buildPtBrCustomTitles(
    [
      {
        key: "nuvio_movie_trending-movies",
        catalogId: "trending-movies",
        catalogName: "Trending Movies"
      },
      {
        key: "drama_series_chn-popular",
        catalogId: "chn-popular",
        catalogName: "C-Drama · Popular"
      },
      { key: "col_1", isCollection: true, catalogName: "My Collection" }
    ],
    { other_key: "Mantido" }
  );
  assert.equal(translatedCount, 2);
  assert.deepEqual(customTitles, {
    other_key: "Mantido",
    "nuvio_movie_trending-movies": "Filmes em Alta",
    "drama_series_chn-popular": "Doramas Chineses · Populares"
  });
});
