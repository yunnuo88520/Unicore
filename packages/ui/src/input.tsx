// Author: yunnuo <ymz@ebox.vip>
// Description: Text input, textarea and radix label sharing one CVA control surface.
import { createContext, forwardRef, useContext, useId, useState, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { Eye, EyeOff } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from './cn';
import { t, useLocale } from './i18n';

const ControlLabelLayoutContext = createContext<'floating' | 'stacked'>('stacked');

export function ControlLabelProvider({ layout, children }: { layout: 'floating' | 'stacked'; children: ReactNode }) {
  return <ControlLabelLayoutContext.Provider value={layout}>{children}</ControlLabelLayoutContext.Provider>;
}

// The aria-invalid:* selectors react to the DOM attribute; cva keeps the surface composable and exported.
export const controlVariants = cva('w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-ink transition-colors placeholder:text-muted outline-none hover:border-muted focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-danger aria-invalid:ring-danger', {
  variants: { appearance: { default: '', search: 'rounded-full shadow-none' } },
  defaultVariants: { appearance: 'default' },
});

export type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; labelSuffix?: ReactNode; strength?: boolean; appearance?: 'default' | 'search'; leadingIcon?: ReactNode };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, label, labelSuffix, strength, appearance, leadingIcon, id, type, onChange, ...props }, ref) {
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
  const [draft, setDraft] = useState(String(props.defaultValue ?? ''));
  const text = String(props.value ?? draft);
  // Reserve the meter from mount so typing cannot move the next field or action.
  const strengthEnabled = password && (strength ?? props.autoComplete === 'new-password');
  const showStrength = strengthEnabled && !!text;
  const score = text.length < 8 ? 1 : text.length < 12 ? 2 : text.length >= 16 || [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter(rule => rule.test(text)).length >= 3 ? 4 : 3;
  const strengthLabel = score <= 2 ? t('密码强度：弱') : score === 3 ? t('密码强度：中') : t('密码强度：强');
  const input = <input ref={ref} id={inputID} type={password && visible ? 'text' : type} {...props}
    placeholder={caption && !stacked ? ' ' : props.placeholder}
    aria-labelledby={props['aria-labelledby'] ?? (caption ? `${generated}-caption` : undefined)}
    aria-describedby={[props['aria-describedby'], showStrength ? `${inputID}-strength` : ''].filter(Boolean).join(' ') || undefined}
    onChange={event => { setDraft(event.target.value); onChange?.(event); }}
    // Edge and Windows WebView2 inject a native ::-ms-reveal affordance that would
    // duplicate the custom eye button while the field is focused.
    className={cn(controlVariants({ appearance }), caption && !stacked ? 'peer h-11' : 'h-9', password && 'pe-12 [&::-ms-reveal]:hidden', leadingIcon && 'ps-9', className)} />;
  if (!caption && !password && !leadingIcon) return input;
  const control = <div className={cn('relative min-w-0', caption && !stacked && 'pt-6')}>
      {/* The icon and the eye anchor to the wrapper's bottom edge — the input's
          bottom — so the floated-up caption area never drags them off center. */}
      {leadingIcon && <span className={cn('pointer-events-none absolute start-3 bottom-0 flex items-center text-muted [&_svg]:size-4', caption && !stacked ? 'h-11' : 'h-9')} aria-hidden="true">{leadingIcon}</span>}
      {input}
      {caption && !stacked && <label htmlFor={inputID} className={cn('pointer-events-none absolute start-3 top-0 max-w-[calc(100%-1.5rem)] origin-left scale-[0.85] truncate text-sm leading-5 text-muted transition-[top,scale,color] duration-150 motion-reduce:transition-none peer-placeholder-shown:top-9 peer-placeholder-shown:scale-100 peer-focus:top-0 peer-focus:scale-[0.85] peer-focus:text-accent peer-autofill:top-0 peer-autofill:scale-[0.85] peer-autofill:text-accent peer-disabled:opacity-55', props['aria-invalid'] && 'text-danger', (type === 'date' || type === 'time' || type === 'datetime-local') && 'peer-placeholder-shown:top-0 peer-placeholder-shown:scale-[0.85]')}>
        <span id={`${generated}-caption`}>{caption}</span>{requiredMark}
      </label>}
      {password && <button type="button" aria-label={visibilityCaption ? t(visible ? '隐藏{{label}}' : '显示{{label}}', { label: visibilityCaption }) : visible ? t('隐藏密码') : t('显示密码')} aria-pressed={visible} disabled={props.disabled} className={cn('absolute end-1 bottom-0 flex items-center justify-center rounded-md text-muted outline-none hover:bg-surface-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-55', caption && !stacked ? 'h-11 w-9' : 'h-9 w-8')} onPointerDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)}>
        {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>}
    </div>;
  return <div className="flex w-full min-w-0 flex-col gap-2">
    {stacked ? <div className="flex min-w-0 flex-col gap-1.5"><label htmlFor={inputID} className={cn('text-sm font-medium text-ink', props.disabled && 'opacity-55', props['aria-invalid'] && 'text-danger')}><span id={`${generated}-caption`}>{caption}</span>{requiredMark}</label>{control}</div> : control}
    {strengthEnabled && <div data-password-strength="" className="relative h-7 shrink-0">{showStrength && <div id={`${inputID}-strength`} className="absolute inset-x-0 top-0 flex flex-col gap-1.5">
      <div role="meter" aria-label={t('密码强度')} aria-valuemin={0} aria-valuemax={4} aria-valuenow={score} aria-valuetext={strengthLabel} className="flex gap-1">
        {[1, 2, 3, 4].map(level => <span key={level} className={cn('h-1 flex-1 rounded-full bg-line transition-colors', score >= level && (score <= 2 ? 'bg-danger' : score === 3 ? 'bg-warning' : 'bg-success'))} />)}
      </div>
      <p className="text-xs leading-4 text-muted">{strengthLabel}</p>
    </div>}</div>}
  </div>;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; labelSuffix?: ReactNode }>(function Textarea({ className, label, labelSuffix, id, ...props }, ref) {
  const labelLayout = useContext(ControlLabelLayoutContext);
  const generated = useId();
  const inputID = id ?? generated;
  const caption = label;
  const stacked = !!caption && labelLayout === 'stacked';
  const textarea = <textarea ref={ref} id={inputID} className={cn(controlVariants(), !stacked && 'peer', 'min-h-24 py-3', className)} {...props} placeholder={caption && !stacked ? ' ' : props.placeholder} aria-labelledby={props['aria-labelledby'] ?? (caption ? `${generated}-caption` : undefined)} />;
  const captionNode = caption && <label htmlFor={inputID} className={cn(stacked ? 'text-sm font-medium text-ink' : 'pointer-events-none absolute start-3 top-0 origin-left scale-[0.85] text-sm leading-5 text-muted transition-[top,scale,color] duration-150 motion-reduce:transition-none peer-placeholder-shown:top-9 peer-placeholder-shown:scale-100 peer-focus:top-0 peer-focus:scale-[0.85] peer-focus:text-accent', props.disabled && stacked && 'opacity-55', props['aria-invalid'] && 'text-danger')}><span id={`${generated}-caption`}>{caption}</span>{labelSuffix ?? (props.required ? <span aria-hidden="true" className="ms-1 text-danger">*</span> : null)}</label>;
  return stacked ? <div className="flex min-w-0 flex-col gap-1.5">{captionNode}{textarea}</div> : <div className={cn('relative min-w-0', caption && 'pt-6')}>{textarea}{captionNode}</div>;
});

export const NativeSelect = forwardRef<HTMLSelectElement, InputHTMLAttributes<HTMLSelectElement>>(function NativeSelect({ className, ...props }, ref) {
  return <select ref={ref} className={cn(controlVariants(), 'h-9 appearance-none', className)} {...props} />;
});

export const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement> & { htmlFor?: string }>(function Label({ className, ...props }, ref) {
  return <LabelPrimitive.Root ref={ref} className={cn('text-sm font-medium text-ink select-none', className)} {...props} />;
});

export { controlVariants as controlSurface };
