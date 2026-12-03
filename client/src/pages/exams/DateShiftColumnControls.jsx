import React from 'react';
import {
  DATE_SHIFT_COLUMN_COLORS,
  DATE_SHIFT_COLUMN_WIDTH_MAX,
  DATE_SHIFT_COLUMN_WIDTH_MIN,
  normalizeColumnColor,
  resolveDateShiftColumnWidth,
} from './dateShiftsConfig';

export const DateShiftPxInput = ({ value, onChange, disabled = false, label = 'Width' }) => {
  const px = resolveDateShiftColumnWidth(value);
  return (
    <label className={`exams-date-shifts-px${disabled ? ' is-disabled' : ''}`} title={`${label} in pixels`}>
      <span className="exams-date-shifts-px-label sr-only">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={DATE_SHIFT_COLUMN_WIDTH_MIN}
        max={DATE_SHIFT_COLUMN_WIDTH_MAX}
        step={4}
        value={px}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={(e) => onChange?.(resolveDateShiftColumnWidth(e.target.value))}
        aria-label={label}
      />
      <span className="exams-date-shifts-px-unit" aria-hidden="true">
        px
      </span>
    </label>
  );
};

/** Inline color: 2 presets + free picker — sits on the type row. */
export const DateShiftColumnColorPicker = ({ value, onChange, disabled = false, label = 'Column color' }) => {
  const color = normalizeColumnColor(value);
  const isCustom = Boolean(color) && !DATE_SHIFT_COLUMN_COLORS.includes(color);
  return (
    <div
      className={`exams-date-shifts-color-inline${disabled ? ' is-disabled' : ''}`}
      role="group"
      aria-label={label}
    >
      <div className="exams-date-shifts-color-presets">
        {DATE_SHIFT_COLUMN_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            className={`exams-date-shifts-color-dot${color === hex ? ' is-active' : ''}`}
            style={{ backgroundColor: hex }}
            disabled={disabled}
            aria-pressed={color === hex}
            aria-label={`Use ${hex}`}
            title={hex}
            onClick={() => onChange(color === hex ? '' : hex)}
          />
        ))}
      </div>
      <label
        className={`exams-date-shifts-color-well${color ? ' is-filled' : ''}${isCustom ? ' is-custom' : ''}`}
        title={color ? `${label}: ${color}` : `${label} (pick any color)`}
        style={color ? { backgroundColor: color } : undefined}
      >
        <input
          type="color"
          value={color || '#5c43fa'}
          disabled={disabled}
          onChange={(e) => onChange(normalizeColumnColor(e.target.value))}
          aria-label={`${label} picker`}
        />
      </label>
      {color ? (
        <button
          type="button"
          className="exams-date-shifts-color-clear"
          disabled={disabled}
          onClick={() => onChange('')}
          title="Clear color"
          aria-label={`Clear ${label}`}
        >
          ×
        </button>
      ) : null}
    </div>
  );
};
