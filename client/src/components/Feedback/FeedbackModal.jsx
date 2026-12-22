import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bug,
  FileText,
  Film,
  Inbox,
  Lightbulb,
  Loader2,
  MapPin,
  Maximize2,
  MessageSquareReply,
  Monitor,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { queryKeys } from '../../api/queryKeys';
import {
  FEEDBACK_ACCEPT,
  FEEDBACK_PRIORITY,
  MAX_FEEDBACK_ATTACHMENTS,
  createFeedback,
  formatFileSize,
  listMyFeedback,
  priorityLabel,
  statusMeta,
  uploadFeedbackAttachment,
} from '../../api/feedbackApi';
import { useToast } from '../ui/Toast';
import './Feedback.css';

const emptyForm = (kind) => ({ kind, title: '', description: '', steps: '', priority: 'medium', attachments: [] });

/** Copy and icon for each report type. */
export const FEEDBACK_KINDS = {
  bug: {
    label: 'Bug',
    icon: Bug,
    heading: 'Report a bug',
    titlePlaceholder: 'e.g. Save does nothing on Field presets',
    descLabel: 'What happened?',
    descPlaceholder: 'What did you expect, and what happened instead?',
    missingDesc: 'Describe what went wrong.',
    priorityLabel: 'How bad is it?',
    submit: 'Send bug report',
    sent: 'Bug report sent — thank you!',
  },
  feature: {
    label: 'Feature',
    icon: Lightbulb,
    heading: 'Request a feature',
    titlePlaceholder: 'e.g. Export Device Master to Excel',
    descLabel: 'What do you need, and why?',
    descPlaceholder: 'Describe the idea and the problem it solves.',
    missingDesc: 'Describe the feature you need.',
    priorityLabel: 'How important is it?',
    submit: 'Send request',
    sent: 'Feature request sent — thank you!',
  },
  improvement: {
    label: 'Improvement',
    icon: Sparkles,
    heading: 'Suggest an improvement',
    titlePlaceholder: 'e.g. Make the Center list filters remember my choice',
    descLabel: 'What could be better, and why?',
    descPlaceholder: 'Which screen or step, what feels slow or confusing, and how it could work instead.',
    missingDesc: 'Describe what could be better.',
    priorityLabel: 'How important is it?',
    submit: 'Send suggestion',
    sent: 'Suggestion sent — thank you!',
  },
};

const kindMeta = (kind) => FEEDBACK_KINDS[kind] || FEEDBACK_KINDS.bug;

const TITLE_MAX = 120;
const DESC_MAX = 4000;

/** "Chrome 131 · macOS" from the user agent — just for the attached-info chip. */
const browserLabel = (ua = navigator.userAgent) => {
  const pick = (re, name) => {
    const m = ua.match(re);
    return m ? `${name} ${m[1].split('.')[0]}` : '';
  };
  const browser =
    pick(/Edg\/([\d.]+)/, 'Edge') ||
    pick(/OPR\/([\d.]+)/, 'Opera') ||
    pick(/Firefox\/([\d.]+)/, 'Firefox') ||
    pick(/Chrome\/([\d.]+)/, 'Chrome') ||
    pick(/Version\/([\d.]+).*Safari/, 'Safari') ||
    'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Android/.test(ua)
          ? 'Android'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} · ${os}` : browser;
};

const timeAgo = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return d.toLocaleDateString();
};

export const StatusPill = ({ status }) => {
  const meta = statusMeta(status);
  return <span className={`fb-pill fb-pill--${meta.tone}`}>{meta.label}</span>;
};

export const AttachmentList = ({ items = [], onRemove = null }) => {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <ul className="fb-att-list">
      {items.map((att, idx) => {
        const isImg = att.resource_type === 'image' || String(att.mime || '').startsWith('image/');
        const isVid = att.resource_type === 'video' || String(att.mime || '').startsWith('video/');
        return (
          <li key={att.public_id || att.url || idx} className="fb-att-chip">
            <a href={att.url} target="_blank" rel="noopener noreferrer" className="fb-att-link" title={att.name}>
              {isImg ? (
                <img src={att.url} alt={att.name || 'attachment'} className="fb-att-thumb" loading="lazy" />
              ) : isVid ? (
                <Film size={15} className="fb-att-icon" aria-hidden="true" />
              ) : (
                <FileText size={15} className="fb-att-icon" aria-hidden="true" />
              )}
              <span className="fb-att-name">{att.name || 'attachment'}</span>
              {att.size ? <span className="fb-att-size">{formatFileSize(att.size)}</span> : null}
            </a>
            {onRemove && (
              <button
                type="button"
                className="fb-att-remove"
                onClick={() => onRemove(idx)}
                aria-label={`Remove ${att.name || 'attachment'}`}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export const KindTag = ({ kind }) => {
  const key = FEEDBACK_KINDS[kind] ? kind : 'feature';
  const { icon: Icon, label } = FEEDBACK_KINDS[key];
  return (
    <span className={`fb-kind fb-kind--${key}`}><Icon size={12} aria-hidden="true" /> {label}</span>
  );
};

/**
 * Report a bug / request a feature (sidebar icon + Help window). "My reports" shows status and replies.
 * The current page, browser and screen size are attached automatically.
 */
export const FeedbackModal = ({ open, onClose, initialKind = 'bug' }) => {
  const titleId = useId();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const firstFieldRef = useRef(null);
  const fileInputRef = useRef(null);
  const [view, setView] = useState('new'); // 'new' | 'mine'
  const [form, setForm] = useState(() => emptyForm(initialKind));
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const mineQuery = useQuery({
    queryKey: queryKeys.feedback.mine(),
    queryFn: listMyFeedback,
    enabled: open,
  });
  const mine = mineQuery.data || [];

  useEffect(() => {
    if (!open) return undefined;
    setView('new');
    setForm(emptyForm(initialKind));
    setError('');
    setShowSteps(false);
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current?.();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    window.setTimeout(() => firstFieldRef.current?.focus(), 30);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, initialKind]);

  if (!open) return null;

  const isBug = form.kind === 'bug';
  const meta = kindMeta(form.kind);
  const HeadIcon = meta.icon;
  const page = `${location.pathname}${location.search}`;
  const set = (patch) => {
    setError('');
    setForm((p) => ({ ...p, ...patch }));
  };

  const uploadFiles = async (picked) => {
    if (!picked.length || uploading || sending) return;
    const remaining = MAX_FEEDBACK_ATTACHMENTS - (form.attachments?.length || 0);
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_FEEDBACK_ATTACHMENTS} files.`);
      return;
    }
    const batch = picked.slice(0, remaining);
    if (picked.length > remaining) {
      setError(`Only ${remaining} more file${remaining === 1 ? '' : 's'} can be added (max ${MAX_FEEDBACK_ATTACHMENTS}).`);
    } else {
      setError('');
    }
    setUploading(true);
    setUploadPct(0);
    try {
      const uploaded = [];
      for (let i = 0; i < batch.length; i += 1) {
        const item = await uploadFeedbackAttachment(batch[i], {
          onProgress: (pct) => {
            const overall = Math.round(((i + pct / 100) / batch.length) * 100);
            setUploadPct(overall);
          },
        });
        uploaded.push(item);
      }
      setForm((p) => ({ ...p, attachments: [...(p.attachments || []), ...uploaded] }));
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not upload file.');
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  };

  const onPickFiles = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    void uploadFiles(picked);
  };

  const onDropFiles = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const picked = Array.from(e.dataTransfer?.files || []);
    void uploadFiles(picked);
  };

  const removeAttachment = (idx) => {
    setForm((p) => ({ ...p, attachments: (p.attachments || []).filter((_, i) => i !== idx) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Add a short title.');
    if (!form.description.trim()) return setError(meta.missingDesc);
    setSending(true);
    try {
      const saved = await createFeedback({
        ...form,
        page,
        user_agent: navigator.userAgent,
        viewport: `${window.innerWidth}×${window.innerHeight}`,
      });
      queryClient.setQueryData(queryKeys.feedback.mine(), (prev) => [saved, ...(prev || [])]);
      queryClient.invalidateQueries({ queryKey: queryKeys.feedback.list() });
      addToast(meta.sent, 'success');
      setForm(emptyForm(form.kind));
      setView('mine');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div className="fb-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fb-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="fb-head">
          <span className={`fb-head-icon ${isBug && view === 'new' ? 'is-bug' : ''}`} aria-hidden="true">
            {view === 'mine' ? <Inbox size={20} /> : <HeadIcon size={20} />}
          </span>
          <div className="fb-head-text">
            <h2 id={titleId} className="fb-title">
              {view === 'mine' ? 'My reports' : meta.heading}
            </h2>
            <p className="fb-sub">
              {view === 'mine' ? 'Status and replies from the team' : 'Goes straight to the admin team'}
            </p>
          </div>
          <button type="button" className="fb-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="fb-tabs" role="tablist" aria-label="Report views">
          <button type="button" role="tab" aria-selected={view === 'new'} className={`fb-tab${view === 'new' ? ' is-active' : ''}`} onClick={() => setView('new')}>
            New report
          </button>
          <button type="button" role="tab" aria-selected={view === 'mine'} className={`fb-tab${view === 'mine' ? ' is-active' : ''}`} onClick={() => setView('mine')}>
            My reports{mine.length ? <span className="fb-tab-count">{mine.length}</span> : null}
          </button>
        </div>

        {view === 'new' ? (
          <form
            className="fb-form"
            onSubmit={submit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
            }}
          >
            <div className="fb-body">
              <div className="fb-seg" role="radiogroup" aria-label="Type">
                {Object.entries(FEEDBACK_KINDS).map(([id, k]) => {
                  const Icon = k.icon;
                  const on = form.kind === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`fb-seg-opt${on ? ` is-on is-${id}` : ''}`}
                      onClick={() =>
                        set({
                          kind: id,
                          priority: id !== 'bug' && form.priority === 'critical' ? 'high' : form.priority,
                        })
                      }
                    >
                      <Icon size={16} aria-hidden="true" />
                      {k.label}
                    </button>
                  );
                })}
              </div>

              {error && <div className="fb-error" role="alert">{error}</div>}

              <div className="fb-field">
                <div className="fb-label-row">
                  <label className="fb-label" htmlFor={`${titleId}-t`}>Title</label>
                  <span className="fb-count">{form.title.length}/{TITLE_MAX}</span>
                </div>
                <input
                  ref={firstFieldRef}
                  id={`${titleId}-t`}
                  className="fb-input"
                  maxLength={TITLE_MAX}
                  value={form.title}
                  onChange={(e) => set({ title: e.target.value })}
                  placeholder={meta.titlePlaceholder}
                />
              </div>

              <div className="fb-field">
                <div className="fb-label-row">
                  <label className="fb-label" htmlFor={`${titleId}-d`}>
                    {meta.descLabel}
                  </label>
                  {form.description.length > DESC_MAX * 0.8 && (
                    <span className="fb-count">{form.description.length}/{DESC_MAX}</span>
                  )}
                </div>
                <textarea
                  id={`${titleId}-d`}
                  className="fb-input fb-textarea"
                  rows={4}
                  maxLength={DESC_MAX}
                  value={form.description}
                  onChange={(e) => set({ description: e.target.value })}
                  placeholder={meta.descPlaceholder}
                />
              </div>

              {isBug &&
                (showSteps || form.steps ? (
                  <div className="fb-field">
                    <div className="fb-label-row">
                      <label className="fb-label" htmlFor={`${titleId}-s`}>Steps to reproduce</label>
                      <span className="fb-count">optional</span>
                    </div>
                    <textarea
                      id={`${titleId}-s`}
                      className="fb-input fb-textarea"
                      rows={3}
                      maxLength={2000}
                      value={form.steps}
                      onChange={(e) => set({ steps: e.target.value })}
                      placeholder={'1. Open …\n2. Click …\n3. See …'}
                      autoFocus={showSteps && !form.steps}
                    />
                  </div>
                ) : (
                  <button type="button" className="fb-add-steps" onClick={() => setShowSteps(true)}>
                    <Plus size={14} aria-hidden="true" /> Add steps to reproduce
                  </button>
                ))}

              <div className="fb-field">
                <span className="fb-label">{meta.priorityLabel}</span>
                <div className={`fb-prio${isBug ? '' : ' fb-prio--3'}`} role="radiogroup" aria-label="Priority">
                  {FEEDBACK_PRIORITY.filter((p) => isBug || !p.bugOnly).map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      role="radio"
                      aria-checked={form.priority === p.value}
                      className={`fb-prio-opt fb-prio-opt--${p.value}${form.priority === p.value ? ' is-on' : ''}`}
                      onClick={() => set({ priority: p.value })}
                    >
                      <span className="fb-prio-dot" aria-hidden="true" />
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fb-field">
                <div className="fb-label-row">
                  <span className="fb-label">Attachments</span>
                  <span className="fb-count">
                    {(form.attachments?.length || 0)}/{MAX_FEEDBACK_ATTACHMENTS} · optional
                  </span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={FEEDBACK_ACCEPT}
                  className="fb-file-input"
                  onChange={onPickFiles}
                />
                <AttachmentList items={form.attachments} onRemove={removeAttachment} />
                {(form.attachments?.length || 0) < MAX_FEEDBACK_ATTACHMENTS && (
                  <button
                    type="button"
                    className={`fb-attach-btn${dragging ? ' is-drag' : ''}`}
                    disabled={uploading || sending}
                    onClick={() => fileInputRef.current?.click()}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!dragging) setDragging(true);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
                    }}
                    onDrop={onDropFiles}
                  >
                    {uploading ? <Loader2 size={14} className="fb-spin" aria-hidden="true" /> : <Paperclip size={14} aria-hidden="true" />}
                    {uploading ? `Uploading ${uploadPct}%…` : dragging ? 'Drop files to attach' : 'Drag & drop or click to attach image, video or document'}
                  </button>
                )}
              </div>

              <div className="fb-attached" aria-label="Attached automatically">
                <span className="fb-attached-label">Attached</span>
                <span className="fb-chip" title={page}><MapPin size={12} aria-hidden="true" /><code>{page}</code></span>
                <span className="fb-chip"><Monitor size={12} aria-hidden="true" />{browserLabel()}</span>
                <span className="fb-chip"><Maximize2 size={12} aria-hidden="true" />{window.innerWidth}×{window.innerHeight}</span>
              </div>
            </div>
            <footer className="fb-foot">
              <span className="fb-kbd-hint" aria-hidden="true"><kbd>⌘</kbd><kbd>↵</kbd> to send</span>
              <button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={sending}>
                Cancel
              </button>
              <button type="submit" className={`fb-btn fb-btn--primary${isBug ? ' is-bug' : ''}`} disabled={sending || uploading}>
                <Send size={15} aria-hidden="true" />
                {sending ? 'Sending…' : meta.submit}
              </button>
            </footer>
          </form>
        ) : (
          <div className="fb-body">
            {mineQuery.isLoading ? (
              <p className="fb-muted">Loading…</p>
            ) : mine.length === 0 ? (
              <div className="fb-empty">
                <Inbox size={26} aria-hidden="true" />
                <p>You haven’t sent any reports yet.</p>
                <button type="button" className="fb-btn fb-btn--primary" onClick={() => setView('new')}>
                  Send one
                </button>
              </div>
            ) : (
              <ul className="fb-mine">
                {mine.map((r) => (
                  <li key={r.id} className="fb-mine-item">
                    <div className="fb-mine-top">
                      <KindTag kind={r.kind} />
                      <span className="fb-mine-title">{r.title}</span>
                      <StatusPill status={r.status} />
                    </div>
                    <div className="fb-mine-meta">
                      {priorityLabel(r.priority)} priority · {timeAgo(r.created_at)}
                      {r.page ? <> · <code>{r.page}</code></> : null}
                    </div>
                    <AttachmentList items={r.attachments} />
                    {r.admin_note && (
                      <div className="fb-reply">
                        <MessageSquareReply size={14} aria-hidden="true" />
                        <span>{r.admin_note}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
