// Author: yunnuo <ymz@ebox.vip>
// Description: Transactional date picker; all dismiss paths discard uncommitted editable dates.
import { forwardRef, useId, useState, type ButtonHTMLAttributes } from 'react';
import { CalendarDays } from 'lucide-react';
import { Button } from '../button';
import { cn } from '../cn';
import { ControlLabelProvider, Input } from '../input';
import { selectTriggerVariants } from '../select';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { useCalendarI18n } from './messages';
import { DateCalendar } from './date-calendar';
import { formatDate, isDateDisabled, isRangeAllowed, monthStart, parseDate, todayDate, type DateConstraints, type DateOnly, type DateRange } from './date-utils';

export interface DateQuickRange { label: string; value: DateRange }
type PickerSelection = { mode?: 'single'; value?: DateOnly | null; onChange: (value: DateOnly) => void } | { mode: 'range'; value?: DateRange | null; onChange: (value: DateRange) => void };
type TriggerProps = Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'id' | 'name' | 'aria-invalid' | 'aria-describedby' | 'aria-labelledby' | 'onBlur'>;
export type DatePickerProps = PickerSelection & DateConstraints & TriggerProps & { readOnly?: boolean; label?: string; locale?: string; quickRanges?: readonly DateQuickRange[]; className?: string; weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6 };
export const DatePicker = forwardRef<HTMLButtonElement, DatePickerProps>(function DatePicker(props, ref) {
  const { locale, t } = useCalendarI18n(props.locale);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [month, setMonth] = useState(monthStart(todayDate()));
  const [touched, setTouched] = useState({ start: false, end: false });
  const id = useId();
  function reset() {
    setStart(typeof props.value === 'string' ? props.value : props.value?.start ?? '');
    setEnd(typeof props.value === 'object' ? props.value?.end ?? '' : '');
    const initial = typeof props.value === 'string' ? props.value : props.value?.start;
    setMonth(monthStart(initial && parseDate(initial) ? initial : todayDate()));
    setTouched({ start: false, end: false });
  }
  const valid = props.mode === 'range' ? isRangeAllowed({ start, end }, props) : !!parseDate(start) && !isDateDisabled(start, props);
  const display = !props.value ? t(props.mode === 'range' ? 'Choose date range' : 'Choose date')
    : typeof props.value === 'string' ? formatDate(props.value, locale, { dateStyle: 'medium' })
    : `${formatDate(props.value.start, locale, { dateStyle: 'medium' })} – ${formatDate(props.value.end, locale, { dateStyle: 'medium' })}`;
  return <Popover open={open && !props.disabled && !props.readOnly} onOpenChange={next => { if (props.readOnly) return; if (next) reset(); setOpen(next); }}>
    <PopoverTrigger asChild><button type="button" ref={ref} id={props.id} name={props.name} disabled={props.disabled} onBlur={props.onBlur}
      aria-readonly={props.readOnly} aria-invalid={props['aria-invalid']} aria-describedby={props['aria-describedby']} aria-labelledby={props['aria-labelledby']}
      data-placeholder={!props.value || undefined} className={cn(selectTriggerVariants(), props.className)} aria-label={props.label ?? (props.mode === 'range' ? t('Choose date range') : t('Choose date'))}>
      <span>{display}</span><CalendarDays size={16} className="shrink-0 text-muted" aria-hidden="true" /></button></PopoverTrigger>
    <PopoverContent aria-label={props.label ?? t('Choose date')} className={`max-h-[min(85dvh,var(--radix-popover-content-available-height))] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain motion-reduce:animate-none ${props.mode === 'range' ? 'sm:w-[min(42rem,calc(100vw-2rem))]' : ''}`}>
      <ControlLabelProvider layout="stacked"><div className={cn('mb-1.5 grid gap-3', props.mode === 'range' && 'sm:grid-cols-2')}>
        <div className="pt-2"><Input label={props.mode === 'range' ? t('Start date') : t('Date')} id={`${id}-start`} type="text" inputMode="numeric" value={start} aria-describedby={`${id}-format`} aria-invalid={touched.start && !!start && (!parseDate(start) || isDateDisabled(start, props))} onBlur={() => setTouched(value => ({ ...value, start: true }))} onChange={event => { setStart(event.target.value); if (parseDate(event.target.value)) setMonth(monthStart(event.target.value)); }} /></div>
        {props.mode === 'range' && <div className="pt-2"><Input label={t('End date')} id={`${id}-end`} type="text" inputMode="numeric" value={end} aria-describedby={`${id}-format`} aria-invalid={touched.end && !!end && !valid} onBlur={() => setTouched(value => ({ ...value, end: true }))} onChange={event => setEnd(event.target.value)} /></div>}
      </div></ControlLabelProvider>
      <p id={`${id}-format`} className="mb-3 text-sm text-muted">{t('Use YYYY-MM-DD')}</p>
      {props.mode === 'range' && props.quickRanges && <div className="mb-3 flex flex-wrap gap-1" aria-label={t('Quick ranges')}>{props.quickRanges.map((range, index) => <Button key={index} size="sm" variant="secondary" disabled={!isRangeAllowed(range.value, props)} onClick={() => { setStart(range.value.start); setEnd(range.value.end); setMonth(monthStart(range.value.start)); }}>{range.label}</Button>)}</div>}
      {props.mode === 'range' ? <DateCalendar month={month} onMonthChange={setMonth} mode="range" value={{ start: parseDate(start) ? start : undefined, end: parseDate(end) ? end : undefined }} onChange={value => { setStart(value.start ?? ''); setEnd(value.end ?? ''); }} min={props.min} max={props.max} disabledDate={props.disabledDate} numberOfMonths={2} locale={locale} weekStartsOn={props.weekStartsOn} /> : <DateCalendar month={month} onMonthChange={setMonth} value={parseDate(start) ? start : null} onChange={setStart} min={props.min} max={props.max} disabledDate={props.disabledDate} locale={locale} weekStartsOn={props.weekStartsOn} />}
      {(touched.start || touched.end) && (start || end) && !valid && <p role="status" className="mt-2 text-sm text-danger">{t('Enter an available date or complete date range in YYYY-MM-DD format.')}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>{t('Cancel')}</Button><Button disabled={!valid || props.disabled} onClick={() => { if (!valid) return; if (props.mode === 'range') props.onChange({ start, end }); else props.onChange(start); setOpen(false); }}>{t('Apply')}</Button></div>
    </PopoverContent>
  </Popover>;
});
