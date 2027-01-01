import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFallbackSmartHomeRows,
  loadNetflixSmartHomeRows,
  selectRecommendationSeeds
} from "./netflixHomeCurator.js";

test("selectRecommendationSeeds picks most recent unique watched and continue-watching titles", () => {
  const seeds = selectRecommendationSeeds({
    continueWatching: [
      { contentId: "tt100", title: "Dune", contentType: "movie", updatedAt: 5000 },
      { contentId: "tt200:1:2", title: "Dark", contentType: "episode", updatedAt: 4000 }
    ],
    watchedItems: [
      { contentId: "tt100", title: "Dune", contentType: "movie", watchedAt: 3000 },
      { contentId: "tt300", title: "Interstellar", contentType: "movie", watchedAt: 2000 }
    ],
    maxSeeds: 2
  });

  assert.equal(seeds.length, 2);
  assert.equal(seeds[0].title, "Dune");
  assert.equal(seeds[1].title, "Dark");
  assert.equal(seeds[1].type, "series");
});

test("buildFallbackSmartHomeRows builds a curated top-rated row when no TMDB key is configured", () => {
  const rows = buildFallbackSmartHomeRows({
    language: "pt-BR",
    catalogRows: [
      {
        type: "movie",
        result: {
          status: "success",
          data: {
            items: [
              { id: "tt1", name: "A", poster: "p1", imdbRating: 8.8 },
              { id: "tt2", name: "B", poster: "p2", imdbRating: 8.4 },
              { id: "tt3", name: "C", poster: "p3", imdbRating: 8.1 },
              { id: "tt4", name: "D", poster: "p4", imdbRating: 7.9 },
              { id: "tt5", name: "E", poster: "p5", imdbRating: 6.2 },
              { id: "tt6", name: "F", poster: "p6", imdbRating: 5.5 }
            ]
          }
        }
      }
    ]
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].catalogName, "Mais bem avaliados");
  assert.equal(rows[0].result.data.items.length, 4);
  assert.equal(rows[0].result.data.items[0].name, "A");
});

test("loadNetflixSmartHomeRows falls back to public Cinemeta catalogs and genre-based recommendations without TMDB API key", async () => {
  const movieMetas = [
    {
      id: "tt10",
      name: "Dune",
      type: "movie",
      poster: "p10",
      imdbRating: "8.2",
      genres: ["Sci-Fi", "Action"]
    },
    {
      id: "tt11",
      name: "Blade Runner",
      type: "movie",
      poster: "p11",
      imdbRating: "8.1",
      genres: ["Sci-Fi"]
    },
    {
      id: "tt12",
      name: "Interstellar",
      type: "movie",
      poster: "p12",
      imdbRating: "8.7",
      genres: ["Sci-Fi", "Drama"]
    },
    {
      id: "tt13",
      name: "Arrival",
      type: "movie",
      poster: "p13",
      imdbRating: "7.9",
      genres: ["Sci-Fi"]
    },
    {
      id: "tt14",
      name: "Ex Machina",
      type: "movie",
      poster: "p14",
      imdbRating: "7.7",
      genres: ["Sci-Fi"]
    },
    {
      id: "tt15",
      name: "Mad Max",
      type: "movie",
      poster: "p15",
      imdbRating: "8.1",
      genres: ["Action"]
    }
  ];
  const seriesMetas = [
    {
      id: "tt20",
      name: "Dark",
      type: "series",
      poster: "p20",
      imdbRating: "8.7",
      genres: ["Sci-Fi", "Mystery"]
    },
    {
      id: "tt21",
      name: "Severance",
      type: "series",
      poster: "p21",
      imdbRating: "8.7",
      genres: ["Sci-Fi"]
    }
  ];
  const mockFetch = async (url) => ({
    ok: true,
    json: async () => ({
      metas: String(url).includes("/series/") ? seriesMetas : movieMetas
    })
  });

  const rows = await loadNetflixSmartHomeRows({
    profileId: "test-public-fallback",
    continueWatching: [{ contentId: "tt10", title: "Dune", contentType: "movie", updatedAt: 9000 }],
    watchedItems: [],
    existingCatalogRows: [],
    fetchImpl: mockFetch
  });

  const keys = rows.map((row) => row.homeCatalogKey);
  assert.ok(keys.includes("smart-home:trending-week"), "expected trending-week row");
  assert.ok(keys.includes("smart-home:trending-movies"), "expected trending-movies row");
  assert.ok(keys.includes("smart-home:trending-series"), "expected trending-series row");
  assert.ok(keys.includes("smart-home:top-rated"), "expected top-rated row");
  const becauseRow = rows.find((row) => row.homeCatalogKey.startsWith("smart-home:because-movie-"));
  assert.ok(becauseRow, "expected personalized because-you-watched row");
  assert.ok(
    becauseRow.result.data.items.every((item) => item.id !== "tt10"),
    "should exclude the already-watched seed title"
  );
});
