import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyStreamAudioMode,
  detectDeviceTargetResolution,
  formatEasyModeSummary,
  isPortugueseSubtitleOption,
  pickEasyModeOptions
} from "./easyModeSelector.js";

test("classifies dedicated Dublado and Legendado AIOStreams addons accurately", () => {
  const dub = classifyStreamAudioMode({
    addonName: "Dublado",
    name: "[TB+] 1080p",
    title: "Movie.2025.1080p.WEB-DL.mkv 3.2 GB",
    url: "https://cdn.example/1.mkv"
  });
  const leg = classifyStreamAudioMode({
    addonName: "Legendado",
    name: "[TB+] 1080p",
    title: "Movie.2025.1080p.WEB-DL.mkv 2.8 GB",
    url: "https://cdn.example/2.mkv"
  });
  assert.equal(dub.isDublado, true);
  assert.equal(dub.dedicatedAddon, "dublado");
  assert.equal(leg.isLegendado, true);
  assert.equal(leg.dedicatedAddon, "legendado");
});

test("detects 4K on LG webOS, Samsung Tizen, and 4K desktop, while keeping phones on 1080p", () => {
  assert.equal(
    detectDeviceTargetResolution({
      webOSSystem: {
        deviceInfo: JSON.stringify({ uhd: true, screenWidth: 3840, screenHeight: 2160 })
      },
      screen: { width: 1920, height: 1080 },
      devicePixelRatio: 1
    }),
    "4K"
  );
  assert.equal(
    detectDeviceTargetResolution({
      webapis: { productinfo: { isUdPanelSupported: () => true } },
      screen: { width: 1920, height: 1080 },
      devicePixelRatio: 1
    }),
    "4K"
  );
  assert.equal(
    detectDeviceTargetResolution({
      webapis: { productinfo: { isUdPanelSupported: () => false } },
      screen: { width: 1920, height: 1080 },
      devicePixelRatio: 1
    }),
    "1080p"
  );
  assert.equal(
    detectDeviceTargetResolution({
      navigator: {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        maxTouchPoints: 5
      },
      screen: { width: 430, height: 932 },
      devicePixelRatio: 3
    }),
    "1080p"
  );
  assert.equal(
    detectDeviceTargetResolution({
      navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
      screen: { width: 3840, height: 2160 },
      devicePixelRatio: 1
    }),
    "4K"
  );
});

test("picks 4K WEB-DL on a 4K TV and falls back to 1080p on Full HD devices", () => {
  const streams = [
    {
      id: "uncached-4k",
      addonName: "Dublado",
      name: "[TB Download] 4K",
      title: "Movie.2025.2160p.WEB-DL.15GB.mkv",
      infoHash: "abc123"
    },
    {
      id: "remux-4k",
      addonName: "Dublado",
      name: "[TB+] 4K REMUX",
      title: "Movie.2025.2160p.REMUX.TrueHD.68GB.mkv",
      url: "https://cdn.example/remux.mkv"
    },
    {
      id: "cached-4k-webdl",
      addonName: "Dublado",
      name: "[TB+] 4K",
      title: "Movie.2025.2160p.WEB-DL.14.2GB.mkv",
      url: "https://cdn.example/4k.mkv"
    },
    {
      id: "cached-1080",
      addonName: "Dublado",
      name: "[TB+] 1080p",
      title: "Movie.2025.1080p.WEB-DL.H264.AAC.3.4GB.mkv",
      url: "https://cdn.example/1080.mkv"
    },
    {
      id: "leg-cached-1080",
      addonName: "Legendado",
      name: "[TB+] 1080p",
      title: "Movie.2025.1080p.WEB-DL.2.9GB.mkv",
      url: "https://cdn.example/leg1080.mkv"
    }
  ];

  const on4kTv = pickEasyModeOptions(streams, { isSeries: false, targetResolution: "4K" });
  assert.equal(on4kTv.targetResolution, "4K");
  assert.equal(on4kTv.dublado.best?.id, "cached-4k-webdl");
  // When no 4K legendado exists, falls back cleanly to 1080p legendado.
  assert.equal(on4kTv.legendado.best?.id, "leg-cached-1080");
  assert.match(formatEasyModeSummary(on4kTv.dublado.best, "dublado"), /Ultra HD \(4K\)/);
  assert.match(formatEasyModeSummary(on4kTv.dublado.best, "dublado"), /Áudio PT-BR · Sem legenda/);
  assert.match(
    formatEasyModeSummary(on4kTv.legendado.best, "legendado"),
    /Áudio original · Legenda PT-BR/
  );

  const on1080Device = pickEasyModeOptions(streams, { isSeries: false, targetResolution: "1080p" });
  assert.equal(on1080Device.dublado.best?.id, "cached-1080");
  assert.match(formatEasyModeSummary(on1080Device.dublado.best, "dublado"), /Full HD \(1080p\)/);
});

test("detects Portuguese subtitle options across language codes and labels", () => {
  assert.equal(
    isPortugueseSubtitleOption({ sourceType: "addon", languageKey: "pt-br", label: "SubMaker" }),
    true
  );
  assert.equal(
    isPortugueseSubtitleOption({ sourceType: "addon", languageKey: "pob", label: "OpenSubtitles" }),
    true
  );
  assert.equal(
    isPortugueseSubtitleOption({ sourceType: "internal", languageLabel: "Português (Brasil)" }),
    true
  );
  assert.equal(
    isPortugueseSubtitleOption({ sourceType: "addon", languageKey: "en", label: "English" }),
    false
  );
  assert.equal(isPortugueseSubtitleOption({ sourceType: "off", languageKey: "pt-br" }), false);
});
