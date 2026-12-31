'use client';
import { useId, type InputHTMLAttributes, type SelectHTMLAttributes, type ReactNode } from 'react';
import { DatePickerInput } from './DatePickerInput';
type Field = { label: string; error?: string; hint?: string; state?: 'default' | 'loading' | 'error' | 'success' };
export function Input({ label, error, hint, state = 'default', id, className = '', type, ...props }: InputHTMLAttributes<HTMLInputElement> & Field) {
  const generated = useId(); const fieldId = id ?? generated;
  const describedBy = error || hint ? `${fieldId}-help` : undefined;
  const datePickerMode = type === 'date' ? 'date' : type === 'datetime-local' ? 'datetime-local' : null;
  return (
    <div className="ww-field">
      <label htmlFor={fieldId}>{label}</label>
      {datePickerMode ? (
        <DatePickerInput
          mode={datePickerMode}
          id={fieldId}
          name={props.name}
          value={props.value}
          defaultValue={props.defaultValue}
          min={props.min}
          max={props.max}
          required={props.required}
          readOnly={props.readOnly}
          disabled={props.disabled}
          placeholder={props.placeholder}
          className={className}
          state={error ? 'error' : state}
          aria-label={props['aria-label']}
          aria-invalid={!!error}
          aria-busy={state === 'loading'}
          aria-describedby={describedBy}
          onChange={props.onChange}
        />
      ) : (
        <input
          {...props}
          type={type}
          id={fieldId}
          className={`ww-input ${className}`}
          data-state={error ? 'error' : state}
          aria-invalid={!!error}
          aria-busy={state === 'loading'}
          aria-describedby={describedBy}
        />
      )}
      {(error || hint) && <small id={`${fieldId}-help`} className={error ? 'ww-error' : 'ww-muted'}>{error || hint}</small>}
    </div>
  );
}
export function Select({ label, error, hint, state = 'default', id, children, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & Field & { children: ReactNode }) {
  const generated = useId(); const fieldId = id ?? generated;
  return <div className="ww-field"><label htmlFor={fieldId}>{label}</label><select {...props} id={fieldId} className={`ww-input ${className}`} data-state={error ? 'error' : state} aria-invalid={!!error} aria-busy={state === 'loading'} aria-describedby={error || hint ? `${fieldId}-help` : undefined}>{children}</select>
    {(error || hint) && <small id={`${fieldId}-help`} className={error ? 'ww-error' : 'ww-muted'}>{error || hint}</small>}</div>;
}
