// Author: yunnuo <ymz@ebox.vip>
// Description: Text input, textarea and radix label sharing one CVA control surface.
import { createContext, forwardRef, useContext, useId, useState, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { Eye, EyeOff } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from './cn';
import { t, useLocale } from './i18n';

const ControlLabelLayoutContext = createContext<'floating' | 'stacked'>('floating');
export const useControlLabelLayout = () => useContext(ControlLabelLayoutContext);

export function ControlLabelProvider({ layout, children }: { layout: 'floating' | 'stacked'; children: ReactNode }) {
  return <ControlLabelLayoutContext.Provider value={layout}>{children}</ControlLabelLayoutContext.Provider>;
}

// Keep the solid edge and the translucent ring adjacent and in the same hue.
const frame = 'rounded-lg border border-line-strong bg-surface transition-[border-color,box-shadow] duration-150 motion-reduce:transition-none';
export const fieldState = cn(
  'outline-hidden enabled:hover:not-focus-visible:not-aria-invalid:not-aria-expanded:not-aria-readonly:border-muted/60 focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus/15',
  'aria-expanded:border-focus aria-expanded:ring-2 aria-expanded:ring-focus/15',
  'aria-invalid:border-danger aria-invalid:ring-2 aria-invalid:ring-danger/15 disabled:cursor-not-allowed disabled:opacity-55');
export const fieldFrame = cn(frame, fieldState,
  'aria-readonly:bg-surface-hover aria-readonly:cursor-default aria-readonly:focus-visible:not-aria-invalid:border-line-strong aria-readonly:focus-visible:not-aria-invalid:ring-muted/50');
// Compound editors paint focus on their frame, not on each nested input.
export const fieldGroupFrame = cn(frame,
  'hover:not-focus-within:not-data-[invalid=true]:not-data-disabled:not-data-readonly:border-muted/60 data-readonly:bg-surface-hover data-readonly:focus-within:not-data-[invalid=true]:border-line-strong data-readonly:focus-within:not-data-[invalid=true]:ring-muted/50',
  'focus-within:border-focus focus-within:ring-2 focus-within:ring-focus/15 forced-colors:focus-within:outline',
  'data-[invalid=true]:border-danger data-[invalid=true]:ring-2 data-[invalid=true]:ring-danger/15');

export const fieldText = 'text-[length:var(--font-14)] font-normal leading-[1.43] text-ink';
export const labelText = 'text-base font-medium leading-5 text-ink';
export const fieldErrorText = 'text-sm leading-[1.5] text-danger [overflow-wrap:anywhere]';
const floatingText = 'pointer-events-none absolute start-3 end-3 top-0 truncate text-base font-medium leading-5 text-muted transition-[top,color] duration-150 motion-reduce:transition-none peer-[:placeholder-shown:not(:focus)]:top-9 peer-[:placeholder-shown:not(:focus)]:text-[length:var(--font-14)] peer-[:placeholder-shown:not(:focus)]:font-normal peer-focus:text-accent peer-autofill:top-0 peer-autofill:text-accent peer-disabled:opacity-55';

export const controlVariants = cva([fieldFrame, fieldText, 'w-full px-3 placeholder:text-muted']);

function CharacterCount({ id, length, max }: { id: string; length: number; max: number }) {
  return <span id={id} aria-live="polite" aria-atomic="true" className={cn('block text-end text-sm tabular-nums', length >= max ? 'text-danger' : length >= max * 0.9 ? 'text-warning' : 'text-muted')}>{length} / {max}</span>;
}

export type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; labelSuffix?: ReactNode; strength?: boolean; showCount?: boolean; leadingIcon?: ReactNode };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, label, labelSuffix, strength, showCount, leadingIcon, id, type, onChange, ...props }, ref) {
  useLocale();
  const labelLayout = useContext(ControlLabelLayoutContext);
  const generated = useId();
  const inputID = id ?? generated;
  // Floating captions come from the explicit label only; bare aria-label stays
  // an accessible name for label-less controls (search fields, date pickers).
  const caption = label;
  const stacked = !!caption && labelLayout === 'stacked';
  const password = type === 'password';
  // The eye button names its field: floating captions and stacked aria-labels both count,
  // so a confirm-password control says 显示确认密码 instead of colliding with 密码.
  const visibilityCaption = [caption, props['aria-label']].find(value => typeof value === 'string' && value !== t('密码'));
  const requiredMark = labelSuffix ?? (props.required ? <span aria-hidden="true" className="ms-1 text-danger">*</span> : null);
  const [visible, setVisible] = useState(false);
  const visibilityAction = visibilityCaption ? t(visible ? '隐藏{{label}}' : '显示{{label}}', { label: visibilityCaption }) : visible ? t('隐藏密码') : t('显示密码');
  const [draft, setDraft] = useState(String(props.defaultValue ?? ''));
  const text = String(props.value ?? draft);
  const count = showCount && props.maxLength != null ? <CharacterCount id={`${inputID}-count`} length={text.length} max={props.maxLength} /> : null;
  // The meter appears once there is something to score; an empty field stays one control tall.
  const showStrength = password && !!text && (strength ?? props.autoComplete === 'new-password');
  const score = text.length < 8 ? 1 : text.length < 12 ? 2 : text.length >= 16 || [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter(rule => rule.test(text)).length >= 3 ? 4 : 3;
  const strengthLabel = score <= 2 ? t('密码强度：弱') : score === 3 ? t('密码强度：中') : t('密码强度：强');
  const input = <input ref={ref} id={inputID} type={password && visible ? 'text' : type} {...props}
    placeholder={caption && !stacked ? props.placeholder || ' ' : props.placeholder}
    aria-labelledby={props['aria-labelledby'] ?? (caption ? `${generated}-caption` : undefined)}
    aria-readonly={props.readOnly || props['aria-readonly']}
    aria-describedby={[props['aria-describedby'], showStrength && `${inputID}-strength`, count && `${inputID}-count`].filter(Boolean).join(' ') || undefined}
    onChange={event => { setDraft(event.target.value); onChange?.(event); }}
    // Edge and Windows WebView2 inject a native ::-ms-reveal affordance that would
    // duplicate the custom eye button while the field is focused.
    className={cn(controlVariants(), caption && !stacked ? 'peer h-11 placeholder:text-transparent focus:placeholder:text-muted' : 'h-9', password && 'pe-11 [&::-ms-reveal]:hidden', leadingIcon && 'ps-9', className)} />;
  if (!caption && !password && !leadingIcon && !count) return input;
  const control = <div className={cn('relative min-w-0', caption && !stacked && 'pt-6')}>
      {leadingIcon && <span className={cn('pointer-events-none absolute start-3 bottom-0 flex items-center text-muted [&_svg]:size-4', caption && !stacked ? 'top-6' : 'top-0')} aria-hidden="true">{leadingIcon}</span>}
      {input}
      {caption && !stacked && <label htmlFor={inputID} className={cn(floatingText, leadingIcon && 'peer-[:placeholder-shown:not(:focus)]:start-9', password && 'end-11', (type === 'date' || type === 'time' || type === 'datetime-local') && 'peer-[:placeholder-shown:not(:focus)]:top-0')}>
        <span id={`${generated}-caption`}>{caption}</span>{requiredMark}
      </label>}
      {password && <button type="button" aria-label={visibilityAction} title={visibilityAction} aria-controls={inputID} disabled={props.disabled} className={cn('absolute end-1 bottom-1 flex w-8 items-center justify-center rounded-md text-muted outline-hidden hover:bg-surface-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-focus/15 disabled:opacity-55', caption && !stacked ? 'top-7' : 'top-1')} onPointerDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)}>
        {visible ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
      </button>}
      {showStrength && <div id={`${inputID}-strength`} role="meter" aria-label={t('密码强度')} aria-valuemin={0} aria-valuemax={4} aria-valuenow={score} aria-valuetext={strengthLabel} title={strengthLabel} className="absolute start-3 end-11 bottom-1 flex gap-1">
        {[1, 2, 3, 4].map(level => <span key={level} className={cn('h-0.5 flex-1 rounded-full bg-line transition-colors', score >= level && (score <= 2 ? 'bg-danger' : score === 3 ? 'bg-warning' : 'bg-success'))} />)}
        <span className="sr-only">{strengthLabel}</span>
      </div>}
    </div>;
  return <div data-stacked-input={stacked || undefined} className="flex w-full min-w-0 flex-col gap-1.5">
    {stacked && <div className="flex items-center justify-between gap-2"><Label htmlFor={inputID} className={cn(props.disabled && 'opacity-55')}><span id={`${generated}-caption`}>{caption}</span>{requiredMark}</Label>{count}</div>}
    {control}
    {!stacked && count}
  </div>;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; labelSuffix?: ReactNode; showCount?: boolean }>(function Textarea({ className, label, labelSuffix, id, showCount = true, onChange, ...props }, ref) {
  const labelLayout = useContext(ControlLabelLayoutContext);
  const generated = useId();
  const inputID = id ?? generated;
  const caption = label;
  const stacked = !!caption && labelLayout === 'stacked';
  const [draft, setDraft] = useState(String(props.defaultValue ?? ''));
  const count = showCount && props.maxLength != null ? <CharacterCount id={`${inputID}-count`} length={String(props.value ?? draft).length} max={props.maxLength} /> : null;
  const textarea = <textarea ref={ref} id={inputID} className={cn(controlVariants(), caption && !stacked && 'peer placeholder:text-transparent focus:placeholder:text-muted', 'min-h-24 py-3', className)} {...props}
    aria-readonly={props.readOnly || props['aria-readonly']} aria-describedby={[props['aria-describedby'], count && `${inputID}-count`].filter(Boolean).join(' ') || undefined}
    onChange={event => { if (count) setDraft(event.target.value); onChange?.(event); }} placeholder={caption && !stacked ? props.placeholder || ' ' : props.placeholder} aria-labelledby={props['aria-labelledby'] ?? (caption ? `${generated}-caption` : undefined)} />;
  const captionNode = caption && <label htmlFor={inputID} className={cn(stacked ? labelText : floatingText, props.disabled && stacked && 'opacity-55')}><span id={`${generated}-caption`}>{caption}</span>{labelSuffix ?? (props.required ? <span aria-hidden="true" className="ms-1 text-danger">*</span> : null)}</label>;
  return <div className={cn('relative flex min-w-0 flex-col gap-1.5', caption && !stacked && 'pt-6')}>
    {stacked && <div className="flex items-center justify-between gap-2">{captionNode}{count}</div>}
    {textarea}{!stacked && <>{captionNode}{count}</>}
  </div>;
});

export const NativeSelect = forwardRef<HTMLSelectElement, InputHTMLAttributes<HTMLSelectElement>>(function NativeSelect({ className, ...props }, ref) {
  return <select ref={ref} className={cn(controlVariants(), 'h-9 appearance-none', className)} {...props} />;
});

export const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement> & { htmlFor?: string }>(function Label({ className, ...props }, ref) {
  return <LabelPrimitive.Root ref={ref} className={cn(labelText, 'select-none', className)} {...props} />;
});

export { controlVariants as controlSurface };
