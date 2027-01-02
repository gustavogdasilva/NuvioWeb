import test from "node:test";
import assert from "node:assert/strict";
import {
  NON_PORTUGUESE_AUDIO_TARGET,
  buildStreamPolicyDescriptor,
  isPortugueseAudioTrack,
  resolvePreferredAudioTargetsForIntent,
  resolvePtBrSubtitlePolicy
} from "./ptBrSubtitlePolicy.js";

test("TV policy forces PT-BR subtitle on legendado + non-PT-BR audio", () => {
  const decision = resolvePtBrSubtitlePolicy({
    streamDescriptor: buildStreamPolicyDescriptor({ addonName: "Legendado", title: "Movie 1080p" }),
    selectedAudioTrack: { languageKey: "en", languageLabel: "English" }
  });
  assert.equal(decision.action, "force_ptbr");
  assert.deepEqual(decision.targets, ["pt-br", "pt"]);
});

test("TV policy forces subtitles off on dublado + PT-BR audio", () => {
  const decision = resolvePtBrSubtitlePolicy({
    streamDescriptor: buildStreamPolicyDescriptor({ addonName: "Dublado", title: "Filme 1080p" }),
    selectedAudioTrack: { languageKey: "pt-br", languageLabel: "Português" }
  });
  assert.equal(decision.action, "force_off");
});

test("explicit Easy Mode intent overrides Dual Audio filename words for both audio and subtitles", () => {
  const dualDescriptor = buildStreamPolicyDescriptor({
    addonName: "AIOStreams",
    title: "Dorama.2025.2160p.DUAL.DUBLADO.mkv"
  });

  // User clicked "Assistir Legendado": force original Korean audio + PT-BR subtitles
  const legAudioTargets = resolvePreferredAudioTargetsForIntent({
    explicitIntent: "legendado",
    streamDescriptor: dualDescriptor,
    originalLanguage: "ko"
  });
  assert.deepEqual(legAudioTargets, ["ko", "original", NON_PORTUGUESE_AUDIO_TARGET]);

  const legSubDecision = resolvePtBrSubtitlePolicy({
    explicitIntent: "legendado",
    streamDescriptor: dualDescriptor,
    selectedAudioTrack: { languageKey: "ko", languageLabel: "Korean" }
  });
  assert.equal(legSubDecision.action, "force_ptbr");

  // User clicked "Assistir Dublado": force PT-BR audio + subtitles OFF
  const dubAudioTargets = resolvePreferredAudioTargetsForIntent({
    explicitIntent: "dublado",
    streamDescriptor: dualDescriptor,
    originalLanguage: "ko"
  });
  assert.deepEqual(dubAudioTargets, ["pt-br", "pt"]);

  const dubSubDecision = resolvePtBrSubtitlePolicy({
    explicitIntent: "dublado",
    streamDescriptor: dualDescriptor,
    selectedAudioTrack: { languageKey: "pt-br", languageLabel: "Português (Brasil)" }
  });
  assert.equal(dubSubDecision.action, "force_off");
});

test("dedicated Dublado and Legendado addons force matching startup audio even outside Easy Mode", () => {
  assert.deepEqual(
    resolvePreferredAudioTargetsForIntent({
      streamDescriptor: buildStreamPolicyDescriptor({
        addonName: "Dublado",
        title: "Movie.1080p.mkv"
      }),
      originalLanguage: "en"
    }),
    ["pt-br", "pt"]
  );
  assert.deepEqual(
    resolvePreferredAudioTargetsForIntent({
      streamDescriptor: buildStreamPolicyDescriptor({
        addonName: "Legendado",
        title: "Movie.1080p.mkv"
      }),
      originalLanguage: "en"
    }),
    ["en", "original", NON_PORTUGUESE_AUDIO_TARGET]
  );
  assert.equal(isPortugueseAudioTrack({ languageKey: "pt-br" }), true);
  assert.equal(isPortugueseAudioTrack({ languageKey: "ja" }), false);
});
