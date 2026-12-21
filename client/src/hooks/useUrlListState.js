import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

export const URL_LIST_KEYS = Object.freeze({
  page: 'page',
  size: 'size',
  search: 'q',
  filters: 'f',
});

const parseFilters = (raw) => {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const isEmptyValue = (value) =>
  value == null || value === '' || (typeof value === 'object' && Object.keys(value).length === 0);

const encodeValue = (value) => (typeof value === 'object' ? JSON.stringify(value) : String(value));

/** Shared across hook instances so writes from different hooks in one tick are merged. */
let pendingParams = null;

/**
 * Batches URL writes made in the same tick so consecutive setters
 * (e.g. setFilters + setPage) don't overwrite each other.
 */
const useUrlPatcher = () => {
  const [, setSearchParams] = useSearchParams();

  const patch = useCallback(
    (key, value) => {
      if (!pendingParams) {
        pendingParams = new URLSearchParams(window.location.search);
        queueMicrotask(() => {
          const next = pendingParams;
          pendingParams = null;
          if (next && next.toString() !== new URLSearchParams(window.location.search).toString()) {
            setSearchParams(next, { replace: true });
          }
        });
      }
      if (isEmptyValue(value)) pendingParams.delete(key);
      else pendingParams.set(key, encodeValue(value));
    },
    [setSearchParams],
  );

  const read = useCallback((key, fallback) => (pendingParams ? pendingParams.get(key) : fallback), []);

  return { patch, read };
};

/**
 * React-state-like setter backed by one URL param. Accepts a value or an updater function.
 */
const useUrlSetter = (key, current, { patch, read }, { parse, serialize, defaultValue }) => {
  const currentRef = useRef(current);
  currentRef.current = current;
  return useCallback(
    (updater) => {
      const pendingRaw = read(key, undefined);
      const prev = pendingRaw !== undefined ? (pendingRaw == null ? defaultValue : parse(pendingRaw)) : currentRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next === prev) return;
      currentRef.current = next;
      patch(key, serialize(next));
    },
    [key, patch, read, parse, serialize, defaultValue],
  );
};

const parsePage = (raw) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 1 ? n : 1;
};
const serializePage = (n) => (Number(n) > 1 ? Number(n) : null);
const parseSize = (raw) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const serializeSize = (n) => (Number(n) > 0 ? Number(n) : null);
const parseText = (raw) => String(raw ?? '');
const serializeText = (v) => String(v ?? '').trim() || null;
const serializeFilters = (v) => (v && typeof v === 'object' && Object.keys(v).length ? v : null);

/**
 * Page, page size, search and header filters for a server-paged table, kept in the URL
 * (`?page=&size=&q=&f=`) so they survive refresh, back/forward and shared links.
 * Search input stays local for instant typing; the debounced value is what lands in the URL.
 */
export const useUrlListState = ({ searchDebounceMs = 300 } = {}) => {
  const [searchParams] = useSearchParams();
  const patcher = useUrlPatcher();

  const rowsPage = parsePage(searchParams.get(URL_LIST_KEYS.page));
  const userPageSize = parseSize(searchParams.get(URL_LIST_KEYS.size));
  const rowsSearch = parseText(searchParams.get(URL_LIST_KEYS.search)).trim();
  const filtersRaw = searchParams.get(URL_LIST_KEYS.filters) || '';
  const rowsFilters = useMemo(() => parseFilters(filtersRaw), [filtersRaw]);

  const setRowsPage = useUrlSetter(URL_LIST_KEYS.page, rowsPage, patcher, {
    parse: parsePage,
    serialize: serializePage,
    defaultValue: 1,
  });
  const setUserPageSize = useUrlSetter(URL_LIST_KEYS.size, userPageSize, patcher, {
    parse: parseSize,
    serialize: serializeSize,
    defaultValue: null,
  });
  const setRowsSearch = useUrlSetter(URL_LIST_KEYS.search, rowsSearch, patcher, {
    parse: (raw) => parseText(raw).trim(),
    serialize: serializeText,
    defaultValue: '',
  });
  const setRowsFilters = useUrlSetter(URL_LIST_KEYS.filters, rowsFilters, patcher, {
    parse: parseFilters,
    serialize: serializeFilters,
    defaultValue: {},
  });

  const [rowsSearchInput, setRowsSearchInput] = useState(rowsSearch);
  const lastUrlSearchRef = useRef(rowsSearch);
  // Back/forward or an external URL change replaces the typed text.
  useEffect(() => {
    if (lastUrlSearchRef.current === rowsSearch) return;
    lastUrlSearchRef.current = rowsSearch;
    setRowsSearchInput((prev) => (String(prev || '').trim() === rowsSearch ? prev : rowsSearch));
  }, [rowsSearch]);

  useEffect(() => {
    if (searchDebounceMs == null) return undefined;
    const timer = setTimeout(() => {
      const next = String(rowsSearchInput || '').trim();
      if (next === lastUrlSearchRef.current) return;
      lastUrlSearchRef.current = next;
      setRowsSearch(next);
      setRowsPage(1);
    }, searchDebounceMs);
    return () => clearTimeout(timer);
  }, [rowsSearchInput, searchDebounceMs, setRowsSearch, setRowsPage]);

  return {
    rowsPage,
    setRowsPage,
    userPageSize,
    setUserPageSize,
    rowsSearch,
    setRowsSearch,
    rowsSearchInput,
    setRowsSearchInput,
    rowsFilters,
    setRowsFilters,
  };
};

/** One extra URL-backed value (e.g. a date picker) with the same setter semantics as useState. */
export const useUrlValue = (key, defaultValue = '') => {
  const [searchParams] = useSearchParams();
  const patcher = useUrlPatcher();
  const raw = searchParams.get(key);
  const value = raw == null ? defaultValue : raw;
  const setValue = useUrlSetter(key, value, patcher, {
    parse: (r) => String(r ?? ''),
    serialize: (v) => (v == null || v === '' || v === defaultValue ? null : String(v)),
    defaultValue,
  });
  return [value, setValue];
};

/**
 * Runs `onChange` when `key` changes after it first became non-empty —
 * skips first mount and the initial '' → id load, so URL state survives refresh.
 */
export const useResetOnKeyChange = (key, onChange) => {
  const prevRef = useRef(key);
  const cbRef = useRef(onChange);
  cbRef.current = onChange;
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = key;
    if (prev === key || !prev) return;
    cbRef.current?.();
  }, [key]);
};

const ROUTE_PARAMS_PREFIX = 'ev_route_params:';

/**
 * Remembers each route's last query string in sessionStorage.
 * When you navigate back to a page via a bare link (e.g. sidebar), its last
 * filters / page / search / examId are restored automatically. Clearing filters
 * while staying on the same page updates (removes) the saved entry.
 */
export const useRememberRouteParams = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const prevPathRef = useRef('');

  useEffect(() => {
    const { pathname, search } = location;
    const key = `${ROUTE_PARAMS_PREFIX}${pathname}`;
    const sameRoute = prevPathRef.current === pathname;
    prevPathRef.current = pathname;

    try {
      if (search && search !== '?') {
        sessionStorage.setItem(key, search);
        return;
      }
      if (sameRoute) {
        sessionStorage.removeItem(key);
        return;
      }
      const saved = sessionStorage.getItem(key);
      if (saved && saved !== '?') {
        navigate({ pathname, search: saved }, { replace: true });
      }
    } catch {
      // ignore storage errors
    }
  }, [location, navigate]);
};
