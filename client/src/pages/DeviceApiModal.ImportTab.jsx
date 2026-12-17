import React from 'react';
import { Database } from 'lucide-react';
import { InfoTip, Section } from './DeviceApiModal.parts';
import { DynamicDropdown } from '../components/DynamicData';
import { FETCH_MODE_LABELS, FETCH_MODE_OPTIONS } from './DeviceApiModal.constants';

export const DeviceApiImportTab = ({
  form,
  change,
  isDarkMode,
  forceReplaceOnFetch,
  showTrainingTypeVars,
}) => (
  <div role="tabpanel" id="dv-api-panel-import" aria-labelledby="dv-api-tab-import">
    <Section icon={Database} title="Import" hint="How the response becomes Device Master rows.">
      <div className="sv-api-row sv-api-row--fields">
        <label className="sv-api-field sv-api-grow">
          <span className="sv-api-label">
            Data path (optional)
            <InfoTip>Where the list of records sits in the response, such as data.items. Leave empty if the response is the list.</InfoTip>
          </span>
          <input placeholder="data.items" value={form.dataPath} onChange={(e) => change({ dataPath: e.target.value })} />
        </label>
        <div className="sv-api-field sv-api-grow">
          <span>When fetching</span>
          {forceReplaceOnFetch ? (
            <>
              <input readOnly value="Replace all existing rows" aria-label="When fetching" />
              <small className="sv-api-muted">
                {showTrainingTypeVars
                  ? 'Training always replaces summary rows after fetching each Param TS shift.'
                  : 'Enrollment / Failed Reason always replace the previous current-shift raw data.'}
              </small>
            </>
          ) : (
            <DynamicDropdown
              variant="form"
              required
              isDarkMode={isDarkMode}
              options={FETCH_MODE_LABELS}
              value={FETCH_MODE_OPTIONS.find((o) => o.value === form.mode)?.label || FETCH_MODE_LABELS[0]}
              onChange={(label) => {
                const next = FETCH_MODE_OPTIONS.find((o) => o.label === label);
                if (next) change({ mode: next.value });
              }}
              minMenuWidth={280}
            />
          )}
        </div>
      </div>
    </Section>
  </div>
);