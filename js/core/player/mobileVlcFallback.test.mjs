import test from "node:test";
import assert from "node:assert/strict";
import {
  pickBestSubtitleUrlForVlc,
  resolveDirectStreamUrlForVlc,
  shouldAutoFallbackToVlcOnMobile,
  waitForExternalSubtitleUrl
} from "./mobileVlcFallback.js";
import { buildIosVlcDownloadUrl } from "../../ui/components/browserExternalPlayer.js";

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

test("pickBestSubtitleUrlForVlc prefers selected or PT-BR subtitle and respects explicitIntent", () => {
  const subs = [
    { id: "en", lang: "en", url: "https://subs.test/en.srt" },
    { id: "pt", lang: "pt", url: "https://subs.test/pt.srt" },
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
  assert.equal(
    pickBestSubtitleUrlForVlc({
      subtitles: subs,
      streamDescriptor: "Filme 1080p Dual Audio Dublado",
      explicitIntent: "legendado"
    }),
    "https://subs.test/ptbr.srt"
  );
  assert.equal(
    pickBestSubtitleUrlForVlc({
      subtitles: subs,
      streamDescriptor: "Movie 1080p Legendado",
      explicitIntent: "dublado"
    }),
    ""
  );
});

test("waitForExternalSubtitleUrl waits for async subtitle load and skips fetch for dublado", async () => {
  let loaded = [];
  const resolved = await waitForExternalSubtitleUrl({
    getSubtitles: () => loaded,
    streamDescriptor: "Movie 1080p Legendado",
    waitForPendingLoad: async () => {
      await new Promise((r) => setTimeout(r, 10));
      loaded = [{ lang: "pt-BR", url: "https://subs.test/loaded-ptbr.srt" }];
    },
    timeoutMs: 500
  });
  assert.equal(resolved, "https://subs.test/loaded-ptbr.srt");

  let fetchCalled = false;
  const skipped = await waitForExternalSubtitleUrl({
    streamDescriptor: "Filme 1080p Dublado",
    explicitIntent: "dublado",
    fetchSubtitles: async () => {
      fetchCalled = true;
      return [{ lang: "pt-BR", url: "https://subs.test/nope.srt" }];
    },
    timeoutMs: 500
  });
  assert.equal(skipped, "");
  assert.equal(fetchCalled, false);
});

test("buildIosVlcDownloadUrl creates valid vlc-x-callback download link", () => {
  const url = buildIosVlcDownloadUrl({
    mediaUrl: "https://cdn.debrid.test/movie.mkv",
    filename: "Movie.2026.mkv"
  });
  const parsed = new URL(url);
  assert.equal(parsed.protocol, "vlc-x-callback:");
  assert.equal(parsed.host, "x-callback-url");
  assert.equal(parsed.pathname, "/download");
  assert.equal(parsed.searchParams.get("url"), "https://cdn.debrid.test/movie.mkv");
  assert.equal(parsed.searchParams.get("filename"), "Movie.2026.mkv");
});
