import { AuthManager } from "../../core/auth/authManager.js";
import { parseStremioAddonBackup } from "../../core/addons/stremioBackupImport.js";
import { LibrarySyncService } from "../../core/profile/librarySyncService.js";
import { ProfileManager } from "../../core/profile/profileManager.js";
import { ProfileSyncService } from "../../core/profile/profileSyncService.js";
import { StartupSyncService } from "../../core/profile/startupSyncService.js";
import { SessionStore } from "../../core/storage/sessionStore.js";
import { SupabaseApi } from "../../data/remote/supabase/supabaseApi.js";
import { bindListReorderDrag, deferWhileReordering } from "./listReorderDrag.js";
import { addonRepository } from "../../data/repository/addonRepository.js";

function decodeSessionEmail() {
  try {
    const store = typeof SessionStore !== "undefined" ? SessionStore : null;
    const token = String(store?.accessToken || "");
    const [, payload] = token.split(".");
    if (!payload || typeof atob !== "function") return "";
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const parsed = JSON.parse(atob(padded));
    return String(parsed?.email || parsed?.user_metadata?.email || "").trim();
  } catch {
    return "";
  }
}

function summarizeSyncOverview(overview) {
  const source =
    Array.isArray(overview) && overview.length === 1
      ? overview[0]
      : overview && typeof overview === "object" && !Array.isArray(overview)
        ? overview
        : null;
  if (!source) return null;
  const addons = source.addons && typeof source.addons === "object" ? source.addons : {};
  const plugins = source.plugins && typeof source.plugins === "object" ? source.plugins : {};
  const profiles = source.profiles && typeof source.profiles === "object" ? source.profiles : {};
  const profileIds = Array.from(
    new Set([...Object.keys(profiles), ...Object.keys(addons), ...Object.keys(plugins)])
  )
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0)
    .sort((left, right) => left - right);
  const perProfile = profileIds.map((id) => {
    const key = String(id);
    const name = String(profiles[key]?.name || "").trim();
    const addonCount = Number(addons[key] || 0) || 0;
    const pluginCount = Number(plugins[key] || 0) || 0;
    return {
      profileId: id,
      label: name ? `Perfil ${id} (${name})` : `Perfil ${id}`,
      addons: addonCount,
      plugins: pluginCount
    };
  });
  const summaryParts = perProfile.map((entry) => `${entry.label}: ${entry.addons} addons`);
  return {
    perProfile,
    summaryText: summaryParts.length
      ? `Nuvem: ${summaryParts.join(" · ")}`
      : "Nuvem: nenhum perfil/addon encontrado"
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatAddonHost(url) {
  try {
    return new URL(String(url || "")).host || String(url || "");
  } catch {
    return String(url || "");
  }
}

function capitalizeLabel(value) {
  const text = String(value || "").trim();
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : "";
}

function addonTypeLabel(type) {
  const text = String(type || "").trim();
  if (!text) return "";
  if (text.toLowerCase() === "movie") return "Movie";
  if (text.toLowerCase() === "series") return "Series";
  if (text.toLowerCase() === "tv") return "TV";
  return capitalizeLabel(text);
}

function addonTypeLabels(addon) {
  const types = Array.isArray(addon?.types)
    ? addon.types
    : Array.isArray(addon?.rawTypes)
      ? addon.rawTypes
      : [];
  return [...new Set(types.map(addonTypeLabel).filter(Boolean))];
}

function addonResourceNames(addon) {
  const names = [];
  for (const resource of Array.isArray(addon?.resources) ? addon.resources : []) {
    const name = String(typeof resource === "string" ? resource : resource?.name || "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function addonIdRuleCount(addon) {
  const rules = new Set();
  const addRules = (prefixes) => {
    if (!Array.isArray(prefixes)) return;
    for (const prefix of prefixes) {
      const value = String(prefix ?? "").trim();
      if (value) rules.add(value);
    }
  };
  addRules(addon?.idPrefixes);
  for (const resource of Array.isArray(addon?.resources) ? addon.resources : []) {
    addRules(resource?.idPrefixes);
  }
  return rules.size;
}

function countLabel(count, singular) {
  const value = Math.max(0, Math.trunc(Number(count) || 0));
  return `${value} ${singular}${value === 1 ? "" : "s"}`;
}

function addonLogoMarkup(addon) {
  const logo = String(addon?.logo || "").trim();
  if (!logo) {
    return `<span class="desktop-addon-logo is-placeholder" aria-hidden="true"><span class="material-icons">extension</span></span>`;
  }
  return `<span class="desktop-addon-logo"><img src="${escapeHtml(logo)}" alt="" loading="lazy" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false;" /><span class="material-icons" aria-hidden="true" hidden>extension</span></span>`;
}

export function createDesktopAddonManager({ requestRender, isActive } = {}) {
  const state = {
    formOpen: false,
    isLoading: false,
    isAdding: false,
    isSyncingFromCloud: false,
    isImportingBackup: false,
    addonUrl: "",
    addError: "",
    addons: [],
    refreshingUrl: "",
    removeTarget: null,
    statusMessage: "",
    statusTone: "",
    cloudOverviewText: ""
  };

  const rerender = async () => {
    // A redraw during a drag would destroy the card under the finger.
    if (deferWhileReordering(() => void rerender())) return;
    await requestRender?.();
  };

  let unsubscribeAddonChanges = null;

  const setStatus = (message = "", tone = "") => {
    state.statusMessage = message;
    state.statusTone = tone;
  };

  const refreshCloudOverview = async () => {
    const api = typeof SupabaseApi !== "undefined" ? SupabaseApi : null;
    if (!AuthManager.isAuthenticated || !api?.rpc) {
      state.cloudOverviewText = "";
      return null;
    }
    try {
      const overview = await api.rpc("get_sync_overview", {}, true);
      const summary = summarizeSyncOverview(overview);
      state.cloudOverviewText = summary?.summaryText || "";
      return summary;
    } catch {
      return null;
    }
  };

  const tryRecoverFromAlternateSources = async (activeProfileId) => {
    const api = typeof SupabaseApi !== "undefined" ? SupabaseApi : null;
    if (!AuthManager.isAuthenticated || !api) return [];
    const numericProfileId = Math.max(1, Math.trunc(Number(activeProfileId) || 1));
    const candidates = [
      () => api.rpc?.("sync_pull_addons", { p_profile_id: numericProfileId }, true),
      () =>
        api.select?.(
          "addons",
          `profile_id=eq.${numericProfileId}&select=*&order=sort_order.asc`,
          true
        ),
      async () => {
        const ownerId = await AuthManager.getEffectiveUserId?.();
        if (!ownerId) return [];
        return api.select?.(
          "tv_addons",
          `owner_id=eq.${encodeURIComponent(ownerId)}&select=*&order=position.asc`,
          true
        );
      }
    ];
    for (const reader of candidates) {
      try {
        const rows = await reader();
        if (!Array.isArray(rows) || !rows.length) continue;
        const entries = rows
          .map((row) => ({
            url: addonRepository.canonicalizeUrl(row?.url || row?.base_url || ""),
            name:
              row?.display_name ||
              row?.displayName ||
              row?.custom_name ||
              row?.customName ||
              row?.alias ||
              row?.name ||
              "",
            enabled: row?.enabled !== false
          }))
          .filter((entry) => entry.url);
        if (!entries.length) continue;
        addonRepository.setAddonDisplayNameOverrides(
          entries.map((entry) => ({ url: entry.url, name: entry.name })),
          { replace: true }
        );
        addonRepository.setAddonEnabledStates(entries, { replace: true });
        await addonRepository.setAddonOrder(
          entries.map((entry) => entry.url),
          { silent: true }
        );
        addonRepository.notifyAddonsChanged("remote-pull");
        return entries;
      } catch {
        // Try next fallback source.
      }
    }
    return [];
  };

  const importStremioBackup = async (file) => {
    if (!file || state.isImportingBackup) return;
    const parser = typeof parseStremioAddonBackup === "function" ? parseStremioAddonBackup : null;
    if (!parser) return;
    state.isImportingBackup = true;
    setStatus("Importando addons do backup Stremio…");
    await rerender();
    try {
      const rawText = await file.text();
      const imported = parser(rawText, (url) => addonRepository.canonicalizeUrl(url));
      const existingUrls = addonRepository.getInstalledAddonUrls();
      const existingNames = addonRepository.getAddonDisplayNameOverrides();
      const importedSet = new Set(imported.map((entry) => entry.url));
      const mergedEntries = [
        ...imported,
        ...existingUrls
          .filter((url) => !importedSet.has(url))
          .map((url) => ({
            url,
            name: existingNames[url] || "",
            enabled: addonRepository.isAddonEnabled(url)
          }))
      ];

      addonRepository.setAddonDisplayNameOverrides(
        mergedEntries.map((entry) => ({
          url: entry.url,
          name: entry.name || existingNames[entry.url] || ""
        })),
        { replace: true }
      );
      addonRepository.setAddonEnabledStates(mergedEntries, { replace: true });
      await addonRepository.setAddonOrder(
        mergedEntries.map((entry) => entry.url),
        { silent: true }
      );
      addonRepository.notifyAddonsChanged("stremio-import");
      await addonRepository.reloadConfiguredAddons({ force: true, includeDisabled: true });
      state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });

      if (!AuthManager.isAuthenticated) {
        setStatus(
          `${imported.length} addon(s) importado(s) localmente. Entre na sua conta para sincronizar.`,
          "warning"
        );
      } else {
        setStatus(`${imported.length} addon(s) importado(s). Sincronizando com a sua conta…`);
        await rerender();
        await AuthManager.refreshSessionIfNeeded?.({ force: true }).catch(() => false);
        const profileSync = typeof ProfileSyncService !== "undefined" ? ProfileSyncService : null;
        const librarySync = typeof LibrarySyncService !== "undefined" ? LibrarySyncService : null;
        if (profileSync?.push) {
          await profileSync.push().catch(() => false);
        }
        const synced = librarySync?.push
          ? await librarySync.push({ automatic: false })
          : await StartupSyncService.requestAddonSync();
        if (synced) {
          state.cloudOverviewText = "";
          setStatus(
            `${imported.length} addon(s) importado(s) do Stremio e sincronizado(s) com a sua conta!`,
            "success"
          );
        } else {
          setStatus(
            `${imported.length} addon(s) importado(s) localmente, mas o envio para a nuvem falhou. Tente novamente.`,
            "warning"
          );
        }
      }
    } catch (error) {
      console.warn("Stremio addon backup import failed", error);
      setStatus(
        `Não foi possível importar o backup: ${String(error?.message || error || "JSON inválido")}`,
        "error"
      );
    } finally {
      state.isImportingBackup = false;
      await rerender();
    }
  };

  const requestAutosync = async () => {
    if (!AuthManager.isAuthenticated) {
      setStatus("Saved locally", "warning");
      await rerender();
      return false;
    }

    setStatus("Syncing…");
    await rerender();
    const synced = await StartupSyncService.requestAddonSync();
    setStatus(
      synced ? "Synced" : "Sync failed — changes are still saved locally.",
      synced ? "success" : "error"
    );
    await rerender();
    return synced;
  };

  const syncFromCloud = async () => {
    if (state.isSyncingFromCloud) return;
    if (!AuthManager.isAuthenticated) {
      setStatus(
        "Você está sem login ativo neste dispositivo. Entre em Configurações → Conta para puxar seus addons.",
        "warning"
      );
      await rerender();
      return;
    }
    const librarySync = typeof LibrarySyncService !== "undefined" ? LibrarySyncService : null;
    const profileMgr = typeof ProfileManager !== "undefined" ? ProfileManager : null;
    const activeProfileId = String(profileMgr?.getActiveProfileId?.() || "1");
    state.isSyncingFromCloud = true;
    setStatus("Sincronizando addons da sua conta…");
    await rerender();
    try {
      await AuthManager.refreshSessionIfNeeded?.({ force: true }).catch(() => false);
      const pullResult = librarySync
        ? await librarySync.pull()
        : await StartupSyncService.requestSyncNow?.({ pushAfterPull: false });
      await addonRepository.reloadConfiguredAddons({ force: true, includeDisabled: true });
      state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
      if (!state.addons.length) {
        const recovered = await tryRecoverFromAlternateSources(activeProfileId);
        if (recovered.length) {
          await addonRepository.reloadConfiguredAddons({ force: true, includeDisabled: true });
          state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
        }
      }
      const overview = await refreshCloudOverview();
      const pullStatus = librarySync?.getLastPullStatus?.() || {};
      if (pullStatus.state === "error" && !state.addons.length) {
        setStatus(
          `Erro ao sincronizar addons da conta: ${pullStatus.error || "falha de conexão"}`,
          "error"
        );
      } else if (state.addons.length) {
        setStatus(`${state.addons.length} addon(s) sincronizado(s) da conta.`, "success");
      } else {
        const otherWithAddons = (overview?.perProfile || []).filter(
          (entry) => String(entry.profileId) !== activeProfileId && entry.addons > 0
        );
        if (otherWithAddons.length) {
          const where = otherWithAddons
            .map((entry) => `${entry.label} (${entry.addons})`)
            .join(", ");
          setStatus(
            `Perfil ${activeProfileId} está vazio na nuvem, mas há addons em: ${where}.`,
            "warning"
          );
        } else {
          setStatus(
            `Sincronização concluída (${pullResult?.result || "vazio"}): nenhum addon salvo na nuvem para o perfil ${activeProfileId}.`,
            "warning"
          );
        }
      }
    } catch (error) {
      console.warn("Desktop addon cloud pull failed", error);
      setStatus(
        `Falha ao puxar addons da conta: ${String(error?.message || error || "erro desconhecido")}`,
        "error"
      );
    } finally {
      state.isSyncingFromCloud = false;
      await rerender();
    }
  };

  const loadAddons = async () => {
    state.isLoading = true;
    await rerender();
    try {
      const librarySync = typeof LibrarySyncService !== "undefined" ? LibrarySyncService : null;
      const currentConfigured = addonRepository.getConfiguredAddons({ includeDisabled: true });
      const lastPull = librarySync?.getLastPullStatus?.() || {};
      if (
        librarySync &&
        AuthManager.isAuthenticated &&
        !librarySync.hasPendingLocalMutation?.() &&
        (!currentConfigured.length || lastPull.state !== "ok")
      ) {
        await librarySync.pull().catch(() => null);
      }
      await addonRepository.reloadConfiguredAddons({ force: true, includeDisabled: true });
      state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
      if (AuthManager.isAuthenticated && !state.addons.length) {
        await refreshCloudOverview();
      } else {
        state.cloudOverviewText = "";
      }
    } catch (error) {
      console.warn("Desktop addon list load failed", error);
      state.addons = [];
      setStatus("Couldn’t load installed addons. Please try again.", "error");
    } finally {
      state.isLoading = false;
      await rerender();
    }
  };

  const bindAddonStoreSubscription = () => {
    if (unsubscribeAddonChanges) return;
    unsubscribeAddonChanges = addonRepository.onInstalledAddonsChanged(() => {
      if (typeof isActive === "function" && !isActive()) {
        return;
      }
      void loadAddons();
    });
  };

  const addAddon = async () => {
    const url = String(state.addonUrl || "").trim();
    if (!url) {
      state.addError = "Enter an addon manifest URL first.";
      await rerender();
      return;
    }

    state.isAdding = true;
    state.addError = "";
    setStatus("Validating addon manifest…");
    await rerender();
    try {
      const result = await addonRepository.fetchAddon(url);
      if (result.status !== "success") {
        throw new Error(result.message || "The addon manifest could not be loaded.");
      }
      const added = await addonRepository.addAddon(result.data?.baseUrl || url);
      if (!added) {
        throw new Error("That addon is already installed.");
      }
      state.addonUrl = "";
      state.formOpen = false;
      state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
      setStatus(`${result.data?.displayName || result.data?.name || "Addon"} added locally.`);
      await rerender();
      await requestAutosync();
    } catch (error) {
      console.warn("Desktop addon add failed", error);
      state.addError = String(error?.message || "Unable to add that addon.");
      setStatus("The addon was not added.", "error");
      await rerender();
    } finally {
      state.isAdding = false;
      await rerender();
    }
  };

  const toggleAddon = async (addon) => {
    const url = String(addon?.baseUrl || "");
    if (!url) return;
    const enabled = !addonRepository.isAddonEnabled(url);
    addonRepository.setAddonEnabledStates([{ url, enabled }], { replace: false });
    state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
    setStatus(
      `${addon.displayName || addon.name || "Addon"} ${enabled ? "enabled" : "disabled"} locally.`
    );
    await rerender();
    await requestAutosync();
  };

  const refreshAddon = async (addon) => {
    const url = String(addon?.baseUrl || "");
    if (!url || state.refreshingUrl) return;
    state.refreshingUrl = url;
    setStatus(`Refreshing ${addon.displayName || addon.name || "addon"} manifest…`);
    await rerender();
    try {
      const result = await addonRepository.refreshAddon(url);
      if (result.status !== "success") {
        throw new Error(result.message || "The manifest could not be refreshed.");
      }
      state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
      setStatus("Manifest refreshed.", "success");
    } catch (error) {
      console.warn("Desktop addon refresh failed", error);
      setStatus(String(error?.message || "Unable to refresh the addon manifest."), "error");
    } finally {
      state.refreshingUrl = "";
      await rerender();
    }
  };

  const confirmRemove = async () => {
    const addon = state.removeTarget;
    const url = String(addon?.baseUrl || "");
    if (!url) return;
    state.removeTarget = null;
    setStatus(`Removing ${addon.displayName || addon.name || "addon"}…`);
    await rerender();
    try {
      const removed = await addonRepository.removeAddon(url);
      if (!removed) {
        throw new Error("That addon could not be removed.");
      }
      state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
      setStatus(`${addon.displayName || addon.name || "Addon"} removed locally.`);
      await rerender();
      await requestAutosync();
    } catch (error) {
      console.warn("Desktop addon remove failed", error);
      setStatus(String(error?.message || "That addon could not be removed."), "error");
      await rerender();
    }
  };

  const persistOrder = async () => {
    const urls = state.addons.map((addon) => addon.baseUrl).filter(Boolean);
    await addonRepository.setAddonOrder(urls);
    // No render for a message nobody sees: the sync below replaces it in the
    // same tick, and the cards are already in their new order on screen.
    await requestAutosync();
  };

  const renderCard = (addon, index) => {
    const name = addon?.displayName || addon?.name || "Unknown Addon";
    const url = String(addon?.baseUrl || "");
    const enabled = addonRepository.isAddonEnabled(url);
    const version = String(addon?.version || "").trim();
    const description = String(addon?.description || "").trim();
    const runtimeStatus = String(addon?.runtimeStatus || "available").trim();
    const isRefreshing = state.refreshingUrl === url;
    const hasManifestDetails =
      Array.isArray(addon?.resources) ||
      Array.isArray(addon?.catalogs) ||
      Array.isArray(addon?.types) ||
      Array.isArray(addon?.rawTypes);
    const typeLabels = addonTypeLabels(addon);
    const resourceNames = addonResourceNames(addon);
    const catalogCount = Array.isArray(addon?.catalogs) ? addon.catalogs.length : 0;
    const idRuleCount = addonIdRuleCount(addon);
    const runtimeLabel =
      runtimeStatus && runtimeStatus !== "available" ? capitalizeLabel(runtimeStatus) : "";
    const versionLabel = version ? `Version ${version}` : formatAddonHost(url);
    const subtitleLine = [versionLabel, runtimeLabel].filter(Boolean).join(" · ");
    const metaParts = [];
    if (hasManifestDetails) {
      if (typeLabels.length) metaParts.push(typeLabels.join(" / "));
      if (resourceNames.length) metaParts.push(resourceNames.join(", "));
      if (idRuleCount) metaParts.push(countLabel(idRuleCount, "id rule"));
    }
    const meta = metaParts.join(" • ");
    const badges = [
      `<span class="desktop-addon-badge ${enabled ? "is-active" : "is-muted"}">${enabled ? "Active" : "Disabled"}</span>`,
      ...(hasManifestDetails
        ? [
            `<span class="desktop-addon-badge">${escapeHtml(countLabel(resourceNames.length, "resource"))}</span>`,
            `<span class="desktop-addon-badge">${escapeHtml(countLabel(catalogCount, "catalog"))}</span>`
          ]
        : [])
    ].join("");
    return `
      <article class="desktop-addon-card${enabled ? "" : " is-disabled"}" data-addon-card data-addon-index="${index}">
        <button class="desktop-addon-drag-handle" type="button" data-addon-drag-handle="${index}" aria-label="Reorder ${escapeHtml(name)}" title="Drag to reorder">
          <span class="material-icons" aria-hidden="true">drag_indicator</span>
        </button>
        <div class="desktop-addon-card-body">
          <div class="desktop-addon-card-head">
            <div class="desktop-addon-card-brand">
              ${addonLogoMarkup(addon)}
              <div class="desktop-addon-card-copy" title="${escapeHtml(url)}">
                <h2>${escapeHtml(name)}</h2>
                ${subtitleLine ? `<div class="desktop-addon-version">${escapeHtml(subtitleLine)}</div>` : ""}
              </div>
            </div>
            <div class="desktop-addon-card-side">
              <label class="desktop-addon-toggle">
                <input type="checkbox" data-addon-toggle="${index}" aria-label="${enabled ? "Disable" : "Enable"} ${escapeHtml(name)}"${enabled ? " checked" : ""} />
                <span class="desktop-addon-toggle-track" aria-hidden="true"><span></span></span>
              </label>
              <div class="desktop-addon-card-tools" aria-label="${escapeHtml(name)} actions">
                <button class="desktop-addon-icon-button" type="button" data-addon-refresh="${index}" aria-label="${isRefreshing ? "Refreshing" : "Refresh"} ${escapeHtml(name)}" title="${isRefreshing ? "Refreshing…" : "Refresh"}"${isRefreshing ? " disabled" : ""}>
                  <span class="material-icons" aria-hidden="true">refresh</span>
                </button>
                <button class="desktop-addon-icon-button desktop-addon-icon-button-danger" type="button" data-addon-remove="${index}" aria-label="Remove ${escapeHtml(name)}" title="Remove">
                  <span class="material-icons" aria-hidden="true">delete_outline</span>
                </button>
              </div>
            </div>
          </div>
          <div class="desktop-addon-badges">${badges}</div>
          ${description ? `<p class="desktop-addon-description">${escapeHtml(description)}</p>` : ""}
          ${meta ? `<p class="desktop-addon-meta">${escapeHtml(meta)}</p>` : ""}
        </div>
      </article>
    `;
  };

  const renderConfirmation = () => {
    if (!state.removeTarget) return "";
    const name = state.removeTarget.displayName || state.removeTarget.name || "this addon";
    return `
      <div class="desktop-addon-dialog-backdrop" data-addon-dialog-backdrop>
        <section class="desktop-addon-dialog" role="dialog" aria-modal="true" aria-labelledby="desktop-addon-remove-title">
          <h2 id="desktop-addon-remove-title">Remove ${escapeHtml(name)}?</h2>
          <p>This removes the addon from this profile. You can add it again later with its manifest URL.</p>
          <div class="desktop-addon-dialog-actions">
            <button class="desktop-addon-action" type="button" data-addon-remove-cancel>Cancel</button>
            <button class="desktop-addon-action desktop-addon-action-danger" type="button" data-addon-remove-confirm>Remove</button>
          </div>
        </section>
      </div>
    `;
  };

  const bindDrag = (container) => {
    const moveItem = (fromIndex, toIndex) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
      if (fromIndex >= state.addons.length || toIndex >= state.addons.length) return;
      const next = [...state.addons];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      state.addons = next;
    };
    bindListReorderDrag({
      container,
      handleSelector: "[data-addon-drag-handle]",
      itemSelector: "[data-addon-card]",
      dragOverClass: "is-drag-over",
      bodyClass: "desktop-addon-dragging",
      onMove: moveItem,
      // The cards already sit in their new order on screen, so a render here
      // would rebuild them to look the same. Writing the order and saying what
      // became of it is all that is left to do.
      onDrop: () => persistOrder()
    });
  };

  return {
    get count() {
      return addonRepository.getConfiguredAddons({ includeDisabled: true }).length;
    },

    async load({ refresh = true } = {}) {
      if (refresh) await loadAddons();
      else {
        state.addons = addonRepository.getConfiguredAddons({ includeDisabled: true });
        await rerender();
      }
    },

    render() {
      const cards = state.isLoading
        ? '<p class="desktop-addon-empty">Loading installed addons…</p>'
        : state.addons.length
          ? state.addons.map(renderCard).join("")
          : '<p class="desktop-addon-empty">No addons are installed for this profile yet.</p>';
      const statusClass = state.statusTone ? ` is-${state.statusTone}` : "";
      const profileMgr = typeof ProfileManager !== "undefined" ? ProfileManager : null;
      const librarySync = typeof LibrarySyncService !== "undefined" ? LibrarySyncService : null;
      const activeProfileId = String(profileMgr?.getActiveProfileId?.() || "1");
      const lastPull = librarySync?.getLastPullStatus?.() || {};
      const accountEmail = AuthManager.isAuthenticated ? decodeSessionEmail() : "";
      const accountLabel = accountEmail ? `Conta: ${accountEmail}` : "Conta conectada";
      const syncMeta = AuthManager.isAuthenticated
        ? lastPull.state === "error"
          ? `${accountLabel} · Perfil ${activeProfileId} · Erro no sync: ${lastPull.error || "falha de rede"}`
          : `${accountLabel} · Perfil ${activeProfileId} · Último sync: ${lastPull.state || "idle"} (${Number(lastPull.count || 0)})`
        : `Sem login ativo · Perfil ${activeProfileId} (entre em Configurações → Conta para puxar seus addons)`;
      const cloudOverviewMarkup =
        AuthManager.isAuthenticated && state.cloudOverviewText
          ? `<p style="margin-top:2px;font-size:12px;opacity:0.78;">${escapeHtml(state.cloudOverviewText)}</p>`
          : "";
      return `
        <div class="desktop-addon-manager desktop-addon-manager-inline">
          <section class="desktop-addon-section" aria-labelledby="desktop-addon-installed-title">
            <div class="desktop-addon-section-heading">
              <div>
                <h2 id="desktop-addon-installed-title">Installed Addons</h2>
                <p>Manage the addons available to this profile.</p>
                <p style="margin-top:4px;font-size:12px;opacity:0.78;">${escapeHtml(syncMeta)}</p>
                ${cloudOverviewMarkup}
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
                <button class="desktop-addon-action" type="button" data-addon-import-trigger ${state.isImportingBackup ? "disabled" : ""}>${state.isImportingBackup ? "Importando…" : "Importar Stremio (.json)"}</button>
                <input type="file" accept=".json,application/json" data-addon-import-file hidden />
                <button class="desktop-addon-action" type="button" data-addon-sync-pull ${state.isSyncingFromCloud ? "disabled" : ""}>${state.isSyncingFromCloud ? "Sincronizando…" : "Sincronizar da conta"}</button>
                <span class="desktop-addon-count">${state.addons.length} installed</span>
              </div>
            </div>
            ${state.statusMessage ? `<p class="desktop-addon-inline-status${statusClass}" role="status">${escapeHtml(state.statusMessage)}</p>` : ""}
            <details class="settings-manager-add" data-addon-add-disclosure ${state.formOpen || state.addError || state.isAdding ? "open" : ""}>
            <summary class="settings-manager-add-trigger">+ Add Addon</summary>
            <form class="desktop-addon-form" data-addon-form>
              <label class="desktop-addon-input-label" for="desktop-addon-url">Manifest URL</label>
              <div class="desktop-addon-input-row">
                <input id="desktop-addon-url" class="desktop-addon-input" type="url" inputmode="url" autocomplete="url" placeholder="https://example.com/manifest.json" value="${escapeHtml(state.addonUrl)}" data-addon-url />
                <button class="desktop-addon-primary-action" type="submit" ${state.isAdding ? "disabled" : ""}>${state.isAdding ? "Adding…" : "Add Addon"}</button>
              </div>
              ${state.addError ? `<p class="desktop-addon-form-message is-error" role="alert">${escapeHtml(state.addError)}</p>` : ""}
            </form>
            </details>
            <div class="desktop-addon-list">${cards}</div>
          </section>
          ${renderConfirmation()}
        </div>
      `;
    },

    bind(container) {
      bindAddonStoreSubscription();
      const importInput = container.querySelector("[data-addon-import-file]");
      container.querySelector("[data-addon-import-trigger]")?.addEventListener("click", () => {
        importInput?.click();
      });
      importInput?.addEventListener("change", (event) => {
        const file = event.target?.files?.[0] || null;
        if (event.target) event.target.value = "";
        if (file) {
          void importStremioBackup(file);
        }
      });
      container.querySelector("[data-addon-sync-pull]")?.addEventListener("click", () => {
        void syncFromCloud();
      });
      container
        .querySelector("[data-addon-add-disclosure]")
        ?.addEventListener("toggle", (event) => {
          // Re-rendering a busy form also emits toggle; only retain the live,
          // user-controlled disclosure state, not an old or temporarily open node.
          if (event.currentTarget.isConnected === false || state.isAdding) return;
          state.formOpen = event.currentTarget.open;
        });
      container.querySelector("[data-addon-url]")?.addEventListener("input", (event) => {
        state.addonUrl = String(event.target?.value || "");
        state.addError = "";
      });
      container.querySelector("[data-addon-form]")?.addEventListener("submit", (event) => {
        event.preventDefault();
        void addAddon();
      });
      container.querySelectorAll("[data-addon-toggle]").forEach((node) => {
        node.addEventListener(
          "change",
          () => void toggleAddon(state.addons[Number(node.dataset.addonToggle || -1)])
        );
      });
      container.querySelectorAll("[data-addon-refresh]").forEach((node) => {
        node.addEventListener(
          "click",
          () => void refreshAddon(state.addons[Number(node.dataset.addonRefresh || -1)])
        );
      });
      container.querySelectorAll("[data-addon-remove]").forEach((node) => {
        node.addEventListener("click", () => {
          state.removeTarget = state.addons[Number(node.dataset.addonRemove || -1)] || null;
          void rerender();
        });
      });
      container.querySelector("[data-addon-remove-cancel]")?.addEventListener("click", () => {
        state.removeTarget = null;
        void rerender();
      });
      container
        .querySelector("[data-addon-remove-confirm]")
        ?.addEventListener("click", () => void confirmRemove());
      container
        .querySelector("[data-addon-dialog-backdrop]")
        ?.addEventListener("click", (event) => {
          if (event.target === event.currentTarget) {
            state.removeTarget = null;
            void rerender();
          }
        });
      bindDrag(container);
    },

    async handleKeyDown(event) {
      if (event?.key === "Escape" && state.removeTarget) {
        event.preventDefault();
        state.removeTarget = null;
        await rerender();
        return true;
      }
      return false;
    },

    dispose() {
      unsubscribeAddonChanges?.();
      unsubscribeAddonChanges = null;
    }
  };
}
