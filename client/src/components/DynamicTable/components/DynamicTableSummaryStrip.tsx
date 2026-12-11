import { SummaryChipsBar } from './SummaryChipsBar';
import { QuickFiltersBar } from '../../DynamicData/QuickFiltersBar';
import type { SetFilterKnown } from '../../DynamicData/filterOptions';
import type { ColumnConfig, DataRow, FilterValue, SummaryChipConfig } from '../types';

export type DynamicTableSummaryStripProps = {
  showSummaryChrome: boolean;
  showQuickFiltersChrome: boolean;
  summaryChips: SummaryChipConfig[];
  quickFilterFieldKeys: string[];
  columns: ColumnConfig[];
  filteredRows: DataRow[];
  allRows: DataRow[];
  isDarkMode: boolean;
  onQuickFilterChange?: (colKey: string, next: FilterValue | null) => void;
  /** Stable set-filter option lists + counts (survive Apply). */
  setFilterKnownByKey?: Record<string, SetFilterKnown>;
};

export function DynamicTableSummaryStrip({
  showSummaryChrome,
  showQuickFiltersChrome,
  summaryChips,
  quickFilterFieldKeys,
  columns,
  filteredRows,
  allRows,
  isDarkMode,
  onQuickFilterChange,
  setFilterKnownByKey,
}: DynamicTableSummaryStripProps) {
  if (!showSummaryChrome && !showQuickFiltersChrome) return null;
  return (
    <div className="flex flex-col gap-2 px-3 sm:px-4 pt-1 pb-2 flex-shrink-0 min-w-0">
      {showSummaryChrome && summaryChips.length > 0 && (
        <SummaryChipsBar
          chips={summaryChips}
          columns={columns}
          rows={filteredRows}
          isDarkMode={isDarkMode}
          visible
          hideToggle
        />
      )}
      {showSummaryChrome && summaryChips.length === 0 && (
        <p className={`text-[12px] ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
          Summary Chips is on — open Feature Builder → Summary Chips (gear) to add chips.
        </p>
      )}
      {showQuickFiltersChrome && quickFilterFieldKeys.length > 0 && (
        <QuickFiltersBar
          columns={columns}
          rows={allRows}
          isDarkMode={isDarkMode}
          onFilterChange={onQuickFilterChange}
          setFilterKnownByKey={setFilterKnownByKey}
        />
      )}
      {showQuickFiltersChrome && quickFilterFieldKeys.length === 0 && (
        <p className={`text-[12px] ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
          Quick Filters is on — open Feature Builder → Quick Filters (gear) to pick fields.
        </p>
      )}
    </div>
  );
}