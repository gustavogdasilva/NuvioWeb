import { AVATAR_PUBLIC_BASE_URL, SUPABASE_URL } from "../../../config.js";
import { SupabaseApi } from "./supabaseApi.js";
import { getBuiltinAvatarImageUrl, mergeAvatarCatalogs } from "./builtinAvatars.js";

const AVATAR_BUCKET = "avatars";

let cachedCatalog = null;

function avatarImageUrl(storagePath = "") {
  const normalizedPath = String(storagePath || "")
    .trim()
    .replace(/^\/+/, "");
  if (!normalizedPath) {
    return null;
  }
  const configuredBaseUrl = String(AVATAR_PUBLIC_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (configuredBaseUrl) {
    return `${configuredBaseUrl}/${normalizedPath}`;
  }
  return `${String(SUPABASE_URL || "").replace(/\/+$/, "")}/storage/v1/object/public/${AVATAR_BUCKET}/${normalizedPath}`;
}

function mapAvatar(row = {}) {
  return {
    id: String(row.id || ""),
    displayName: String(row.display_name || row.displayName || "Avatar"),
    imageUrl: avatarImageUrl(row.storage_path || row.storagePath || ""),
    category: String(row.category || "all")
      .trim()
      .toLowerCase(),
    sortOrder: Number(row.sort_order || row.sortOrder || 0),
    bgColor: row.bg_color || row.bgColor || null
  };
}

export const AvatarRepository = {
  async getAvatarCatalog() {
    if (Array.isArray(cachedCatalog) && cachedCatalog.length) {
      return cachedCatalog;
    }

    let remoteAvatars = [];
    try {
      const response = await SupabaseApi.rpc("get_avatar_catalog", {}, false);
      remoteAvatars = (Array.isArray(response) ? response : [])
        .map((row) => mapAvatar(row))
        .filter((avatar) => avatar.id && avatar.imageUrl);
    } catch (_) {
      remoteAvatars = [];
    }
    cachedCatalog = mergeAvatarCatalogs(remoteAvatars);
    return cachedCatalog;
  },

  getAvatarImageUrl(avatarId, catalog = cachedCatalog || []) {
    const normalizedId = String(avatarId || "").trim();
    if (!normalizedId) {
      return null;
    }
    return (
      catalog.find((avatar) => avatar.id === normalizedId)?.imageUrl ||
      getBuiltinAvatarImageUrl(normalizedId) ||
      null
    );
  },

  invalidateCache() {
    cachedCatalog = null;
  }
};
