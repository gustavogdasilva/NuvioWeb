import {
  ALL_FORMATS,
  BlobSource,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  MkvOutputFormat,
  Output,
  StreamTarget,
  TextSubtitleSource
} from "mediabunny";

const ISO_639_1_TO_2 = Object.freeze({
  ar: "ara",
  bg: "bul",
  ca: "cat",
  cs: "ces",
  da: "dan",
  de: "deu",
  el: "ell",
  en: "eng",
  es: "spa",
  et: "est",
  fa: "fas",
  fi: "fin",
  fr: "fra",
  he: "heb",
  hi: "hin",
  hr: "hrv",
  hu: "hun",
  id: "ind",
  is: "isl",
  it: "ita",
  iw: "heb",
  ja: "jpn",
  ko: "kor",
  lt: "lit",
  lv: "lav",
  ms: "msa",
  nb: "nob",
  nl: "nld",
  nn: "nno",
  no: "nor",
  pb: "por",
  pl: "pol",
  pt: "por",
  ro: "ron",
  ru: "rus",
  sk: "slk",
  sl: "slv",
  sr: "srp",
  sv: "swe",
  th: "tha",
  tr: "tur",
  uk: "ukr",
  vi: "vie",
  zh: "zho"
});

const ISO_639_2_ALIASES = Object.freeze({
  alb: "sqi",
  arm: "hye",
  baq: "eus",
  bur: "mya",
  chi: "zho",
  cze: "ces",
  dut: "nld",
  fre: "fra",
  geo: "kat",
  ger: "deu",
  gre: "ell",
  ice: "isl",
  mac: "mkd",
  mao: "mri",
  may: "msa",
  per: "fas",
  pob: "por",
  ptb: "por",
  rum: "ron",
  slo: "slk",
  tib: "bod",
  wel: "cym"
});

const LANGUAGE_NAME_TO_ISO_639_2 = Object.freeze({
  arabic: "ara",
  brazilian: "por",
  bulgarian: "bul",
  catalan: "cat",
  chinese: "zho",
  croatian: "hrv",
  czech: "ces",
  danish: "dan",
  dutch: "nld",
  english: "eng",
  finnish: "fin",
  french: "fra",
  german: "deu",
  greek: "ell",
  hebrew: "heb",
  hindi: "hin",
  hungarian: "hun",
  indonesian: "ind",
  italian: "ita",
  japanese: "jpn",
  korean: "kor",
  norwegian: "nor",
  polish: "pol",
  portuguese: "por",
  portugues: "por",
  romanian: "ron",
  russian: "rus",
  serbian: "srp",
  slovak: "slk",
  slovenian: "slv",
  spanish: "spa",
  swedish: "swe",
  thai: "tha",
  turkish: "tur",
  ukrainian: "ukr",
  vietnamese: "vie"
});

export function normalizeIso639_2(value = "") {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replaceAll("_", "-");
  if (!raw) return "und";
  if (raw.includes("portugu") || raw === "pt-br" || raw === "pt-pt") return "por";
  const primary = raw.split(/[-\s(/]/)[0];
  if (!primary) return "und";
  if (ISO_639_1_TO_2[primary]) return ISO_639_1_TO_2[primary];
  if (ISO_639_2_ALIASES[primary]) return ISO_639_2_ALIASES[primary];
  if (LANGUAGE_NAME_TO_ISO_639_2[primary]) return LANGUAGE_NAME_TO_ISO_639_2[primary];
  if (/^[a-z]{3}$/.test(primary)) return primary;
  return "und";
}

function normalizeTimestamp(raw = "") {
  const match = String(raw || "")
    .trim()
    .match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/);
  if (!match) return "";
  const hours = String(Number(match[1] || 0)).padStart(2, "0");
  const minutes = String(Number(match[2] || 0)).padStart(2, "0");
  const seconds = String(Number(match[3] || 0)).padStart(2, "0");
  const millis = String(match[4] || "0")
    .padEnd(3, "0")
    .slice(0, 3);
  return `${hours}:${minutes}:${seconds}.${millis}`;
}

function parseTimestampMs(vttTimestamp = "") {
  const match = String(vttTimestamp).match(/^(\d+):(\d{2}):(\d{2})\.(\d{3})$/);
  if (!match) return NaN;
  return (
    ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 + Number(match[4])
  );
}

/**
 * Converts SRT or WebVTT subtitle text into valid WebVTT suitable for muxing
 * into an MKV (`S_TEXT/WEBVTT`) or MP4 (`wvtt`) track.
 */
export function srtToWebVtt(input = "") {
  const normalized = String(input || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!normalized) return "";

  const blocks = normalized.split(/\n{2,}/);
  const cues = [];
  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split("\n")
      .map((line) => line.replace(/\s+$/, ""))
      .filter((line, idx, arr) => !(idx === 0 && line === "" && arr.length > 1));
    if (!lines.length) continue;
    if (/^WEBVTT(?:\s|$)/i.test(lines[0])) continue;
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(lines[0])) continue;

    let timingIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingIndex < 0) continue;

    const timingLine = lines[timingIndex];
    const parts = timingLine.split("-->");
    if (parts.length !== 2) continue;

    const start = normalizeTimestamp(parts[0]);
    const rightTokens = parts[1].trim().split(/\s+/);
    const end = normalizeTimestamp(rightTokens[0]);
    if (!start || !end) continue;

    const startMs = parseTimestampMs(start);
    const endMs = parseTimestampMs(end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    const settings = rightTokens.slice(1).join(" ").trim();
    const payload = lines
      .slice(timingIndex + 1)
      .join("\n")
      .trim();
    if (!payload) continue;

    cues.push({
      startMs,
      block: `${start} --> ${end}${settings ? ` ${settings}` : ""}\n${payload}`
    });
  }

  if (!cues.length) return "";
  cues.sort((left, right) => left.startMs - right.startMs);
  return `WEBVTT\n\n${cues.map((cue) => cue.block).join("\n\n")}\n`;
}

/**
 * Resolves the ordered list of 0-based audio track indexes to keep during muxing.
 * When `audioTrackIndexes` is empty or null, all input audio tracks are kept.
 */
export function resolveSelectedAudioTrackIndexes(totalAudioTracks = 0, audioTrackIndexes = null) {
  const count = Math.max(0, Number(totalAudioTracks) || 0);
  if (!count) return [];
  if (!Array.isArray(audioTrackIndexes) || !audioTrackIndexes.length) {
    return Array.from({ length: count }, (_, index) => index);
  }
  const seen = new Set();
  const valid = [];
  for (const raw of audioTrackIndexes) {
    const index = Number(raw);
    if (Number.isInteger(index) && index >= 0 && index < count && !seen.has(index)) {
      seen.add(index);
      valid.push(index);
    }
  }
  return valid.length ? valid : [0];
}

/**
 * Zero-copy MKV muxer: copies the video track and selected audio track(s)
 * without re-encoding and embeds external WebVTT/SRT subtitle tracks so VLC
 * and other external iPhone players load everything from a single .mkv file.
 */
export async function muxMediaWithTracks({
  sourceFile,
  audioTrackIndexes = null,
  subtitles = [],
  writeChunk
} = {}) {
  if (!(sourceFile instanceof Blob)) throw new Error("source-file-unavailable");
  if (typeof writeChunk !== "function") throw new Error("write-chunk-unavailable");

  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(sourceFile) });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error("video-track-unavailable");
    const videoCodec = await video.getCodec();
    if (!videoCodec) throw new Error("video-codec-unavailable");

    const format = new MkvOutputFormat();
    const supportedVideo = new Set(format.getSupportedVideoCodecs());
    const supportedAudio = new Set(format.getSupportedAudioCodecs());
    if (!supportedVideo.has(videoCodec)) {
      throw new Error(`Unsupported video codec for MKV packaging: ${videoCodec}`);
    }

    const allAudioTracks = await input.getAudioTracks();
    const selectedAudioIndexes = resolveSelectedAudioTrackIndexes(
      allAudioTracks.length,
      audioTrackIndexes
    );
    const chosenAudioTracks = [];
    for (const audioIndex of selectedAudioIndexes) {
      const track = allAudioTracks[audioIndex];
      if (!track) continue;
      const codec = await track.getCodec().catch(() => null);
      if (!codec || !supportedAudio.has(codec)) {
        continue;
      }
      chosenAudioTracks.push({
        track,
        codec,
        index: audioIndex,
        decoderConfig: await track.getDecoderConfig().catch(() => undefined)
      });
    }
    if (allAudioTracks.length > 0 && !chosenAudioTracks.length) {
      throw new Error("No supported audio tracks available for MKV packaging");
    }

    const preparedSubtitles = [];
    for (const entry of Array.isArray(subtitles) ? subtitles : []) {
      const vtt = srtToWebVtt(entry?.text || "");
      if (!vtt) continue;
      preparedSubtitles.push({
        vtt,
        languageCode: normalizeIso639_2(entry?.languageCode || entry?.lang || ""),
        name: String(entry?.name || "").trim() || undefined
      });
    }

    const target = new StreamTarget(
      new WritableStream({
        async write(chunk) {
          await writeChunk(chunk);
        }
      })
    );
    const output = new Output({ format, target });

    const videoDecoderConfig = await video.getDecoderConfig().catch(() => undefined);
    const videoSource = new EncodedVideoPacketSource(videoCodec);
    output.addVideoTrack(videoSource, {
      languageCode: normalizeIso639_2(video.languageCode || ""),
      name: video.name || undefined
    });

    const audioPipelines = chosenAudioTracks.map((entry, outIndex) => {
      const source = new EncodedAudioPacketSource(entry.codec);
      output.addAudioTrack(source, {
        languageCode: normalizeIso639_2(entry.track.languageCode || ""),
        name: entry.track.name || undefined,
        disposition: { default: outIndex === 0 }
      });
      return { ...entry, source };
    });

    const subtitlePipelines = preparedSubtitles.map((entry, outIndex) => {
      const source = new TextSubtitleSource("webvtt");
      output.addSubtitleTrack(source, {
        languageCode: entry.languageCode,
        name: entry.name,
        disposition: { default: outIndex === 0 }
      });
      return { ...entry, source };
    });

    await output.start();

    const pumpVideo = async () => {
      const sink = new EncodedPacketSink(video);
      let first = true;
      for await (const packet of sink.packets()) {
        await videoSource.add(
          packet,
          first && videoDecoderConfig ? { decoderConfig: videoDecoderConfig } : undefined
        );
        first = false;
      }
      videoSource.close();
    };

    const pumpAudios = audioPipelines.map(async (pipeline) => {
      const sink = new EncodedPacketSink(pipeline.track);
      let first = true;
      for await (const packet of sink.packets()) {
        await pipeline.source.add(
          packet,
          first && pipeline.decoderConfig ? { decoderConfig: pipeline.decoderConfig } : undefined
        );
        first = false;
      }
      pipeline.source.close();
    });

    const pumpSubtitles = subtitlePipelines.map(async (pipeline) => {
      await pipeline.source.add(pipeline.vtt);
      pipeline.source.close();
    });

    await Promise.all([pumpVideo(), ...pumpAudios, ...pumpSubtitles]);
    await output.finalize();

    return {
      mimeType: "video/x-matroska",
      videoCodec,
      audioTrackCount: audioPipelines.length,
      audioTrackIndexes: audioPipelines.map((entry) => entry.index),
      embeddedSubtitleCount: subtitlePipelines.length
    };
  } finally {
    input.dispose?.();
  }
}
