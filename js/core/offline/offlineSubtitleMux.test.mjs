import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  muxMediaWithTracks,
  normalizeIso639_2,
  resolveSelectedAudioTrackIndexes,
  srtToWebVtt
} from "./offlineSubtitleMux.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureMkvPath = path.resolve(__dirname, "../player/fixtures/remux-hevc-eac3.mkv");

test("normalizeIso639_2 maps common BCP-47, ISO-639-1, and provider codes to ISO-639-2/T", () => {
  assert.equal(normalizeIso639_2("pt-BR"), "por");
  assert.equal(normalizeIso639_2("pob"), "por");
  assert.equal(normalizeIso639_2("pt"), "por");
  assert.equal(normalizeIso639_2("Portuguese"), "por");
  assert.equal(normalizeIso639_2("en-US"), "eng");
  assert.equal(normalizeIso639_2("fre"), "fra");
  assert.equal(normalizeIso639_2("ger"), "deu");
  assert.equal(normalizeIso639_2("spa"), "spa");
  assert.equal(normalizeIso639_2(""), "und");
});

test("srtToWebVtt converts SRT cues with BOM and CRLF into sorted WebVTT", () => {
  const srt =
    "\uFEFF2\r\n00:00:03,100 --> 00:00:05,250\r\nSegunda fala\r\n\r\n1\r\n00:00:00,500 --> 00:00:02,000\r\nOlá, mundo!\r\nSegunda linha\r\n";
  const vtt = srtToWebVtt(srt);
  assert.ok(vtt.startsWith("WEBVTT\n\n"));
  assert.ok(vtt.includes("00:00:00.500 --> 00:00:02.000\nOlá, mundo!\nSegunda linha"));
  assert.ok(vtt.indexOf("Olá, mundo!") < vtt.indexOf("Segunda fala"));
});

test("srtToWebVtt drops malformed or inverted cues and handles existing WebVTT", () => {
  const input =
    "WEBVTT\n\nNOTE comment\n\n00:00:05.000 --> 00:00:02.000\nInvalid\n\n00:01.000 --> 00:02.500\nValid cue\n";
  const vtt = srtToWebVtt(input);
  assert.ok(!vtt.includes("Invalid"));
  assert.ok(vtt.includes("00:00:01.000 --> 00:00:02.500\nValid cue"));
});

test("resolveSelectedAudioTrackIndexes keeps all when unspecified and filters valid specific tracks", () => {
  assert.deepEqual(resolveSelectedAudioTrackIndexes(3, null), [0, 1, 2]);
  assert.deepEqual(resolveSelectedAudioTrackIndexes(3, []), [0, 1, 2]);
  assert.deepEqual(resolveSelectedAudioTrackIndexes(3, [2, 0, 2, 9]), [2, 0]);
  assert.deepEqual(resolveSelectedAudioTrackIndexes(2, [5]), [0]);
  assert.deepEqual(resolveSelectedAudioTrackIndexes(0, [0]), []);
});

test("muxMediaWithTracks creates an MKV with copied video/audio and embedded SRT-to-WebVTT subtitle", async () => {
  const bytes = fs.readFileSync(fixtureMkvPath);
  const sourceFile = new Blob([bytes], { type: "video/x-matroska" });
  const parts = [];
  let maxLen = 0;

  const result = await muxMediaWithTracks({
    sourceFile,
    audioTrackIndexes: [0],
    subtitles: [
      {
        lang: "pt-BR",
        name: "Portuguese (BR) · OpenSubtitles",
        text: "1\n00:00:00,000 --> 00:00:01,500\nLegenda embutida no MKV!\n"
      }
    ],
    writeChunk(chunk) {
      const data = chunk.data instanceof Uint8Array ? chunk.data : new Uint8Array(chunk.data);
      const pos = Number.isFinite(chunk.position) ? chunk.position : maxLen;
      parts.push({ pos, data: new Uint8Array(data) });
      maxLen = Math.max(maxLen, pos + data.byteLength);
    }
  });

  assert.equal(result.mimeType, "video/x-matroska");
  assert.equal(result.audioTrackCount, 1);
  assert.deepEqual(result.audioTrackIndexes, [0]);
  assert.equal(result.embeddedSubtitleCount, 1);
  assert.ok(maxLen > 0);

  const assembled = Buffer.alloc(maxLen);
  for (const part of parts) {
    Buffer.from(part.data).copy(assembled, part.pos);
  }
  assert.ok(assembled.toString("latin1").includes("S_TEXT/WEBVTT"));
  assert.ok(assembled.toString("utf8").includes("Portuguese (BR) · OpenSubtitles"));
  assert.ok(assembled.toString("utf8").includes("Legenda embutida no MKV!"));
});
