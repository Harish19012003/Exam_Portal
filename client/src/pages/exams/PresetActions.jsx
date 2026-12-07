import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';

/**
 * How an admin gives a center list its fields: the preset for the exam's service, any other preset,
 * or (when `onStartBlank` is given) an empty list. Nothing is loaded until one of these is pressed.
 */
export const PresetActions = ({ presets, matched, busy, onLoad, onStartBlank }) => {
  const [picked, setPicked] = useState('');
  const otherPresets = matched ? presets.filter((p) => p.id !== matched.id) : presets;
  const chosen = otherPresets.find((p) => p.id === picked);
  const presetOptions = otherPresets.map((p) => ({
    value: p.id,
    label: `${p.name} · ${p.serviceValue} (${p.fieldCount} fields)`,
  }));

  return (
    <div className="exam-explore-preset-actions">
      {matched && (
        <div className="exam-explore-preset-rec">
          <div className="exam-explore-preset-rec-top">
            <span className="exam-explore-preset-rec-badge">
              <Sparkles size={12} strokeWidth={2.25} aria-hidden="true" />
              Recommended
            </span>
            <span className="exam-explore-preset-rec-count">{matched.fieldCount} fields</span>
          </div>
          <div className="exam-explore-preset-rec-body">
            <p
              className="exam-explore-preset-rec-name"
              title={`Matches this exam’s service “${matched.serviceValue}”`}
            >
              {matched.name || matched.serviceValue}
            </p>
          </div>
          <button
            type="button"
            className="exam-explore-create"
            onClick={() => onLoad(matched)}
            disabled={busy}
          >
            {busy ? 'Loading…' : 'Load preset'}
          </button>
        </div>
      )}

      {/* With a recommended preset the picker is hidden; it stays when nothing matches so a preset can still be chosen. */}
      {!matched && otherPresets.length > 0 && (
        <div className="exam-explore-preset-other">
          <div className="exam-explore-preset-other-row">
            <SearchableSelect
              className="exam-explore-preset-select"
              value={picked}
              options={presetOptions}
              onChange={setPicked}
              placeholder={matched ? 'Or choose another preset…' : 'Choose a preset…'}
              searchPlaceholder="Search by name or service…"
              searchThreshold={1}
              portal
              disabled={busy}
              ariaLabel="Choose a preset to load"
            />
            <button
              type="button"
              className="exam-explore-create secondary"
              onClick={() => chosen && onLoad(chosen)}
              disabled={busy || !chosen}
            >
              Load
            </button>
          </div>
        </div>
      )}

      {onStartBlank && (
        <button
          type="button"
          className="exam-explore-start-blank"
          onClick={onStartBlank}
          disabled={busy}
        >
          Start blank — build fields yourself
        </button>
      )}
    </div>
  );
};
