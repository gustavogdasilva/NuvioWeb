import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyStreamAudioMode,
  formatEasyModeSummary,
  isPortugueseSubtitleOption,
  pickEasyModeOptions
} from "./easyModeSelector.js";

test("classifies dedicated Dublado and Legendado addons accurately", () => {
  const dub = classifyStreamAudioMode({
    addonName: "Dublado",
    name: "[TB+] 1080p",
    title: "Movie.2026.1080p.WEB-DL.H264.DDP5.1.mkv 3.2 GB",
    url: "https://cdn.example/dub.mkv"
  });
  const leg = classifyStreamAudioMode({
    addonName: "Legendado",
    name: "[TB+] 1080p",
    title: "Movie.2026.1080p.WEB-DL.H264.mkv 2.9 GB",
    url: "https://cdn.example/leg.mkv"
  });
  assert.equal(dub.isDublado, true);
  assert.equal(dub.dedicatedAddon, "dublado");
  assert.equal(leg.isLegendado, true);
  assert.equal(leg.dedicatedAddon, "legendado");
});

test("prefers cached 1080p WEB-DL over huge REMUX or uncached torrents", () => {
  const streams = [
    {
      id: "remux-4k",
      addonName: "Dublado",
      name: "[TB+] 4K REMUX",
      title: "Movie.2160p.REMUX.TrueHD.DV.mkv 58.0 GB",
      url: "https://cdn.example/remux.mkv"
    },
    {
      id: "uncached-1080",
      addonName: "Dublado",
      name: "[TB download] 1080p",
      title: "Movie.1080p.WEB-DL.x264.mkv 3.1 GB",
      url: "https://cdn.example/uncached.mkv"
    },
    {
      id: "cached-1080",
      addonName: "Dublado",
      name: "[TB+] 1080p",
      title: "Movie.1080p.WEB-DL.x264.AAC.mkv 3.4 GB",
      url: "https://cdn.example/good.mkv"
    },
    {
      id: "leg-cached",
      addonName: "Legendado",
      name: "[TB+] 1080p",
      title: "Movie.1080p.WEB-DL.H264.mkv 2.8 GB",
      url: "https://cdn.example/leg.mkv"
    }
  ];

  const picked = pickEasyModeOptions(streams, { isSeries: false });
  assert.equal(picked.dublado.best?.id, "cached-1080");
  assert.equal(picked.legendado.best?.id, "leg-cached");
  assert.match(formatEasyModeSummary(picked.dublado.best, "dublado"), /Full HD \(1080p\)/);
  assert.match(formatEasyModeSummary(picked.dublado.best, "dublado"), /Início rápido/);
  assert.match(formatEasyModeSummary(picked.legendado.best, "legendado"), /Legenda PT-BR/);
});

test("detects Portuguese subtitle options cleanly", () => {
  assert.equal(isPortugueseSubtitleOption({ languageKey: "pt-br", sourceType: "addon" }), true);
  assert.equal(isPortugueseSubtitleOption({ languageKey: "pob", sourceType: "addon" }), true);
  assert.equal(
    isPortugueseSubtitleOption({
      languageKey: "und",
      title: "Português (Brasil) - SubMaker",
      sourceType: "addon"
    }),
    true
  );
  assert.equal(
    isPortugueseSubtitleOption({ languageKey: "en", title: "English", sourceType: "addon" }),
    false
  );
  assert.equal(isPortugueseSubtitleOption({ languageKey: "pt", sourceType: "off" }), false);
});
