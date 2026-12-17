import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, EyeOff, Filter, Layers, Pin, X } from 'lucide-react';
import { isCompositeColumn, isFieldColumn } from '../types';
import type { ColumnConfig, SortConfig } from '../types';

type MenuPos = { top: number; left: number };

export type TableHeaderColumnMenuProps = {
  menuCol: ColumnConfig;
  menuPos: MenuPos;
  menuRef: React.RefObject<HTMLDivElement | null>;
  menuSort: SortConfig | undefined;
  menuFiltered: boolean;
  menuItemCls: string;
  menuActiveCls: string;
  isDarkMode: boolean;
  columns: ColumnConfig[];
  selectedColKeys: string[];
  selectedColSet: { current: Set<string> };
  selectAnchorRef: React.MutableRefObject<string | null>;
  onSetSortDirection?: (key: string, direction: 'asc' | 'desc' | null) => void;
  onSort: (key: string, shiftKey: boolean) => void;
  onOpenFilter: (key: string, rect: DOMRect) => void;
  onPinColumn: (key: string, pin: 'left' | 'right' | null) => void;
  onPinColumnsUntil?: (key: string) => void;
  onDeleteCompositeColumn: (key: string) => void;
  onHideColumn?: (key: string) => void;
  setSelectedColKeys: React.Dispatch<React.SetStateAction<string[]>>;
  clearColSelection: () => void;
  closeMenu: () => void;
};

export function TableHeaderColumnMenu({
  menuCol,
  menuPos,
  menuRef,
  menuSort,
  menuFiltered,
  menuItemCls,
  menuActiveCls,
  isDarkMode,
  columns,
  selectedColKeys,
  selectedColSet,
  selectAnchorRef,
  onSetSortDirection,
  onSort,
  onOpenFilter,
  onPinColumn,
  onPinColumnsUntil,
  onDeleteCompositeColumn,
  onHideColumn,
  setSelectedColKeys,
  clearColSelection,
  closeMenu,
}: TableHeaderColumnMenuProps) {
  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Options for ${menuCol.label}`}
      style={{ position: 'fixed', top: menuPos.top, left: menuPos.left, zIndex: 10000 }}
      className={`min-w-[200px] max-w-[min(92vw,240px)] rounded-xl border shadow-xl py-1 px-1
          ${isDarkMode ? 'bg-gray-900 border-gray-700/80 shadow-black/40' : 'bg-white border-gray-200 shadow-gray-200/80'}`}
    >
      <div className={`px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider truncate
          ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
        {menuCol.label}
      </div>

      {isFieldColumn(menuCol) && menuCol.sortable !== false && (
        <>
          <button
            type="button"
            role="menuitem"
            className={`${menuItemCls} ${menuSort?.direction === 'asc' ? menuActiveCls : ''}`}
            onClick={() => {
              closeMenu();
              if (onSetSortDirection) onSetSortDirection(menuCol.key, 'asc');
              else if (menuSort?.direction !== 'asc') onSort(menuCol.key, false);
            }}
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            Sort ascending
          </button>
          <button
            type="button"
            role="menuitem"
            className={`${menuItemCls} ${menuSort?.direction === 'desc' ? menuActiveCls : ''}`}
            onClick={() => {
              closeMenu();
              if (onSetSortDirection) onSetSortDirection(menuCol.key, 'desc');
              else if (menuSort?.direction === 'asc') onSort(menuCol.key, false);
              else if (!menuSort) {
                onSort(menuCol.key, false);
                onSort(menuCol.key, false);
              }
            }}
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            Sort descending
          </button>
          {menuSort && (
            <button
              type="button"
              role="menuitem"
              className={menuItemCls}
              onClick={() => {
                closeMenu();
                if (onSetSortDirection) onSetSortDirection(menuCol.key, null);
                else onSort(menuCol.key, false);
              }}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Clear sort
            </button>
          )}
        </>
      )}

      {isFieldColumn(menuCol) && menuCol.filterable !== false && (
        <button
          type="button"
          role="menuitem"
          className={`${menuItemCls} ${menuFiltered ? menuActiveCls : ''}`}
          onClick={() => {
            const btn = document.querySelector(`[data-col-menu-btn="${menuCol.key}"]`) as HTMLElement | null;
            const rect = btn?.getBoundingClientRect() || new DOMRect(menuPos.left, menuPos.top, 0, 0);
            closeMenu();
            onOpenFilter(menuCol.key, rect);
          }}
        >
          <Filter className="w-3.5 h-3.5" aria-hidden="true" />
          {menuFiltered ? 'Edit filter' : 'Filter…'}
        </button>
      )}

      <button
        type="button"
        role="menuitem"
        className={`${menuItemCls} ${selectedColSet.current.has(menuCol.key) ? menuActiveCls : ''}`}
        onClick={() => {
          closeMenu();
          setSelectedColKeys((prev) => {
            const next = new Set(prev);
            if (next.has(menuCol.key)) next.delete(menuCol.key);
            else next.add(menuCol.key);
            selectAnchorRef.current = menuCol.key;
            return columns.map((c) => c.key).filter((k) => next.has(k));
          });
        }}
      >
        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
        {selectedColSet.current.has(menuCol.key) ? 'Deselect for resize' : 'Select for resize'}
      </button>
      {selectedColKeys.length > 0 && (
        <button
          type="button"
          role="menuitem"
          className={menuItemCls}
          onClick={() => {
            closeMenu();
            clearColSelection();
          }}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          Clear column selection ({selectedColKeys.length})
        </button>
      )}

      <button
        type="button"
        role="menuitem"
        className={`${menuItemCls} ${menuCol.pinned === 'left' ? menuActiveCls : ''}`}
        onClick={() => {
          closeMenu();
          onPinColumn(menuCol.key, menuCol.pinned === 'left' ? null : 'left');
        }}
      >
        <Pin className="w-3.5 h-3.5" aria-hidden="true" />
        {menuCol.pinned === 'left' ? 'Unpin' : 'Pin left'}
      </button>
      {onPinColumnsUntil && (() => {
        const colIdx = columns.findIndex(c => c.key === menuCol.key);
        const allUpToPinned = colIdx >= 0 && columns.slice(0, colIdx + 1).every(c => c.pinned === 'left');
        if (colIdx <= 0 || allUpToPinned) return null;
        return (
          <button
            type="button"
            role="menuitem"
            className={menuItemCls}
            onClick={() => {
              closeMenu();
              onPinColumnsUntil(menuCol.key);
            }}
          >
            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
            Pin columns up to here ({colIdx + 1})
          </button>
        );
      })()}

      {isCompositeColumn(menuCol) && (
        <button
          type="button"
          role="menuitem"
          className={menuItemCls}
          onClick={() => {
            closeMenu();
            onDeleteCompositeColumn(menuCol.key);
          }}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          Ungroup columns
        </button>
      )}

      {onHideColumn && (
        <button
          type="button"
          role="menuitem"
          className={`${menuItemCls} ${isDarkMode ? 'text-red-400 hover:bg-red-900/30' : 'text-red-600 hover:bg-red-50'}`}
          onClick={() => {
            closeMenu();
            onHideColumn(menuCol.key);
          }}
        >
          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
          Hide column
        </button>
      )}
    </div>,
    document.body,
  );
}