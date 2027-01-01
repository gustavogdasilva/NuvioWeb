import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let importId = 0;
const bundled = await build({
  entryPoints: [fileURLToPath(new URL("./profileSyncService.js", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  banner: { js: "const console = { warn() {} };" },
  plugins: [
    {
      name: "profile-sync-dependencies",
      setup(api) {
        const dependencies = new Map([
          ["authManager.js", "AuthManager"],
          ["profileManager.js", "ProfileManager"],
          ["supabaseApi.js", "SupabaseApi"],
          ["localStore.js", "LocalStore"],
          ["index.js", "I18n"]
        ]);
        api.onResolve({ filter: /\.js$/ }, (args) => {
          const name = dependencies.get(args.path.split("/").pop());
          if (name) return { path: name, namespace: "mock" };
        });
        api.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({
          contents:
            path === "ProfileManager"
              ? "export const MAX_PROFILES = 6; export const ProfileManager = new Proxy({}, { get: (_, key) => globalThis.__profileSyncTest.ProfileManager[key] });"
              : `export const ${path} = new Proxy({}, { get: (_, key) => globalThis.__profileSyncTest.${path}[key] });`
        }));
      }
    }
  ]
});

async function makeHarness() {
  const store = new Map();
  let localProfiles = [
    {
      id: "1",
      profileIndex: 1,
      name: "Gustavo",
      avatarColorHex: "#1E88E5",
      avatarId: "builtin-movie-astronaut",
      avatarUrl: "data:image/svg+xml;charset=UTF-8,%3Csvg%3E%3C/svg%3E",
      usesPrimaryAddons: false,
      usesPrimaryPlugins: false,
      isPrimary: true
    }
  ];
  const calls = [];
  const deps = {
    AuthManager: { isAuthenticated: true, getEffectiveUserId: async () => "user-1" },
    ProfileManager: {
      getProfiles: async () => localProfiles,
      replaceProfiles: async (next) => {
        localProfiles = next;
      }
    },
    LocalStore: {
      get: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
      set: (key, value) => store.set(key, value)
    },
    I18n: { t: (_k, _p, opts) => opts?.fallback || "Profile" },
    SupabaseApi: {
      rpc: async (name, body) => {
        calls.push({ method: "rpc", name, body });
        if (name === "sync_pull_profiles") {
          return [
            {
              profile_index: 1,
              name: "Gustavo",
              avatar_color_hex: "#1E88E5",
              avatar_id: null,
              avatar_url: null
            }
          ];
        }
        return [];
      },
      delete: async (table, query) => {
        calls.push({ method: "delete", table, query });
      },
      upsert: async (table, rows) => {
        calls.push({ method: "upsert", table, rows });
      }
    }
  };
  globalThis.__profileSyncTest = deps;
  const { ProfileSyncService } = await import(
    `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}#${++importId}`
  );
  return { service: ProfileSyncService, deps, calls, getProfiles: () => localProfiles };
}

test("push strips builtin avatar_id and data: avatar_url before syncing and pull restores builtin avatar locally", async () => {
  const h = await makeHarness();
  assert.equal(await h.service.push(), true);
  const pushCall = h.calls.find((c) => c.method === "rpc" && c.name === "sync_push_profiles");
  assert.ok(pushCall);
  assert.equal(pushCall.body.p_profiles[0].avatar_id, null);
  assert.equal(pushCall.body.p_profiles[0].avatar_url, null);

  const pulled = await h.service.pull();
  assert.equal(pulled.length, 1);
  assert.equal(pulled[0].avatarId, "builtin-movie-astronaut");
});

test("push never falls back to destructive DELETE on non-404 RPC errors", async () => {
  const h = await makeHarness();
  h.deps.SupabaseApi.rpc = async (name) => {
    h.calls.push({ method: "rpc", name });
    throw Object.assign(new Error("Foreign key violation"), { status: 409, code: "23503" });
  };
  assert.equal(await h.service.push(), false);
  assert.equal(
    h.calls.some((c) => c.method === "delete" || c.method === "upsert"),
    false
  );
});
