import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Info, Sparkles, X } from 'lucide-react';
import { formatReleaseDateTime } from './releaseDateTime';
import './ReleaseInfoModal.css';

/**
 * Caution (non-prod) + What’s new for the current deploy.
 * Not a page banner — dismissible dialog opened from the stage chip / auto on first visit.
 */
export const ReleaseInfoModal = ({ open, onClose, release, autoPrompt = false }) => {
  const titleId = useId();
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    window.setTimeout(() => closeRef.current?.focus(), 20);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open || !release) return null;

  const showCaution = release.is_non_production && release.caution;
  const notes = release.notes || {};
  const highlights = Array.isArray(notes.highlights) ? notes.highlights : [];
  const knownIssues = Array.isArray(notes.knownIssues) ? notes.knownIssues : [];
  const stageShort = release.stage_short || release.stage_label || release.stage;

  return createPortal(
    <div
      className="pr-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="pr-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="pr-head">
          <span className={`pr-head-icon pr-head-icon--${release.stage}`} aria-hidden="true">
            {showCaution ? <AlertTriangle size={20} /> : <Sparkles size={20} />}
          </span>
          <div className="pr-head-text">
            <h2 id={titleId} className="pr-title">
              {showCaution ? `${release.stage_label} environment` : 'What’s new'}
            </h2>
            <p className="pr-sub">
              <span className={`pr-sub-stage pr-sub-stage--${release.stage}`}>{stageShort}</span>
              <span className="pr-sub-sep" aria-hidden="true">·</span>
              <span>v{release.version}</span>
              {notes.date ? (
                <>
                  <span className="pr-sub-sep" aria-hidden="true">·</span>
                  <span>{formatReleaseDateTime(notes.date)}</span>
                </>
              ) : null}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="pr-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <div className="pr-body">
          {showCaution && (
            <section className={`pr-caution pr-caution--${release.stage}`} aria-label="Environment notice">
              <Info size={16} aria-hidden="true" />
              <p>{release.caution}</p>
            </section>
          )}

          {(notes.title || highlights.length > 0) && (
            <section className="pr-panel" aria-label="Release notes">
              <div className="pr-panel-head">
                <Sparkles size={14} aria-hidden="true" />
                <h3 className="pr-panel-title">{notes.title || `Version ${release.version}`}</h3>
              </div>
              {highlights.length > 0 ? (
                <ul className="pr-items">
                  {highlights.map((item) => (
                    <li key={item} className="pr-item">
                      <span className="pr-item-mark pr-item-mark--ok" aria-hidden="true">
                        <Check size={12} strokeWidth={3} />
                      </span>
                      <span className="pr-item-text">{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="pr-empty">No release notes for this version yet.</p>
              )}
            </section>
          )}

          {knownIssues.length > 0 && (
            <section className="pr-panel pr-panel--warn" aria-label="Known issues">
              <div className="pr-panel-head">
                <AlertTriangle size={14} aria-hidden="true" />
                <h3 className="pr-panel-title">Known issues</h3>
              </div>
              <ul className="pr-items">
                {knownIssues.map((item) => (
                  <li key={item} className="pr-item">
                    <span className="pr-item-mark pr-item-mark--warn" aria-hidden="true">
                      !
                    </span>
                    <span className="pr-item-text">{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="pr-foot">
          <p className="pr-foot-hint">
            {autoPrompt
              ? 'You can reopen this anytime from the stage chip or footer version.'
              : 'Deploy info for this portal instance.'}
          </p>
          <button type="button" className="pr-primary" onClick={onClose}>
            Got it
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
