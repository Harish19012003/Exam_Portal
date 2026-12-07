import React from 'react';
import { Layers } from 'lucide-react';
import { Section } from './DeviceApiModal.parts';
import { DynamicDropdown } from '../components/DynamicData';
import {
  DEVICE_BULK_FETCH_TARGETS,
  deviceBulkFetchSubtitle,
  deviceBulkFetchTitle,
} from '@exam-view/shared';
import { FETCH_MODE_LABELS, FETCH_MODE_OPTIONS } from './DeviceApiModal.constants';

export const DeviceApiReportsTab = ({
  isDarkMode,
  bulkMode,
  setBulkMode,
  bulkSelected,
  toggleBulkTarget,
  setAllBulkTargets,
  bulkProgress,
  bulkResults,
}) => (
  <div role="tabpanel" id="dv-api-panel-reports" aria-labelledby="dv-api-tab-reports">
    <Section
      icon={Layers}
      title="Fetch reports"
      hint="Run TrustView fetches for multiple Device Master stores from Param — no need to open each tab."
      tip={
        <>
          Listed by TrustView fetch type (e.g. centre, transactions). Each item syncs into its Device Master
          store. Stats Center / Oprsummary / Sync Pending / CSR follow Param’s currentshift (blank/bank =
          all ES; shift id = that shift only) unless that report added its own currentshift. Transactions /
          Biometric need a filled currentshift and always replace. Training uses Param Aadhaar / Non
          Aadhaar to pick type (TS shifts only).
        </>
      }
      action={
        <div className="dv-bulk-select-actions">
          <button type="button" className="sv-api-chip" onClick={() => setAllBulkTargets(true)}>
            Select all
          </button>
          <button type="button" className="sv-api-chip" onClick={() => setAllBulkTargets(false)}>
            Clear
          </button>
        </div>
      }
    >
      <div className="sv-api-field" style={{ marginBottom: 12, maxWidth: 320 }}>
        <span>When fetching selected</span>
        <DynamicDropdown
          variant="form"
          required
          isDarkMode={isDarkMode}
          options={FETCH_MODE_LABELS}
          value={FETCH_MODE_OPTIONS.find((o) => o.value === bulkMode)?.label || FETCH_MODE_LABELS[0]}
          onChange={(label) => {
            const next = FETCH_MODE_OPTIONS.find((o) => o.label === label);
            if (next) setBulkMode(next.value);
          }}
          minMenuWidth={280}
        />
      </div>

      <div className="dv-bulk-list" role="group" aria-label="Reports to fetch">
        {DEVICE_BULK_FETCH_TARGETS.map((target) => {
          const checked = Boolean(bulkSelected[target.id]);
          const title = deviceBulkFetchTitle(target);
          const subtitle = deviceBulkFetchSubtitle(target);
          return (
            <label key={target.id} className={`dv-bulk-row ${checked ? 'is-checked' : ''}`}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleBulkTarget(target.id)}
                aria-label={title}
              />
              <span className="dv-bulk-row-text">
                <strong>{title}</strong>
                {subtitle ? <small className="sv-api-muted">{subtitle}</small> : null}
                <small className="sv-api-muted">{target.collection}</small>
              </span>
            </label>
          );
        })}
      </div>

      {bulkProgress ? (
        <small className="sv-api-muted" role="status">
          {bulkProgress}
        </small>
      ) : null}

      {bulkResults.length > 0 && (
        <div className="dv-bulk-results" role="status">
          {bulkResults.map((r) => (
            <div key={r.id} className={`dv-bulk-result ${r.ok ? 'is-ok' : 'is-fail'}`}>
              <strong>{r.label}</strong>
              {r.ok ? (
                <span>
                  imported {r.imported}
                  {r.skipped ? `, skipped ${r.skipped}` : ''}
                  {r.removed ? `, removed ${r.removed}` : ''}
                  {r.collection ? ` → ${r.collection}` : ''}
                </span>
              ) : (
                <span>{r.message}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  </div>
);