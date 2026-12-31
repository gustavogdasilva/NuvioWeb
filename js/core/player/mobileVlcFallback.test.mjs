import test from "node:test";
import assert from "node:assert/strict";
import {
  pickBestSubtitleUrlForVlc,
  resolveDirectStreamUrlForVlc,
  shouldAutoFallbackToVlcOnMobile
} from "./mobileVlcFallback.js";

test("resolveDirectStreamUrlForVlc unwraps relay URLs and prefers direct HTTP(S) links", () => {
  assert.equal(
    resolveDirectStreamUrlForVlc({
      playbackUrl: "https://example.com/api/remux?u=https%3A%2F%2Fcdn.debrid.test%2Fmovie.mkv&ai=0"
    }),
    "https://cdn.debrid.test/movie.mkv"
  );
  assert.equal(
    resolveDirectStreamUrlForVlc({
      playbackUrl: "blob:https://example.com/123",
      streamCandidate: { url: "https://cdn.debrid.test/direct.mkv" }
    }),
    "https://cdn.debrid.test/direct.mkv"
  );
  assert.equal(
    resolveDirectStreamUrlForVlc({
      playbackUrl: "magnet:?xt=urn:btih:123"
    }),
    ""
  );
});

test("shouldAutoFallbackToVlcOnMobile activates on iOS and Android for transferable online URLs", () => {
  assert.equal(
    shouldAutoFallbackToVlcOnMobile({
      platform: "ios",
      mediaUrl: "https://cdn.debrid.test/video.mkv"
    }),
    true
  );
  assert.equal(
    shouldAutoFallbackToVlcOnMobile({
      platform: "android",
      mediaUrl: "https://cdn.debrid.test/video.mkv"
    }),
    true
  );
  assert.equal(
    shouldAutoFallbackToVlcOnMobile({
      platform: "other",
      mediaUrl: "https://cdn.debrid.test/video.mkv"
    }),
    false
  );
  assert.equal(
    shouldAutoFallbackToVlcOnMobile({
      platform: "ios",
      mediaUrl: "https://cdn.debrid.test/video.mkv",
      alreadyAttempted: true
    }),
    false
  );
  assert.equal(
    shouldAutoFallbackToVlcOnMobile({
      platform: "ios",
      offlineDownloadId: "offline-1",
      mediaUrl: "https://cdn.debrid.test/video.mkv"
    }),
    false
  );
});

test("pickBestSubtitleUrlForVlc prefers selected or PT-BR subtitle and skips dublado streams", () => {
  const subs = [
    { id: "en", lang: "en", url: "https://subs.test/en.srt" },
    { id: "ptbr", lang: "pob", url: "https://subs.test/ptbr.srt" }
  ];
  assert.equal(
    pickBestSubtitleUrlForVlc({
      subtitles: subs,
      streamDescriptor: "Movie 1080p Legendado"
    }),
    "https://subs.test/ptbr.srt"
  );
  assert.equal(
    pickBestSubtitleUrlForVlc({
      subtitles: subs,
      streamDescriptor: "Filme 1080p Dublado"
    }),
    ""
  );
});
