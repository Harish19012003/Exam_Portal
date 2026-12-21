/**
 * DeviceApiModal.RequestTab.jsx
 * ─────────────────────────────
 * Request tab panel (Endpoint + Variables + Headers) extracted from DeviceApiModal.jsx.
 * Pure presentational; all state and handlers come from props.
 */
import React from 'react';
import { Eye, EyeOff, FlaskConical, Plus, Trash2 } from 'lucide-react';
import { DynamicDropdown } from '../components/DynamicData';
import { Button } from '../components/Button';
import { InfoTip } from './DeviceApiModal.parts';

const METHOD_OPTIONS = ['GET', 'POST'];
const AADHAAR_LABELS = ['Aadhaar', 'Non Aadhaar'];
const AADHAAR_LABEL_BY_KEY = { aadhaar: 'Aadhaar', non_aadhaar: 'Non Aadhaar' };
const AADHAAR_KEY_BY_LABEL = { Aadhaar: 'aadhaar', 'Non Aadhaar': 'non_aadhaar' };
const FALLBACK_AADHAAR_TYPES = { aadhaar: 'transactions', non_aadhaar: 'biometric_enrollments' };
const SECRET_MASK_TEXT = '••••••••';
const SECRET_NAME_RE = /pass|token|secret|key|auth|credential/i;
const isSecretName = (name) => SECRET_NAME_RE.test(String(name || ''));
const isMaskedValue = (value) => String(value || '') === SECRET_MASK_TEXT;
const secretKey = (kind, name = '') => `${kind}:${String(name || '').toLowerCase()}`;

export const DeviceApiRequestTab = ({
  form,
  change,
  setProperty,
  removeProperty,
  addProperty,
  setHeader,
  removeHeader,
  addHeader,
  isDarkMode,
  urlTouched,
  setUrlTouched,
  reportOnly,
  showTrainingTypeVars,
  showScanShiftVars,
  showParamExamAadhaar,
  examAadhaarKey,
  trainingTypeValue,
  setExamAadhaar,
  setAadhaarTypeField,
  missingVars,
  urlPreview,
  trustViewDownload,
  secretVisible,
  revealingSecret,
  toggleSecret,
  setForm,
  tokenVar,
  test,
  busy,
  blocker,
  loading,
  isEnrollmentRawTab,
  viewKey,
}) => (
  <div className="dv-api-panel" role="tabpanel" id="dv-api-panel-request" aria-labelledby="dv-api-tab-request">
    {!reportOnly && (
      <div className="dv-api-card">
        <div className="dv-api-cardhead">
          <h3>Endpoint</h3>
          <span className="sv-api-muted">Shared endpoint for Device Master report downloads.</span>
        </div>
        <div className="dv-api-urlbar">
          <div className={`dv-api-urlbar-method ${form.method === 'POST' ? 'is-post' : ''}`}>
            <DynamicDropdown
              variant="form"
              required
              isDarkMode={isDarkMode}
              options={METHOD_OPTIONS}
              value={form.method}
              onChange={(method) => change({ method })}
              minMenuWidth={100}
            />
          </div>
          <input
            type="url"
            aria-label="Request URL"
            spellCheck={false}
            placeholder="https://api.example.com/records"
            value={form.url}
            aria-invalid={urlTouched && !form.url}
            onBlur={() => setUrlTouched(true)}
            onChange={(e) => change({ url: e.target.value })}
          />
        </div>
        {urlTouched && !form.url && <small className="sv-api-status-error">Enter the URL to fetch from.</small>}
        {urlPreview?.resolved && (
          <p className="dv-api-resolved" title={urlPreview.resolved}>
            <span>Resolves to</span> {urlPreview.resolved}
          </p>
        )}
        {urlPreview?.headerToken && (
          <div className="dv-api-params">
            <span className="dv-api-params-label">Header</span>
            <span className="dv-api-param">
              <span className="dv-api-param-key">token</span>
              <span className="dv-api-param-val">••••</span>
            </span>
          </div>
        )}
        {urlPreview?.params.length > 0 && (
          <div className="dv-api-params">
            <span className="dv-api-params-label">Query params</span>
            {urlPreview.params.map(([name, value]) => (
              <span key={name} className="dv-api-param">
                <span className="dv-api-param-key">{name}</span>
                <span className="dv-api-param-val">{value === SECRET_MASK_TEXT || value === 'from login' ? '••••' : value}</span>
              </span>
            ))}
          </div>
        )}
        {form.method === 'POST' && (
          <label className="sv-api-field">
            <span>JSON body</span>
            <textarea rows={4} spellCheck={false} placeholder='{"page": 1}' value={form.body} onChange={(e) => change({ body: e.target.value })} />
          </label>
        )}
      </div>
    )}

    <div className="dv-api-card">
      <div className="dv-api-cardhead">
        <h3 className="sv-api-label">
          Variables
          <InfoTip>
            {reportOnly
              ? 'Usually only type (and optional shift/date). Token and endpoint come from Param. Use the eye on a masked secret to show its saved value.'
              : <>Named values for this API, like username, password, type, shift or date. Use them as {'{{NAME}}'} in the URL, login body, a header value or the data body. Secrets stay masked after save — click the eye to view.</>}
          </InfoTip>
        </h3>
        <span className="sv-api-muted">
          {showTrainingTypeVars
            ? 'Param exam Aadhaar → transactions; Non Aadhaar → biometric_enrollments (override strings below if needed). Only Param TS shifts are fetched.'
            : showScanShiftVars
              ? 'Enter the S1 and S2 TrustView shift ids. Fetch downloads biometric_enrollments for both with the Param token, then lists rolls that are in one shift and missing from the other.'
              : isEnrollmentRawTab(viewKey)
              ? 'Set currentshift to a Param shift id (blank/bank not allowed). Fetch always replaces the previous shift\u2019s raw rows in the shared enrollment store.'
              : reportOnly
                ? 'Inherits Param\u2019s currentshift by default (blank/bank on Param = all ES shifts; a shift id = that shift only). Add currentshift here to override for this report\u2019s manual fetch \u2014 blank/bank = all ES, or a shift id for one. Remove it to inherit Param again.'
                : trustViewDownload
                  ? 'Paste a TrustView token, then Save. Fetch data / Auto-Load from Token fills Param with every shift id, date, shift name, and ES/TS type for that token. currentshift stays a filter for report fetches (blank/bank = all ES).'
                  : form.method === 'GET'
                    ? 'Filled values are sent as query parameters, or use {{name}} anywhere.'
                    : 'Use {{name}} in the URL, body or headers.'}
        </span>
        <button type="button" className="dv-api-addbtn" onClick={addProperty}>
          <Plus size={14} /> Add
        </button>
      </div>
      {showParamExamAadhaar && (
        <div className="sv-api-field dv-api-aadhaar-select">
          <span>Exam · Aadhaar / Non Aadhaar</span>
          <DynamicDropdown
            variant="form"
            required
            isDarkMode={isDarkMode}
            options={AADHAAR_LABELS}
            value={AADHAAR_LABEL_BY_KEY[examAadhaarKey] || 'Non Aadhaar'}
            onChange={(label) => setExamAadhaar(AADHAAR_KEY_BY_LABEL[label] || 'non_aadhaar')}
          />
          <small className="sv-api-muted">
            Applies to this exam. Training uses it to pick which type to fetch.
          </small>
        </div>
      )}
      {showScanShiftVars && (
        <div className="dv-api-aadhaar-types">
          <span className="sv-api-label">S1 and S2 shift ids</span>
          <span className="sv-api-muted">
            Shift 1 is S1. Shift 2 is S2. Each centre shows rolls enrolled in S1 and not in S2, and rolls enrolled in S2 and not in S1.
          </span>
          {[
            { name: 'shift1', label: 'S1 shift id', placeholder: 'Param S1 shift code' },
            { name: 'shift2', label: 'S2 shift id', placeholder: 'Param S2 shift code' },
          ].map(({ name, label, placeholder }) => {
            const index = form.properties.findIndex(
              (p) => String(p?.name || '').trim().toLowerCase() === name,
            );
            const value = index >= 0 ? form.properties[index].value : '';
            return (
              <label className="sv-api-field" key={name}>
                <span>{label}</span>
                <input
                  aria-label={label}
                  spellCheck={false}
                  placeholder={placeholder}
                  value={value}
                  onChange={(e) => {
                    const nextValue = e.target.value;
                    if (index >= 0) {
                      setProperty(index, { value: nextValue });
                      return;
                    }
                    change({
                      properties: [...form.properties, { name, value: nextValue }],
                    });
                  }}
                />
              </label>
            );
          })}
        </div>
      )}
      {showTrainingTypeVars && (
        <div className="dv-api-aadhaar-types">
          <span className="sv-api-label">Fetch type variables</span>
          <span className="sv-api-muted">
            Param exam is {AADHAAR_LABEL_BY_KEY[examAadhaarKey]} → fetch type=
            {trainingTypeValue}
            {examAadhaarKey === 'aadhaar' ? ' (transactions)' : ' (biometric enrollments)'}
          </span>
          {[
            { key: 'aadhaar', label: 'Aadhaar type', placeholder: FALLBACK_AADHAAR_TYPES.aadhaar },
            { key: 'non_aadhaar', label: 'Non Aadhaar type', placeholder: FALLBACK_AADHAAR_TYPES.non_aadhaar },
          ].map(({ key: modeKey, label, placeholder }) => {
            const isActiveMode = examAadhaarKey === modeKey;
            const isTestingThis = busy === `test:${modeKey}`;
            return (
              <div className="sv-api-field" key={modeKey}>
                <span className="dv-api-aadhaar-label">
                  <span>{label}</span>
                  {isActiveMode && <span className="dv-api-active-pill">Active</span>}
                </span>
                <div className="dv-api-aadhaar-row">
                  <input
                    aria-label={label}
                    spellCheck={false}
                    placeholder={placeholder}
                    value={form.aadhaarTypes?.[modeKey] || ''}
                    onChange={(e) => setAadhaarTypeField(modeKey, e.target.value)}
                  />
                  <Button
                    icon={<FlaskConical size={14} />}
                    onClick={() => test(modeKey)}
                    disabled={loading || !!busy || !!blocker}
                  >
                    {isTestingThis ? 'Testing…' : 'Test request'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {form.properties.length === 0 && !showTrainingTypeVars ? (
        <button type="button" className="dv-api-empty" onClick={addProperty}>
          <Plus size={14} /> Add a variable such as type, shift or date
        </button>
      ) : (
        <div className="dv-api-table" role="table" aria-label="Variables">
          <div className="dv-api-pair dv-api-pair--head" role="row">
            <span role="columnheader">Name</span>
            <span role="columnheader">Value</span>
            <span />
          </div>
          {form.properties.map((p, i) => {
            const fromLogin = tokenVar && p.name.trim() === tokenVar;
            const nameLower = String(p.name || '').trim().toLowerCase();
            const hideTokenRow = reportOnly && nameLower === 'token';
            const hideTypeRow = showTrainingTypeVars && nameLower === 'type';
            const hideScanShiftRow =
              showScanShiftVars &&
              (nameLower === 'shift1' ||
                nameLower === 'shift2' ||
                nameLower === 'type' ||
                nameLower === 'currentshift' ||
                nameLower === 'current_shift');
            if (hideTokenRow || hideTypeRow || hideScanShiftRow) return null;
            const secretProp = !fromLogin && (isSecretName(p.name) || isMaskedValue(p.value));
            const propSecretKey = secretKey('property', p.name);
            const propVisible = !!secretVisible[propSecretKey];
            return (
              <div className="dv-api-pair" role="row" key={i}>
                <input aria-label="Variable name" placeholder="name" spellCheck={false} value={p.name} onChange={(e) => setProperty(i, { name: e.target.value })} />
                {secretProp ? (
                  <span className="dv-api-secret">
                    <input
                      aria-label="Variable value"
                      type={propVisible ? 'text' : 'password'}
                      placeholder="Value"
                      value={p.value}
                      autoComplete="off"
                      onChange={(e) => setProperty(i, { value: e.target.value })}
                    />
                    <button
                      type="button"
                      className="dv-api-secret-btn"
                      disabled={!p.name.trim() || revealingSecret === propSecretKey}
                      onClick={() =>
                        toggleSecret('property', p.name, p.value, (value) =>
                          setForm((f) => ({
                            ...f,
                            properties: f.properties.map((row, idx) => (idx === i ? { ...row, value } : row)),
                          })),
                        )
                      }
                      aria-label={propVisible ? `Hide ${p.name || 'value'}` : `Show ${p.name || 'value'}`}
                      aria-pressed={propVisible}
                    >
                      {propVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </span>
                ) : (
                  <input
                    aria-label="Variable value"
                    placeholder={fromLogin ? 'Filled by login on each run' : 'Value'}
                    value={fromLogin ? '' : p.value}
                    disabled={fromLogin}
                    autoComplete="off"
                    onChange={(e) => setProperty(i, { value: e.target.value })}
                  />
                )}
                <button type="button" className="dv-api-del" onClick={() => removeProperty(i)} aria-label={`Remove variable ${p.name}`}>
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {missingVars.length > 0 && (
        <small className="sv-api-status-error">
          Used but not defined: {missingVars.map((v) => `{{${v}}}`).join(', ')}. Add {missingVars.length === 1 ? 'it' : 'them'}, or the request will fail.
        </small>
      )}
    </div>

    {!reportOnly && (
      <div className="dv-api-card">
        <div className="dv-api-cardhead">
          <h3 className="sv-api-label">
            Headers
            <InfoTip>Saved values are hidden after saving. Use the eye to show one, or leave the mask to keep it.</InfoTip>
          </h3>
          <span className="sv-api-muted">Optional, e.g. Authorization: Bearer {'{{token}}'}.</span>
          <button type="button" className="dv-api-addbtn" onClick={addHeader}>
            <Plus size={14} /> Add
          </button>
        </div>
        {form.headers.length > 0 && (
          <div className="dv-api-table" role="table" aria-label="Headers">
            <div className="dv-api-pair dv-api-pair--head" role="row">
              <span role="columnheader">Header</span>
              <span role="columnheader">Value</span>
              <span />
            </div>
            {form.headers.map((h, i) => {
              const headerSecret = isMaskedValue(h.value) || !!secretVisible[secretKey('header', h.name)];
              const headerKey = secretKey('header', h.name);
              const headerVisible = !!secretVisible[headerKey];
              return (
                <div className="dv-api-pair" role="row" key={i}>
                  <input aria-label="Header name" placeholder="Authorization" spellCheck={false} value={h.name} onChange={(e) => setHeader(i, { name: e.target.value })} />
                  {headerSecret ? (
                    <span className="dv-api-secret">
                      <input
                        aria-label="Header value"
                        type={headerVisible ? 'text' : 'password'}
                        placeholder="Bearer {{token}}"
                        value={h.value}
                        autoComplete="off"
                        onChange={(e) => setHeader(i, { value: e.target.value })}
                      />
                      <button
                        type="button"
                        className="dv-api-secret-btn"
                        disabled={!h.name.trim() || revealingSecret === headerKey}
                        onClick={() =>
                          toggleSecret('header', h.name, h.value, (value) =>
                            setForm((f) => ({
                              ...f,
                              headers: f.headers.map((row, idx) => (idx === i ? { ...row, value } : row)),
                            })),
                          )
                        }
                        aria-label={headerVisible ? `Hide ${h.name || 'header'}` : `Show ${h.name || 'header'}`}
                        aria-pressed={headerVisible}
                      >
                        {headerVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </span>
                  ) : (
                    <input
                      aria-label="Header value"
                      placeholder="Bearer {{token}}"
                      value={h.value}
                      autoComplete="off"
                      onChange={(e) => setHeader(i, { value: e.target.value })}
                    />
                  )}
                  <button type="button" className="dv-api-del" onClick={() => removeHeader(i)} aria-label={`Remove header ${h.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    )}
  </div>
);

