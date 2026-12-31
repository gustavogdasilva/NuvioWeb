import test from "node:test";
import assert from "node:assert/strict";
import { buildFallbackSmartHomeRows, selectRecommendationSeeds } from "./netflixHomeCurator.js";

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
