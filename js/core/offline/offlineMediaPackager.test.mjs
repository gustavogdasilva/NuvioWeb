import test from "node:test";
import assert from "node:assert/strict";
import { offlinePackagingFileName, offlinePackagingNeedsRun } from "./offlineMediaPackager.js";

test("offlinePackagingFileName produces a clean .mkv output filename", () => {
  assert.equal(offlinePackagingFileName("movie:tt123/source"), "movie-tt123-source-packaged.mkv");
});

test("offlinePackagingNeedsRun waits until subtitle downloads complete", () => {
  assert.equal(
    offlinePackagingNeedsRun({
      status: "completed",
      embedSubtitlesInVideo: true,
      offlineSubtitleDescriptors: [{ fingerprint: "sub-1" }],
      offlineSubtitleStatus: "processing",
      offlineSubtitleCompletedCount: 0,
      offlinePackagingStatus: "pending"
    }),
    false
  );
});

test("offlinePackagingNeedsRun triggers when subtitles are ready to embed or specific audio is selected", () => {
  assert.equal(
    offlinePackagingNeedsRun({
      status: "completed",
      embedSubtitlesInVideo: true,
      offlineSubtitleDescriptors: [{ fingerprint: "sub-1" }],
      offlineSubtitleStatus: "completed",
      offlineSubtitleCompletedCount: 1,
      offlinePackagingStatus: "pending"
    }),
    true
  );

  assert.equal(
    offlinePackagingNeedsRun({
      status: "completed",
      embedSubtitlesInVideo: false,
      offlineAudioMode: "specific",
      offlineAudioTrackIndexes: [1],
      offlinePackagingStatus: "pending"
    }),
    true
  );

  assert.equal(
    offlinePackagingNeedsRun({
      status: "completed",
      embedSubtitlesInVideo: true,
      offlineSubtitleCompletedCount: 1,
      offlinePackagingStatus: "completed"
    }),
    false
  );
});
