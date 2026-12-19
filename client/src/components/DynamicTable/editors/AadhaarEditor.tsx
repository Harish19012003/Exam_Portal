import { useEffect, useRef, useState } from 'react';
import {
  AADHAAR_DIGIT_LIMIT,
  aadhaarEntryError,
  constrainAadhaarTyping,
} from '@exam-view/shared';
import type { CellEditorProps } from '../types';
import { editorBase } from './shared';

export function AadhaarEditor({
  value,
  column,
  onSave,
  onCancel,
  isDarkMode,
  autoFocus,
}: CellEditorProps) {
  const [val, setVal] = useState(String(value ?? ''));
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [autoFocus]);

  const commit = () => {
    const err = aadhaarEntryError(val, column.label);
    if (err) {
      setError(err);
      return;
    }
    onSave(constrainAadhaarTyping(val));
  };

  return (
    <div className="relative w-full">
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={val}
        onChange={(e) => {
          const next = e.target.value;
          const nextDigits = next.replace(/\D+/g, '');
          const currentDigits = val.replace(/\D+/g, '');
          // Keep an already-too-long stored value editable until the user shortens it.
          if (currentDigits.length > AADHAAR_DIGIT_LIMIT && nextDigits.length > AADHAAR_DIGIT_LIMIT) {
            setVal(nextDigits);
          } else {
            setVal(constrainAadhaarTyping(next));
          }
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') onCancel();
        }}
        onBlur={commit}
        placeholder="12-digit Aadhaar"
        className={editorBase(isDarkMode) + (error ? ' border-red-500' : '')}
        aria-label={`Edit ${column.label}`}
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <span className="absolute -bottom-5 left-0 text-[10px] text-red-500 font-medium whitespace-nowrap">
          {error}
        </span>
      )}
    </div>
  );
}
