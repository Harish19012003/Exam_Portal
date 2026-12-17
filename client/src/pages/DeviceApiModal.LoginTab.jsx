/**
 * DeviceApiModal.LoginTab.jsx
 * ───────────────────────────
 * Login-first tab panel extracted from DeviceApiModal.jsx.
 * Pure presentational; all state and handlers come from props.
 */
import React from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound } from 'lucide-react';
import { DynamicDropdown } from '../components/DynamicData';
import { InfoTip, Section, Switch } from './DeviceApiModal.parts';

const DEFAULT_LOGIN_BODY = '{"username":"{{username}}","password":"{{password}}"}';
const EMPTY_AUTH = {
  enabled: false,
  url: '',
  method: 'POST',
  headers: [],
  body: '{"username":"{{username}}","password":"{{password}}"}',
  username: '',
  password: '',
  tokenPath: 'token',
  tokenProperty: 'token',
};
const METHOD_OPTIONS = ['GET', 'POST'];
const secretKey = (kind, name = '') => `${kind}:${String(name || '').toLowerCase()}`;

export const DeviceApiLoginTab = ({
  auth,
  changeAuth,
  isDarkMode,
  loginUrlTouched,
  setLoginUrlTouched,
  loginBodyError,
  secretVisible,
  revealingSecret,
  toggleSecret,
  setForm,
  tokenVar,
  trustViewDownload,
  form,
}) => (
  <div role="tabpanel" id="dv-api-panel-login" aria-labelledby="dv-api-tab-login">
    <Section
      icon={KeyRound}
      title="Login first"
      hint={auth.enabled ? 'Gets a fresh token before every fetch.' : 'Off: the request uses the saved variables as they are.'}
      tip={
        <>
          Before each Test / Fetch / scheduled run, the server calls this login URL, reads the token from the
          response, and saves it as the variable named below. TrustView’s browser login often uses a captcha, so
          Login first may fail — in that case paste a fresh token from TrustView (Network → exceldownload →
          header <code>token</code>) into Variables, then Save. Toggle Login first ON and Save if your login URL
          works without captcha.
        </>
      }
      action={<Switch label="Login first" checked={auth.enabled} onChange={(enabled) => changeAuth({ enabled })} />}
    >
      {auth.enabled && (
        <>
          <div className="sv-api-row sv-api-row--fields">
            <div className="sv-api-field sv-api-method">
              <span>Method</span>
              <DynamicDropdown
                variant="form"
                required
                isDarkMode={isDarkMode}
                options={METHOD_OPTIONS}
                value={auth.method || 'POST'}
                onChange={(method) => changeAuth({ method })}
                minMenuWidth={100}
              />
            </div>
            <label className="sv-api-field sv-api-grow">
              <span>Login URL</span>
              <input
                type="url"
                placeholder="https://example.com/api/auth/login"
                value={auth.url}
                aria-invalid={loginUrlTouched && !auth.url}
                onBlur={() => setLoginUrlTouched(true)}
                onChange={(e) => changeAuth({ url: e.target.value })}
              />
              {loginUrlTouched && !auth.url && <small className="sv-api-status-error">Enter the login URL.</small>}
            </label>
          </div>

          <div className="dv-api-grid2">
            <label className="sv-api-field">
              <span>Username</span>
              <input
                placeholder="Login username"
                autoComplete="off"
                value={auth.username || ''}
                onChange={(e) => changeAuth({ username: e.target.value })}
              />
            </label>
            <label className="sv-api-field">
              <span>Password</span>
              <span className="dv-api-secret">
                <input
                  type={secretVisible[secretKey('auth.password')] ? 'text' : 'password'}
                  placeholder="Login password"
                  autoComplete="new-password"
                  value={auth.password || ''}
                  onChange={(e) => changeAuth({ password: e.target.value })}
                />
                <button
                  type="button"
                  className="dv-api-secret-btn"
                  disabled={revealingSecret === secretKey('auth.password')}
                  onClick={() =>
                    toggleSecret('auth.password', 'password', auth.password, (value) =>
                      setForm((f) => ({ ...f, auth: { ...EMPTY_AUTH, ...f.auth, password: value } })),
                    )
                  }
                  aria-label={secretVisible[secretKey('auth.password')] ? 'Hide password' : 'Show password'}
                  aria-pressed={!!secretVisible[secretKey('auth.password')]}
                >
                  {secretVisible[secretKey('auth.password')] ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>
          </div>

          {(auth.method || 'POST') === 'POST' && (
            <label className="sv-api-field">
              <span className="dv-api-labelrow">
                <span className="sv-api-label">
                  Request body (JSON)
                  <InfoTip>
                    Sent to the login URL. {'{{username}}'} and {'{{password}}'} are replaced with the values above;
                    any other {'{{name}}'} comes from Variables.
                  </InfoTip>
                </span>
                {auth.body !== DEFAULT_LOGIN_BODY && (
                  <button type="button" className="dv-api-link" onClick={() => changeAuth({ body: DEFAULT_LOGIN_BODY })}>
                    Use default
                  </button>
                )}
              </span>
              <textarea
                rows={2}
                spellCheck={false}
                placeholder={DEFAULT_LOGIN_BODY}
                value={auth.body}
                aria-invalid={!!loginBodyError}
                onChange={(e) => changeAuth({ body: e.target.value })}
              />
              {loginBodyError && <small className="sv-api-status-error">{loginBodyError}</small>}
            </label>
          )}

          <div className="dv-api-token-panel">
            <span className="dv-api-token-title">From the login response</span>
            <div className="dv-api-token">
              <label className="sv-api-field">
                <span className="sv-api-label">
                  Read token at
                  <InfoTip>Where the token sits in the login JSON, such as token or data.token.</InfoTip>
                </span>
                <input placeholder="token" spellCheck={false} value={auth.tokenPath} onChange={(e) => changeAuth({ tokenPath: e.target.value })} />
              </label>
              <ArrowRight size={16} className="dv-api-token-arrow" aria-hidden="true" />
              <label className="sv-api-field">
                <span>Save as variable</span>
                <span className="dv-api-affix">
                  <span aria-hidden="true">{'{{'}</span>
                  <input
                    placeholder="token"
                    spellCheck={false}
                    value={auth.tokenProperty}
                    onChange={(e) => changeAuth({ tokenProperty: e.target.value })}
                  />
                  <span aria-hidden="true">{'}}'}</span>
                </span>
              </label>
            </div>
            <small className="sv-api-muted">
              {trustViewDownload
                ? `Sent as the token header on the download request, not as ?${tokenVar || 'token'}=.`
                : form.method === 'GET'
                  ? `Sent with the request as ?${tokenVar || 'token'}=…, or place {{${tokenVar || 'token'}}} in the URL or a header yourself.`
                  : `Place {{${tokenVar || 'token'}}} in the request URL, body or a header.`}
            </small>
          </div>
        </>
      )}
    </Section>
  </div>
);
