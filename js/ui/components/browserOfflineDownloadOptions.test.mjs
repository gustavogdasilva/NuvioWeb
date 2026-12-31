import test from "node:test";
import assert from "node:assert/strict";
import { createBrowserOfflineAudioSelection } from "./browserOfflineDownloadOptions.js";

test("createBrowserOfflineAudioSelection defaults to keeping all audio and embedding subtitles in MKV", () => {
  const selection = createBrowserOfflineAudioSelection({
    audioTracks: [
      { index: 0, label: "English" },
      { index: 1, label: "Portuguese (BR)" }
    ],
    audioMode: "all",
    selectedAudioIndex: 1,
    embedSubtitlesInVideo: true
  });
  assert.deepEqual(selection, {
    offlineAudioMode: "all",
    offlineAudioTrackIndex: null,
    offlineAudioTrackIndexes: [],
    offlineAudioTrackLabel: "",
    embedSubtitlesInVideo: true
  });
});

test("createBrowserOfflineAudioSelection returns chosen specific audio track and respects embed flag", () => {
  const selection = createBrowserOfflineAudioSelection({
    audioTracks: [
      { index: 0, label: "English" },
      { index: 1, label: "Portuguese (BR)" }
    ],
    audioMode: "specific",
    selectedAudioIndex: 1,
    embedSubtitlesInVideo: false
  });
  assert.deepEqual(selection, {
    offlineAudioMode: "specific",
    offlineAudioTrackIndex: 1,
    offlineAudioTrackIndexes: [1],
    offlineAudioTrackLabel: "Portuguese (BR)",
    embedSubtitlesInVideo: false
  });
});
