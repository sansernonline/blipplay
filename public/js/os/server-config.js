// Shared server capability config fetched once from /api/config.
// Fixes the v1.5 bug where search-client.js and settings-view.js did not see Render env keys.

let serverConfig = {
  loaded: false,
  googleClientId: '',
  hasGoogleClientId: false,
  hasYoutubeKey: false,
  hasBraveKey: false,
  foundingRemaining: 100,
  limits: { freeDailySearches: 10, proDailySearches: 100 }
};

let loadPromise = null;

export async function loadServerConfig() {
  if (!loadPromise) {
    loadPromise = fetch('/api/config')
      .then(async (res) => {
        if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return serverConfig;
        const data = await res.json();
        serverConfig = {
          loaded: true,
          googleClientId: (data.googleClientId || '').trim(),
          hasGoogleClientId: Boolean(data.hasGoogleClientId || data.googleClientId),
          hasYoutubeKey: Boolean(data.hasYoutubeKey),
          hasBraveKey: Boolean(data.hasBraveKey),
          foundingRemaining: Number.isFinite(data.foundingRemaining) ? data.foundingRemaining : 100,
          limits: data.limits || serverConfig.limits
        };
        return serverConfig;
      })
      .catch(() => serverConfig);
  }
  return loadPromise;
}

export function getServerConfig() {
  return serverConfig;
}

/** Prefer user's own setting if typed, else fall back to server's GOOGLE_CLIENT_ID. */
export function resolveGoogleClientId(settings = {}) {
  return (settings?.googleClientId || '').trim() || serverConfig.googleClientId || '';
}
