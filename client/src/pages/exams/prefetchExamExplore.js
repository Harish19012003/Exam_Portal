import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import { getExam } from './examApi';
import { getExamTable, listExamRows } from './examTableApi';
import { listExamPresets } from './examPresetApi';
import { DEFAULT_EXAM_TABLE_FEATURES } from './examTableConfig';

/**
 * Warm React Query cache before / while opening an exam tab so Center list
 * is not stuck behind a serial exam → table → presets → rows waterfall.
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

  const limit = Number(DEFAULT_EXAM_TABLE_FEATURES.defaultPageSize) || 20;
  void queryClient.prefetchQuery({
    queryKey: queryKeys.exams.rows(id, 1, limit, '', '', false, viewKey, viewKey),
    queryFn: () =>
      listExamRows(id, {
        page: 1,
        limit,
        view: viewKey,
        slimForView: viewKey,
      }),
  });
}
