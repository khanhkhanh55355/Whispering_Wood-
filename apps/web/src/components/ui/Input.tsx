'use client';
import { useId, type InputHTMLAttributes, type SelectHTMLAttributes, type ReactNode } from 'react';
type Field = { label: string; error?: string; hint?: string; state?: 'default' | 'loading' | 'error' | 'success' };
export function Input({ label, error, hint, state = 'default', id, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & Field) {
  const generated = useId(); const fieldId = id ?? generated;
  return <div className="ww-field"><label htmlFor={fieldId}>{label}</label><input {...props} id={fieldId} className={`ww-input ${className}`} data-state={error ? 'error' : state} aria-invalid={!!error} aria-busy={state === 'loading'} aria-describedby={error || hint ? `${fieldId}-help` : undefined} />
    {(error || hint) && <small id={`${fieldId}-help`} className={error ? 'ww-error' : 'ww-muted'}>{error || hint}</small>}</div>;
}
export function Select({ label, error, hint, state = 'default', id, children, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & Field & { children: ReactNode }) {
  const generated = useId(); const fieldId = id ?? generated;
  return <div className="ww-field"><label htmlFor={fieldId}>{label}</label><select {...props} id={fieldId} className={`ww-input ${className}`} data-state={error ? 'error' : state} aria-invalid={!!error} aria-busy={state === 'loading'} aria-describedby={error || hint ? `${fieldId}-help` : undefined}>{children}</select>
    {(error || hint) && <small id={`${fieldId}-help`} className={error ? 'ww-error' : 'ww-muted'}>{error || hint}</small>}</div>;
}
