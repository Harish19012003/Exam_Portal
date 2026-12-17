import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeading, PageShell } from '../../components/PageHeading';

/** Missing exam / load error — early return shell for ExamExplorePage. */
export const ExamExploreFatalState = ({ status, viewTitle, onBack }) => {
  const backButton = (
    <button
      type="button"
      className="exam-explore-back"
      onClick={onBack}
      aria-label="Back to exam management"
      title="Back to exam management"
    >
      <ArrowLeft size={18} strokeWidth={2} />
    </button>
  );

  return (
    <PageShell className="exams-page exams-page--table exam-explore-page">
      <PageHeading leading={backButton} title={viewTitle} />
      <div className="exam-explore-panel exam-explore-state" role="alert">
        {status === 'missing'
          ? 'This exam no longer exists.'
          : 'Could not load this exam. Please try again.'}
      </div>
    </PageShell>
  );
};