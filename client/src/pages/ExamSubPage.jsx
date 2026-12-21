import React, { useMemo } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BIO_ADDRESS_VIEW, EXAM_VIEW_KEYS, examViewTableId, isExamViewKey, TV_DATA_VIEW } from '@exam-view/shared';
import { useAccess } from '../hooks/useAccess';
import { queryKeys } from '../api/queryKeys';
import { useExamsList } from '../hooks/useExamsQuery';
import { isBioMetricService, isVerificationService } from '../utils/bioService';
import { ExamExplorePage } from './ExamExplorePage';
import { getExam } from './exams/examApi';
import { pick } from './exams/examLabel';
import { examIdFromUrl, examPath } from './exams/examUrl';

/** Tabs that only exist for Bio-Metric exams. */
const BIO_ONLY_VIEWS = new Set([BIO_ADDRESS_VIEW, TV_DATA_VIEW]);
/** Tab hidden for Verification exams. */
const OP_GUARD_LIST_VIEW = 'op-guard-list';

/** Old links (/exams/:examId) land on the exam's Center list. */
export const ExamIndexRedirect = () => {
  return <Navigate to={examPath(examIdFromUrl(useParams().examId))} replace />;
};

/**
 * Route element for /exams/:examId/:subTab.
 * All tabs share the same Center list rows (keyed by center_code).
 * Exam Day shows an expanded center×date view of that same spreadsheet.
 *
 * Do not key ExamExplorePage by subTab — remounting wiped state and flashed
 * the "Load preset" empty UI on every revisited tab. View changes are handled
 * inside the page via useParams().
 */
export const ExamSubRoute = () => {
  const { examId: urlExamId, subTab } = useParams();
  const examId = examIdFromUrl(urlExamId);
  // Device Master moved out of Exams to its own global page.
  if (subTab === 'device-master') return <Navigate to="/device-master/devices" replace />;
  if (!isExamViewKey(subTab)) {
    return <Navigate to={examPath(examId)} replace />;
  }

  return <ExamSubRouteBody examId={examId} subTab={subTab} />;
};

/** Separated so hooks run only after the subTab is a known exam view. */
const ExamSubRouteBody = ({ examId, subTab }) => {
  const bioOnlyTab = BIO_ONLY_VIEWS.has(String(subTab || ''));
  const { data: exams } = useExamsList();
  const listHit = useMemo(
    () => (exams || []).find((e) => String(e?.id || '') === String(examId || '')),
    [exams, examId],
  );
  const needsDetail = bioOnlyTab && Boolean(examId) && !listHit;
  const { data: detail, isPending: detailPending } = useQuery({
    queryKey: queryKeys.exams.detail(examId),
    queryFn: () => getExam(examId),
    enabled: needsDetail,
    staleTime: 5 * 60_000,
  });
  const exam = listHit || detail;
  const { ready, can } = useAccess();
  if (ready && !can(examViewTableId(subTab), 'view')) {
    const fallback = EXAM_VIEW_KEYS.find((key) => can(examViewTableId(key), 'view'));
    return <Navigate to={fallback ? examPath(examId, fallback) : '/exams'} replace />;
  }

  // Verification exams have no Op/Guard List: send them to the exam's Center list.
  if (String(subTab) === OP_GUARD_LIST_VIEW && exam && isVerificationService(pick(exam?.values || {}, ['service']))) {
    return <Navigate to={examPath(examId)} replace />;
  }

  if (bioOnlyTab) {
    if (!exam && (needsDetail ? detailPending : !exams)) {
      // Wait for list/detail before deciding bio vs redirect — avoid a false Explore flash.
      return null;
    }
    const service = pick(exam?.values || {}, ['service']);
    if (exam && !isBioMetricService(service)) {
      return <Navigate to={examPath(examId)} replace />;
    }
  }

  return <ExamExplorePage />;
};
