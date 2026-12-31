'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import {
  buildCalendarMonth,
  buildYearOptions,
  formatIsoForDisplay,
  formatTypedDateInput,
  isIsoDateInBounds,
  isIsoValueInBounds,
  monthShortLabels,
  normalizeIncomingIso,
  nowVnTime,
  pad2,
  parsePickerValue,
  todayVnIso,
  weekdayShortLabels,
  type DatePickerMode,
} from '@/lib/dateInput';

export interface DatePickerInputProps {
  mode: DatePickerMode;
  id?: string;
  name?: string;
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  min?: string | number;
  max?: string | number;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  state?: 'default' | 'loading' | 'error' | 'success';
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-busy'?: boolean;
  'aria-describedby'?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onValueChange?: (isoValue: string) => void;
}

const HOURS = Array.from({ length: 24 }, (_, idx) => idx);
const MINUTES = Array.from({ length: 60 }, (_, idx) => idx);

function splitDateTime(iso: string): { datePart: string; hour: number; minute: number } {
  const datePart = iso.slice(0, 10);
  const timeMatch = /T(\d{2}):(\d{2})/.exec(iso);
  if (!timeMatch) return { datePart, hour: 0, minute: 0 };
  return {
    datePart,
    hour: Math.min(23, Math.max(0, Number(timeMatch[1]) || 0)),
    minute: Math.min(59, Math.max(0, Number(timeMatch[2]) || 0)),
  };
}

export function DatePickerInput({
  mode,
  id,
  name,
  value,
  defaultValue,
  min,
  max,
  required,
  readOnly,
  disabled,
  className = '',
  placeholder,
  state = 'default',
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-busy': ariaBusy,
  'aria-describedby': ariaDescribedBy,
  onChange,
  onValueChange,
}: DatePickerInputProps) {
  const { locale, t } = useLocale();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const minStr = typeof min === 'string' && min.trim() ? min.trim() : undefined;
  const maxStr = typeof max === 'string' && max.trim() ? max.trim() : undefined;

  const isControlled = value !== undefined;
  const controlledIso = useMemo(
    () => (isControlled ? normalizeIncomingIso(value, mode) : ''),
    [isControlled, value, mode],
  );

  const [uncontrolledIso, setUncontrolledIso] = useState<string>(() =>
    normalizeIncomingIso(defaultValue, mode),
  );
  const currentIso = isControlled ? controlledIso : uncontrolledIso;

  const [displayText, setDisplayText] = useState<string>(() =>
    formatIsoForDisplay(currentIso, mode),
  );
  const [formatError, setFormatError] = useState<string>('');
  const [open, setOpen] = useState(false);

  const todayIso = useMemo(() => todayVnIso(), []);
  const initialDatePart = (currentIso || todayIso).slice(0, 10);
  const [viewYear, setViewYear] = useState<number>(() => Number(initialDatePart.slice(0, 4)) || Number(todayIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState<number>(() => Number(initialDatePart.slice(5, 7)) || Number(todayIso.slice(5, 7)));

  const wrapRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties>({});

  // Sync display text whenever the controlled ISO value changes externally.
  useEffect(() => {
    if (!isControlled) return;
    setDisplayText(formatIsoForDisplay(controlledIso, mode));
    setFormatError('');
  }, [isControlled, controlledIso, mode]);

  // Keep native constraint validation aligned with typed format/range status.
  useEffect(() => {
    const el = textInputRef.current;
    if (!el) return;
    el.setCustomValidity(formatError);
  }, [formatError]);

  const emitValue = useCallback(
    (nextIso: string) => {
      if (!isControlled) setUncontrolledIso(nextIso);
      onValueChange?.(nextIso);
      if (onChange) {
        const syntheticTarget = {
          value: nextIso,
          name: name ?? '',
          id: inputId,
        } as HTMLInputElement;
        onChange({
          target: syntheticTarget,
          currentTarget: syntheticTarget,
        } as ChangeEvent<HTMLInputElement>);
      }
    },
    [isControlled, onValueChange, onChange, name, inputId],
  );

  const syncCalendarView = useCallback(
    (isoLike?: string) => {
      const candidate = (isoLike || currentIso || todayIso).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
        setViewYear(Number(candidate.slice(0, 4)));
        setViewMonth(Number(candidate.slice(5, 7)));
      }
    },
    [currentIso, todayIso],
  );

  const updatePopoverPosition = useCallback(() => {
    const anchor = wrapRef.current;
    if (!anchor || typeof window === 'undefined') return;
    const rect = anchor.getBoundingClientRect();
    const host = anchor.closest('dialog');
    const hostRect = host ? host.getBoundingClientRect() : null;
    const popWidth = Math.min(308, window.innerWidth - 24);
    const estHeight = mode === 'datetime-local' ? 390 : 332;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove = spaceBelow < estHeight && rect.top > estHeight;
    const viewportLeft = Math.max(12, Math.min(rect.left, window.innerWidth - popWidth - 12));
    const viewportTop = openAbove
      ? Math.max(12, rect.top - estHeight - 6)
      : Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - estHeight - 12));

    setPopoverStyle({
      position: 'fixed',
      left: hostRect ? viewportLeft - hostRect.left : viewportLeft,
      top: hostRect ? viewportTop - hostRect.top : viewportTop,
      width: popWidth,
    });
  }, [mode]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        textInputRef.current?.focus();
      }
    };
    const handleReposition = () => updatePopoverPosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePopoverPosition]);

  const interactive = !readOnly && !disabled;

  const yearOptions = useMemo(() => {
    const years = buildYearOptions(minStr, maxStr, Number(todayIso.slice(0, 4)));
    if (!years.includes(viewYear)) return [viewYear, ...years].sort((a, b) => b - a);
    return years;
  }, [minStr, maxStr, todayIso, viewYear]);

  const monthLabels = useMemo(() => monthShortLabels(locale), [locale]);
  const weekdayLabels = useMemo(() => weekdayShortLabels(locale), [locale]);
  const calendarCells = useMemo(() => buildCalendarMonth(viewYear, viewMonth, todayIso), [viewYear, viewMonth, todayIso]);

  const selectedDatePart = currentIso ? currentIso.slice(0, 10) : '';
  const { hour: selectedHour, minute: selectedMinute } = useMemo(
    () => splitDateTime(currentIso),
    [currentIso],
  );

  const handleTextChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!interactive) return;
    const masked = formatTypedDateInput(event.target.value, displayText, mode);
    setDisplayText(masked);

    if (!masked.trim()) {
      setFormatError('');
      if (currentIso !== '') emitValue('');
      return;
    }

    const parsed = parsePickerValue(masked, mode);
    if (parsed) {
      if (!isIsoValueInBounds(parsed, mode, minStr, maxStr)) {
        setFormatError(t('dateOutOfRange'));
        return;
      }
      setFormatError('');
      syncCalendarView(parsed);
      if (parsed !== currentIso) emitValue(parsed);
    } else {
      // Clear error while still actively typing fewer characters than full format.
      const expectedLen = mode === 'datetime-local' ? 16 : 10;
      if (masked.length >= expectedLen) {
        setFormatError(t(mode === 'datetime-local' ? 'dateTimeInvalidFormat' : 'dateInvalidFormat'));
      } else {
        setFormatError('');
      }
    }
  };

  const handleTextBlur = () => {
    if (!interactive) return;
    const trimmed = displayText.trim();
    if (!trimmed) {
      setFormatError('');
      if (currentIso !== '') emitValue('');
      return;
    }
    const parsed = parsePickerValue(trimmed, mode);
    if (!parsed) {
      setFormatError(t(mode === 'datetime-local' ? 'dateTimeInvalidFormat' : 'dateInvalidFormat'));
      return;
    }
    if (!isIsoValueInBounds(parsed, mode, minStr, maxStr)) {
      setFormatError(t('dateOutOfRange'));
      return;
    }
    setFormatError('');
    setDisplayText(formatIsoForDisplay(parsed, mode));
    syncCalendarView(parsed);
    if (parsed !== currentIso) emitValue(parsed);
  };

  const handleSelectDay = (dayIso: string) => {
    if (!interactive || !isIsoDateInBounds(dayIso, minStr, maxStr)) return;
    if (mode === 'datetime-local') {
      const nextIso = `${dayIso}T${pad2(selectedHour)}:${pad2(selectedMinute)}`;
      setFormatError('');
      setDisplayText(formatIsoForDisplay(nextIso, 'datetime-local'));
      syncCalendarView(nextIso);
      emitValue(nextIso);
      return;
    }
    setFormatError('');
    setDisplayText(formatIsoForDisplay(dayIso, 'date'));
    syncCalendarView(dayIso);
    emitValue(dayIso);
    setOpen(false);
  };

  const handleSelectTime = (nextHour: number, nextMinute: number) => {
    if (!interactive || mode !== 'datetime-local') return;
    const baseDay = selectedDatePart || (isIsoDateInBounds(todayIso, minStr, maxStr) ? todayIso : `${viewYear}-${pad2(viewMonth)}-01`);
    const nextIso = `${baseDay}T${pad2(nextHour)}:${pad2(nextMinute)}`;
    setFormatError('');
    setDisplayText(formatIsoForDisplay(nextIso, 'datetime-local'));
    syncCalendarView(nextIso);
    emitValue(nextIso);
  };

  const handleToday = () => {
    if (!interactive || !isIsoDateInBounds(todayIso, minStr, maxStr)) return;
    if (mode === 'datetime-local') {
      const nowTime = nowVnTime();
      const nextIso = `${todayIso}T${pad2(nowTime.hour)}:${pad2(nowTime.minute)}`;
      setFormatError('');
      setDisplayText(formatIsoForDisplay(nextIso, 'datetime-local'));
      syncCalendarView(nextIso);
      emitValue(nextIso);
      return;
    }
    handleSelectDay(todayIso);
  };

  const handleClear = () => {
    if (!interactive) return;
    setFormatError('');
    setDisplayText('');
    emitValue('');
    setOpen(false);
  };

  const stepMonth = (delta: number) => {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const minY = yearOptions.at(-1) ?? 1900;
    const maxY = yearOptions[0] ?? 2100;
    if (nextYear < minY || nextYear > maxY) return;
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  };

  const todayAllowed = isIsoDateInBounds(todayIso, minStr, maxStr);
  const resolvedPlaceholder = placeholder ?? (mode === 'datetime-local' ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy');
  const effectiveInvalid = Boolean(ariaInvalid || formatError);

  return (
    <div ref={wrapRef} className="ww-date-wrap" data-open={open ? 'true' : undefined}>
      {name && (
        <input
          type="hidden"
          name={name}
          value={currentIso}
          readOnly={readOnly}
          disabled={disabled}
        />
      )}
      <div className="ww-date-control">
        <input
          ref={textInputRef}
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className={`ww-input ww-date-input tabular-nums ${className}`.trim()}
          value={displayText}
          placeholder={resolvedPlaceholder}
          required={required}
          readOnly={readOnly}
          disabled={disabled}
          maxLength={mode === 'datetime-local' ? 19 : 10}
          data-state={formatError ? 'error' : state}
          aria-label={ariaLabel}
          aria-invalid={effectiveInvalid || undefined}
          aria-busy={ariaBusy}
          aria-describedby={ariaDescribedBy}
          onChange={handleTextChange}
          onBlur={handleTextBlur}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && interactive && !open) {
              event.preventDefault();
              syncCalendarView();
              setOpen(true);
            }
          }}
        />
        <button
          type="button"
          className="ww-date-trigger"
          aria-label={t('dateOpenCalendar')}
          aria-expanded={open}
          disabled={!interactive}
          tabIndex={interactive ? 0 : -1}
          onClick={() => {
            if (!interactive) return;
            if (!open) syncCalendarView();
            setOpen((prev) => !prev);
          }}
        >
          <Calendar size={16} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
      {formatError && (
        <small role="alert" className="ww-error ww-date-error">
          {formatError}
        </small>
      )}
      {open && interactive && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          className="ww-date-popover"
          style={popoverStyle}
          role="dialog"
          aria-label={ariaLabel || t('dateOpenCalendar')}
        >
          <div className="ww-date-head">
            <button
              type="button"
              className="ww-date-nav"
              aria-label={t('datePrevMonth')}
              onClick={() => stepMonth(-1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <div className="ww-date-selects">
              <select
                className="ww-date-select"
                aria-label={t('dateMonthLabel')}
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
              >
                {monthLabels.map((labelText, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {labelText}
                  </option>
                ))}
              </select>
              <select
                className="ww-date-select tabular-nums"
                aria-label={t('dateYearLabel')}
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
              >
                {yearOptions.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="ww-date-nav"
              aria-label={t('dateNextMonth')}
              onClick={() => stepMonth(1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="ww-date-weekdays" aria-hidden="true">
            {weekdayLabels.map((dayLabel) => (
              <span key={dayLabel}>{dayLabel}</span>
            ))}
          </div>

          <div className="ww-date-grid">
            {calendarCells.map((cell) => {
              const allowed = isIsoDateInBounds(cell.iso, minStr, maxStr);
              const selected = selectedDatePart === cell.iso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  className="ww-date-day tabular-nums"
                  disabled={!allowed}
                  data-outside={cell.inMonth ? undefined : 'true'}
                  data-today={cell.isToday ? 'true' : undefined}
                  data-selected={selected ? 'true' : undefined}
                  aria-pressed={selected}
                  onClick={() => handleSelectDay(cell.iso)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {mode === 'datetime-local' && (
            <div className="ww-date-time">
              <span className="ww-date-time-label">{t('dateTimeLabel')}</span>
              <div className="ww-date-time-controls">
                <select
                  className="ww-date-select tabular-nums"
                  aria-label="HH"
                  value={selectedHour}
                  onChange={(e) => handleSelectTime(Number(e.target.value), selectedMinute)}
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h}>
                      {pad2(h)}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">:</span>
                <select
                  className="ww-date-select tabular-nums"
                  aria-label="MM"
                  value={selectedMinute}
                  onChange={(e) => handleSelectTime(selectedHour, Number(e.target.value))}
                >
                  {MINUTES.map((m) => (
                    <option key={m} value={m}>
                      {pad2(m)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ww-date-time-presets">
                <button type="button" className="ww-date-foot-btn tabular-nums" onClick={() => handleSelectTime(0, 0)}>
                  00:00
                </button>
                <button type="button" className="ww-date-foot-btn tabular-nums" onClick={() => handleSelectTime(23, 59)}>
                  23:59
                </button>
              </div>
            </div>
          )}

          <div className="ww-date-foot">
            <button
              type="button"
              className="ww-date-foot-btn"
              disabled={!todayAllowed}
              onClick={handleToday}
            >
              {t('dateToday')}
            </button>
            <div className="ww-date-foot-right">
              <button type="button" className="ww-date-foot-btn" onClick={handleClear}>
                {t('dateClear')}
              </button>
              {mode === 'datetime-local' && (
                <button
                  type="button"
                  className="ww-date-foot-btn ww-date-foot-primary"
                  onClick={() => setOpen(false)}
                >
                  {t('dateDone')}
                </button>
              )}
            </div>
          </div>
        </div>,
        wrapRef.current?.closest('dialog') ?? document.body,
      )}
    </div>
  );
}
