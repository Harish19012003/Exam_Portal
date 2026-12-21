import React, { useEffect, useState } from 'react';
import { InfoTip, Section, Switch } from './DeviceApiModal.parts';
import { createPortal } from 'react-dom';
import {
  CalendarClock,
  CloudDownload,
  Database,
  FlaskConical,
  Globe,
  KeyRound,
  Layers,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { DeviceApiLoginTab } from './DeviceApiModal.LoginTab';
import { DeviceApiRequestTab } from './DeviceApiModal.RequestTab';
import { DeviceApiScheduleTab } from './DeviceApiModal.ScheduleTab';
import { DeviceApiImportTab } from './DeviceApiModal.ImportTab';
import { DeviceApiReportsTab } from './DeviceApiModal.ReportsTab';
import {
  DEVICE_BULK_FETCH_TARGETS,
  deviceBulkFetchTitle,
  isEnrollmentRawTab,
} from '@exam-view/shared';
import {
  ALL_TABS,
  REPORT_TABS,
  AADHAAR_LABEL_BY_KEY,
  browserZone,
  defaultBulkSelection,
  describeInterval,
  EMPTY,
  EMPTY_AADHAAR_TYPES,
  EMPTY_AUTH,
  errorText,
  guessLoginUrl,
  isMaskedValue,
  isSecretName,
  MAX_INTERVAL,
  MIN_INTERVAL,
  PRESETS,
  readDarkMode,
  resolveAadhaarTypes,
  resolveExamAadhaar,
  SECRET_MASK_TEXT,
  splitInterval,
  unwrap,
  VAR_RE,
  varsIn,
  withTrainingTypeFromExam,
} from './DeviceApiModal.constants';
import { Button } from '../components/Button';
import { DynamicDropdown } from '../components/DynamicData';
import { apiClient } from '../api/client';
import { useConfirm } from '../feedback';
import './SeqViewApiModal.css';

/** Admin dialog for Device Master API fetch. Same token/endpoint pattern; `view` picks the report type / target tab. */
export const DeviceApiModal = ({
  open,
  onClose,
  onFetched,
  onNotify,
  examId = '',
  view = 'devices',
  title = 'API request',
}) => {
  const viewKey = String(view || 'devices').trim() || 'devices';
  /** Param keeps full setup; other Device Master tabs only tweak variables / import / schedule. */
  const reportOnly = viewKey !== 'devices';
  const tabs = reportOnly ? REPORT_TABS : ALL_TABS;
  const confirm = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [wasScheduled, setWasScheduled] = useState(false);
  const [unit, setUnit] = useState(60);
  const [custom, setCustom] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(readDarkMode);
  /** Which secrets are shown as plain text (`auth.password`, `property:token`, `header:Authorization`, …). */
  const [secretVisible, setSecretVisible] = useState({});
  const [revealingSecret, setRevealingSecret] = useState('');
  const [tab, setTab] = useState('request');
  const [loginUrlTouched, setLoginUrlTouched] = useState(false);
  const [urlTouched, setUrlTouched] = useState(false);
  const [sharedOpen, setSharedOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [bulkSelected, setBulkSelected] = useState(defaultBulkSelection);
  const [bulkMode, setBulkMode] = useState('append');
  const [bulkResults, setBulkResults] = useState([]);
  const [bulkProgress, setBulkProgress] = useState('');

  useEffect(() => {
    if (!open) {
      setSharedOpen(false);
      return undefined;
    }
    let live = true;
    setError('');
    setResult(null);
    setDirty(false);
    setSecretVisible({});
    setRevealingSecret('');
    setLoginUrlTouched(false);
    setUrlTouched(false);
    setBulkSelected(defaultBulkSelection());
    setBulkResults([]);
    setBulkProgress('');
    setLoading(true);
    setIsDarkMode(readDarkMode());
    setTab('request');
    apiClient
      .get('/devices/api-config', { params: { view: viewKey, examId: String(examId || '') } })
      .then((res) => {
        const data = unwrap(res);
        if (!live) return;
        const next = { ...EMPTY, ...(data.url ? data : {}) };
        next.schedule = { ...EMPTY.schedule, ...(next.schedule || {}) };
        next.auth = { ...EMPTY_AUTH, ...(next.auth || {}) };
        next.examAadhaar = resolveExamAadhaar(next.examAadhaar);
        next.aadhaarTypes = {
          ...EMPTY_AADHAAR_TYPES,
          ...(next.aadhaarTypes && typeof next.aadhaarTypes === 'object' ? next.aadhaarTypes : {}),
        };
        if (next.auth.enabled && !String(next.auth.url || '').trim() && next.url) {
          next.auth.url = guessLoginUrl(next.url);
        }
        if (next.auth.enabled && !String(next.auth.body || '').trim()) {
          next.auth.body = EMPTY_AUTH.body;
        }
        if (!next.schedule.timezone) next.schedule.timezone = browserZone();
        // Training: `type` comes from Param exam mode + Training type map.
        if (viewKey === 'training') {
          next.properties = withTrainingTypeFromExam(next.properties, next.examAadhaar, next.aadhaarTypes);
        }
        setForm(next);
        setBulkMode(next.mode === 'replace' ? 'replace' : 'append');
        setWasScheduled(next.schedule.enabled);
        setUnit(splitInterval(next.schedule.intervalMinutes).unit);
        setCustom(!PRESETS.some((pr) => pr.minutes === next.schedule.intervalMinutes));
      })
      .catch((err) => live && setError(errorText(err, 'Could not load the API settings.')))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [open, viewKey, examId, reloadTick]);

  useEffect(() => {
    if (!open) return undefined;
    const observer = new MutationObserver(() => setIsDarkMode(readDarkMode()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [open]);

  if (!open) return null;

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
    setResult(null);
  };
  const setHeader = (i, patch) => change({ headers: form.headers.map((h, idx) => (idx === i ? { ...h, ...patch } : h)) });
  const removeHeader = (i) => change({ headers: form.headers.filter((_, idx) => idx !== i) });
  const setProperty = (i, patch) => change({ properties: form.properties.map((p, idx) => (idx === i ? { ...p, ...patch } : p)) });
  const removeProperty = (i) => change({ properties: form.properties.filter((_, idx) => idx !== i) });
  const addProperty = () => change({ properties: [...form.properties, { name: '', value: '' }] });
  const showParamExamAadhaar = !reportOnly;
  const showTrainingTypeVars = viewKey === 'training';
  const showScanShiftVars = viewKey === 'scan-but-not-enroll';
  /** Raw enrollment tabs + Training + Scan but not Enroll always replace on fetch. */
  const forceReplaceOnFetch =
    isEnrollmentRawTab(viewKey) || showTrainingTypeVars || showScanShiftVars || !reportOnly;
  const examAadhaarKey = resolveExamAadhaar(form.examAadhaar);
  const trainingTypeMap = resolveAadhaarTypes(form.aadhaarTypes);
  const trainingTypeValue = trainingTypeMap[examAadhaarKey];
  const setExamAadhaar = (aadhaarKey) => {
    const next = resolveExamAadhaar(aadhaarKey);
    change({ examAadhaar: next });
  };
  const setAadhaarTypeField = (which, value) => {
    const nextTypes = {
      ...EMPTY_AADHAAR_TYPES,
      ...(form.aadhaarTypes || {}),
      [which]: value,
    };
    const patch = { aadhaarTypes: nextTypes };
    if (showTrainingTypeVars) {
      patch.properties = withTrainingTypeFromExam(form.properties, form.examAadhaar, nextTypes);
    }
    change(patch);
  };
  const changeSchedule = (patch) => change({ schedule: { ...form.schedule, ...patch } });
  const changeAuth = (patch) => change({ auth: { ...EMPTY_AUTH, ...form.auth, ...patch } });
  const secretKey = (kind, name = '') => `${kind}:${String(name || '').toLowerCase()}`;
  /** Show a masked secret: fetch the real value once, then toggle visibility. Does not mark the form dirty. */
  const toggleSecret = async (kind, name, currentValue, applyValue) => {
    const key = secretKey(kind, name);
    if (secretVisible[key]) {
      setSecretVisible((prev) => ({ ...prev, [key]: false }));
      return;
    }
    if (!isMaskedValue(currentValue)) {
      setSecretVisible((prev) => ({ ...prev, [key]: true }));
      return;
    }
    setRevealingSecret(key);
    try {
      const data = unwrap(
        await apiClient.get('/devices/api-config/reveal', {
          params: { view: viewKey, kind, name },
        }),
      );
      applyValue(String(data.value ?? ''));
      setSecretVisible((prev) => ({ ...prev, [key]: true }));
    } catch (err) {
      setError(errorText(err, 'Could not reveal the saved value.'));
    } finally {
      setRevealingSecret('');
    }
  };
  const sched = form.schedule;
  const auth = form.auth || EMPTY_AUTH;
  const minutes = form.schedule.intervalMinutes;
  const amount = minutes / unit;
  const toggleDay = (d) =>
    changeSchedule({ days: sched.days.includes(d) ? sched.days.filter((x) => x !== d) : [...sched.days, d] });
  const intervalError = !sched.enabled
    ? ''
    : sched.type === 'interval'
      ? minutes < MIN_INTERVAL
        ? `The shortest interval is ${MIN_INTERVAL} minutes.`
        : minutes > MAX_INTERVAL
          ? 'The longest interval is 7 days.'
          : ''
      : !sched.time
        ? 'Choose a time of day.'
        : sched.type === 'weekly' && !sched.days.length
          ? 'Choose at least one day.'
          : '';
  const pickPreset = (m) => {
    setCustom(false);
    setUnit(splitInterval(m).unit);
    changeSchedule({ intervalMinutes: m });
  };
  const setAmount = (value) => changeSchedule({ intervalMinutes: Math.round(Number(value) * unit) || 0 });
  const toggleSchedule = (enabled) =>
    change({ schedule: { ...form.schedule, enabled, timezone: form.schedule.timezone || browserZone() } });
  const addHeader = () => change({ headers: [...form.headers, { name: '', value: '' }] });
  const tokenVar = auth.enabled ? String(auth.tokenProperty || '').trim() : '';
  const loginVars = auth.enabled ? [auth.username && 'username', auth.password && 'password'] : [];
  const knownVars = new Set([...form.properties.map((p) => p.name.trim()), tokenVar, ...loginVars].filter(Boolean));
  const loginBodyError = (() => {
    if (!auth.enabled || (auth.method || 'POST') !== 'POST' || !String(auth.body || '').trim()) return '';
    try {
      JSON.parse(auth.body);
      return '';
    } catch {
      return 'Not valid JSON. Keep {{name}} inside quotes, e.g. "{{username}}".';
    }
  })();
  const usedVars = varsIn([
    form.url,
    form.method === 'POST' ? form.body : '',
    ...form.headers.map((h) => h.value),
    ...(auth.enabled ? [auth.url, auth.body] : []),
  ]);
  const missingVars = usedVars.filter((v) => !knownVars.has(v));
  const blocker = !form.url
    ? 'Enter the request URL.'
    : auth.enabled && !auth.url
      ? 'Enter the login URL, or turn off Login first.'
      : loginBodyError
        ? 'Fix the login body JSON.'
        : '';
  const footerHint = blocker || intervalError || (dirty ? 'Unsaved changes. Save before fetching.' : '');
  /** TrustView exceldownload: token is a header, other variables are query params, format=csv is added. */
  const trustViewDownload = /trustview\.in\/api\/exa\/exceldownload/i.test(String(form.url || ''));
  /** Rough client-side picture of the data URL the server will call (same substitution + GET query rules). */
  const urlPreview = (() => {
    const raw = String(form.url || '').trim();
    if (!/^https?:\/\/\S+/i.test(raw)) return null;
    const shown = new Map();
    form.properties.forEach((p) => {
      const name = p.name.trim();
      if (name) shown.set(name, p.value);
    });
    if (tokenVar) shown.set(tokenVar, 'from login');
    const resolved = raw.replace(VAR_RE, (m, name) => shown.get(name) || m);
    const already = (name) => resolved.includes(`?${name}=`) || resolved.includes(`&${name}=`);
    const params =
      form.method === 'GET'
        ? [...shown].filter(([name, value]) => {
            if (!value || already(name)) return false;
            if (trustViewDownload && name.toLowerCase() === 'token') return false;
            return true;
          })
        : [];
    if (trustViewDownload && form.method === 'GET' && !params.some(([name]) => name.toLowerCase() === 'format') && !already('format')) {
      params.push(['format', 'csv']);
    }
    const headerToken =
      trustViewDownload &&
      form.method === 'GET' &&
      [...shown].some(([name, value]) => name.toLowerCase() === 'token' && value) &&
      !form.headers.some((h) => h.name.trim().toLowerCase() === 'token');
    return { resolved: resolved === raw ? '' : resolved, params, headerToken };
  })();
  const loginError =
    !reportOnly && auth.enabled && (!auth.url ? 'Login URL missing' : loginBodyError ? 'Login body is not valid JSON' : '');
  const selectedBulkTargets = DEVICE_BULK_FETCH_TARGETS.filter((t) => bulkSelected[t.id]);
  const tabInfo = {
    login: { badge: auth.enabled ? 'On' : 'Off', on: auth.enabled, error: loginError },
    request: {
      error: !reportOnly && !form.url
        ? 'URL missing'
        : missingVars.length
          ? `Not defined: ${missingVars.join(', ')}`
          : '',
    },
    import: { badge: form.mode === 'replace' ? 'Replace' : null },
    reports: {
      badge: selectedBulkTargets.length ? String(selectedBulkTargets.length) : null,
      on: selectedBulkTargets.length > 0,
    },
    schedule: { badge: form.schedule.enabled ? 'On' : 'Off', on: form.schedule.enabled, error: intervalError },
  };
  const hintTab = !reportOnly && !form.url
    ? 'request'
    : loginError
      ? 'login'
      : intervalError
        ? 'schedule'
        : '';
  const onTabKey = (e) => {
    const idx = tabs.findIndex((t) => t.id === tab);
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? tabs.length - 1
          : step
            ? (idx + step + tabs.length) % tabs.length
            : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(tabs[next].id);
    document.getElementById(`dv-api-tab-${tabs[next].id}`)?.focus();
  };

  const run = async (name, fn) => {
    setBusy(name);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(errorText(err, 'Something went wrong.'));
    } finally {
      setBusy('');
    }
  };

  const save = () =>
    run('save', async () => {
      if (form.schedule.enabled && form.mode === 'replace' && !wasScheduled) {
        const ok = await confirm({
          title: 'Turn on scheduled fetching?',
          message: 'Every run replaces all Device Master rows with the API data, so manual edits will be lost.',
          confirmLabel: 'Turn on',
          destructive: true,
        });
        if (!ok) return;
      }
      const saved = unwrap(await apiClient.put('/devices/api-config', { ...form, view: viewKey }, { params: { view: viewKey } }));
      setForm({
        ...EMPTY,
        ...saved,
        schedule: { ...EMPTY.schedule, ...(saved.schedule || {}) },
        auth: { ...EMPTY_AUTH, ...(saved.auth || {}) },
        examAadhaar: resolveExamAadhaar(saved.examAadhaar),
        aadhaarTypes: {
          ...EMPTY_AADHAAR_TYPES,
          ...(saved.aadhaarTypes && typeof saved.aadhaarTypes === 'object' ? saved.aadhaarTypes : {}),
        },
      });
      setWasScheduled(Boolean(saved.schedule?.enabled));
      setDirty(false);
      onNotify?.('API request saved.');
      if (!reportOnly) {
        if (!String(examId || '').trim()) {
          onNotify?.('Token saved. Select a bio exam, then use Auto-Load from Token to fill shifts.');
          return;
        }
        let loaded;
        try {
          loaded = unwrap(
            await apiClient.post('/devices/shifts/load', {
              examId: String(examId || ''),
              confirmReplace: false,
            }),
          );
        } catch (err) {
          if (err.response?.status !== 409) throw err;
          const ok = await confirm({
            title: 'Replace Param shifts?',
            message:
              'Token saved. Load every shift id, date, shift name, and ES/TS type from this token? Current Param rows for this exam will be replaced.',
            confirmLabel: 'Load shifts',
            destructive: true,
          });
          if (!ok) return;
          loaded = unwrap(
            await apiClient.post('/devices/shifts/load', {
              examId: String(examId || ''),
              confirmReplace: true,
            }),
          );
        }
        const counts = loaded.shiftCounts || {};
        onNotify?.(
          `Loaded ${loaded.imported || 0} shift${loaded.imported === 1 ? '' : 's'} from token` +
            (counts.total ? ` (${counts.es || 0} ES, ${counts.ts || 0} TS)` : '') +
            '.',
        );
        await onFetched?.();
      }
    });

  const test = (overrideMode = null) => {
    const modeKey = typeof overrideMode === 'string' ? overrideMode : null;
    const busyName = modeKey ? `test:${modeKey}` : 'test';
    const effectiveMode = modeKey || (showTrainingTypeVars ? examAadhaarKey : null);
    const payload = effectiveMode
      ? {
          ...form,
          properties: withTrainingTypeFromExam(form.properties, effectiveMode, form.aadhaarTypes),
        }
      : form;
    const testedLabel = effectiveMode
      ? `${AADHAAR_LABEL_BY_KEY[effectiveMode]} · type=${resolveAadhaarTypes(form.aadhaarTypes)[effectiveMode]}`
      : '';

    return run(busyName, async () => {
      const data = unwrap(
        await apiClient.post(
          '/devices/api-config/test',
          { ...payload, view: viewKey, examId: String(examId || '') },
          { params: { view: viewKey, examId: String(examId || '') } },
        ),
      );
      setResult({ ...data, testedLabel });
    });
  };

  const fetchNow = () =>
    run('fetch', async () => {
      if (dirty) throw new Error('Save your changes before fetching.');
      const willReplace = forceReplaceOnFetch || form.mode === 'replace';
      if (willReplace) {
        const ok = await confirm({
          title: showTrainingTypeVars
            ? 'Replace Training summaries?'
            : showScanShiftVars
              ? 'Replace Scan but not Enroll comparison?'
              : isEnrollmentRawTab(viewKey)
                ? 'Replace current-shift enrollment data?'
                : 'Replace all rows?',
          message: showTrainingTypeVars
            ? 'Training fetches each Param TS shift only, stores centre unique Device / BioDevice counts and ID lists, and replaces previous summaries.'
            : showScanShiftVars
              ? 'Downloads biometric enrollments for the S1 and S2 shift ids, then replaces the previous missing-roll comparison and Summary.'
              : isEnrollmentRawTab(viewKey)
                ? 'Requires a filled currentshift. Replaces the previous shift’s raw rows in the shared enrollment store (Aadhaar / Failed Reason / Non Aadhaar share the same source).'
                : !reportOnly
                  ? 'This loads every shift id, date, shift name, and ES/TS type from the saved token and replaces the current Param rows for this exam.'
                  : 'Replace mode deletes every existing Device Master row once the new rows are saved.',
          confirmLabel: 'Fetch and replace',
          destructive: true,
        });
        if (!ok) return;
      }
      const res = unwrap(
        await apiClient.post('/devices/sync', {
          confirmReplace: willReplace,
          mode: forceReplaceOnFetch ? 'replace' : undefined,
          examId: String(examId || ''),
          view: viewKey,
        }),
      );
      onNotify?.(
        !reportOnly && res.shiftCounts
          ? `Loaded ${res.imported} shift${res.imported === 1 ? '' : 's'} from token (${res.shiftCounts.es || 0} ES, ${res.shiftCounts.ts || 0} TS).`
          : showScanShiftVars
            ? `Compared S1 and S2. Missing in Shift 2: ${res.missingInShift2 ?? 0}. Missing in Shift 1: ${res.missingInShift1 ?? 0}. Saved ${res.imported} row${res.imported === 1 ? '' : 's'}.`
            : `Imported ${res.imported} row${res.imported === 1 ? '' : 's'}${res.skipped ? `, skipped ${res.skipped} already there` : ''}${res.removed ? `, removed ${res.removed} old` : ''}.`,
      );
      await onFetched?.();
      onClose();
    });

  const toggleBulkTarget = (id) => {
    setBulkSelected((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllBulkTargets = (on) => {
    setBulkSelected(Object.fromEntries(DEVICE_BULK_FETCH_TARGETS.map((t) => [t.id, on])));
  };

  const fetchBulkReports = () =>
    run('bulk', async () => {
      if (dirty) throw new Error('Save your changes before fetching.');
      if (!String(examId || '').trim()) {
        throw new Error('Select a bio exam in the header before fetching reports.');
      }
      const targets = DEVICE_BULK_FETCH_TARGETS.filter((t) => bulkSelected[t.id]);
      if (!targets.length) throw new Error('Select at least one report to fetch.');

      const forcedReplace = targets.some((t) => t.forceReplace);
      if (bulkMode === 'replace' || forcedReplace) {
        const names = targets.map((t) => deviceBulkFetchTitle(t)).join(', ');
        const ok = await confirm({
          title: 'Replace selected reports?',
          message: `Clears existing rows for: ${names}. Transactions / Biometric need a filled currentshift and always replace. Training stores summaries only (also replace).`,
          confirmLabel: 'Fetch and replace',
          destructive: true,
        });
        if (!ok) return;
      }

      const results = [];
      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        const title = deviceBulkFetchTitle(target);
        setBulkProgress(`Fetching ${title} (${i + 1}/${targets.length})…`);
        const targetMode = target.forceReplace ? 'replace' : bulkMode;
        try {
          const res = unwrap(
            await apiClient.post('/devices/sync', {
              confirmReplace: targetMode === 'replace',
              mode: targetMode,
              examId: String(examId || ''),
              view: target.view,
            }),
          );
          results.push({
            id: target.id,
            label: title,
            ok: true,
            imported: res.imported || 0,
            skipped: res.skipped || 0,
            removed: res.removed || 0,
            collection: res.enrollmentCollection || target.collection,
          });
        } catch (err) {
          results.push({
            id: target.id,
            label: title,
            ok: false,
            message: errorText(err, 'Fetch failed.'),
          });
        }
      }

      setBulkProgress('');
      setBulkResults(results);
      const okCount = results.filter((r) => r.ok).length;
      const failCount = results.length - okCount;
      onNotify?.(
        failCount
          ? `Fetched ${okCount} report${okCount === 1 ? '' : 's'}; ${failCount} failed.`
          : `Fetched ${okCount} report${okCount === 1 ? '' : 's'} from Param.`,
      );
      if (okCount) await onFetched?.();
    });

  return (
    <>
    {createPortal(
    <div className="exams-bulk-overlay" onClick={onClose}>
      <div className="exams-bulk-modal sv-api-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="exams-bulk-header">
          <div>
            <h2 className="exams-bulk-title">
              <CloudDownload size={16} /> {title}
              <InfoTip>
                Same token and endpoint as Param. This tab only changes the report type (`type` variable) and where
                rows are saved. Use the gear for shared token, endpoint, and login.
              </InfoTip>
            </h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {reportOnly ? (
              <button
                type="button"
                className="exams-drawer-close compact"
                onClick={() => setSharedOpen(true)}
                aria-label="Shared connection (token, endpoint, login)"
                title="Shared connection — token, endpoint, login"
              >
                <Settings size={16} strokeWidth={2} />
              </button>
            ) : null}
            <button type="button" className="exams-drawer-close compact" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        {!loading && (
          <div className="dv-api-tabs" role="tablist" aria-label="API request settings" onKeyDown={onTabKey}>
            {tabs.map((t) => {
              const Icon = t.icon;
              const info = tabInfo[t.id];
              const selected = tab === t.id;
              return (
                <button
                  key={t.id}
                  id={`dv-api-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`dv-api-panel-${t.id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`dv-api-tab ${selected ? 'is-active' : ''}`}
                  onClick={() => setTab(t.id)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{t.label}</span>
                  {info.error ? (
                    <span className="dv-api-tab-dot" title={info.error} aria-label={`Needs attention: ${info.error}`} />
                  ) : info.badge != null ? (
                    <span className={`dv-api-tab-badge ${info.on ? 'is-on' : ''}`}>{info.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        <div className="exams-bulk-body sv-api-body dv-api-body">
          {loading ? (
            <p className="sv-api-muted">Loading…</p>
          ) : (
            <>
              {tab === 'login' && !reportOnly && (
                <DeviceApiLoginTab
                  auth={auth}
                  changeAuth={changeAuth}
                  isDarkMode={isDarkMode}
                  loginUrlTouched={loginUrlTouched}
                  setLoginUrlTouched={setLoginUrlTouched}
                  loginBodyError={loginBodyError}
                  secretVisible={secretVisible}
                  revealingSecret={revealingSecret}
                  toggleSecret={toggleSecret}
                  setForm={setForm}
                  tokenVar={tokenVar}
                  trustViewDownload={trustViewDownload}
                  form={form}
                />
              )}

              {tab === 'request' && (
                <DeviceApiRequestTab
                  form={form}
                  change={change}
                  setProperty={setProperty}
                  removeProperty={removeProperty}
                  addProperty={addProperty}
                  setHeader={setHeader}
                  removeHeader={removeHeader}
                  addHeader={addHeader}
                  isDarkMode={isDarkMode}
                  urlTouched={urlTouched}
                  setUrlTouched={setUrlTouched}
                  reportOnly={reportOnly}
                  showTrainingTypeVars={showTrainingTypeVars}
                  showScanShiftVars={showScanShiftVars}
                  showParamExamAadhaar={showParamExamAadhaar}
                  examAadhaarKey={examAadhaarKey}
                  trainingTypeValue={trainingTypeValue}
                  setExamAadhaar={setExamAadhaar}
                  setAadhaarTypeField={setAadhaarTypeField}
                  missingVars={missingVars}
                  urlPreview={urlPreview}
                  trustViewDownload={trustViewDownload}
                  secretVisible={secretVisible}
                  revealingSecret={revealingSecret}
                  toggleSecret={toggleSecret}
                  setForm={setForm}
                  tokenVar={tokenVar}
                  test={test}
                  busy={busy}
                  blocker={blocker}
                  loading={loading}
                  isEnrollmentRawTab={isEnrollmentRawTab}
                  viewKey={viewKey}
                />
              )}

              {tab === 'import' && (
                <DeviceApiImportTab
                  form={form}
                  change={change}
                  isDarkMode={isDarkMode}
                  forceReplaceOnFetch={forceReplaceOnFetch}
                  showTrainingTypeVars={showTrainingTypeVars}
                />
              )}

              {tab === 'reports' && !reportOnly && (
                <DeviceApiReportsTab
                  isDarkMode={isDarkMode}
                  bulkMode={bulkMode}
                  setBulkMode={setBulkMode}
                  bulkSelected={bulkSelected}
                  toggleBulkTarget={toggleBulkTarget}
                  setAllBulkTargets={setAllBulkTargets}
                  bulkProgress={bulkProgress}
                  bulkResults={bulkResults}
                />
              )}

              {tab === 'schedule' && (
                <DeviceApiScheduleTab
                  form={form}
                  sched={sched}
                  toggleSchedule={toggleSchedule}
                  changeSchedule={changeSchedule}
                  isDarkMode={isDarkMode}
                  custom={custom}
                  setCustom={setCustom}
                  unit={unit}
                  setUnit={setUnit}
                  intervalError={intervalError}
                  dirty={dirty}
                  pickPreset={pickPreset}
                  setAmount={setAmount}
                  toggleDay={toggleDay}
                />
              )}

              {result && (
                <div className="sv-api-result" role="status">
                  <strong>
                    {result.testedLabel ? `${result.testedLabel} · ` : ''}
                    HTTP {result.status} · {result.itemCount} record{result.itemCount === 1 ? '' : 's'} · {result.importableRows} importable
                  </strong>
                  <div>
                    Matched API headers: {result.matchedKeys?.length ? result.matchedKeys.join(', ') : 'none'}
                    {typeof result.fieldCount === 'number' ? ` · ${result.fieldCount} field${result.fieldCount === 1 ? '' : 's'} on this tab` : ''}
                  </div>
                  {result.unmatchedKeys?.length > 0 && (
                    <div>
                      Ignored (no field API header / key / label): {result.unmatchedKeys.join(', ')}. Set API header on the
                      device preset for this tab.
                    </div>
                  )}
                  {result.responseKeys?.length > 0 && (
                    <div className="sv-api-muted">Response keys: {result.responseKeys.join(', ')}</div>
                  )}
                  {result.skippedShifts?.length > 0 && (
                    <div>Skipped shift {result.skippedShifts.join(', ')}. TrustView answered Invalid Request for those ids.</div>
                  )}
                  <pre>{JSON.stringify(result.sample, null, 2)}</pre>
                </div>
              )}
              {error && (
                <div className="sv-api-error" role="alert">
                  {error}
                </div>
              )}
            </>
          )}
        </div>

        <div className="exams-bulk-footer sv-api-footer dv-api-footer">
          {!loading && footerHint &&
            (hintTab && hintTab !== tab ? (
              <button type="button" className="dv-api-footer-hint is-error is-link" onClick={() => setTab(hintTab)}>
                {footerHint} <span aria-hidden="true">→</span>
              </button>
            ) : (
              <span className={`dv-api-footer-hint ${blocker || intervalError ? 'is-error' : ''}`} role="status">
                {footerHint}
              </span>
            ))}
          {tab !== 'reports' && (
            <Button icon={<FlaskConical size={16} />} onClick={() => test()} disabled={loading || !!busy || !!blocker}>
              {busy === 'test' ? 'Testing…' : 'Test request'}
            </Button>
          )}
          <Button onClick={save} disabled={loading || !!busy || !!blocker || !!intervalError || !dirty}>
            {busy === 'save' ? 'Saving…' : 'Save'}
          </Button>
          {tab === 'reports' && !reportOnly ? (
            <Button
              variant="primary"
              icon={<CloudDownload size={16} />}
              onClick={fetchBulkReports}
              disabled={loading || !!busy || !!blocker || dirty || selectedBulkTargets.length === 0}
            >
              {busy === 'bulk'
                ? bulkProgress || 'Fetching…'
                : `Fetch selected (${selectedBulkTargets.length})`}
            </Button>
          ) : (
            <Button variant="primary" icon={<CloudDownload size={16} />} onClick={fetchNow} disabled={loading || !!busy || !!blocker || dirty}>
              {busy === 'fetch' ? 'Fetching…' : 'Fetch data'}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )}
    {reportOnly ? (
      <DeviceApiModal
        open={sharedOpen}
        onClose={() => {
          setSharedOpen(false);
          setReloadTick((n) => n + 1);
        }}
        onNotify={onNotify}
        examId={examId}
        view="devices"
        title="Param · Shared connection"
      />
    ) : null}
    </>
  );
};
