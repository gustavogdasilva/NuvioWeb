import test from "node:test";
import assert from "node:assert/strict";
import {
  formatExternalDownloadFilename,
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

test("formatExternalDownloadFilename produces VLC-groupable series and clean movie filenames", () => {
  assert.equal(
    formatExternalDownloadFilename({
      itemType: "series",
      itemTitle: "Harry Potter",
      season: 1,
      episode: 1,
      episodeTitle: "O Menino Que Sobreviveu",
      rawFilename: "Harry.Potter.S01E01.1080p.WEB-DL.mkv"
    }),
    "Harry Potter - S01E01 - O Menino Que Sobreviveu.mkv"
  );
  assert.equal(
    formatExternalDownloadFilename({
      itemType: "series",
      itemTitle: "Harry Potter",
      season: 2,
      episode: 10,
      episodeTitle: "S02E10 - A Câmara Secreta",
      mediaUrl: "https://cdn.debrid.test/files/ep10.mp4?token=abc"
    }),
    "Harry Potter - S02E10 - A Câmara Secreta.mp4"
  );
  assert.equal(
    formatExternalDownloadFilename({
      itemType: "movie",
      itemTitle: "Vingadores: Doomsday",
      year: "2026",
      rawFilename: "Avengers.Doomsday.2026.1080p.WEB.h264.mkv"
    }),
    "Vingadores Doomsday (2026).mkv"
  );
  assert.equal(
    formatExternalDownloadFilename({
      itemType: "movie",
      itemTitle: "Duna (2024)",
      year: "2024",
      mediaUrl: "https://cdn.debrid.test/stream"
    }),
    "Duna (2024).mp4"
  );
});
