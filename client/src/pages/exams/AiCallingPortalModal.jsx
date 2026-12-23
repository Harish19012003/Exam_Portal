import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Clock3,
  Fingerprint,
  Info,
  KeyRound,
  Link2,
  Loader2,
  Settings,
  X,
} from 'lucide-react';
import { queryKeys } from '../../api/queryKeys';
import {
  fetchAiCallingPortalSettings,
  pullAiCallingPortalNow,
  pushAiCallingPortalNow,
  saveAiCallingPortalSettings,
} from '../../api/aiCallingPortalApi';
import { apiErrorMessage } from './examTableApi';
import { SearchableSelect } from './SearchableSelect';
import './AiCallingPortalModal.css';

const POST_TRIGGER_OPTIONS = [
  { value: 'on_save', label: 'On every save' },
  { value: 'manual', label: 'Manual only' },
  { value: 'scheduled', label: 'On a schedule' },
];

const GET_TRIGGER_OPTIONS = [
  { value: 'manual', label: 'Manual only' },
  { value: 'scheduled', label: 'On a schedule' },
];

const MAX_MATCH_FIELDS = 6;

const draftFromSettings = (s) => ({
  portal_name: s?.portal_name || '',
  api_key: '',
  clear_api_key: false,
  match_mode: s?.match_mode || 'row_id',
  match_fields: Array.isArray(s?.match_fields) ? s.match_fields : ['center_code', 'exam_date'],
  post_enabled: s?.post_enabled ?? true,
  post_url: s?.post_url || '',
  post_trigger: s?.post_trigger || 'on_save',
  post_interval_minutes: s?.post_interval_minutes || 15,
  get_enabled: s?.get_enabled ?? false,
  get_url: s?.get_url || '',
  get_trigger: s?.get_trigger || 'manual',
  get_interval_minutes: s?.get_interval_minutes || 15,
});

const isValidOptionalUrl = (v) => {
  const t = String(v || '').trim();
  return !t || /^https?:\/\/\S+$/i.test(t);
};

const InfoTip = ({ text }) => {
  if (!text) return null;
  return (
    <span
      className="ai-portal-info"
      tabIndex={0}
      aria-label={text}
      onClick={(e) => e.stopPropagation()}
    >
      <Info size={13} aria-hidden="true" />
      <span className="ai-portal-tooltip" role="tooltip">
        {text}
      </span>
    </span>
  );
};

const Switch = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    className={`ai-portal-switch${checked ? ' is-on' : ''}`}
    onClick={() => onChange(!checked)}
  >
    <span className="ai-portal-switch-track" aria-hidden="true">
      <span className="ai-portal-switch-thumb" />
    </span>
    <span className="ai-portal-switch-text">{checked ? 'On' : 'Off'}</span>
  </button>
);

const TRIGGER_HINTS = {
  on_save: 'Sends about 2 seconds after any change to this exam’s Calling rows.',
  manual: 'Runs only when you press the button below.',
  scheduled: 'Runs automatically on the interval you set.',
};

/** One endpoint (POST or GET): method badge + switch, URL bar, trigger row. */
const MethodCard = ({
  method,
  title,
  subtitle,
  enabled,
  onToggle,
  url,
  onUrl,
  urlOk,
  placeholder,
  trigger,
  onTrigger,
  triggerOptions,
  defaultTrigger,
  interval,
  onInterval,
  footnote,
}) => {
  const lower = method.toLowerCase();
  return (
    <section className={`ai-portal-method ai-portal-method--${lower}${enabled ? '' : ' is-off'}`}>
      <div className="ai-portal-method-head">
        <div className="ai-portal-method-text">
          <strong className="ai-portal-title-inline">
            <span>{title}</span>
            <InfoTip text={footnote ? `${subtitle} ${footnote}` : subtitle} />
          </strong>
        </div>
        <Switch checked={enabled} onChange={onToggle} label={`Enable ${method}`} />
      </div>

      {enabled && (
        <div className="ai-portal-method-body">
          <label className="ai-portal-endpoint">
            <span className="ai-portal-sr">{method} endpoint URL</span>
            <Link2 size={15} className="ai-portal-endpoint-icon" aria-hidden="true" />
            <input
              type="url"
              value={url}
              onChange={(e) => onUrl(e.target.value)}
              placeholder={placeholder}
              aria-invalid={!urlOk}
              spellCheck={false}
            />
          </label>
          {!urlOk && <p className="ai-portal-field-error">URL must start with http:// or https://</p>}

          <div className="ai-portal-trigger">
            <span className="ai-portal-trigger-label">
              <Clock3 size={14} aria-hidden="true" />
              Trigger
              <InfoTip text={TRIGGER_HINTS[trigger]} />
            </span>
            <div className="ai-portal-trigger-select">
              <SearchableSelect
                ariaLabel={`${method} trigger`}
                value={trigger}
                onChange={(v) => onTrigger(v || defaultTrigger)}
                options={triggerOptions}
                searchThreshold={99}
                placeholder="Choose trigger…"
              />
            </div>
            {trigger === 'scheduled' && (
              <label className="ai-portal-interval">
                <span>every</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={interval}
                  onChange={(e) => onInterval(e.target.value)}
                  aria-label={`${method} interval in minutes`}
                />
                <span>min</span>
              </label>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

/**
 * Gear on the AI Calling tab: POST (push rows out) and GET (pull results back), both optional
 * and able to run together, plus how a row is identified on both sides. Settings are global (MongoDB).
 */
export const AiCallingPortalModal = ({ open, examId, fields = [], onClose }) => {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => draftFromSettings(null));
  const [activeMethod, setActiveMethod] = useState('POST');
  const [message, setMessage] = useState(null);

  const settingsQuery = useQuery({
    queryKey: queryKeys.aiCallingPortal,
    queryFn: fetchAiCallingPortalSettings,
    enabled: open,
  });
  const saved = settingsQuery.data || null;

  useEffect(() => {
    if (!open || !saved) return;
    setDraft(draftFromSettings(saved));
    setMessage(null);
    // Re-seed only when the modal opens or the saved settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settingsQuery.dataUpdatedAt]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const columnOptions = useMemo(
    () =>
      (Array.isArray(fields) ? fields : [])
        .filter((f) => f?.key)
        .map((f) => ({ key: String(f.key), label: f.label || f.key, phone: f.dataType === 'phone' })),
    [fields],
  );
  const labelByKey = useMemo(
    () => new Map(columnOptions.map((c) => [c.key, c.label])),
    [columnOptions],
  );

  const saveMutation = useMutation({
    mutationFn: saveAiCallingPortalSettings,
    onSuccess: (next) => {
      queryClient.setQueryData(queryKeys.aiCallingPortal, next);
      setMessage({ kind: 'ok', text: 'Settings saved.' });
    },
    onError: (err) => setMessage({ kind: 'error', text: apiErrorMessage(err, 'Could not save settings') }),
  });

  const pushMutation = useMutation({
    mutationFn: () => pushAiCallingPortalNow(examId),
    onSuccess: (res) =>
      setMessage({ kind: 'ok', text: `POST sent ${res?.row_count ?? 0} rows to the other portal.` }),
    onError: (err) => setMessage({ kind: 'error', text: apiErrorMessage(err, 'POST push failed') }),
  });

  const pullMutation = useMutation({
    mutationFn: () => pullAiCallingPortalNow(examId),
    onSuccess: (res) => {
      if (examId) {
        queryClient.invalidateQueries({ queryKey: [...queryKeys.exams.all, 'rows', String(examId)] });
      }
      const unmatched = res?.unmatched ? `, ${res.unmatched} not matched` : '';
      setMessage({
        kind: 'ok',
        text: `GET received ${res?.received ?? 0} rows: ${res?.updated ?? 0} updated${unmatched}.`,
      });
    },
    onError: (err) => setMessage({ kind: 'error', text: apiErrorMessage(err, 'GET pull failed') }),
  });

  if (!open) return null;

  const patch = (next) => setDraft((prev) => ({ ...prev, ...next }));
  const busy = saveMutation.isPending || pushMutation.isPending || pullMutation.isPending;
  const postUrlOk = isValidOptionalUrl(draft.post_url);
  const getUrlOk = isValidOptionalUrl(draft.get_url);

  const baseline = saved ? draftFromSettings(saved) : null;
  const dirty =
    Boolean(baseline) &&
    (JSON.stringify({ ...draft, api_key: '', clear_api_key: false }) !== JSON.stringify(baseline) ||
      Boolean(draft.api_key.trim()) ||
      draft.clear_api_key);

  const toggleMatchField = (key) => {
    setDraft((prev) => {
      const has = prev.match_fields.includes(key);
      if (has) return { ...prev, match_fields: prev.match_fields.filter((k) => k !== key) };
      if (prev.match_fields.length >= MAX_MATCH_FIELDS) return prev;
      return { ...prev, match_fields: [...prev.match_fields, key] };
    });
  };

  const handleSave = () => {
    if (!postUrlOk || !getUrlOk) {
      setMessage({ kind: 'error', text: 'Endpoint URLs must start with http:// or https://' });
      return;
    }
    const postInterval = Math.round(Number(draft.post_interval_minutes));
    const getInterval = Math.round(Number(draft.get_interval_minutes));
    const badInterval = (n) => !Number.isFinite(n) || n < 1 || n > 1440;
    if (
      (draft.post_trigger === 'scheduled' && badInterval(postInterval)) ||
      (draft.get_trigger === 'scheduled' && badInterval(getInterval))
    ) {
      setMessage({ kind: 'error', text: 'Intervals must be between 1 and 1440 minutes' });
      return;
    }
    if (draft.match_mode === 'fields' && !draft.match_fields.length) {
      setMessage({ kind: 'error', text: 'Pick at least one column for the row identity' });
      return;
    }
    saveMutation.mutate({
      portal_name: draft.portal_name.trim(),
      match_mode: draft.match_mode,
      match_fields: draft.match_fields,
      post_enabled: Boolean(draft.post_enabled),
      post_url: draft.post_url.trim(),
      post_trigger: draft.post_trigger,
      post_interval_minutes: postInterval,
      get_enabled: Boolean(draft.get_enabled),
      get_url: draft.get_url.trim(),
      get_trigger: draft.get_trigger,
      get_interval_minutes: getInterval,
      ...(draft.api_key.trim() ? { api_key: draft.api_key.trim() } : {}),
      ...(draft.clear_api_key ? { clear_api_key: true } : {}),
    });
  };

  const keyPlaceholder = saved?.api_key_set
    ? `Saved · ends in ${saved.api_key_last4} (leave blank to keep)`
    : 'Optional · sent as Bearer token';

  const identityPreview =
    draft.match_mode === 'row_id'
      ? 'id (MongoDB row id)'
      : draft.match_fields.length
        ? draft.match_fields.map((k) => labelByKey.get(k) || k).join(' + ')
        : 'Pick columns below';

  const body = (
    <div
      className="ai-portal-overlay"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose?.()}
    >
      <div className="ai-portal-modal" role="dialog" aria-modal="true" aria-labelledby="ai-portal-title">
        <header className="ai-portal-header">
          <div className="ai-portal-title-wrap">
            <span className="ai-portal-badge" aria-hidden="true">
              <Settings size={18} />
            </span>
            <div className="ai-portal-title-text">
              <h2 id="ai-portal-title" className="ai-portal-title-inline">
                <span>AI Calling ↔ other portal</span>
                <InfoTip text="Send rows out with POST, bring results back with GET. Both can run together." />
              </h2>
            </div>
          </div>
          <button type="button" className="ai-portal-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {settingsQuery.isLoading ? (
          <div className="ai-portal-body">
            <p className="ai-portal-status">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading settings…
            </p>
          </div>
        ) : settingsQuery.isError ? (
          <div className="ai-portal-body">
            <p className="ai-portal-status ai-portal-status--error">
              {apiErrorMessage(settingsQuery.error, 'Could not load settings')}
            </p>
          </div>
        ) : (
          <form
            className="ai-portal-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleSave();
            }}
          >
            <div className="ai-portal-body">
              {/* ── Connection ── */}
              <section className="ai-portal-card">
                <div className="ai-portal-card-head">
                  <div className="ai-portal-card-title">
                    <KeyRound size={15} aria-hidden="true" />
                    <span>Connection</span>
                  </div>
                </div>
                <div className="ai-portal-grid-2">
                  <label className="ai-portal-field">
                    <span>Portal name</span>
                    <input
                      type="text"
                      value={draft.portal_name}
                      onChange={(e) => patch({ portal_name: e.target.value })}
                      placeholder="e.g. Partner portal"
                      maxLength={120}
                    />
                  </label>
                  <label className="ai-portal-field">
                    <span>API key (POST &amp; GET)</span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={draft.api_key}
                      onChange={(e) => patch({ api_key: e.target.value, clear_api_key: false })}
                      placeholder={keyPlaceholder}
                    />
                  </label>
                </div>
                {saved?.api_key_set && (
                  <label className="ai-portal-check">
                    <input
                      type="checkbox"
                      checked={draft.clear_api_key}
                      onChange={(e) => patch({ clear_api_key: e.target.checked, api_key: '' })}
                    />
                    <span>Remove the saved API key</span>
                  </label>
                )}
              </section>

              {/* ── Row identity ── */}
              <section className="ai-portal-card">
                <div className="ai-portal-card-head">
                  <div className="ai-portal-card-title">
                    <Fingerprint size={15} aria-hidden="true" />
                    <span>Row identity</span>
                    <InfoTip
                      text={`Used by POST and GET. In column mode, pick up to ${MAX_MATCH_FIELDS} columns in order; phone numbers match by their last 10 digits.`}
                    />
                  </div>
                </div>
                <div className="ai-portal-segment" role="radiogroup" aria-label="Row identity">
                  {[
                    { value: 'row_id', title: 'MongoDB row id', hint: 'Exact. Other portal echoes our id back.' },
                    { value: 'fields', title: 'Combination of columns', hint: 'e.g. Center Code + Exam Date + Number.' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={draft.match_mode === opt.value}
                      className={`ai-portal-segment-btn${draft.match_mode === opt.value ? ' is-active' : ''}`}
                      onClick={() => patch({ match_mode: opt.value })}
                    >
                      <strong className="ai-portal-title-inline">
                        <span>{opt.title}</span>
                        <InfoTip text={opt.hint} />
                      </strong>
                    </button>
                  ))}
                </div>

                {draft.match_mode === 'fields' && (
                  <div className="ai-portal-chips-wrap">
                    {columnOptions.length ? (
                      <div className="ai-portal-chips">
                        {columnOptions.map((c) => {
                          const idx = draft.match_fields.indexOf(c.key);
                          const on = idx >= 0;
                          return (
                            <button
                              key={c.key}
                              type="button"
                              aria-pressed={on}
                              className={`ai-portal-chip${on ? ' is-on' : ''}`}
                              onClick={() => toggleMatchField(c.key)}
                              title={c.key}
                              disabled={!on && draft.match_fields.length >= MAX_MATCH_FIELDS}
                            >
                              {on && <span className="ai-portal-chip-order">{idx + 1}</span>}
                              {c.label}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="ai-portal-hint">No AI Calling columns yet. Add them in the Field builder.</p>
                    )}
                  </div>
                )}

                <div className="ai-portal-preview">
                  <span>Key</span>
                  <code>{identityPreview}</code>
                </div>
              </section>

              {/* ── POST ↔ GET switcher ── */}
              <div className="ai-portal-method-tabs" role="tablist" aria-label="Endpoint method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMethod === 'POST'}
                  className={`ai-portal-method-tab ai-portal-method-tab--post${activeMethod === 'POST' ? ' is-active' : ''}`}
                  onClick={() => setActiveMethod('POST')}
                >
                  <span className="ai-portal-method-tab-badge">POST</span>
                  <span className="ai-portal-method-tab-label">Push rows</span>
                  <span
                    className={`ai-portal-method-tab-dot${draft.post_enabled ? ' is-on' : ''}`}
                    title={draft.post_enabled ? 'POST is On' : 'POST is Off'}
                    aria-label={draft.post_enabled ? 'On' : 'Off'}
                  />
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMethod === 'GET'}
                  className={`ai-portal-method-tab ai-portal-method-tab--get${activeMethod === 'GET' ? ' is-active' : ''}`}
                  onClick={() => setActiveMethod('GET')}
                >
                  <span className="ai-portal-method-tab-badge">GET</span>
                  <span className="ai-portal-method-tab-label">Pull results</span>
                  <span
                    className={`ai-portal-method-tab-dot${draft.get_enabled ? ' is-on' : ''}`}
                    title={draft.get_enabled ? 'GET is On' : 'GET is Off'}
                    aria-label={draft.get_enabled ? 'On' : 'Off'}
                  />
                </button>
              </div>

              {activeMethod === 'POST' ? (
                <MethodCard
                  method="POST"
                  title="Push rows to other portal"
                  subtitle="Sends this exam’s AI Calling rows out."
                  enabled={draft.post_enabled}
                  onToggle={(v) => patch({ post_enabled: v })}
                  url={draft.post_url}
                  onUrl={(v) => patch({ post_url: v })}
                  urlOk={postUrlOk}
                  placeholder="https://other-portal.example.com/api/ai-calling/push"
                  trigger={draft.post_trigger}
                  onTrigger={(v) => patch({ post_trigger: v })}
                  triggerOptions={POST_TRIGGER_OPTIONS}
                  defaultTrigger="on_save"
                  interval={draft.post_interval_minutes}
                  onInterval={(v) => patch({ post_interval_minutes: v })}
                />
              ) : (
                <MethodCard
                  method="GET"
                  title="Pull results from other portal"
                  subtitle="Brings call results back into AI Calling."
                  enabled={draft.get_enabled}
                  onToggle={(v) => patch({ get_enabled: v })}
                  url={draft.get_url}
                  onUrl={(v) => patch({ get_url: v })}
                  urlOk={getUrlOk}
                  placeholder="https://other-portal.example.com/api/ai-calling/results"
                  trigger={draft.get_trigger}
                  onTrigger={(v) => patch({ get_trigger: v })}
                  triggerOptions={GET_TRIGGER_OPTIONS}
                  defaultTrigger="manual"
                  interval={draft.get_interval_minutes}
                  onInterval={(v) => patch({ get_interval_minutes: v })}
                  footnote="Only AI Calling’s own columns are written; imported columns are never overwritten."
                />
              )}

              {message && (
                <p className={`ai-portal-status ai-portal-status--${message.kind}`} role="status">
                  {message.text}
                </p>
              )}
            </div>

            <footer className="ai-portal-footer">
              <div className="ai-portal-footer-left">
                <button
                  type="button"
                  className="ai-portal-btn ai-portal-btn--soft"
                  onClick={() => pushMutation.mutate()}
                  disabled={busy || !examId || !saved?.post_url || dirty}
                  title={
                    dirty
                      ? 'Save your changes first'
                      : saved?.post_url
                        ? 'POST this exam’s AI Calling rows now'
                        : 'Save a POST endpoint URL first'
                  }
                >
                  {pushMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <ArrowUpFromLine size={15} />}
                  <span>Push now</span>
                </button>
                <button
                  type="button"
                  className="ai-portal-btn ai-portal-btn--soft"
                  onClick={() => pullMutation.mutate()}
                  disabled={busy || !examId || !saved?.get_url || dirty}
                  title={
                    dirty
                      ? 'Save your changes first'
                      : saved?.get_url
                        ? 'GET results from the other portal now'
                        : 'Save a GET endpoint URL first'
                  }
                >
                  {pullMutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <ArrowDownToLine size={15} />}
                  <span>Pull now</span>
                </button>
              </div>
              <div className="ai-portal-footer-right">
                {dirty && <span className="ai-portal-dirty">Unsaved changes</span>}
                <button type="button" className="ai-portal-btn" onClick={onClose} disabled={busy}>
                  Close
                </button>
                <button type="submit" className="ai-portal-btn ai-portal-btn--primary" disabled={busy || !dirty}>
                  {saveMutation.isPending ? 'Saving…' : 'Save'}
                </button>
              </div>
            </footer>
          </form>
        )}
      </div>
    </div>
  );

  return createPortal(body, document.body);
};
