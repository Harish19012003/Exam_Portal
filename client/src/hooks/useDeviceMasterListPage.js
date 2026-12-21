import { useResetOnKeyChange, useUrlListState } from './useUrlListState';

export const DEVICE_PAGE_SIZES = [10, 15, 20, 25, 50, 100, 200, 500];

/** Page, search, and filter state for a server-paged Device Master table (kept in the URL). */
export const useDeviceMasterListPage = (examId, layoutPrefs) => {
  const {
    rowsPage,
    setRowsPage,
    userPageSize,
    setUserPageSize,
    rowsSearch,
    rowsSearchInput,
    setRowsSearchInput,
    setRowsSearch,
    rowsFilters,
    setRowsFilters,
  } = useUrlListState();
  const layoutPageSize = Number(layoutPrefs?.pageSize);
  const urlPageSize = DEVICE_PAGE_SIZES.includes(userPageSize) ? userPageSize : null;
  const rowsPageSize = urlPageSize || (DEVICE_PAGE_SIZES.includes(layoutPageSize) ? layoutPageSize : 50);

  useResetOnKeyChange(examId, () => {
    setRowsPage(1);
    setRowsSearchInput('');
    setRowsSearch('');
    setRowsFilters({});
  });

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
