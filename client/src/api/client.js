import axios from 'axios';

// The base URL should come from Vite env variables
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:7002/api/v1';

/** Access cookie lifetime is 15 minutes; refresh proactively before it expires. */
const ACCESS_REFRESH_INTERVAL_MS = 12 * 60 * 1000;
/** Skip page-load / visibility refresh if we already refreshed recently (access still valid). */
const PROACTIVE_REFRESH_MIN_GAP_MS = 10 * 60 * 1000;
const LAST_REFRESH_AT_KEY = 'sessionRefreshedAt';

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
};

// Single-flight refresh: concurrent callers share one in-flight request.
let refreshPromise = null;

/**
 * Exchanges the HTTP-only refresh cookie for a new access/refresh cookie pair.
 * Only an explicit 401/403 from the server ends the session; network errors
 * and 5xx leave it intact.
 */
export const refreshSession = () => {
  if (refreshPromise) return refreshPromise;

  refreshPromise = axios
    .post(`${API_URL}/auth/refresh`, {}, { withCredentials: true })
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
      if ((status === 401 || status === 403) && navigator.onLine) {
        clearSession();
        window.location.href = '/login';
      }
      throw refreshError;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

const recentlyRefreshed = () => {
  const raw = Number(localStorage.getItem(LAST_REFRESH_AT_KEY) || 0);
  return Number.isFinite(raw) && raw > 0 && Date.now() - raw < PROACTIVE_REFRESH_MIN_GAP_MS;
};

let keeperTimer = null;

const scheduleRefresh = () => {
  clearTimeout(keeperTimer);
  keeperTimer = setTimeout(async () => {
    if (localStorage.getItem('sessionActive') === 'true') {
      try {
        await refreshSession();
      } catch {
        // transient failure: the next 401 or timer tick retries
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

  const refreshIfNeeded = async () => {
    if (localStorage.getItem('sessionActive') !== 'true') return;
    // Access cookie is still good for ~15m — don't block boot APIs with a redundant refresh.
    if (recentlyRefreshed()) {
      scheduleRefresh();
      return;
    }
    try {
      await refreshSession();
    } catch {
      // offline or server restarting: keep the session, retry later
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
      await refreshSession();
      return apiClient(originalRequest);
    }

    return Promise.reject(error);
  }
);

export default apiClient;
