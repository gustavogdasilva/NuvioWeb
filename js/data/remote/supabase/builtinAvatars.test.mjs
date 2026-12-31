import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_AVATARS,
  getBuiltinAvatarImageUrl,
  mergeAvatarCatalogs
} from "./builtinAvatars.js";

test("BUILTIN_AVATARS provides illustrated avatars across all pinned profile categories", () => {
  const categories = new Set(BUILTIN_AVATARS.map((entry) => entry.category));
  assert.ok(BUILTIN_AVATARS.length >= 20);
  for (const required of ["movie", "tv", "anime", "gaming", "animation"]) {
    assert.ok(categories.has(required), `missing category ${required}`);
  }
  for (const entry of BUILTIN_AVATARS) {
    assert.ok(entry.imageUrl.startsWith("data:image/svg+xml;charset=UTF-8,"));
    assert.equal(getBuiltinAvatarImageUrl(entry.id), entry.imageUrl);
  }
});

test("mergeAvatarCatalogs keeps remote avatars first and appends built-in avatars without duplicates", () => {
  const remote = [
    {
      id: "remote-1",
      displayName: "Remote",
      imageUrl: "https://cdn.example/avatar.png",
      category: "movie"
    },
    {
      id: BUILTIN_AVATARS[0].id,
      displayName: "Override",
      imageUrl: "https://cdn.example/override.png",
      category: "movie"
    }
  ];
  const merged = mergeAvatarCatalogs(remote);
  assert.equal(merged[0].id, "remote-1");
  assert.equal(merged[1].imageUrl, "https://cdn.example/override.png");
  assert.equal(merged.length, BUILTIN_AVATARS.length + 1);
});
