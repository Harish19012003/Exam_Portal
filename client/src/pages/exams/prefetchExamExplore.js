import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import { getExam } from './examApi';
import { getExamTable } from './examTableApi';
import { listExamPresets } from './examPresetApi';

/**
 * Warm React Query cache before / while opening an exam tab so Center list
 * is not stuck behind a serial exam → table → presets waterfall.
 *
 * Rows are intentionally NOT prefetched here: page size comes from saved layout
 * and Unique-import may need `all=true` — guessing wrong caused double fetches.
 */
export function prefetchExamExplore(queryClient, examId, view = DEFAULT_EXAM_VIEW) {
  const id = String(examId || '').trim();
  if (!id || !queryClient) return;

  const viewKey = String(view || DEFAULT_EXAM_VIEW);
  void queryClient.prefetchQuery({
    queryKey: queryKeys.exams.detail(id),
    queryFn: () => getExam(id),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.exams.table(id, viewKey),
    queryFn: () => getExamTable(id, viewKey),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.exams.presets(),
    queryFn: listExamPresets,
  });
}
