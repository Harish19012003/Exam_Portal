import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { CENTER_CODE_KEY } from '@exam-view/shared';
import { COMBINE_SEPARATORS } from './examCombinedFields';
import { SearchableSelect } from './SearchableSelect';
import { pageLabel } from './importFieldsFromTabModalLabels';

export function ImportFieldsStandardBody(props) {
  const {
    loading,
    presetMode,
    sourcesEmptyHint,
    presetSources,
    sourceView,
    sourceFields,
    listFields,
    q,
    currentKeys,
    combineMode,
    setCombineMode,
    setUniqueMode,
    selected,
    toggle,
    selectedOrder,
    alreadyHere,
    combineLabel,
    setCombineLabel,
    separatorChoice,
    setSeparatorChoice,
    setCombineSeparator,
    combineSeparator,
    movePart,
    sourceHomeView,
  } = props;
  return (
          <div className="import-fields-body">
            <div className="import-fields-list" role="group" aria-label="Fields to import">
              {loading ? (
                <p className="import-fields-empty">Loading…</p>
              ) : !sourceFields.length ? (
                <p className="import-fields-empty">
                  {presetMode
                    ? (sourcesEmptyHint && !(presetSources || []).some((p) => (p.fields || []).length)
                      ? sourcesEmptyHint
                      : 'That preset has no fields yet.')
                    : `“${pageLabel(sourceView)}” has no fields yet.`}
                </p>
              ) : !listFields.length ? (
                <p className="import-fields-empty">
                  {q ? 'No fields match your search.' : 'No fields to show.'}
                </p>
              ) : (
                listFields.map((f) => {
                  const onPage = currentKeys.has(f.key);
                  const willRename = !combineMode && onPage && f.key !== CENTER_CODE_KEY;
                  return (
                    <label key={f.key} className="import-fields-row">
                      <input
                        type="checkbox"
                        checked={selected.has(f.key)}
                        onChange={() => toggle(f.key)}
                        disabled={!combineMode && onPage && f.key === CENTER_CODE_KEY}
                      />
                      <span className="import-fields-label">{f.label || f.key}</span>
                      <code className="import-fields-key">{f.key}</code>
                      {f.key === CENTER_CODE_KEY && <span className="import-fields-badge">shared key</span>}
                      {willRename && (
                        <span
                          className="import-fields-badge on-page"
                          title="Key already used — import will prefix the key from the source name"
                        >
                          rename key
                        </span>
                      )}
                      {combineMode && selected.has(f.key) && (
                        <span className="import-fields-ord">#{selectedOrder.indexOf(f.key) + 1}</span>
                      )}
                    </label>
                  );
                })
              )}
              {!combineMode && alreadyHere.length > 0 && (
                <p className="import-fields-skip">
                  <strong>rename key</strong> keeps your label; key gets a source prefix (e.g.{' '}
                  <code>frisking_vendor_name</code>).
                </p>
              )}
            </div>

            {selectedOrder.length >= 2 && (
              <div className="import-fields-combine">
                <label className="import-fields-combine-toggle">
                  <input
                    type="checkbox"
                    checked={combineMode}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setCombineMode(on);
                      if (on) setUniqueMode(false);
                    }}
                  />
                  <span>Combine into one column</span>
                </label>
                {combineMode && (
                  <>
                    <label className="import-fields-source">
                      <span>Combined column name</span>
                      <input
                        type="text"
                        value={combineLabel}
                        onChange={(e) => setCombineLabel(e.target.value)}
                        placeholder="e.g. Center address"
                        maxLength={120}
                      />
                    </label>
                    <div className="import-fields-source">
                      <span>Separator</span>
                      <SearchableSelect
                        ariaLabel="Separator"
                        value={separatorChoice}
                        searchThreshold={99}
                        onChange={(id) => {
                          setSeparatorChoice(id);
                          const preset = COMBINE_SEPARATORS.find((o) => o.id === id);
                          setCombineSeparator(preset ? preset.value : '');
                        }}
                        options={[
                          ...COMBINE_SEPARATORS.map((o) => ({ value: o.id, label: o.label })),
                          { value: 'custom', label: 'Custom…' },
                        ]}
                      />
                    </div>
                    {separatorChoice === 'custom' && (
                      <label className="import-fields-source">
                        <span>Custom separator</span>
                        <input
                          type="text"
                          value={combineSeparator}
                          onChange={(e) => setCombineSeparator(e.target.value)}
                          placeholder="e.g.  ::  or  →"
                          maxLength={12}
                          autoFocus
                        />
                      </label>
                    )}
                    <div className="import-fields-parts" role="list" aria-label="Join order">
                      <span className="import-fields-parts-label">Join order</span>
                      {selectedOrder.map((key, index) => {
                        const field = sourceFields.find((f) => f.key === key);
                        return (
                          <div key={key} className="import-fields-part" role="listitem">
                            <span className="import-fields-part-label">
                              {field?.label || key}
                              <code>{key}</code>
                            </span>
                            <span className="import-fields-part-actions">
                              <button
                                type="button"
                                className="import-fields-part-btn"
                                disabled={index === 0}
                                onClick={() => movePart(key, -1)}
                                aria-label={`Move ${field?.label || key} up`}
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                className="import-fields-part-btn"
                                disabled={index === selectedOrder.length - 1}
                                onClick={() => movePart(key, 1)}
                                aria-label={`Move ${field?.label || key} down`}
                              >
                                <ArrowDown size={14} />
                              </button>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="import-fields-skip">
                      Only the combined column is added — source columns stay on {pageLabel(sourceHomeView)}.
                      Empty parts are skipped at display time.
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
  );
}
