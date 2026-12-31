import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStreamPolicyDescriptor,
  classifyStreamDubSubIntent,
  isPortugueseAudioTrack,
  resolvePtBrSubtitlePolicy
} from "./ptBrSubtitlePolicy.js";

test("classifyStreamDubSubIntent detects dublado, legendado, dual, and neutral streams", () => {
  assert.equal(classifyStreamDubSubIntent("Filme 2026 1080p Dublado WEB-DL"), "dublado");
  assert.equal(classifyStreamDubSubIntent("Serie S01E01 1080p Legendado"), "legendado");
  assert.equal(classifyStreamDubSubIntent("Filme 4K Dual Audio PT-BR/EN"), "dual");
  assert.equal(classifyStreamDubSubIntent("Movie 2026 1080p BluRay x264"), "neutral");
});

test("isPortugueseAudioTrack identifies PT-BR and non-PT-BR audio tracks", () => {
  assert.equal(isPortugueseAudioTrack({ languageKey: "pt-br", title: "Portuguese" }), true);
  assert.equal(isPortugueseAudioTrack({ language: "por", label: "Português (Brasil)" }), true);
  assert.equal(isPortugueseAudioTrack({ language: "en", label: "English 5.1" }), false);
  assert.equal(isPortugueseAudioTrack({ language: "ja", label: "Japanese" }), false);
  assert.equal(isPortugueseAudioTrack(null), null);
});

test("forces PT-BR subtitle when stream is legendado and audio is non-PT-BR", () => {
  const result = resolvePtBrSubtitlePolicy({
    streamDescriptor: buildStreamPolicyDescriptor({ title: "Movie 1080p Legendado" }),
    selectedAudioTrack: { languageKey: "en", title: "English" }
  });
  assert.equal(result.action, "force_ptbr");
  assert.deepEqual(result.targets, ["pt-br", "pt"]);
});

test("does not force PT-BR subtitle when stream is legendado but audio is already PT-BR", () => {
  const result = resolvePtBrSubtitlePolicy({
    streamDescriptor: "Movie 1080p Legendado",
    selectedAudioTrack: { languageKey: "pt-br", title: "Português" }
  });
  assert.equal(result.action, "default");
});

test("forces subtitles off when stream is dublado and audio is PT-BR", () => {
  const result = resolvePtBrSubtitlePolicy({
    streamDescriptor: buildStreamPolicyDescriptor({ title: "Filme 1080p Dublado" }),
    selectedAudioTrack: { languageKey: "pt-br", title: "Português (Brasil)" }
  });
  assert.equal(result.action, "force_off");
  assert.deepEqual(result.targets, []);
});

test("handles dual audio dynamically based on active audio track", () => {
  const withPtAudio = resolvePtBrSubtitlePolicy({
    streamDescriptor: "Filme 1080p Dual Audio",
    selectedAudioTrack: { languageKey: "pt-br", title: "Português" }
  });
  assert.equal(withPtAudio.action, "force_off");

  const withEnAudio = resolvePtBrSubtitlePolicy({
    streamDescriptor: "Filme 1080p Dual Audio",
    selectedAudioTrack: { languageKey: "en", title: "English" }
  });
  assert.equal(withEnAudio.action, "force_ptbr");
});
