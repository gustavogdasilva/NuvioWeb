import test from "node:test";
import assert from "node:assert/strict";
import {
  discoverOfflineDownloadAudioTracks,
  formatAudioChannels,
  formatAudioTrackForDisplay,
  normalizeProbedAudioTracks,
  pickPreferredAudioTrackIndex
} from "./offlineAudioTrackDiscovery.js";

test("formatAudioChannels formats common channel counts and layouts", () => {
  assert.equal(formatAudioChannels(6, "5.1(side)"), "5.1");
  assert.equal(formatAudioChannels(8, ""), "7.1");
  assert.equal(formatAudioChannels(2, ""), "Stereo");
  assert.equal(formatAudioChannels(1, ""), "Mono");
});

test("normalizeProbedAudioTracks formats language, codec, channels, and dispositions", () => {
  const tracks = normalizeProbedAudioTracks({
    audioStreams: [
      {
        index: 0,
        language: "eng",
        codec: "eac3",
        channels: 6,
        default: true,
        disposition: { original: true }
      },
      {
        index: 1,
        language: "pob",
        codec: "aac",
        channels: 2,
        title: "Dublado",
        disposition: { dub: true }
      }
    ]
  });

  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].label, "English");
  assert.equal(tracks[0].meta, "EAC3 · 5.1 · Default · Original");
  assert.equal(tracks[1].label, "Portuguese (BR) · Dublado");
  assert.equal(tracks[1].meta, "AAC · Stereo · Dub");
});

test("pickPreferredAudioTrackIndex selects matching preferred language or falls back to default", () => {
  const tracks = [
    formatAudioTrackForDisplay({ index: 0, language: "eng", default: true }, 0),
    formatAudioTrackForDisplay({ index: 1, language: "por", default: false }, 1)
  ];
  assert.equal(pickPreferredAudioTrackIndex(tracks, { preferredAudioLanguage: "pt-BR" }), 1);
  assert.equal(pickPreferredAudioTrackIndex(tracks, { preferredAudioLanguage: "ja" }), 0);
});

test("discoverOfflineDownloadAudioTracks resolves stream URL and returns normalized tracks", async () => {
  const tracks = await discoverOfflineDownloadAudioTracks(
    { addonName: "Debrid" },
    { season: 1, episode: 2 },
    {
      resolveSource: async () => ({ url: "https://cdn.example/movie.mkv" }),
      prober: {
        enabled: true,
        probe: async (url) => {
          assert.equal(url, "https://cdn.example/movie.mkv");
          return {
            audioStreams: [
              { index: 0, language: "eng", codec: "aac", channels: 2 },
              { index: 1, language: "por", codec: "ac3", channels: 6 }
            ]
          };
        }
      }
    }
  );
  assert.equal(tracks.length, 2);
  assert.equal(tracks[1].language, "Portuguese");
  assert.equal(tracks[1].channelsLabel, "5.1");
});
