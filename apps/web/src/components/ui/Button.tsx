import type { ButtonHTMLAttributes } from 'react';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  state?: 'default' | 'loading' | 'error' | 'success'; variant?: 'primary' | 'secondary';
}
export function Button({ state = 'default', variant = 'primary', className = '', children, disabled, type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`ww-button ${className}`} data-state={state} data-variant={variant} disabled={disabled || state === 'loading'} aria-busy={state === 'loading'}>
    {state === 'loading' && <span className="ww-spinner" aria-hidden="true" />}{children}
  </button>;
}
