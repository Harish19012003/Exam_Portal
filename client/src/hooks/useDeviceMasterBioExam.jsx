import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { buildExamLabel, pick } from '../pages/exams/examLabel';
import { useExamsList } from './useExamsQuery';
import { isBioMetricService } from '../utils/bioService';

export const DEVICE_MASTER_BIO_EXAM_KEY = 'deviceMasterBioExamId';

const DeviceMasterBioExamContext = createContext(null);

/** Provider for the Bio Exams (Device Master) selected exam. Mount once in DashboardLayout. */
export const DeviceMasterBioExamProvider = ({ children }) => {
  const { data: exams, isPending: examsPending } = useExamsList();
  const [examId, setExamIdState] = useState(() => {
    try {
      // Prefer the exam the user last opened, so Device Master does not reopen another exam.
      return localStorage.getItem('lastExamId') || localStorage.getItem(DEVICE_MASTER_BIO_EXAM_KEY) || '';
    } catch {
      return '';
    }
  });

  const setExamId = useCallback((id) => {
    const next = String(id || '');
    setExamIdState(next);
    try {
      if (next) localStorage.setItem(DEVICE_MASTER_BIO_EXAM_KEY, next);
      else localStorage.removeItem(DEVICE_MASTER_BIO_EXAM_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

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
