// Author: yunnuo <ymz@ebox.vip>
// Description: Radio group over the Radix primitive: one required choice out of few, inline pills.
// Use for small exclusive choices in forms; many options belong in Select, booleans in Switch.
import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import { cn } from './cn';
import { fieldFrame } from './input';

export const RadioGroup = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root> & { label?: string }>(function RadioGroup({ className, label, ...props }, ref) {
  return <RadioGroupPrimitive.Root ref={ref} aria-label={label} className={cn('group/radios flex flex-wrap items-center gap-2', className)} {...props} />;
});

export const RadioGroupItem = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item> & { itemLabel: string; name?: string }>(function RadioGroupItem({ className, itemLabel, children, ...props }, ref) {
  return <RadioGroupPrimitive.Item ref={ref} aria-label={itemLabel}
    className={cn(fieldFrame, 'group relative flex min-h-9 items-center gap-2 px-3 text-base text-ink data-[state=checked]:not-aria-invalid:not-focus-visible:border-primary-line data-[state=checked]:bg-primary-soft data-[state=checked]:text-accent group-aria-invalid/radios:border-danger! group-aria-invalid/radios:ring-2 group-aria-invalid/radios:ring-danger/15', className)} {...props}>
    <span className="relative flex size-3.5 shrink-0 items-center justify-center" aria-hidden="true">
      <span className="absolute size-3.5 rounded-full border border-line-strong group-data-[state=checked]:border-accent" />
      <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-accent" />
    </span>
    {children}
  </RadioGroupPrimitive.Item>;
});
