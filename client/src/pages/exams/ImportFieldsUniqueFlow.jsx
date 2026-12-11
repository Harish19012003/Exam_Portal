import React from 'react';
import { ArrowDown, ArrowUp, Plus, Search, Trash2 } from 'lucide-react';
import {
  UNIQUE_ROW_AGGREGATE_OPS,
  UNIQUE_ROW_WHERE_OPS,
  uniqueRowKeysLabel,
} from './examUniqueRows';
import { SearchableSelect } from './SearchableSelect';
import { CalcFieldPicker } from './CalcFieldPicker';
import { formulaForWhereKey, newAggregateRule } from './importFieldsFromTabModalLabels';

export function ImportFieldsUniqueFlow(props) {
  const {
    uniquePanelRef,
    sourceListFields,
    sourceFields,
    loading,
    srcQuery,
    setSrcQuery,
    selectedOrder,
    sumSourceKeys,
    addUniqueKey,
    addSumFor,
    currentKeys,
    uniqueKeyAddOptions,
    aggregateRules,
    setAggregateRules,
    incompleteAggregateIds,
    patchAggregateRule,
    sourceFieldOptions,
    targetFieldOptions,
    whereFieldOptions,
    currentFields,
    movePart,
    removeUniqueKey,
    uniqueKeysPreview,
  } = props;
  const srcQ = String(srcQuery || '').trim().toLowerCase();
  return (
          <div className="import-fields-unique-split">
            <aside className="import-fields-src" aria-label="Source columns">
              <div className="import-fields-src-head">
                <span className="import-fields-src-title">Source columns</span>
                <span className="import-fields-src-count">{sourceListFields.length} of {sourceFields.length}</span>
              </div>
              <label className="import-fields-src-search">
                <Search size={14} aria-hidden="true" />
                <input
                  type="search"
                  value={srcQuery}
                  onChange={(e) => setSrcQuery(e.target.value)}
                  placeholder="Search columns…"
                  aria-label="Search source columns"
                  autoComplete="off"
                />
              </label>
              <ul className="import-fields-src-list">
                {loading ? (
                  <li className="import-fields-empty">Loading…</li>
                ) : sourceListFields.length === 0 ? (
                  <li className="import-fields-empty">{srcQ ? 'No columns match.' : 'No columns.'}</li>
                ) : (
                  sourceListFields.map((f) => {
                    const isKey = selectedOrder.includes(f.key);
                    const isSum = sumSourceKeys.has(f.key);
                    return (
                      <li key={f.key} className={`import-fields-src-row${isKey ? ' is-key' : ''}${isSum ? ' is-sum' : ''}`}>
                        <span className="import-fields-src-name">
                          <span className="import-fields-src-label">{f.label || f.key}</span>
                          <code>{f.key}</code>
                        </span>
                        <span className="import-fields-src-actions">
                          <button
                            type="button"
                            className={`import-fields-src-btn${isKey ? ' is-on' : ''}`}
                            disabled={isKey}
                            onClick={() => addUniqueKey(f.key)}
                            title={isKey ? 'Already a unique key' : 'Add as unique key'}
                            aria-label={`Add ${f.label || f.key} as unique key`}
                          >
                            {isKey ? 'Key ✓' : '+ Key'}
                          </button>
                          <button
                            type="button"
                            className={`import-fields-src-btn${isSum ? ' is-on' : ''}`}
                            onClick={() => addSumFor(f.key)}
                            title="Add a Sum calculation for this column"
                            aria-label={`Add Sum of ${f.label || f.key}`}
                          >
                            {isSum ? 'Sum ✓' : '+ Sum'}
                          </button>
                        </span>
                      </li>
                    );
                  })
                )}
              </ul>
            </aside>
          <div className="import-fields-unique-flow" ref={uniquePanelRef}>
            <section className="import-fields-step" aria-labelledby="import-unique-keys-heading">
              <header className="import-fields-step-head">
                <span className="import-fields-step-badge">1</span>
                <div className="import-fields-step-titles">
                  <h3 id="import-unique-keys-heading" className="import-fields-step-title">
                    Group by (unique keys)
                  </h3>
                  <p className="import-fields-step-hint">
                    One row per combination (e.g. State · City · Vendor). Put sums in Calculations.
                  </p>
                </div>
              </header>
              {loading ? (
                <p className="import-fields-empty">Loading…</p>
              ) : (
                <>
                  <div className="import-fields-parts" role="list" aria-label="Unique key order">
                    {!selectedOrder.length ? (
                      <p className="import-fields-skip">No keys yet — add State, City, Vendor Name, etc.</p>
                    ) : (
                      selectedOrder.map((key, index) => {
                        const field = sourceFields.find((f) => f.key === key);
                        return (
                          <div key={key} className="import-fields-part" role="listitem">
                            <span className="import-fields-part-index" aria-hidden="true">
                              {index + 1}
                            </span>
                            <span className="import-fields-part-label">
                              {field?.label || key}
                              <code>{key}</code>
                              {currentKeys.has(key) ? (
                                <span className="import-fields-badge on-page">on page</span>
                              ) : null}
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
                              <button
                                type="button"
                                className="import-fields-part-btn"
                                onClick={() => removeUniqueKey(key)}
                                aria-label={`Remove ${field?.label || key} from unique keys`}
                                title="Remove from unique keys"
                              >
                                <Trash2 size={14} />
                              </button>
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="import-fields-add-key">
                    <SearchableSelect
                      ariaLabel="Add unique key field"
                      value=""
                      portal
                      onChange={(key) => addUniqueKey(key)}
                      options={uniqueKeyAddOptions}
                      searchPlaceholder="Add unique key field…"
                      placeholder="Add unique key field…"
                    />
                  </div>
                  {uniqueKeysPreview ? (
                    <p className="import-fields-key-preview">
                      Key: <strong>{uniqueKeysPreview}</strong>
                    </p>
                  ) : null}
                </>
              )}
            </section>

            <section className="import-fields-step is-calc" aria-labelledby="import-unique-calc-heading">
              <header className="import-fields-step-head">
                <span className="import-fields-step-badge">2</span>
                <div className="import-fields-step-titles">
                  <h3 id="import-unique-calc-heading" className="import-fields-step-title">
                    Calculations
                  </h3>
                  <p className="import-fields-step-hint">
                    Map Count / Sum onto this page. Optional Where filters matching rows.
                  </p>
                </div>
                <div className="import-fields-agg-actions">
                  <button
                    type="button"
                    className="import-fields-agg-add"
                    onClick={() => setAggregateRules((prev) => [...prev, newAggregateRule('count')])}
                  >
                    <Plus size={14} />
                    Count
                  </button>
                  <button
                    type="button"
                    className="import-fields-agg-add"
                    onClick={() => setAggregateRules((prev) => [...prev, newAggregateRule('sum')])}
                  >
                    <Plus size={14} />
                    Sum
                  </button>
                </div>
              </header>

              {!aggregateRules.length ? (
                <p className="import-fields-skip">
                  Optional — e.g. Count where Mock Done = Yes, or Sum of Final Mock.
                </p>
              ) : (
                <div className="import-fields-calc-list" role="list" aria-label="Calculation mappings">
                  <div className="import-fields-calc-head" aria-hidden="true">
                    <span>Type</span>
                    <span>Sum of (from source)</span>
                    <span>Write to (this page)</span>
                    <span />
                  </div>
                  {aggregateRules.map((rule) => {
                    const whereOp = rule.whereOp || 'eq';
                    const needsWhereValue = whereOp === 'eq' || whereOp === 'neq';
                    const rowIncomplete = incompleteAggregateIds.has(rule.id);
                    const missingSumOf =
                      rule.op === 'sum' && !String(rule.sourceKey || '').trim();
                    const missingTarget = !String(rule.targetKey || '').trim();
                    return (
                      <div
                        key={rule.id}
                        className={`import-fields-agg-row is-mapped${rowIncomplete ? ' is-incomplete' : ''}`}
                        role="listitem"
                      >
                        <div className="import-fields-agg-main">
                          <div className="import-fields-agg-cell is-type">
                          <span className="import-fields-agg-cap">Type</span>
                          <SearchableSelect
                            ariaLabel="Result type"
                            value={rule.op}
                            searchThreshold={99}
                            portal
                            onChange={(op) =>
                              patchAggregateRule(rule.id, {
                                op,
                                sourceKey: op === 'sum' ? rule.sourceKey : '',
                              })
                            }
                            options={UNIQUE_ROW_AGGREGATE_OPS.map((o) => ({
                              value: o.value,
                              label: o.label,
                            }))}
                          />
                          </div>
                          <div className={`import-fields-agg-cell is-source${missingSumOf ? ' is-missing' : ''}`}>
                          <span className="import-fields-agg-cap">Sum of</span>
                          {rule.op === 'sum' ? (
                            <CalcFieldPicker
                              ariaLabel="Source field to sum"
                              value={rule.sourceKey}
                              onChange={(sourceKey) => patchAggregateRule(rule.id, { sourceKey })}
                              options={sourceFieldOptions}
                              searchPlaceholder="Search source… e.g. mock"
                              placeholder="Sum of… (required)"
                            />
                          ) : (
                            <span className="import-fields-calc-na">— (row count)</span>
                          )}
                          </div>
                          <button
                            type="button"
                            className="import-fields-part-btn import-fields-agg-remove"
                            onClick={() =>
                              setAggregateRules((prev) => prev.filter((r) => r.id !== rule.id))
                            }
                            aria-label="Remove calculation"
                            title="Remove calculation"
                          >
                            <Trash2 size={14} />
                          </button>
                          <div className={`import-fields-agg-cell is-target${missingTarget ? ' is-missing' : ''}`}>
                          <span className="import-fields-agg-cap">Write to (this page)</span>
                          <CalcFieldPicker
                            ariaLabel="Target field on this page"
                            value={rule.targetKey}
                            onChange={(targetKey) => patchAggregateRule(rule.id, { targetKey })}
                            options={targetFieldOptions}
                            allowOrphanValue={false}
                            searchPlaceholder="Search this page…"
                            placeholder="Write to… (required)"
                          />
                          </div>
                        </div>
                        {rowIncomplete ? (
                          <p className="import-fields-agg-row-error" role="alert">
                            {missingSumOf
                              ? 'Pick “Sum of” (e.g. Max all day), or remove this Sum with the trash icon.'
                              : 'Pick “Write to” on this page, or remove this calculation.'}
                          </p>
                        ) : null}
                        <div className="import-fields-agg-where">
                          <span className="import-fields-agg-where-label">Only rows where</span>
                          <CalcFieldPicker
                            ariaLabel="Condition field"
                            value={rule.whereKey || ''}
                            allowClear
                            onChange={(whereKey) =>
                              patchAggregateRule(rule.id, {
                                whereKey,
                                whereOp: whereKey ? rule.whereOp || 'eq' : 'eq',
                                whereValue: whereKey ? rule.whereValue || '' : '',
                                whereFormula: whereKey
                                  ? formulaForWhereKey(whereKey, currentFields, sourceFields)
                                  : '',
                              })
                            }
                            options={whereFieldOptions}
                            searchPlaceholder="Search condition field…"
                            placeholder="Any row (no filter)"
                          />
                          <SearchableSelect
                            ariaLabel="Condition operator"
                            value={whereOp}
                            searchThreshold={99}
                            portal
                            disabled={!rule.whereKey}
                            onChange={(nextOp) =>
                              patchAggregateRule(rule.id, {
                                whereOp: nextOp,
                                whereValue:
                                  nextOp === 'eq' || nextOp === 'neq' ? rule.whereValue || '' : '',
                              })
                            }
                            options={UNIQUE_ROW_WHERE_OPS.map((o) => ({
                              value: o.value,
                              label: o.label,
                            }))}
                          />
                          {needsWhereValue ? (
                            <input
                              type="text"
                              className="import-fields-agg-where-value"
                              aria-label="Condition value"
                              placeholder="Value… e.g. Yes"
                              value={rule.whereValue || ''}
                              disabled={!rule.whereKey}
                              onChange={(e) =>
                                patchAggregateRule(rule.id, { whereValue: e.target.value })
                              }
                            />
                          ) : (
                            <span className="import-fields-calc-na is-where-na">—</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {!targetFieldOptions.length ? (
                <p className="import-fields-skip">
                  Add the result columns on this page first (Bulk add → number fields such as Tab Sent),
                  then map Write to here. Calculations only write into real columns on this page.
                </p>
              ) : null}
            </section>
          </div>
          </div>
  );
}
