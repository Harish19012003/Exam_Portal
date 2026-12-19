import { useEffect, useState } from 'react';

export const DEVICE_PAGE_SIZES = [10, 15, 20, 25, 50, 100, 200, 500];

/** Page, search, and filter state for a server-paged Device Master table. */
export const useDeviceMasterListPage = (examId, layoutPrefs) => {
  const [rowsPage, setRowsPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState(null);
  const [rowsSearchInput, setRowsSearchInput] = useState('');
  const [rowsSearch, setRowsSearch] = useState('');
  const [rowsFilters, setRowsFilters] = useState({});
  const layoutPageSize = Number(layoutPrefs?.pageSize);
  const rowsPageSize = userPageSize || (DEVICE_PAGE_SIZES.includes(layoutPageSize) ? layoutPageSize : 50);

  useEffect(() => {
    setRowsPage(1);
    setRowsSearchInput('');
    setRowsSearch('');
    setRowsFilters({});
  }, [examId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = String(rowsSearchInput || '').trim();
      setRowsSearch((prev) => {
        if (prev !== next) setRowsPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [rowsSearchInput]);

  const onPageSizeChange = (size) => {
    const n = Number(size);
    if (!DEVICE_PAGE_SIZES.includes(n) || n === rowsPageSize) return;
    setUserPageSize(n);
    setRowsPage(1);
  };

  const onFiltersChange = (next) => {
    setRowsFilters(next && typeof next === 'object' ? next : {});
    setRowsPage(1);
  };

  return {
    rowsPage,
    setRowsPage,
    rowsPageSize,
    rowsSearch,
    rowsSearchInput,
    setRowsSearchInput,
    rowsFilters,
    onPageSizeChange,
    onFiltersChange,
  };
};
