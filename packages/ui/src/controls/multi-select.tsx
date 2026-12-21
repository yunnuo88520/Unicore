// Author: yunnuo <ymz@ebox.vip>
// Description: Searchable multi-choice dropdown with stable selected labels and keyboard navigation.
import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { Check, ChevronDown, LoaderCircle } from 'lucide-react';
import { Button } from '../button';
import { Input } from '../input';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { cn } from '../cn';
import { MatchText, type ComboboxOption } from './combobox';
import { useControlI18n } from './messages';

export type MultiSelectProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value' | 'onChange'> & {
  label: string;
  options: readonly ComboboxOption[];
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  placeholder?: string;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
};

export const MultiSelect = forwardRef<HTMLButtonElement, MultiSelectProps>(function MultiSelect({
  label, options, value, onValueChange, placeholder, loading, error, onRetry, disabled, className, id, ...props
}, ref) {
  const { t, locale } = useControlI18n();
  const generated = useId();
  const base = id ?? generated;
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string>();
  const shown = options.filter(option => `${option.label} ${option.description ?? ''}`.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)));
  const enabled = loading || error ? [] : shown.filter(option => !option.disabled);
  const current = enabled.find(option => option.value === active);
  const optionId = (key: string) => `${base}-option-${encodeURIComponent(key)}`;
  useEffect(() => {
    if (open && current) document.getElementById(optionId(current.value))?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);
  const toggle = (option: ComboboxOption) => {
    if (disabled || loading || error || option.disabled) return;
    onValueChange(value.includes(option.value) ? value.filter(id => id !== option.value) : [...value, option.value]);
  };
  return <Popover open={open && !disabled} onOpenChange={next => { setOpen(next); if (!next) { setQuery(''); setActive(undefined); } }}>
    <PopoverTrigger asChild>
      <button {...props} ref={ref} id={base} type="button" role="combobox" aria-label={label} aria-expanded={open && !disabled}
        onKeyDown={event => { props.onKeyDown?.(event); if (!event.defaultPrevented && !disabled && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); setOpen(true); setActive((event.key === 'ArrowDown' ? enabled[0] : enabled.at(-1))?.value); } }}
        aria-haspopup="listbox" aria-controls={open && !disabled ? `${base}-list` : undefined} disabled={disabled}
        className={cn('flex min-h-9 w-full min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-left text-sm text-ink outline-none transition-colors hover:border-primary-line focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-danger', className)}>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {value.length ? <>{value.slice(0, 2).map(id => <span key={id} className="max-w-full truncate rounded bg-surface-hover px-1.5 py-0.5 text-xs">{options.find(option => option.value === id)?.label ?? id}</span>)}
            {value.length > 2 && <span className="shrink-0 text-xs text-muted" aria-label={t('{{count}} more selected', { count: value.length - 2 })}>+{value.length - 2}</span>}</>
            : <span className="truncate text-muted">{placeholder ?? t('Select options')}</span>}
        </span>
        {loading ? <LoaderCircle size={16} className="shrink-0 animate-spin motion-reduce:animate-none text-muted" aria-hidden="true" /> : <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden="true" />}
      </button>
    </PopoverTrigger>
    <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-48 max-w-[calc(100vw-2rem)] p-2"
      onOpenAutoFocus={event => { event.preventDefault(); search.current?.focus(); }}
      onEscapeKeyDown={event => { event.stopPropagation(); }}>
      <Input ref={search} aria-label={t('Search options')} autoComplete="off" value={query} onChange={event => { setQuery(event.target.value); setActive(undefined); }}
        aria-controls={`${base}-list`} aria-activedescendant={current ? optionId(current.value) : undefined}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const index = enabled.findIndex(option => option.value === active);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : event.key === 'ArrowDown' ? (index + 1) % enabled.length : (index < 0 ? enabled.length - 1 : (index - 1 + enabled.length) % enabled.length);
            setActive(enabled[next]?.value);
          } else if (event.key === 'Enter') { event.preventDefault(); if (current) toggle(current); }
        }} />
      <div role="listbox" id={`${base}-list`} aria-label={label} aria-multiselectable="true" aria-busy={loading || undefined} className="mt-2 max-h-56 overflow-y-auto overscroll-contain">
        {!loading && !error && shown.map(option => <div key={option.value} id={optionId(option.value)} role="option" aria-selected={value.includes(option.value)} aria-disabled={option.disabled || undefined}
          className={cn('flex min-h-10 cursor-pointer items-start gap-2 rounded-lg px-2 py-2 text-sm text-ink hover:bg-surface-hover', active === option.value && 'bg-surface-hover', option.disabled && 'cursor-not-allowed opacity-55')}
          onPointerMove={() => { if (!option.disabled) setActive(option.value); }} onPointerDown={event => event.preventDefault()} onClick={() => toggle(option)}>
          <span aria-hidden="true" className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-line', value.includes(option.value) && 'border-button bg-button text-on-primary')}>
            {value.includes(option.value) && <Check size={12} />}
          </span>
          <span className="min-w-0 flex-1 break-words"><MatchText text={option.label} query={query} />{option.description && <small className="mt-0.5 block text-xs text-muted">{option.description}</small>}</span>
        </div>)}
      </div>
      {loading ? <p role="status" className="p-2 text-sm text-muted">{t('Loading')}</p> : error ? <div role="alert" className="p-2 text-sm text-danger">{error}{onRetry && <Button variant="link" size="sm" onClick={onRetry}>{t('Retry')}</Button>}</div> : !shown.length && <p role="status" className="p-2 text-sm text-muted">{t('No results')}</p>}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
        <Button variant="ghost" size="sm" disabled={!value.length || loading || !!error} onClick={() => onValueChange([])}>{t('Clear selection')}</Button>
        <Button variant="secondary" size="sm" onClick={() => { setOpen(false); setQuery(''); setActive(undefined); }}>{t('Done')}</Button>
      </div>
    </PopoverContent>
  </Popover>;
});
