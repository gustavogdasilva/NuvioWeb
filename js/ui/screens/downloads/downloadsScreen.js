import { Router } from "../../navigation/router.js";
import { ScreenUtils } from "../../navigation/screen.js";
import { Platform } from "../../../platform/index.js";
import { I18n } from "../../../i18n/index.js";
import {
  bindDesktopNavigationEvents,
  renderDesktopNavigation,
  renderNavigationRevealButton
} from "../../components/desktopNavigation.js";
import {
  bindRootSidebarEvents,
  getSidebarProfileState,
  renderRootSidebar
} from "../../components/sidebarNavigation.js";
import {
  deleteBrowserOfflineDownload,
  groupDownloadedMovies,
  groupDownloadedSeries,
  isBrowserOfflineDownloadSupported,
  listOfflineDownloads,
  subscribeToOfflineDownloads
} from "../../../core/offline/browserOfflineDownloads.js";
import { createBrowserOfflineArtworkResolver } from "../../../core/offline/browserOfflineArtworkResolver.js";
import {
  createBrowserOfflinePlayback,
  releaseBrowserOfflinePlayback
} from "../../../core/offline/browserOfflinePlayback.js";
import {
  openOfflinePlaybackInAnotherApp,
  startOfflinePlayback
} from "../../components/browserOfflinePlaybackChoice.js";
import {
  cancelQueuedBrowserOfflineDownload,
  pauseQueuedBrowserOfflineDownload,
  resumeQueuedBrowserOfflineDownload
} from "../../../core/offline/browserOfflineDownloadQueue.js";
import { retryOfflineDownloadConversion } from "../../../core/offline/offlineDownloadConversion.js";

function escapeHtml(value = "") {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function t(key, params = {}, fallback = key) {
  return I18n.t(key, params, { fallback });
}

function formatBytes(value) {
  const size = Number(value || 0);
  if (!Number.isFinite(size) || size <= 0) return "";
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

function formatEpisodeCode(season, episode) {
  const s = Number(season);
  const e = Number(episode);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= 0) return "";
  return `T${s} · E${e}`;
}

function computeProgressPercent(download = {}) {
  const explicit = Number(download.progress);
  if (Number.isFinite(explicit) && explicit >= 0) {
    return Math.max(0, Math.min(100, Math.round(explicit <= 1 ? explicit * 100 : explicit)));
  }
  const total = Number(download.totalBytes || 0);
  const received = Number(download.bytesDownloaded || download.downloadedBytes || 0);
  if (total > 0 && received >= 0) {
    return Math.max(0, Math.min(100, Math.round((received / total) * 100)));
  }
  return 0;
}

function statusLabel(status = "") {
  switch (String(status || "").toLowerCase()) {
    case "downloading":
      return "Baixando…";
    case "converting":
    case "packaging":
      return "Empacotando MKV…";
    case "queued":
      return "Na fila";
    case "paused":
      return "Pausado";
    case "failed":
    case "error":
      return "Falhou";
    case "completed":
      return "Baixado";
    default:
      return String(status || "");
  }
}

export const DownloadsScreen = {
  async mount(params = {}) {
    this.params = params || {};
    this.container = document.getElementById("downloads");
    if (!this.container) return;
    ScreenUtils.show(this.container);
    this.filter = ["all", "movie", "series"].includes(params?.filter) ? params.filter : "all";
    this.expandedSeriesIds = new Set();
    this.downloads = [];
    this.artworkByDownloadId = new Map();
    this.loading = true;
    this.toastMessage = "";
    this.toastTimer = null;
    this.profileState = await getSidebarProfileState().catch(() => null);
    this.artworkResolver?.revokeAll?.();
    this.artworkResolver = createBrowserOfflineArtworkResolver();

    this.render();
    this.bindEvents();
    await this.refreshDownloads();

    this.unsubscribeDownloads?.();
    this.unsubscribeDownloads = subscribeToOfflineDownloads(() => {
      void this.refreshDownloads({ silent: true });
    });
  },

  async refreshDownloads({ silent = false } = {}) {
    if (!silent) {
      this.loading = true;
      this.render();
    }
    const token = (this._refreshToken || 0) + 1;
    this._refreshToken = token;
    try {
      const items = isBrowserOfflineDownloadSupported()
        ? await listOfflineDownloads().catch(() => [])
        : [];
      if (token !== this._refreshToken || !this.container) return;
      this.downloads = Array.isArray(items) ? items : [];
      this.loading = false;
      this.render();
      await this.resolveArtworkUrls(this.downloads, token);
    } catch (_) {
      if (token !== this._refreshToken || !this.container) return;
      this.loading = false;
      this.render();
    }
  },

  async resolveArtworkUrls(downloads = [], token) {
    if (!this.artworkResolver || !Array.isArray(downloads) || !downloads.length) return;
    let changed = false;
    await Promise.all(
      downloads.map(async (entry) => {
        const id = String(entry?.downloadId || "").trim();
        if (!id || this.artworkByDownloadId.has(id)) return;
        const kind = entry.contentType === "episode" ? "seriesPoster" : "poster";
        const resolved =
          (await this.artworkResolver.resolve(id, kind).catch(() => "")) ||
          (kind === "seriesPoster"
            ? await this.artworkResolver.resolve(id, "poster").catch(() => "")
            : "") ||
          entry.displaySnapshot?.poster ||
          entry.poster ||
          "";
        if (resolved) {
          this.artworkByDownloadId.set(id, resolved);
          changed = true;
        }
      })
    );
    if (changed && token === this._refreshToken && this.container) {
      this.render();
    }
  },

  showToast(message) {
    this.toastMessage = String(message || "");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.render();
    if (this.toastMessage) {
      this.toastTimer = setTimeout(() => {
        this.toastMessage = "";
        this.toastTimer = null;
        if (this.container) this.render();
      }, 3200);
    }
  },

  getGroupedData() {
    const all = Array.isArray(this.downloads) ? this.downloads : [];
    const active = all.filter((entry) => entry && entry.status && entry.status !== "completed");
    const movies = groupDownloadedMovies(all);
    const series = groupDownloadedSeries(all);
    return { active, movies, series };
  },

  getPosterFor(downloadId, fallbackPoster = "") {
    return this.artworkByDownloadId?.get(String(downloadId || "")) || fallbackPoster || "";
  },

  renderActiveQueue(active = []) {
    if (!active.length) return "";
    return `
      <section class="downloads-section downloads-queue-section">
        <div class="downloads-section-header">
          <h2>Em andamento</h2>
          <span class="downloads-count-pill">${active.length}</span>
        </div>
        <div class="downloads-queue-list">
          ${active
            .map((entry) => {
              const id = escapeHtml(entry.downloadId || "");
              const title = escapeHtml(
                entry.contentType === "episode"
                  ? `${entry.seriesTitle || entry.displaySnapshot?.title || entry.title || "Série"} · ${formatEpisodeCode(entry.seasonNumber, entry.episodeNumber)}`
                  : entry.title || entry.displaySnapshot?.title || entry.filename || "Download"
              );
              const pct = computeProgressPercent(entry);
              const sizeText = [
                formatBytes(entry.bytesDownloaded || entry.downloadedBytes),
                formatBytes(entry.totalBytes)
              ]
                .filter(Boolean)
                .join(" / ");
              const status = String(entry.status || "").toLowerCase();
              const isPaused = status === "paused";
              const isFailed = status === "failed" || status === "error";
              return `
                <article class="downloads-queue-card" data-download-id="${id}">
                  <div class="downloads-queue-top">
                    <div class="downloads-queue-meta">
                      <div class="downloads-queue-title">${title}</div>
                      <div class="downloads-queue-sub">${escapeHtml(statusLabel(status))}${sizeText ? ` · ${escapeHtml(sizeText)}` : ""} · ${pct}%</div>
                    </div>
                    <div class="downloads-queue-actions">
                      ${
                        isFailed
                          ? `<button type="button" class="downloads-btn downloads-btn-secondary" data-action="retryDownload" data-download-id="${id}">Tentar novamente</button>`
                          : isPaused
                            ? `<button type="button" class="downloads-btn downloads-btn-secondary" data-action="resumeDownload" data-download-id="${id}">Retomar</button>`
                            : `<button type="button" class="downloads-btn downloads-btn-secondary" data-action="pauseDownload" data-download-id="${id}">Pausar</button>`
                      }
                      <button type="button" class="downloads-btn downloads-btn-danger" data-action="cancelDownload" data-download-id="${id}">Cancelar</button>
                    </div>
                  </div>
                  <div class="downloads-progress-track" aria-hidden="true">
                    <div class="downloads-progress-fill" style="width:${pct}%"></div>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      </section>
    `;
  },

  renderMovieCard(movie) {
    const id = escapeHtml(movie.downloadId || "");
    const title = escapeHtml(
      movie.displaySnapshot?.title || movie.title || movie.filename || "Filme"
    );
    const poster = this.getPosterFor(
      movie.downloadId,
      movie.displaySnapshot?.poster || movie.poster
    );
    const size = formatBytes(movie.totalBytes || movie.fileSize || movie.bytesDownloaded);
    const quality = String(movie.quality || "").trim();
    const metaParts = [quality, size].filter(Boolean);
    const itemId = escapeHtml(movie.mediaId || movie.movieId || movie.itemId || movie.imdbId || "");
    return `
      <article class="downloads-card" data-download-id="${id}">
        <div class="downloads-card-poster-wrap" data-action="playOffline" data-download-id="${id}">
          ${
            poster
              ? `<img class="downloads-card-poster" src="${escapeHtml(poster)}" alt="${title}" loading="lazy" />`
              : `<div class="downloads-card-poster-fallback">${title.slice(0, 1)}</div>`
          }
          <span class="downloads-type-badge">Filme</span>
        </div>
        <div class="downloads-card-body">
          <h3 class="downloads-card-title">${title}</h3>
          <p class="downloads-card-meta">${escapeHtml(metaParts.join(" · ") || "Pronto para assistir offline")}</p>
          <div class="downloads-card-actions">
            <button type="button" class="downloads-btn downloads-btn-primary" data-action="playOffline" data-download-id="${id}">Assistir</button>
            <button type="button" class="downloads-btn downloads-btn-secondary" data-action="shareOffline" data-download-id="${id}" title="Abrir em outro app ou salvar">Abrir / Salvar</button>
            ${
              itemId
                ? `<button type="button" class="downloads-btn downloads-btn-ghost" data-action="openDetail" data-item-id="${itemId}" data-item-type="movie" data-item-title="${title}">Detalhes</button>`
                : ""
            }
            <button type="button" class="downloads-btn downloads-btn-danger" data-action="deleteOffline" data-download-id="${id}" aria-label="Excluir download">Excluir</button>
          </div>
        </div>
      </article>
    `;
  },

  renderSeriesCard(group) {
    const seriesId = escapeHtml(group.seriesId || "");
    const title = escapeHtml(group.title || "Série");
    const firstEpisode = group.episodes?.[0] || null;
    const poster = this.getPosterFor(
      group.seriesPosterDownloadId || firstEpisode?.downloadId,
      group.poster || firstEpisode?.displaySnapshot?.poster || ""
    );
    const totalBytes = (group.episodes || []).reduce(
      (sum, ep) => sum + Number(ep.totalBytes || ep.fileSize || ep.bytesDownloaded || 0),
      0
    );
    const epCount = group.episodes?.length || 0;
    const expanded = this.expandedSeriesIds.has(group.seriesId) || epCount <= 3;
    const metaParts = [
      `${epCount} ${epCount === 1 ? "episódio" : "episódios"}`,
      formatBytes(totalBytes)
    ].filter(Boolean);

    return `
      <article class="downloads-card downloads-series-card" data-series-id="${seriesId}">
        <div class="downloads-series-header">
          <div class="downloads-card-poster-wrap downloads-series-poster" data-action="toggleSeries" data-series-id="${seriesId}">
            ${
              poster
                ? `<img class="downloads-card-poster" src="${escapeHtml(poster)}" alt="${title}" loading="lazy" />`
                : `<div class="downloads-card-poster-fallback">${title.slice(0, 1)}</div>`
            }
            <span class="downloads-type-badge">Série</span>
          </div>
          <div class="downloads-card-body">
            <h3 class="downloads-card-title">${title}</h3>
            <p class="downloads-card-meta">${escapeHtml(metaParts.join(" · "))}</p>
            <div class="downloads-card-actions">
              <button type="button" class="downloads-btn downloads-btn-secondary" data-action="toggleSeries" data-series-id="${seriesId}">
                ${expanded ? "Ocultar episódios" : `Ver ${epCount} episódios`}
              </button>
              <button type="button" class="downloads-btn downloads-btn-ghost" data-action="openDetail" data-item-id="${seriesId}" data-item-type="series" data-item-title="${title}">Detalhes</button>
            </div>
          </div>
        </div>
        ${
          expanded
            ? `<div class="downloads-episode-list">
                ${(group.episodes || [])
                  .map((ep) => {
                    const epId = escapeHtml(ep.downloadId || "");
                    const code = formatEpisodeCode(ep.seasonNumber, ep.episodeNumber);
                    const epTitle = escapeHtml(
                      [code, ep.episodeTitle || ep.title].filter(Boolean).join(" · ") || "Episódio"
                    );
                    const epSize = formatBytes(ep.totalBytes || ep.fileSize || ep.bytesDownloaded);
                    return `
                      <div class="downloads-episode-row">
                        <div class="downloads-episode-info">
                          <span class="downloads-episode-title">${epTitle}</span>
                          ${epSize ? `<span class="downloads-episode-size">${escapeHtml(epSize)}</span>` : ""}
                        </div>
                        <div class="downloads-episode-actions">
                          <button type="button" class="downloads-btn downloads-btn-primary" data-action="playOffline" data-download-id="${epId}">Assistir</button>
                          <button type="button" class="downloads-btn downloads-btn-secondary" data-action="shareOffline" data-download-id="${epId}">Abrir / Salvar</button>
                          <button type="button" class="downloads-btn downloads-btn-danger" data-action="deleteOffline" data-download-id="${epId}">Excluir</button>
                        </div>
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
            : ""
        }
      </article>
    `;
  },

  render() {
    if (!this.container) return;
    const isBrowser = Platform.isBrowser();
    const { active, movies, series } = this.getGroupedData();
    const showMovies = this.filter === "all" || this.filter === "movie";
    const showSeries = this.filter === "all" || this.filter === "series";
    const visibleMovies = showMovies ? movies : [];
    const visibleSeries = showSeries ? series : [];
    const totalCompleted = movies.length + series.length;
    const hasContent = active.length > 0 || visibleMovies.length > 0 || visibleSeries.length > 0;

    const navHtml = isBrowser
      ? `${renderDesktopNavigation({ selectedRoute: "downloads", profile: this.profileState })}${renderNavigationRevealButton()}`
      : renderRootSidebar({ selectedRoute: "downloads", profile: this.profileState });

    const unsupported = !isBrowserOfflineDownloadSupported();

    this.container.innerHTML = `
      <div class="downloads-shell library-shell">
        ${navHtml}
        <main class="downloads-main">
          <header class="downloads-header">
            <div class="downloads-header-copy">
              <h1 class="downloads-title">${escapeHtml(t("sidebar.downloads", {}, "Downloads"))}</h1>
              <p class="downloads-subtitle">${escapeHtml(
                totalCompleted > 0
                  ? `${movies.length} ${movies.length === 1 ? "filme" : "filmes"} · ${series.length} ${series.length === 1 ? "série" : "séries"}`
                  : "Seus filmes e séries salvos para assistir offline"
              )}</p>
            </div>
            <div class="downloads-filter-bar" role="tablist" aria-label="Filtrar downloads">
              <button type="button" class="downloads-filter-pill${this.filter === "all" ? " is-active" : ""}" data-action="setDownloadsFilter" data-filter="all">Todos (${totalCompleted})</button>
              <button type="button" class="downloads-filter-pill${this.filter === "movie" ? " is-active" : ""}" data-action="setDownloadsFilter" data-filter="movie">Filmes (${movies.length})</button>
              <button type="button" class="downloads-filter-pill${this.filter === "series" ? " is-active" : ""}" data-action="setDownloadsFilter" data-filter="series">Séries (${series.length})</button>
            </div>
          </header>

          ${this.toastMessage ? `<div class="downloads-toast" role="status">${escapeHtml(this.toastMessage)}</div>` : ""}

          ${
            unsupported
              ? `<section class="downloads-empty">
                   <h2>Downloads indisponíveis neste navegador</h2>
                   <p>Abra o Nuvio em um navegador moderno (Safari no iPhone ou Chrome/Edge no PC) para baixar filmes e séries.</p>
                 </section>`
              : this.loading && !hasContent
                ? `<section class="downloads-empty"><p>Carregando downloads…</p></section>`
                : !hasContent
                  ? `<section class="downloads-empty">
                       <svg class="downloads-empty-icon" viewBox="0 0 24 24" aria-hidden="true">
                         <path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                       </svg>
                       <h2>${this.filter === "all" ? "Nenhum filme ou série baixado ainda" : "Nenhum item neste filtro"}</h2>
                       <p>Toque no botão <strong>Baixar</strong> ao lado de Reproduzir em qualquer filme ou série para salvar com áudio e legenda.</p>
                       <button type="button" class="downloads-btn downloads-btn-primary" data-action="goHome">Explorar início</button>
                     </section>`
                  : `
                    ${this.renderActiveQueue(active)}
                    ${
                      visibleMovies.length
                        ? `<section class="downloads-section">
                             <div class="downloads-section-header">
                               <h2>Filmes baixados</h2>
                               <span class="downloads-count-pill">${visibleMovies.length}</span>
                             </div>
                             <div class="downloads-grid">
                               ${visibleMovies.map((movie) => this.renderMovieCard(movie)).join("")}
                             </div>
                           </section>`
                        : ""
                    }
                    ${
                      visibleSeries.length
                        ? `<section class="downloads-section">
                             <div class="downloads-section-header">
                               <h2>Séries baixadas</h2>
                               <span class="downloads-count-pill">${visibleSeries.length}</span>
                             </div>
                             <div class="downloads-series-grid">
                               ${visibleSeries.map((group) => this.renderSeriesCard(group)).join("")}
                             </div>
                           </section>`
                        : ""
                    }
                  `
          }
        </main>
      </div>
    `;

    if (isBrowser) {
      bindDesktopNavigationEvents(this.container, { currentRoute: "downloads" });
    } else {
      bindRootSidebarEvents(this.container, { currentRoute: "downloads" });
    }
  },

  bindEvents() {
    if (!this.container) return;
    if (this.boundClickHandler) {
      this.container.removeEventListener("click", this.boundClickHandler);
    }
    this.boundClickHandler = (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
      if (!target || !this.container?.contains(target)) return;
      const action = String(target.dataset.action || "");
      const downloadId = String(target.dataset.downloadId || "");
      const seriesId = String(target.dataset.seriesId || "");

      if (action === "setDownloadsFilter") {
        const nextFilter = String(target.dataset.filter || "all");
        if (["all", "movie", "series"].includes(nextFilter)) {
          this.filter = nextFilter;
          this.render();
        }
        return;
      }
      if (action === "toggleSeries" && seriesId) {
        if (this.expandedSeriesIds.has(seriesId)) {
          this.expandedSeriesIds.delete(seriesId);
        } else {
          this.expandedSeriesIds.add(seriesId);
        }
        this.render();
        return;
      }
      if (action === "playOffline" && downloadId) {
        void this.playDownload(downloadId);
        return;
      }
      if (action === "shareOffline" && downloadId) {
        void this.shareDownload(downloadId);
        return;
      }
      if (action === "deleteOffline" && downloadId) {
        void this.deleteDownload(downloadId);
        return;
      }
      if (action === "pauseDownload" && downloadId) {
        void pauseQueuedBrowserOfflineDownload(downloadId).then(() =>
          this.refreshDownloads({ silent: true })
        );
        return;
      }
      if (action === "resumeDownload" && downloadId) {
        void resumeQueuedBrowserOfflineDownload(downloadId).then(() =>
          this.refreshDownloads({ silent: true })
        );
        return;
      }
      if (action === "cancelDownload" && downloadId) {
        void cancelQueuedBrowserOfflineDownload(downloadId).then(() =>
          this.refreshDownloads({ silent: true })
        );
        return;
      }
      if (action === "retryDownload" && downloadId) {
        void retryOfflineDownloadConversion(downloadId).then(() =>
          this.refreshDownloads({ silent: true })
        );
        return;
      }
      if (action === "openDetail") {
        const itemId = String(target.dataset.itemId || "");
        const itemType = String(target.dataset.itemType || "movie");
        const fallbackTitle = String(target.dataset.itemTitle || "");
        if (itemId) {
          Router.navigate("detail", { itemId, itemType, fallbackTitle });
        }
        return;
      }
      if (action === "goHome") {
        void Router.goHome();
      }
    };
    this.container.addEventListener("click", this.boundClickHandler);
  },

  async playDownload(downloadId) {
    return startOfflinePlayback({
      downloadId,
      playInternally: () => this.playDownloadInternally(downloadId)
    });
  },

  async playDownloadInternally(downloadId) {
    const playback = await createBrowserOfflinePlayback(downloadId);
    if (!playback) {
      this.showToast("Arquivo offline não encontrado.");
      await this.refreshDownloads({ silent: true });
      return;
    }
    try {
      const download = playback.download || {};
      const isEpisode = download.contentType === "episode";
      Router.navigate("player", {
        streamUrl: playback.objectUrl,
        itemId: isEpisode
          ? download.seriesId || download.mediaId
          : download.mediaId || download.movieId || download.downloadId,
        itemType: isEpisode ? "series" : "movie",
        videoId: download.episodeId || download.mediaId || download.downloadId,
        season: isEpisode ? download.seasonNumber : null,
        episode: isEpisode ? download.episodeNumber : null,
        episodeTitle: isEpisode ? download.episodeTitle || download.title || "" : "",
        playerTitle:
          download.displaySnapshot?.title || download.seriesTitle || download.title || "Offline",
        playerPoster: download.displaySnapshot?.poster || download.poster || "",
        playerBackdropUrl: download.displaySnapshot?.backdrop || download.backdrop || "",
        offlineDownloadId: download.downloadId,
        offlinePlayback: true,
        returnRoute: "downloads"
      });
    } catch (_) {
      releaseBrowserOfflinePlayback(playback);
      this.showToast("Não foi possível reproduzir o arquivo offline.");
    }
  },

  async shareDownload(downloadId) {
    const opened = await openOfflinePlaybackInAnotherApp({ downloadId }).catch(() => false);
    if (!opened) {
      this.showToast("Não foi possível abrir/salvar o arquivo neste dispositivo.");
    }
  },

  async deleteDownload(downloadId) {
    try {
      await deleteBrowserOfflineDownload(downloadId);
      this.artworkByDownloadId?.delete(downloadId);
      this.showToast("Download removido.");
      await this.refreshDownloads({ silent: true });
    } catch (_) {
      this.showToast("Erro ao remover o download.");
    }
  },

  onKeyDown(event) {
    const key = String(event?.key || "").toLowerCase();
    if (key === "escape" || key === "browserback" || Number(event?.keyCode || 0) === 27) {
      event?.preventDefault?.();
      Router.back();
    }
  },

  cleanup() {
    this._refreshToken = (this._refreshToken || 0) + 1;
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.unsubscribeDownloads?.();
    this.unsubscribeDownloads = null;
    if (this.container && this.boundClickHandler) {
      this.container.removeEventListener("click", this.boundClickHandler);
      this.boundClickHandler = null;
    }
    this.artworkResolver?.revokeAll?.();
    this.artworkResolver = null;
    this.artworkByDownloadId?.clear?.();
    if (this.container) {
      ScreenUtils.hide(this.container);
    }
  }
};
