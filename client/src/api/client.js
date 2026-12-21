import axios from 'axios';

/**
 * Prefer same-origin `/api/v1` so auth cookies are first-party (Vite proxies to :7002 in
 * dev). Override with VITE_API_URL only when the API is on a different host.
 */
const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

/** Access cookie lifetime is 15 minutes; refresh proactively before it expires. */
const ACCESS_REFRESH_INTERVAL_MS = 12 * 60 * 1000;
/** Skip page-load / visibility refresh if we already refreshed recently (access still valid). */
const PROACTIVE_REFRESH_MIN_GAP_MS = 10 * 60 * 1000;
/** After a successful refresh, parallel 401s should replay — not start another refresh. */
const JUST_REFRESHED_MS = 15_000;
const LAST_REFRESH_AT_KEY = 'sessionRefreshedAt';
const REFRESH_LOCK_KEY = 'sessionRefreshLockAt';
const REFRESH_LOCK_TTL_MS = 6_000;

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Sends/receives HTTP-only auth cookies
});

// Let the browser set multipart boundaries for FormData bodies.
apiClient.interceptors.request.use((config) => {
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    if (config.headers) {
      delete config.headers['Content-Type'];
      delete config.headers['content-type'];
    }
  }
  return config;
});

/** Drop any legacy token copies — auth is cookie-only. */
export const clearLegacyTokenStorage = () => {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
};

const clearSession = () => {
  clearLegacyTokenStorage();
  localStorage.removeItem('user');
  localStorage.removeItem('sessionActive');
  localStorage.removeItem('accessCache');
  localStorage.removeItem(LAST_REFRESH_AT_KEY);
  localStorage.removeItem(REFRESH_LOCK_KEY);
};

// Single-flight refresh: concurrent callers share one in-flight request.
let refreshPromise = null;
let forceLogoutRequested = false;
/** Once a critical refresh fails, don't keep hammering /auth/refresh this page life. */
let sessionEnded = false;

const isAnotherTabRefreshing = () => {
  const lockAt = Number(localStorage.getItem(REFRESH_LOCK_KEY) || 0);
  return Number.isFinite(lockAt) && lockAt > 0 && Date.now() - lockAt < REFRESH_LOCK_TTL_MS;
};

/**
 * Exchanges the HTTP-only refresh cookie for a new access/refresh cookie pair.
 * Network errors and 5xx leave the session intact.
 *
 * @param {{ forceLogout?: boolean }} [options]
 *   forceLogout — when true (API 401 retry path), a 401/403 from refresh ends the
 *   session. Proactive keeper refreshes pass false so a missing cookie does not
 *   kick the user out while the access cookie is still valid.
 */
export const refreshSession = ({ forceLogout = false } = {}, _waits = 0) => {
  if (sessionEnded) {
    return Promise.reject(new Error('Session ended'));
  }
  if (forceLogout) forceLogoutRequested = true;
  if (refreshPromise) return refreshPromise;

  // Cross-tab deduplication: if another tab just started refreshing, wait briefly for its fresh cookie.
  if (isAnotherTabRefreshing() && _waits < 5) {
    refreshPromise = new Promise((resolve) => setTimeout(resolve, 450)).then(() => {
      refreshPromise = null;
      return justRefreshed()
        ? true
        : refreshSession({ forceLogout: forceLogoutRequested }, _waits + 1);
    });
    return refreshPromise;
  }

  localStorage.setItem(REFRESH_LOCK_KEY, String(Date.now()));
  refreshPromise = axios
    .post(`${API_URL}/auth/refresh`, {}, { withCredentials: true, timeout: 15_000 })
    .then((response) => {
      const data = response.data?.data || {};
      if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
      localStorage.setItem('sessionActive', 'true');
      localStorage.setItem(LAST_REFRESH_AT_KEY, String(Date.now()));
      clearLegacyTokenStorage();
      return true;
    })
    .catch((refreshError) => {
      const status = refreshError.response?.status;
      if (forceLogoutRequested && (status === 401 || status === 403) && navigator.onLine) {
        sessionEnded = true;
        clearSession();
        window.location.href = '/login';
      }
      throw refreshError;
    })
    .finally(() => {
      localStorage.removeItem(REFRESH_LOCK_KEY);
      refreshPromise = null;
      forceLogoutRequested = false;
    });

  return refreshPromise;
};

const recentlyRefreshed = () => {
  const raw = Number(localStorage.getItem(LAST_REFRESH_AT_KEY) || 0);
  return Number.isFinite(raw) && raw > 0 && Date.now() - raw < PROACTIVE_REFRESH_MIN_GAP_MS;
};

const justRefreshed = () => {
  const raw = Number(localStorage.getItem(LAST_REFRESH_AT_KEY) || 0);
  return Number.isFinite(raw) && raw > 0 && Date.now() - raw < JUST_REFRESHED_MS;
};

/**
 * Confirms the stored session flag still has a working cookie before the app shell renders.
 * Resolves 'ok' (cookie works), 'invalid' (cookie rejected — local session cleared),
 * or 'unknown' (offline / server down — keep the session and let the app retry).
 */
export const verifySession = async () => {
  if (localStorage.getItem('sessionActive') !== 'true') return 'invalid';
  if (recentlyRefreshed()) return 'ok';
  try {
    await refreshSession({ forceLogout: false });
    return 'ok';
  } catch (error) {
    const status = error?.response?.status;
    if (status === 401 || status === 403) {
      clearSession();
      return 'invalid';
    }
    return 'unknown';
  }
};

let keeperTimer = null;
let keeperStarted = false;

const scheduleRefresh = () => {
  clearTimeout(keeperTimer);
  keeperTimer = setTimeout(async () => {
    if (sessionEnded) return;
    if (localStorage.getItem('sessionActive') === 'true' && !recentlyRefreshed()) {
      try {
        await refreshSession({ forceLogout: false });
      } catch {
        // transient / missing cookie: access may still be valid; retry next tick
      }
    }
    scheduleRefresh();
  }, ACCESS_REFRESH_INTERVAL_MS);
};

/**
 * Keeps a logged-in user signed in for the refresh cookie's lifetime:
 * refreshes on app start, on a fixed interval (access cookie is 15m),
 * and when the tab becomes visible / comes online again.
 */
export const startSessionKeeper = () => {
  clearLegacyTokenStorage();
  sessionEnded = false;
  if (keeperStarted) return;
  keeperStarted = true;

  const refreshIfNeeded = async () => {
    if (sessionEnded) return;
    if (localStorage.getItem('sessionActive') !== 'true') return;
    // Access cookie is still good for ~15m — don't block boot APIs with a redundant refresh.
    if (recentlyRefreshed()) {
      scheduleRefresh();
      return;
    }
    try {
      await refreshSession({ forceLogout: false });
    } catch {
      // offline, restarting, or cookie hiccup: keep the session, retry later
    }
    scheduleRefresh();
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshIfNeeded();
  });
  window.addEventListener('online', refreshIfNeeded);
  refreshIfNeeded();
};

// Response interceptor: on 401, refresh once via cookies and replay the request
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // No response (server restarting / offline): keep the session intact.
    if (!error.response) {
      return Promise.reject(error);
    }

    // Don't try to refresh for auth endpoints (login, refresh, logout, otp)
    const isAuthEndpoint = originalRequest?.url?.includes('/auth/');
    if (error.response.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      try {
        // If we refreshed moments ago, just replay — avoids stacked refresh races.
        if (!justRefreshed()) {
          await refreshSession({ forceLogout: true });
        }
        return apiClient(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
