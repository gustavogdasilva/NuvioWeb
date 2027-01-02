import { subtitleRepository } from "../../data/repository/subtitleRepository.js";
import { PlayerSettingsStore } from "../../data/local/playerSettingsStore.js";
import { subtitleReleaseName } from "../../domain/model/subtitle.js";
import {
  createOfflineSubtitleFingerprint,
  getOfflineSubtitleIdentityParts
} from "../../core/offline/browserOfflineDownloads.js";
import { enqueueBrowserOfflineDownload } from "../../core/offline/browserOfflineDownloadQueue.js";
import {
  discoverOfflineDownloadAudioTracks,
  pickPreferredAudioTrackIndex
} from "../../core/offline/offlineAudioTrackDiscovery.js";
import { NuvioDialog } from "./nuvioDialog.js";
import {
  createBrowserOfflineSubtitlePicker,
  createBrowserOfflineSubtitleSnapshot,
  createBrowserOfflineSubtitleSelection,
  getPreferredOfflineDownloadSubtitles
} from "./browserOfflineSubtitlePicker.js";
import { normalizeSourceForDisplay } from "./browserStreamSourceCard.js";
const escapeHtml = (value) =>
  String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
function formatBytes(value) {
  const size = Number(value || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return "";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = size;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  const precision = unitIndex >= 3 ? 2 : unitIndex >= 2 ? 1 : 0;
  return `${amount.toFixed(precision)} ${units[unitIndex]}`;
}

export function createBrowserOfflineAudioSelection(state = {}) {
  const tracks = Array.isArray(state.audioTracks) ? state.audioTracks : [];
  const audioMode = state.audioMode === "specific" ? "specific" : "all";
  const selectedTrack =
    audioMode === "specific"
      ? tracks.find((track) => track.index === state.selectedAudioIndex) || null
      : null;
  const effectiveMode = selectedTrack ? "specific" : "all";
  return {
    offlineAudioMode: effectiveMode,
    offlineAudioTrackIndex: selectedTrack ? selectedTrack.index : null,
    offlineAudioTrackIndexes: selectedTrack ? [selectedTrack.index] : [],
    offlineAudioTrackLabel: selectedTrack ? selectedTrack.label : "",
    embedSubtitlesInVideo: state.embedSubtitlesInVideo !== false
  };
}

export const BrowserOfflineDownloadOptions = {
  closeOfflineDownloadOptions() {
    this.offlineDownloadOptionsState?.probeAbortController?.abort?.();
    this.offlineDownloadOptionsDialog?.destroy?.();
    this.offlineDownloadOptionsDialog = null;
    this.offlineDownloadOptionsState = null;
  },

  async discoverOfflineDownloadSubtitles(context = {}, stream = null) {
    const type = context.itemType === "tv" ? "series" : context.itemType;
    const id = context.imdbId || context.itemId || context.mediaId;
    if (!type || !id) return [];
    const activeStream = stream || context.stream || {};
    const filename = String(
      context.filename ||
        activeStream.behaviorHints?.filename ||
        activeStream.raw?.behaviorHints?.filename ||
        activeStream.filename ||
        ""
    ).trim();
    const videoSize =
      Number(
        activeStream.behaviorHints?.videoSize ||
          activeStream.raw?.behaviorHints?.videoSize ||
          activeStream.videoSize ||
          context.videoSize ||
          0
      ) || undefined;
    return subtitleRepository.getSubtitles(type, id, context.videoId || null, {
      season: context.season,
      episode: context.episode,
      title: context.title,
      year: context.year,
      ...(filename ? { filename } : {}),
      ...(videoSize ? { videoSize } : {})
    });
  },

  createOfflineSubtitleDescriptor(subtitle = null) {
    if (!subtitle) return null;
    const identity = getOfflineSubtitleIdentityParts(subtitle);
    return {
      addonId: String(subtitle.addonId || ""),
      fingerprint: createOfflineSubtitleFingerprint(subtitle),
      providerSubtitleId: identity.providerSubtitleId,
      urlIdentity: identity.urlIdentity,
      lang: String(subtitle.lang || subtitle.language || ""),
      fileName: subtitleReleaseName(subtitle),
      forced: subtitle.forced === true,
      sdh: subtitle.sdh === true || subtitle.hearingImpaired === true
    };
  },

  renderOfflineDownloadAudioSection(state) {
    const section = document.createElement("div");
    section.className = "stream-download-audio-section";
    const heading = document.createElement("div");
    heading.className = "stream-download-options-label";
    heading.textContent = "Audio Track";
    section.appendChild(heading);

    if (state.audioLoading) {
      const note = document.createElement("div");
      note.className = "stream-download-options-unavailable";
      note.textContent = "Checking audio tracks in source…";
      section.appendChild(note);
      return section;
    }

    const tracks = Array.isArray(state.audioTracks) ? state.audioTracks : [];
    if (!tracks.length) {
      const note = document.createElement("div");
      note.className = "stream-download-options-unavailable";
      note.textContent = "Original source audio track(s) will be kept.";
      section.appendChild(note);
      return section;
    }

    const modes = document.createElement("div");
    modes.className = "stream-download-audio-modes";
    const addModeButton = (mode, label) => {
      const selected = state.audioMode === mode;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `stream-download-subtitle-option stream-download-subtitle-mode${selected ? " selected" : ""}`;
      button.setAttribute("aria-pressed", String(selected));
      button.innerHTML = `<strong>${escapeHtml(label)}</strong><span class="stream-download-subtitle-check">${selected ? "&#10003;" : ""}</span>`;
      button.addEventListener("click", () => {
        state.audioMode = mode;
        if (mode === "specific" && state.selectedAudioIndex == null && tracks.length) {
          state.selectedAudioIndex = tracks[0].index;
        }
        this.showOfflineDownloadOptions(state);
      });
      modes.appendChild(button);
    };
    addModeButton("all", `All Audio (${tracks.length})`);
    if (tracks.length > 1) {
      addModeButton("specific", "Selected Track Only");
    }
    section.appendChild(modes);

    const list = document.createElement("div");
    list.className = "stream-download-audio-list";
    tracks.forEach((track) => {
      const selected = state.audioMode === "specific" && state.selectedAudioIndex === track.index;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `stream-download-audio-option${selected ? " selected" : ""}`;
      button.setAttribute("aria-pressed", String(selected));
      button.innerHTML = `<span class="stream-download-audio-index">#${track.index + 1}</span><span class="stream-download-audio-copy"><strong>${escapeHtml(track.label)}</strong>${track.meta ? `<small>${escapeHtml(track.meta)}</small>` : ""}</span><span class="stream-download-subtitle-check">${selected ? "&#10003;" : ""}</span>`;
      button.addEventListener("click", () => {
        if (state.audioMode === "specific" && state.selectedAudioIndex === track.index) {
          state.audioMode = "all";
        } else {
          state.audioMode = "specific";
          state.selectedAudioIndex = track.index;
        }
        this.showOfflineDownloadOptions(state);
      });
      list.appendChild(button);
    });
    section.appendChild(list);
    return section;
  },

  renderOfflineDownloadPackageOption(state) {
    const row = document.createElement("label");
    row.className = "stream-download-package-toggle";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = state.embedSubtitlesInVideo !== false;
    input.addEventListener("change", () => {
      state.embedSubtitlesInVideo = input.checked;
    });
    const copy = document.createElement("span");
    copy.className = "stream-download-package-copy";
    copy.innerHTML =
      "<strong>Embed audio &amp; subtitles in MKV (for VLC / iPhone)</strong><small>Packs chosen audio and subtitles inside one .mkv file so external players load them together.</small>";
    row.append(input, copy);
    return row;
  },

  renderOfflineDownloadOptionsContent(state) {
    const content = document.createElement("div");
    content.className = "stream-download-options";
    const source = state.stream || {};
    const snapshot = state.subtitleSnapshot || [];
    const sourceDisplay = normalizeSourceForDisplay(source);
    const quality = sourceDisplay.quality;
    const size = formatBytes(
      source.behaviorHints?.videoSize || source.raw?.behaviorHints?.videoSize || source.videoSize
    );
    const header = document.createElement("div");
    header.className = "download-options-header";
    header.innerHTML = `<div class="stream-download-options-source">${escapeHtml([quality, size].filter(Boolean).join(" · ") || "Selected source")}<span>${escapeHtml(sourceDisplay.addonName || source.addonName || "")}</span></div>`;
    content.appendChild(header);

    const scrollBody = document.createElement("div");
    scrollBody.className = "stream-download-options-scroll";
    scrollBody.appendChild(this.renderOfflineDownloadAudioSection(state));

    const subtitleHeading = document.createElement("div");
    subtitleHeading.className = "stream-download-options-label";
    const selectedSubCount = Array.isArray(state.selectedIndexes)
      ? state.selectedIndexes.length
      : 0;
    subtitleHeading.textContent = selectedSubCount
      ? `Subtitles (${selectedSubCount} selected)`
      : "Subtitles";
    scrollBody.appendChild(subtitleHeading);

    const picker = createBrowserOfflineSubtitlePicker({
      snapshot,
      selection: state,
      preferred: state.preferred,
      loading: state.loading,
      onSelect: (next) => {
        Object.assign(state, next);
        this.showOfflineDownloadOptions(state);
      }
    });
    scrollBody.appendChild(picker);
    if (state.error) {
      const unavailable = document.createElement("div");
      unavailable.className = "stream-download-options-unavailable";
      unavailable.textContent = "Subtitles unavailable — video can still be downloaded.";
      scrollBody.appendChild(unavailable);
    }

    scrollBody.appendChild(this.renderOfflineDownloadPackageOption(state));
    content.appendChild(scrollBody);
    return content;
  },

  showOfflineDownloadOptions(state) {
    this.offlineDownloadOptionsDialog?.destroy?.();
    const isIos =
      typeof this.canDownloadInIosVlc === "function" ? this.canDownloadInIosVlc() : false;
    const buttons = [
      {
        label: state.onBack ? "Back" : "Cancel",
        className: "season-download-secondary-action",
        onAction: () => {
          this.closeOfflineDownloadOptions();
          state.onBack?.();
        }
      }
    ];
    if (isIos && typeof this.downloadStreamExternally === "function") {
      buttons.push({
        label: "Baixar no VLC",
        className: "stream-download-primary-action",
        onAction: () => {
          this.closeOfflineDownloadOptions();
          void this.downloadStreamExternally(state.stream, "vlc");
        }
      });
    }
    buttons.push({
      label: isIos ? "Baixar no App" : "Download",
      className: isIos ? "season-download-secondary-action" : "stream-download-primary-action",
      onAction: () => void this.confirmOfflineDownloadOptions(state)
    });
    this.offlineDownloadOptionsDialog = new NuvioDialog({
      title: "Download Options",
      widthVw: 38,
      panelClassName: "stream-download-options-dialog",
      closeLabel: state.closeLabel,
      actionsClassName: "stream-download-options-actions",
      content: () => this.renderOfflineDownloadOptionsContent(state),
      buttons,
      onDismiss: () => this.closeOfflineDownloadOptions()
    });
    this.offlineDownloadOptionsDialog.mount(document.body);
  },

  async openOfflineDownloadOptions(
    stream,
    context = this.getOfflineDownloadContext(stream),
    { onBack = null, onQueued = null, onError = null, closeLabel = "" } = {}
  ) {
    this.offlineDownloadOptionsState?.probeAbortController?.abort?.();
    const probeAbortController =
      typeof AbortController === "function" ? new AbortController() : null;
    const state = {
      stream,
      context,
      onBack,
      onQueued,
      onError,
      closeLabel,
      probeAbortController,
      audioTracks: [],
      audioLoading: true,
      audioMode: "all",
      selectedAudioIndex: null,
      embedSubtitlesInVideo: true,
      subtitles: [],
      subtitleSnapshot: [],
      selectedMode: "none",
      selectedIndexes: [],
      preferred: [],
      selectedLanguage: "",
      loading: true,
      error: false
    };
    this.offlineDownloadOptionsState = state;
    this.showOfflineDownloadOptions(state);

    const loadAudio = discoverOfflineDownloadAudioTracks(stream, context, {
      signal: probeAbortController?.signal
    })
      .then((tracks) => {
        if (this.offlineDownloadOptionsState !== state) return;
        state.audioTracks = Array.isArray(tracks) ? tracks : [];
        if (state.audioTracks.length > 0 && state.selectedAudioIndex == null) {
          state.selectedAudioIndex = pickPreferredAudioTrackIndex(
            state.audioTracks,
            PlayerSettingsStore.get()
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        state.audioLoading = false;
        if (this.offlineDownloadOptionsState === state) this.showOfflineDownloadOptions(state);
      });

    const loadSubtitles = (async () => {
      try {
        state.subtitles = await this.discoverOfflineDownloadSubtitles(state.context, state.stream);
        state.subtitleSnapshot = createBrowserOfflineSubtitleSnapshot(state.subtitles, (subtitle) =>
          this.createOfflineSubtitleDescriptor(subtitle)
        );
        state.preferred = getPreferredOfflineDownloadSubtitles(
          state.subtitleSnapshot.map((entry) => entry.subtitle),
          PlayerSettingsStore.get()
        );
      } catch (_) {
        state.error = true;
      } finally {
        state.loading = false;
        if (this.offlineDownloadOptionsState === state) this.showOfflineDownloadOptions(state);
      }
    })();

    await Promise.allSettled([loadAudio, loadSubtitles]);
  },

  async confirmOfflineDownloadOptions(state = this.offlineDownloadOptionsState) {
    if (!state?.context || state !== this.offlineDownloadOptionsState || state.submitting) return;
    state.submitting = true;
    const selection = createBrowserOfflineSubtitleSelection(state.subtitleSnapshot, state);
    const audioSelection = createBrowserOfflineAudioSelection(state);
    try {
      const queued = await enqueueBrowserOfflineDownload({
        ...state.context,
        ...selection,
        ...audioSelection
      });
      if (this.offlineDownloadOptionsState !== state) return;
      this.closeOfflineDownloadOptions();
      if (state.onQueued) state.onQueued(queued);
      else
        this.showAspectToast?.(
          queued.status === "existing" ? "Already in Downloads" : "Download queued"
        );
    } catch (_) {
      if (this.offlineDownloadOptionsState !== state) return;
      if (state.onError) {
        this.closeOfflineDownloadOptions();
        state.onError();
      } else {
        (this.showStreamToast || this.showAspectToast)?.call(
          this,
          "Could not download this source."
        );
      }
    } finally {
      state.submitting = false;
    }
  }
};
