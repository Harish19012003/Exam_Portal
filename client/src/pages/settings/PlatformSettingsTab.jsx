import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  ImagePlus,
  Trash2,
  Loader2,
  Mail,
  Globe,
  Megaphone,
  Save,
  CheckCircle2,
  AlertCircle,
  SlidersHorizontal,
  Plug,
  Cloud,
  Bell,
  MessageCircle,
  Type,
  Tag,
  History,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { DynamicDropdown } from '../../components/DynamicData';
import { usePlatformSettings, useSetPlatformSettingsCache } from '../../hooks/usePlatformSettings';
import { usePlatformRelease } from '../../hooks/usePlatformRelease';
import { useAccess } from '../../hooks/useAccess';
import { EmailSettingsPanel } from './EmailSettingsPanel';
import { StorageSettingsPanel } from './StorageSettingsPanel';
import { PushSettingsPanel } from './PushSettingsPanel';
import {
  savePlatformSettings,
  requestBrandingSignature,
  uploadLocalBranding,
  deleteLocalBranding,
  TIMEZONE_OPTIONS,
  RELEASE_STAGE_OPTIONS,
} from '../../api/platformSettingsApi';
import {
  formatReleaseDateTime,
  toDatetimeLocalValue,
} from '../../components/PlatformRelease/releaseDateTime';
import { ImageCropDialog } from '../../components/ImageCropDialog';
import { uploadAvatarToCloudinary } from '../../api/avatarApi';
import { optimizedLogoUrl, optimizedFaviconUrl, refreshLocalBrandingMeta, validateBrandingFile } from '../../utils/brandingImage';
import { FONT_OPTIONS, FONT_FALLBACK, ensureFontLink } from '../../constants/headingFonts';
import { BoneSkeleton } from '../../components/ui/BoneSkeleton';
import { FormCardsSkeleton } from '../../components/ui/SettingsSkeletons';
import './PlatformSettingsTab.css';

const TIMEZONE_LABELS = TIMEZONE_OPTIONS.map((o) => o.label);
const MESSAGE_MAX = 240;

const stageOptionLabel = (stage) =>
  RELEASE_STAGE_OPTIONS.find((o) => o.value === stage)?.label || stage || '—';

/** Current + archived versions (archived when you bump the version and save). */
const ReleaseHistoryList = ({ current, history, onRemove }) => {
  const [openVersion, setOpenVersion] = useState(null);
  const rows = useMemo(() => {
    const archived = Array.isArray(history) ? history : [];
    const currentRow = current?.version
      ? {
          ...current,
          isCurrent: true,
          archived_at: '',
        }
      : null;
    const past = archived.filter((h) => h.version && h.version !== current?.version);
    return currentRow ? [currentRow, ...past] : past;
  }, [current, history]);

  if (rows.length === 0) {
    return (
      <div className="ps-history">
        <div className="ps-history-head">
          <History size={15} aria-hidden="true" />
          <span>Version history</span>
        </div>
        <p className="ps-card-desc">No versions yet. Save a release, then bump the version to start a history.</p>
      </div>
    );
  }

  return (
    <div className="ps-history">
      <div className="ps-history-head">
        <History size={15} aria-hidden="true" />
        <span>Version history</span>
        <span className="ps-history-count">{rows.length}</span>
      </div>
      <ul className="ps-history-list">
        {rows.map((row) => {
          const open = openVersion === row.version;
          const highlights = Array.isArray(row.highlights) ? row.highlights.filter(Boolean) : [];
          const issues = Array.isArray(row.known_issues) ? row.known_issues.filter(Boolean) : [];
          return (
            <li key={row.version} className={`ps-history-item${row.isCurrent ? ' is-current' : ''}`}>
              <div className="ps-history-row">
                <button
                  type="button"
                  className="ps-history-toggle"
                  aria-expanded={open}
                  onClick={() => setOpenVersion(open ? null : row.version)}
                >
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span className="ps-history-version">v{row.version}</span>
                  {row.isCurrent && <span className="ps-history-badge">Current</span>}
                  <span className="ps-history-meta">
                    {stageOptionLabel(row.stage)}
                    {row.date ? ` · ${formatReleaseDateTime(row.date)}` : ''}
                  </span>
                </button>
                {!row.isCurrent && (
                  <button
                    type="button"
                    className="ps-link-btn ps-link-btn--danger ps-history-remove"
                    title={`Remove v${row.version} from history`}
                    aria-label={`Remove v${row.version} from history`}
                    onClick={() => onRemove?.(row.version)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              {open && (
                <div className="ps-history-detail">
                  {row.title ? <p className="ps-history-title">{row.title}</p> : null}
                  {highlights.length > 0 ? (
                    <ul className="ps-history-bullets">
                      {highlights.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ps-card-desc">No highlights recorded.</p>
                  )}
                  {issues.length > 0 && (
                    <>
                      <p className="ps-history-label">Known issues</p>
                      <ul className="ps-history-bullets ps-history-bullets--muted">
                        {issues.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const useIsDark = () => {
  const [dark, setDark] = useState(() => document.documentElement.getAttribute('data-theme') === 'dark');
  useEffect(() => {
    const sync = () => {
      const root = document.documentElement;
      setDark(root.getAttribute('data-theme') === 'dark' || root.classList.contains('dark'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
};

/** One upload slot (logo or favicon): preview, Upload/Replace, Remove. The change is saved with the form. */
const BrandingImage = ({ kind, label, hint, value, previewUrl, canEdit, onChange, onError }) => {
  const inputRef = React.useRef(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(null);

  // Picking a file opens the crop dialog; only the adjusted square is uploaded.
  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {return;}
    onError('');
    try {
      validateBrandingFile(file);
      setPicked(file);
    } catch (err) {
      onError(err.message);
    }
  };

  const uploadCropped = async (cropped) => {
    setBusy(true);
    try {
      // Always mirror into /public/branding so the SPA can load without Cloudinary/API.
      const local = await uploadLocalBranding(kind, cropped);
      refreshLocalBrandingMeta();
      let cloudUrl = '';
      try {
        const signature = await requestBrandingSignature(kind);
        const uploaded = await uploadAvatarToCloudinary(cropped, signature);
        cloudUrl = uploaded.secure_url;
      } catch {
        // Local mirror is enough for same-origin; Cloudinary is best-effort CDN.
      }
      onChange(cloudUrl || local.public_path);
      setPicked(null);
    } catch (err) {
      setPicked(null);
      onError(err?.response?.data?.message || err?.message || 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ps-brand-slot">
      <div className={`ps-brand-preview ps-brand-preview--${kind}`} aria-hidden="true">
        {value ? <img src={previewUrl} alt="" /> : <Building2 size={kind === 'logo' ? 22 : 16} />}
      </div>
      <div className="ps-brand-body">
        <span className="ps-brand-label">{label}</span>
        <span className="ps-brand-hint">{hint}</span>
        {canEdit ? (
          <div className="ps-brand-actions">
            <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={handleFile} />
            <button type="button" className="ps-link-btn" onClick={() => inputRef.current?.click()} disabled={busy}>
              {busy ? <Loader2 size={14} className="ps-spin" aria-hidden="true" /> : <ImagePlus size={14} aria-hidden="true" />}
              {busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}
            </button>
            {value && !busy && (
              <button
                type="button"
                className="ps-link-btn ps-link-btn--danger"
                onClick={() => {
                  onChange('');
                  deleteLocalBranding(kind).catch(() => {});
                  refreshLocalBrandingMeta();
                }}
              >
                <Trash2 size={14} aria-hidden="true" /> Remove
              </button>
            )}
          </div>
        ) : null}
      </div>
      {picked && (
        <ImageCropDialog
          file={picked}
          title={kind === 'logo' ? 'Adjust logo' : 'Adjust favicon'}
          outputSize={kind === 'logo' ? 320 : 64}
          defaultShape="rounded"
          previewSizes={kind === 'logo' ? [36] : [32, 16]}
          onCancel={() => setPicked(null)}
          onConfirm={uploadCropped}
        />
      )}
    </div>
  );
};

const GeneralSettings = ({ isDarkMode }) => {
  const { settings, isLoading, isError } = usePlatformSettings();
  const { isSuperAdmin } = useAccess();
  const setCache = useSetPlatformSettingsCache();

  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'success' | 'error', text }

  // Load the saved values into the form once they arrive (and again after a save).
  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(settings), [form, settings]);

  const headingFontChoices = useMemo(
    () => [
      { name: '', query: '', label: 'Project default (Manrope)', note: 'Manrope, the built-in look' },
      ...FONT_OPTIONS.map((f) => ({
        ...f,
        label: `${f.name} · ${f.note}`,
      })),
    ],
    [],
  );
  const headingFontLabels = useMemo(
    () => headingFontChoices.map((o) => o.label),
    [headingFontChoices],
  );
  const headingFontLabel = useMemo(() => {
    const hit = headingFontChoices.find((o) => o.name === (form.heading_font || ''));
    return hit?.label || headingFontChoices[0].label;
  }, [form.heading_font, headingFontChoices]);

  const set = (patch) => {
    setNotice(null);
    setForm((prev) => ({ ...prev, ...patch }));
  };
  const setMaintenance = (patch) => set({ maintenance: { ...form.maintenance, ...patch } });

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const saved = await savePlatformSettings(form);
      setCache(saved);
      setNotice({ type: 'success', text: 'Platform settings saved' });
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Could not save platform settings' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BoneSkeleton name="settings-platform-general" loading={isLoading} fallback={<FormCardsSkeleton cards={[4, 3]} />}>
      <form className="platform-settings" onSubmit={handleSave}>
      {isError && (
        <div className="ps-alert error" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>Could not load the saved settings. Showing defaults.</span>
        </div>
      )}
      {notice && (
        <div className={`ps-alert ${notice.type}`} role="status">
          {notice.type === 'success' ? <CheckCircle2 size={18} aria-hidden="true" /> : <AlertCircle size={18} aria-hidden="true" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="ps-grid">
        <div className="ps-col">
        <section className="ps-card">
          <header className="ps-card-head">
            <span className="ps-card-icon"><Building2 size={18} aria-hidden="true" /></span>
            <div>
              <h3 className="ps-card-title">Branding</h3>
              <p className="ps-card-desc">Shown in the sidebar and the browser tab.</p>
            </div>
          </header>
          <label className="ps-label" htmlFor="ps-portal-name">Portal name</label>
          <input
            id="ps-portal-name"
            className="ps-input"
            type="text"
            maxLength={60}
            value={form.portal_name}
            onChange={(e) => set({ portal_name: e.target.value })}
            placeholder="Exam View"
          />
          <div className="ps-brand-grid">
            <BrandingImage
              kind="logo"
              label="Logo"
              hint="Shown in the sidebar. Also saved to /branding for offline. Max 2 MB."
              value={form.logo_url}
              previewUrl={optimizedLogoUrl(form.logo_url)}
              canEdit={isSuperAdmin}
              onChange={(url) => set({ logo_url: url })}
              onError={(text) => setNotice(text ? { type: 'error', text } : null)}
            />
            <BrandingImage
              kind="favicon"
              label="Favicon"
              hint="Browser tab icon. Also saved to /branding for offline. Max 2 MB."
              value={form.favicon_url}
              previewUrl={optimizedFaviconUrl(form.favicon_url)}
              canEdit={isSuperAdmin}
              onChange={(url) => set({ favicon_url: url })}
              onError={(text) => setNotice(text ? { type: 'error', text } : null)}
            />
          </div>
          {!isSuperAdmin && <p className="ps-card-desc">Only a super admin can change the logo and favicon.</p>}
        </section>

        </div>
        <div className="ps-col">
        <section className="ps-card">
          <header className="ps-card-head">
            <span className="ps-card-icon"><Mail size={18} aria-hidden="true" /></span>
            <div>
              <h3 className="ps-card-title">Support contact</h3>
              <p className="ps-card-desc">Email, phone, WhatsApp, hours, help links and FAQs now live in Settings → Support.</p>
            </div>
          </header>
          <p className="ps-support-current">
            <span className="ps-label">Support email</span>
            <span>{form.support_email || 'Not set'}</span>
          </p>
          <Link className="ps-btn ps-btn--ghost ps-support-link" to="/settings?tab=support">
            Manage in Support settings
          </Link>
        </section>

        <section className="ps-card">
          <header className="ps-card-head">
            <span className="ps-card-icon"><Globe size={18} aria-hidden="true" /></span>
            <div>
              <h3 className="ps-card-title">Defaults</h3>
              <p className="ps-card-desc">Applied to new accounts. Existing users keep their own timezone.</p>
            </div>
          </header>
          <label className="ps-label">Default timezone for new users</label>
          <DynamicDropdown
            variant="form"
            required
            className="ps-dd"
            isDarkMode={isDarkMode}
            options={TIMEZONE_LABELS}
            value={TIMEZONE_OPTIONS.find((o) => o.value === form.default_timezone)?.label || form.default_timezone}
            onChange={(label) => {
              const next = TIMEZONE_OPTIONS.find((o) => o.label === label);
              if (next) set({ default_timezone: next.value });
            }}
            minMenuWidth={260}
          />
        </section>

        </div>
        <section className="ps-card ps-card--wide">
          <header className="ps-card-head">
            <span className="ps-card-icon"><Type size={18} aria-hidden="true" /></span>
            <div>
              <h3 className="ps-card-title">Heading font</h3>
              <p className="ps-card-desc">Used for page headings and branding for everyone. Tables and popups stay Inter.</p>
            </div>
          </header>
          <label className="ps-label" id="ps-heading-font-label">Font</label>
          <DynamicDropdown
            variant="form"
            required
            className="ps-dd"
            isDarkMode={isDarkMode}
            options={headingFontLabels}
            value={headingFontLabel}
            onChange={(label) => {
              const next = headingFontChoices.find((o) => o.label === label);
              if (!next) return;
              if (next.query) ensureFontLink(next.query);
              set({ heading_font: next.name });
            }}
            minMenuWidth={260}
          />
          {form.heading_font ? (
            <p
              className="ps-font-preview"
              style={{ fontFamily: `'${form.heading_font}', ${FONT_FALLBACK}` }}
            >
              The quick brown fox — {form.heading_font}
            </p>
          ) : (
            <p className="ps-font-preview" style={{ fontFamily: 'var(--font-display)' }}>
              The quick brown fox — Project default
            </p>
          )}
        </section>

        <section className="ps-card ps-card--wide">
          <header className="ps-card-head">
            <span className="ps-card-icon"><Megaphone size={18} aria-hidden="true" /></span>
            <div>
              <h3 className="ps-card-title">Maintenance banner</h3>
              <p className="ps-card-desc">A notice shown at the top of every page for all signed-in users.</p>
            </div>
            <label className="ps-switch" aria-label="Show maintenance banner">
              <input
                type="checkbox"
                checked={form.maintenance.enabled}
                onChange={(e) => setMaintenance({ enabled: e.target.checked })}
              />
              <span className="ps-switch-track" />
            </label>
          </header>
          <label className="ps-label" htmlFor="ps-banner-message">Message</label>
          <textarea
            id="ps-banner-message"
            className="ps-input ps-textarea"
            rows={3}
            maxLength={MESSAGE_MAX}
            value={form.maintenance.message}
            onChange={(e) => setMaintenance({ message: e.target.value })}
            placeholder="e.g. Scheduled maintenance tonight 11 PM – 12 AM IST. The portal may be unavailable."
          />
          <div className="ps-counter">{form.maintenance.message.length}/{MESSAGE_MAX}</div>
          {form.maintenance.enabled && form.maintenance.message.trim() && (
            <div className="ps-banner-preview" role="note">
              <Megaphone size={16} aria-hidden="true" />
              <span>{form.maintenance.message}</span>
            </div>
          )}
        </section>
      </div>

      <div className="ps-actions">
        <span className={`ps-hint ${dirty ? 'dirty' : ''}`} role="status">
          {dirty ? 'You have unsaved changes' : 'All changes saved'}
        </span>
        <div className="ps-buttons">
          {dirty && (
            <button type="button" className="ps-btn ps-btn--ghost" onClick={() => setForm(settings)} disabled={saving}>
              Discard
            </button>
          )}
          <button type="submit" className="ps-btn ps-btn--primary" disabled={saving || !dirty} aria-label="Save changes" title="Save changes">
            <Save size={16} aria-hidden="true" />
            <span>{saving ? 'Saving…' : 'Save changes'}</span>
          </button>
        </div>
      </div>
      </form>
    </BoneSkeleton>
  );
};

/** Deploy stage, What’s new notes, and version history. */
const VersionsSettings = ({ isDarkMode }) => {
  const { settings, isLoading, isError } = usePlatformSettings();
  const setCache = useSetPlatformSettingsCache();
  const [form, setForm] = useState({
    release: settings.release,
    release_history: settings.release_history || [],
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setForm({
      release: settings.release,
      release_history: settings.release_history || [],
    });
  }, [settings]);

  const baseline = useMemo(
    () => ({
      release: settings.release,
      release_history: settings.release_history || [],
    }),
    [settings],
  );
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(baseline), [form, baseline]);

  const stageLabels = useMemo(() => RELEASE_STAGE_OPTIONS.map((o) => o.label), []);
  const stageLabel = useMemo(() => {
    const hit = RELEASE_STAGE_OPTIONS.find((o) => o.value === form.release?.stage);
    return hit?.label || RELEASE_STAGE_OPTIONS[0].label;
  }, [form.release?.stage]);

  const setRelease = (patch) => {
    setNotice(null);
    setForm((prev) => ({ ...prev, release: { ...prev.release, ...patch } }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const saved = await savePlatformSettings({
        release: {
          ...form.release,
          highlights: Array.isArray(form.release?.highlights)
            ? form.release.highlights
            : String(form.release?.highlights || '')
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
          known_issues: Array.isArray(form.release?.known_issues)
            ? form.release.known_issues
            : String(form.release?.known_issues || '')
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
        },
        release_history: Array.isArray(form.release_history) ? form.release_history : [],
      });
      setCache(saved);
      setNotice({ type: 'success', text: 'Version settings saved' });
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice({ type: 'error', text: err.response?.data?.message || 'Could not save version settings' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BoneSkeleton name="settings-platform-versions" loading={isLoading} fallback={<FormCardsSkeleton cards={[2]} />}>
      <form className="platform-settings" onSubmit={handleSave}>
        {isError && (
          <div className="ps-alert error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>Could not load the saved settings. Showing defaults.</span>
          </div>
        )}
        {notice && (
          <div className={`ps-alert ${notice.type}`} role="status">
            {notice.type === 'success' ? <CheckCircle2 size={18} aria-hidden="true" /> : <AlertCircle size={18} aria-hidden="true" />}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="ps-grid">
          <section className="ps-card ps-card--wide">
            <header className="ps-card-head">
              <span className="ps-card-icon"><Tag size={18} aria-hidden="true" /></span>
              <div>
                <h3 className="ps-card-title">Deploy stage &amp; What’s new</h3>
                <p className="ps-card-desc">
                  Stage chip, caution popup, and release notes for everyone. Not a page banner —
                  shown as a small chip and an optional dialog.
                </p>
              </div>
            </header>

            <div className="ps-release-grid">
              <div>
                <label className="ps-label">Stage</label>
                <DynamicDropdown
                  variant="form"
                  required
                  className="ps-dd"
                  isDarkMode={isDarkMode}
                  options={stageLabels}
                  value={stageLabel}
                  onChange={(label) => {
                    const next = RELEASE_STAGE_OPTIONS.find((o) => o.label === label);
                    if (next) setRelease({ stage: next.value });
                  }}
                  minMenuWidth={220}
                />
              </div>
              <div>
                <label className="ps-label" htmlFor="ps-release-version">Version</label>
                <input
                  id="ps-release-version"
                  className="ps-input"
                  type="text"
                  maxLength={40}
                  value={form.release?.version || ''}
                  onChange={(e) => setRelease({ version: e.target.value })}
                  placeholder="1.0.1"
                />
              </div>
              <div>
                <label className="ps-label" htmlFor="ps-release-date">Release date &amp; time</label>
                <input
                  id="ps-release-date"
                  className="ps-input"
                  type="datetime-local"
                  value={toDatetimeLocalValue(form.release?.date)}
                  onChange={(e) => setRelease({ date: e.target.value })}
                />
              </div>
            </div>

            <label className="ps-label" htmlFor="ps-release-title">What’s new title</label>
            <input
              id="ps-release-title"
              className="ps-input"
              type="text"
              maxLength={120}
              value={form.release?.title || ''}
              onChange={(e) => setRelease({ title: e.target.value })}
              placeholder="Platform stage & table loading"
            />

            <label className="ps-label" htmlFor="ps-release-highlights">Highlights (one per line)</label>
            <textarea
              id="ps-release-highlights"
              className="ps-input ps-textarea"
              rows={5}
              value={(form.release?.highlights || []).join('\n')}
              onChange={(e) => setRelease({ highlights: e.target.value.split('\n') })}
              placeholder={'Fixed search loading…\nAdded stage chip…'}
            />

            <label className="ps-label" htmlFor="ps-release-issues">Known issues (one per line)</label>
            <textarea
              id="ps-release-issues"
              className="ps-input ps-textarea"
              rows={3}
              value={(form.release?.known_issues || []).join('\n')}
              onChange={(e) => setRelease({ known_issues: e.target.value.split('\n') })}
              placeholder="Non-production may show test data…"
            />

            <label className="ps-label" htmlFor="ps-release-caution">
              Caution message (optional — non-Production only)
            </label>
            <textarea
              id="ps-release-caution"
              className="ps-input ps-textarea"
              rows={3}
              maxLength={400}
              value={form.release?.caution || ''}
              onChange={(e) => setRelease({ caution: e.target.value })}
              placeholder="Leave blank to use the default caution for this stage."
            />
            <div className="ps-counter">{(form.release?.caution || '').length}/400</div>
            <p className="ps-card-desc">
              Tip: bump the version when you change notes so users see What’s new again.
              The previous version is saved automatically under Version history.
            </p>

            <ReleaseHistoryList
              current={form.release}
              history={form.release_history || []}
              onRemove={(version) => {
                setNotice(null);
                setForm((prev) => ({
                  ...prev,
                  release_history: (prev.release_history || []).filter((h) => h.version !== version),
                }));
              }}
            />
          </section>
        </div>

        <div className="ps-actions">
          <span className={`ps-hint ${dirty ? 'dirty' : ''}`} role="status">
            {dirty ? 'You have unsaved changes' : 'All changes saved'}
          </span>
          <div className="ps-buttons">
            {dirty && (
              <button
                type="button"
                className="ps-btn ps-btn--ghost"
                onClick={() => setForm(baseline)}
                disabled={saving}
              >
                Discard
              </button>
            )}
            <button
              type="submit"
              className="ps-btn ps-btn--primary"
              disabled={saving || !dirty}
              aria-label="Save changes"
              title="Save changes"
            >
              <Save size={16} aria-hidden="true" />
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>
        </div>
      </form>
    </BoneSkeleton>
  );
};

const SECTIONS = [
  { id: 'general', title: 'General', desc: 'Name, support and defaults', icon: SlidersHorizontal },
  { id: 'versions', title: 'Versions', desc: 'Stage, notes and history', icon: History },
  { id: 'email', title: 'Email', desc: 'Mail server and sign-in', icon: Plug, superAdminOnly: true },
  { id: 'storage', title: 'Storage', desc: 'Cloudinary for photos', icon: Cloud, superAdminOnly: true },
  { id: 'push', title: 'Push notifications', desc: 'Firebase connection', icon: Bell, superAdminOnly: true },
  { id: 'whatsapp', title: 'WhatsApp', desc: 'Messages and alerts', icon: MessageCircle, superAdminOnly: true, disabled: true },
];

/**
 * Platform Settings: section menu on the left, the selected section on the right (same split as the
 * profile page). Email is Super Admin only — it holds credentials.
 */
export const PlatformSettingsTab = () => {
  const isDarkMode = useIsDark();
  const { isSuperAdmin } = useAccess();
  const { settings } = usePlatformSettings();
  const { release } = usePlatformRelease();
  const [section, setSection] = useState('general');

  const sections = SECTIONS.filter((item) => !item.superAdminOnly || isSuperAdmin);
  const active = sections.some((item) => item.id === section && !item.disabled) ? section : 'general';
  const bannerOn = settings.maintenance.enabled && Boolean(settings.maintenance.message);
  const tzLabel = TIMEZONE_OPTIONS.find((o) => o.value === settings.default_timezone)?.value || settings.default_timezone;
  const releaseLabel = (() => {
    const stage = settings.release?.stage || release?.stage;
    const version = settings.release?.version || release?.version || '—';
    const nonProd = stage && stage !== 'production';
    const stageLabel =
      RELEASE_STAGE_OPTIONS.find((o) => o.value === stage)?.label || release?.stage_label || stage;
    return nonProd ? `${stageLabel} · v${version}` : `v${version}`;
  })();

  return (
    <div className="ps-layout">
      <aside className="ps-aside">
        <div className="ps-identity">
          <div className={`ps-identity-mark ${settings.logo_url ? 'has-logo' : ''}`} aria-hidden="true">
            {settings.logo_url ? <img src={optimizedLogoUrl(settings.logo_url)} alt="" /> : <Building2 size={28} />}
          </div>
          <h2 className="ps-identity-name" title={settings.portal_name}>{settings.portal_name}</h2>
          <span className="ps-identity-sub">Platform settings</span>

          <ul className="ps-facts">
            <li className="ps-fact">
              <span className="ps-fact-icon"><Tag size={15} aria-hidden="true" /></span>
              <span className="ps-fact-body">
                <span className="ps-fact-label">Deploy stage</span>
                <span className="ps-fact-value" title="Managed in Versions">
                  {releaseLabel}
                </span>
              </span>
            </li>
            <li className="ps-fact">
              <span className="ps-fact-icon"><Megaphone size={15} aria-hidden="true" /></span>
              <span className="ps-fact-body">
                <span className="ps-fact-label">Maintenance banner</span>
                <span className={`ps-fact-value ${bannerOn ? 'on' : ''}`}>{bannerOn ? 'Showing to everyone' : 'Off'}</span>
              </span>
            </li>
            <li className="ps-fact">
              <span className="ps-fact-icon"><Globe size={15} aria-hidden="true" /></span>
              <span className="ps-fact-body">
                <span className="ps-fact-label">Default timezone</span>
                <span className="ps-fact-value">{tzLabel}</span>
              </span>
            </li>
            <li className="ps-fact">
              <span className="ps-fact-icon"><Mail size={15} aria-hidden="true" /></span>
              <span className="ps-fact-body">
                <span className="ps-fact-label">Support email</span>
                <span className="ps-fact-value">{settings.support_email || 'Not set'}</span>
              </span>
            </li>
          </ul>
        </div>

        <nav className="ps-nav" role="tablist" aria-label="Platform settings sections">
          {sections.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active === item.id}
                aria-disabled={item.disabled || undefined}
                disabled={item.disabled}
                title={item.disabled ? `${item.title} is coming soon` : undefined}
                className={`ps-nav-item ${active === item.id ? 'active' : ''}`}
                onClick={() => !item.disabled && setSection(item.id)}
              >
                <span className="ps-nav-icon"><Icon size={16} aria-hidden="true" /></span>
                <span className="ps-nav-text">
                  <span className="ps-nav-title">{item.title}</span>
                  <span className="ps-nav-desc">{item.desc}</span>
                </span>
                {item.disabled && <span className="ps-soon">Soon</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="ps-content">
        {active === 'email' && <EmailSettingsPanel isDarkMode={isDarkMode} />}
        {active === 'storage' && <StorageSettingsPanel />}
        {active === 'push' && <PushSettingsPanel />}
        {active === 'versions' && <VersionsSettings isDarkMode={isDarkMode} />}
        {active === 'general' && <GeneralSettings isDarkMode={isDarkMode} />}
      </div>
    </div>
  );
};

export default PlatformSettingsTab;
