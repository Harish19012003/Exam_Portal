import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { buildExamLabel, pick } from '../pages/exams/examLabel';
import { useExamsList } from './useExamsQuery';
import { isBioMetricService } from '../utils/bioService';

export const DEVICE_MASTER_BIO_EXAM_KEY = 'deviceMasterBioExamId';

const DeviceMasterBioExamContext = createContext(null);

const readStoredExamId = () => {
  try {
    return localStorage.getItem(DEVICE_MASTER_BIO_EXAM_KEY) || localStorage.getItem('lastExamId') || '';
  } catch {
    return '';
  }
};

/** Provider for the Bio Exams (Device Master) selected exam. Mount once in DashboardLayout. */
export const DeviceMasterBioExamProvider = ({ children }) => {
  const { data: exams, isPending: examsPending } = useExamsList();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDeviceMasterRoute = location.pathname.startsWith('/device-master');
  const urlExamId = isDeviceMasterRoute ? String(searchParams.get('examId') || '').trim() : '';

  const [examId, setExamIdState] = useState(() => urlExamId || readStoredExamId());

  // Sync from URL `?examId=...` when navigating or refreshing a Device Master route.
  useEffect(() => {
    if (!isDeviceMasterRoute) return;
    if (urlExamId) {
      if (urlExamId !== examId) setExamIdState(urlExamId);
      try {
        localStorage.setItem(DEVICE_MASTER_BIO_EXAM_KEY, urlExamId);
        localStorage.setItem('lastExamId', urlExamId);
      } catch {
        // ignore storage errors
      }
    } else if (examId) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('examId', examId);
          return next;
        },
        { replace: true },
      );
    }
  }, [isDeviceMasterRoute, urlExamId, examId, setSearchParams]);

  const setExamId = useCallback((id) => {
    const next = String(id || '').trim();
    setExamIdState(next);
    try {
      if (next) {
        localStorage.setItem(DEVICE_MASTER_BIO_EXAM_KEY, next);
        localStorage.setItem('lastExamId', next);
      } else {
        localStorage.removeItem(DEVICE_MASTER_BIO_EXAM_KEY);
      }
    } catch {
      // ignore storage errors
    }
    if (location.pathname.startsWith('/device-master')) {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next) params.set('examId', next);
          else params.delete('examId');
          return params;
        },
        { replace: true },
      );
    }
  }, [location.pathname, setSearchParams]);

  const bioExams = useMemo(
    () =>
      (exams || []).filter((exam) => isBioMetricService(pick(exam?.values || {}, ['service']))),
    [exams],
  );

  const selectedExam = useMemo(
    () => (exams || []).find((row) => String(row.id) === String(examId)) || null,
    [exams, examId],
  );

  const exam = useMemo(() => {
    if (!selectedExam) return null;
    return isBioMetricService(pick(selectedExam.values || {}, ['service'])) ? selectedExam : null;
  }, [selectedExam]);

  const value = useMemo(
    () => ({
      examId: exam ? String(exam.id) : '',
      selectedExamId: selectedExam ? String(selectedExam.id) : String(examId || ''),
      exam,
      selectedExam,
      isBioExam: Boolean(exam),
      examsReady: !examsPending && Array.isArray(exams),
      label: selectedExam ? buildExamLabel(selectedExam) : 'Bio exam',
      bioExams,
      setExamId,
    }),
    [exam, selectedExam, examId, examsPending, exams, bioExams, setExamId],
  );

  return (
    <DeviceMasterBioExamContext.Provider value={value}>{children}</DeviceMasterBioExamContext.Provider>
  );
};

export const useDeviceMasterBioExam = () => {
  const ctx = useContext(DeviceMasterBioExamContext);
  if (!ctx) {
    return {
      examId: '',
      selectedExamId: '',
      exam: null,
      selectedExam: null,
      isBioExam: false,
      examsReady: false,
      label: 'Bio exam',
      bioExams: [],
      setExamId: () => {},
    };
  }
  return ctx;
};
