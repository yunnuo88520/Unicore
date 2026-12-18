// Author: yunnuo <ymz@ebox.vip>
// Description: Radix select primitives plus a compact SimpleSelect for plain string options.
import { Children, forwardRef, isValidElement, useId, type ReactNode } from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { t, useLocale } from './i18n';
import { cn } from './cn';
import { fieldFrame, fieldText } from './input';

import { Combobox } from './controls/combobox';
import { assignRef } from './controls/utils';

export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;

export const selectTriggerVariants = cva(
  [fieldFrame, fieldText, 'flex h-9 min-w-0 items-center justify-between gap-2 px-3 text-start font-normal data-[placeholder]:text-muted [&>span]:truncate'],
  {
    variants: {
      width: {
        full: 'w-full',
        auto: 'w-auto min-w-32 max-w-full',
      },
    },
    defaultVariants: { width: 'full' },
  },
);

export const SelectTrigger = forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger> & VariantProps<typeof selectTriggerVariants> & { readOnly?: boolean }>(function SelectTrigger({ className, width, children, readOnly, ...props }, ref) {
  return <SelectPrimitive.Trigger ref={ref} data-slot="select-trigger"
    className={cn(selectTriggerVariants({ width }), className)}
    {...props} aria-readonly={readOnly || props['aria-readonly']}
    onPointerDown={event => { props.onPointerDown?.(event); if (readOnly) { event.preventDefault(); event.currentTarget.focus(); } }}
    onClick={event => { props.onClick?.(event); if (readOnly) event.preventDefault(); }}
    onKeyDown={event => { props.onKeyDown?.(event); if (readOnly && (event.key.length === 1 || ['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key))) event.preventDefault(); }}>
    {children}
    <SelectPrimitive.Icon asChild><ChevronDown size={16} className="shrink-0 text-muted transition-transform duration-150 [[data-state=open]>&]:rotate-180" aria-hidden="true" /></SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>;
});

export const SelectContent = forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>>(function SelectContent({ className, children, position = 'popper', ...props }, ref) {
  return <SelectPrimitive.Portal>
    <SelectPrimitive.Content ref={ref} position={position} sideOffset={4}
      className={cn(fieldText, 'z-50 max-h-[min(18rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-2xl border border-line bg-surface p-2 shadow-floating ui-motion-floating', className)} {...props}>
      <SelectPrimitive.Viewport className="max-h-[min(18rem,var(--radix-select-content-available-height))] overscroll-contain">{children}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>;
});

export const SelectItem = forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>>(function SelectItem({ className, children, ...props }, ref) {
  return <SelectPrimitive.Item ref={ref} className={cn(fieldText, 'relative flex min-h-9 cursor-pointer select-none items-center rounded-lg py-2 ps-8 pe-3 outline-none data-[highlighted]:bg-surface-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-50', className)} {...props}>
    <span className="absolute start-2 flex size-4 items-center justify-center"><SelectPrimitive.ItemIndicator><Check size={13} /></SelectPrimitive.ItemIndicator></span>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
  </SelectPrimitive.Item>;
});

type SimpleSelectProps = Omit<React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>, 'value' | 'onChange' | 'onBlur'> & {
  label?: string; value: string; onChange: (value: string) => void; options: readonly { value: string; label: string; disabled?: boolean }[]; placeholder?: string; name?: string;
  /** Compact filters may explicitly retain a dropdown; form choices default to count-based presentation. */
  presentation?: 'auto' | 'dropdown' | 'combobox';
  readOnly?: boolean;
  /** Width preset for the trigger: full width in forms, auto-sized inline in toolbars. */
  width?: 'full' | 'auto';
  onBlur?: React.FocusEventHandler<HTMLElement>;
};

/** Converts existing declarative option data while the rendered control follows the choice-count rule. */
export function selectOptions(children: ReactNode): { value: string; label: string; disabled?: boolean }[] {
  const result: { value: string; label: string; disabled?: boolean }[] = [];
  const text = (node: ReactNode): string => Children.toArray(node).map(child => isValidElement<{ children?: ReactNode }>(child) ? text(child.props.children) : String(child)).join('');
  Children.forEach(children, child => {
    if (!isValidElement<{ value?: unknown; disabled?: boolean; children?: ReactNode }>(child)) return;
    if (child.type === 'option') result.push({ value: String(child.props.value ?? text(child.props.children)), label: text(child.props.children), disabled: child.props.disabled });
    else result.push(...selectOptions(child.props.children));
  });
  return result;
}

export const SimpleSelect = forwardRef<HTMLElement, SimpleSelectProps>(function SimpleSelect({ label, value, onChange, options, placeholder, disabled, className, id, name, presentation = 'auto', width, ...props }, ref) {
  useLocale();
  const emptyValue = useId();
  const dropdownValue = value === '' && options.some(option => option.value === '') ? emptyValue : value;
  const accessibleLabel = props['aria-label'] ?? (label ? t(label) : undefined);
  if (presentation === 'combobox' || presentation === 'auto' && options.length > 20) return <Combobox ref={node => assignRef(ref, node)} id={id} name={name} label={accessibleLabel ?? ''} placeholder={placeholder ? t(placeholder) : undefined} value={value} onValueChange={onChange} options={options} disabled={disabled} readOnly={props.readOnly} className={className} aria-labelledby={props['aria-labelledby']} aria-invalid={props['aria-invalid']} aria-describedby={props['aria-describedby']} onBlur={props.onBlur} />;
  return <Select value={dropdownValue} onValueChange={next => onChange(next === emptyValue ? '' : next)} disabled={disabled} name={name}>
    <SelectTrigger {...props} ref={node => assignRef(ref, node)} name={name} id={id} width={width} aria-label={accessibleLabel} className={className}>
      <SelectValue placeholder={placeholder ? t(placeholder) : undefined} />
    </SelectTrigger>
    <SelectContent>
      {options.map(option => <SelectItem key={option.value} value={option.value === '' ? emptyValue : option.value} disabled={option.disabled}>{t(option.label)}</SelectItem>)}
    </SelectContent>
  </Select>;
});
