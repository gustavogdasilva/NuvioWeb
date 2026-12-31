import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeAndRankSearchResults,
  normalizeSearchText,
  scoreSearchCandidate
} from "./unifiedSearchRanker.js";

test("normalizeSearchText strips accents and punctuation", () => {
  assert.equal(normalizeSearchText("O Poderoso Chefão!"), "o poderoso chefao");
  assert.equal(normalizeSearchText("12 12 12"), "12 12 12");
});

test("mergeAndRankSearchResults merges duplicate items across catalogs and ranks exact/popular titles first", () => {
  const results = mergeAndRankSearchResults({
    query: "12 12 12",
    catalogRows: [
      {
        type: "movie",
        addonName: "Cinemeta",
        items: [
          {
            id: "tt0050083",
            type: "movie",
            name: "12 Homens e uma Sentença",
            releaseInfo: "1957",
            poster: "https://img/1.jpg"
          },
          {
            id: "tt1542344",
            type: "movie",
            name: "127 Horas",
            releaseInfo: "2010",
            poster: "https://img/2.jpg"
          }
        ]
      },
      {
        type: "series",
        addonName: "Cinemeta",
        items: [
          {
            id: "tt28614240",
            type: "series",
            name: "12 12 12",
            releaseInfo: "2026",
            poster: "https://img/3.jpg",
            imdbRating: 8.1
          }
        ]
      }
    ],
    tmdbResults: [
      {
        id: "290001",
        type: "tv",
        title: "12 12 12",
        year: "2026",
        poster: "https://img/3-tmdb.jpg",
        popularity: 185,
        voteAverage: 8.2,
        voteCount: 420
      }
    ]
  });

  assert.equal(results[0].name, "12 12 12");
  assert.equal(results[0].id, "tt28614240");
  assert.equal(results.filter((entry) => entry.name === "12 12 12").length, 1);
});

test("mergeAndRankSearchResults supports movie and series filters", () => {
  const catalogRows = [
    {
      type: "movie",
      items: [{ id: "tt1", type: "movie", name: "Matrix", releaseInfo: "1999", poster: "p" }]
    },
    {
      type: "series",
      items: [
        { id: "tt2", type: "series", name: "Matrix Animated", releaseInfo: "2003", poster: "p" }
      ]
    }
  ];
  assert.equal(
    mergeAndRankSearchResults({ query: "matrix", catalogRows, filter: "movie" }).length,
    1
  );
  assert.equal(
    mergeAndRankSearchResults({ query: "matrix", catalogRows, filter: "series" }).length,
    1
  );
  assert.equal(
    mergeAndRankSearchResults({ query: "matrix", catalogRows, filter: "all" }).length,
    2
  );
});

test("scoreSearchCandidate ranks exact match above partial match", () => {
  const exact = scoreSearchCandidate({ name: "Dark", releaseInfo: "2017", poster: "p" }, "dark");
  const partial = scoreSearchCandidate(
    { name: "The Dark Knight", releaseInfo: "2008", poster: "p" },
    "dark"
  );
  assert.ok(exact > partial);
});
