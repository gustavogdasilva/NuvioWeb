(function defineNuvioEnv() {
  var root = typeof globalThis !== "undefined" ? globalThis : window;
  var env = root.__NUVIO_ENV__ || {};
  var values = {
  "PROBE_PAGE_LIMIT": "",
  "PROBE_MODE": "client",
  "PROBE_CLIENT_CONCURRENCY": "1",
  "MEDIA_URL_HOST_RESOLVE_ENABLED": "",
  "OFFLINE_DOWNLOAD_RELAY_ENABLED": "false",
  "NUVIO_SUPABASE_URL": "https://api.nuvio.tv",
  "NUVIO_SUPABASE_ANON_KEY": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzgxNTIxMzQ2LCJleHAiOjE5MzkyMDEzNDZ9.tmQaj682pwzehpqlgCDMnySOqiUvpgRbrE43T4VJpDI",
  "NUVIO_SUPABASE_FALLBACK_URL": "https://api-two.nuvioapp.space",
  "TV_LOGIN_WEB_BASE_URL": "",
  "YOUTUBE_PROXY_URL": "youtube-proxy.html",
  "INTRODB_API_URL": "https://api.introdb.app/",
  "ANISKIP_API_URL": "https://api.aniskip.com/v2/",
  "ANIME_SKIP_API_URL": "https://api.anime-skip.com/",
  "PROBE_ENDPOINT": "",
  "REMUX_MODE": "client",
  "REMUX_CLIENT_CACHE_MAX_MIB": "2048",
  "REMUX_ENDPOINT": "",
  "TRANSCODE_ENDPOINT": "",
  "TRANSCODE_MODE": "",
  "IMDB_RATINGS_API_BASE_URL": "",
  "IMDB_TAPFRAME_API_BASE_URL": "",
  "AVATAR_PUBLIC_BASE_URL": "",
  "UNIQUE_CONTRIBUTIONS_BASE_URL": "",
  "DONATIONS_BASE_URL": "",
  "DONATIONS_DONATE_URL": "",
  "SPONSOR_NAMES": "ragmehos.",
  "TMDB_API_KEY": "",
  "TRAKT_CLIENT_ID": "",
  "SIMKL_CLIENT_ID": "",
  "SIMKL_APP_NAME": "nuvio",
  "PREMIUMIZE_CLIENT_ID": "",
  "AUTOMATION_SHORTCUT_URL": ""
};
  for (var key in values) {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      env[key] = values[key];
    }
  }
  root.__NUVIO_ENV__ = env;
}());
