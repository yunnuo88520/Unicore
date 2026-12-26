// Author: yunnuo <ymz@ebox.vip>
// Description: React Hook Form layer bound to contract schemas: pending, server field errors, first-error focus.
import { t, useLocale } from '@unicore/ui/i18n';
import { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useMemo, useRef, useState, type ReactElement, type ReactNode, type InputHTMLAttributes } from 'react';
import { useForm, FormProvider, useFormContext, Controller, type DefaultValues, type FieldValues, type RegisterOptions, type Resolver, type UseFormReturn, type Path } from 'react-hook-form';
import { flushSync } from 'react-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { AppError, constraints, constraintsToZod, type SchemaName } from '@unicore/sdk';
import { cn } from '@unicore/ui/cn';
import { Input, Textarea } from '@unicore/ui';

type Constraint = { $ref?: string; type?: string; properties?: Record<string, Constraint>; required?: readonly string[]; minLength?: number; maxLength?: number; minimum?: number; maximum?: number; format?: string };
type FieldDesign = { schema?: SchemaName; requiredMode: 'required' | 'optional' };
const FieldDesignContext = createContext<FieldDesign>({ requiredMode: 'required' });
function fieldConstraint(schema: SchemaName | undefined, name: string) {
  let node: Constraint | undefined = schema ? (constraints as Record<string, Constraint>)[schema] : undefined;
  let required = false;
  for (const part of name.split('.')) {
    if (node?.$ref) node = (constraints as Record<string, Constraint>)[node.$ref.split('/').at(-1)!];
    required = node?.required?.includes(part) ?? false;
    node = node?.properties?.[part];
  }
  return { ...node, required };
}
function FieldMark({ required, mode }: { required: boolean; mode: FieldDesign['requiredMode'] }) {
  return mode === 'optional' ? !required && <span className="ms-1 text-xs font-normal text-muted">{t('（选填）')}</span> : required && <span aria-hidden="true" className="ms-1 text-danger">*</span>;
}

// The first error row shifts every control below it. When that insertion lands
// between a button's pointerdown and pointerup, the browser dispatches the click
// to the common ancestor of the two targets and the first press is silently lost.
// A document-level press tracker lets a field hold its first row back until the
// active press ends; the row then stays reserved (invisible after resolution)
// exactly as before, so no later transition moves the layout either.
const pressWaiters = new Set<() => void>();
let pressDepth = 0;
let pressTracking = false;
function trackPointerPresses() {
  if (pressTracking || typeof document === 'undefined') return;
  pressTracking = true;
  const release = () => {
    pressDepth = Math.max(0, pressDepth - 1);
    if (pressDepth === 0 && pressWaiters.size) {
      const waiters = [...pressWaiters];
      pressWaiters.clear();
      // The click target is fixed by the pointerdown/up targets, both captured
      // before this flush, so revealing the row synchronously during pointerup
      // cannot steal the press. A scheduler-timed render can land arbitrarily
      // late on a loaded runner — commit the reveal in the same tick instead.
      flushSync(() => { for (const waiter of waiters) waiter(); });
    }
  };
  document.addEventListener('pointerdown', () => { pressDepth++; }, true);
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
}

/** Whether the error message row may occupy layout yet: the first insertion waits out an active press. */
function useErrorRow(message: string | undefined): { shown: boolean; text: string } {
  const lastError = useRef('');
  if (message) lastError.current = message;
  // One-way row lifecycle, decided at render time: idle (never errored) -> held
  // (first error arrived mid-press; the row stays out of the layout) -> shown
  // (released; the row then stays in the DOM forever, turning invisible when the
  // error resolves, so no later transition can shift the layout again). Re-holding
  // on the error-clearing render would unmount a visible row mid-press and shift
  // the layout exactly like the bug being fixed.
  const wantsRow = lastError.current !== '';
  const [rowState, setRowState] = useState<'idle' | 'held' | 'shown'>('idle');
  if (wantsRow && rowState === 'idle') setRowState(pressDepth > 0 ? 'held' : 'shown');
  const shown = rowState === 'shown';
  useEffect(() => {
    trackPointerPresses();
    if (rowState !== 'held') return;
    const flush = () => flushSync(() => setRowState('shown'));
    pressWaiters.add(flush);
    // A press that never releases (dragged off-window) must not hide the error forever.
    const fallback = setTimeout(flush, 3000);
    return () => { pressWaiters.delete(flush); clearTimeout(fallback); };
  }, [rowState]);
  return { shown, text: lastError.current };
}

type AppFormOptions<T extends FieldValues> = {
  schema?: SchemaName;
  defaultValues: T;
  onSubmit: (values: T) => void | Promise<void>;
};
export type AppForm<T extends FieldValues> = UseFormReturn<T> & {
  /** Submit handler; focuses the first invalid field automatically. */
  submit: (event?: React.BaseSyntheticEvent) => Promise<void>;
  /** Merge server-side AppError field errors and focus the first offending control. */
  applyServerError: (error: unknown) => void;
  serverError: AppError | null;
  /** @internal Rendered form element; AppForm registers it so focus never escapes this form. */
  focusScope: { current: HTMLFormElement | null };
  fieldDesign: FieldDesign;
};

export function useAppForm<T extends FieldValues>({ schema, defaultValues, onSubmit }: AppFormOptions<T>): AppForm<T> {
  const [serverError, setServerError] = useState<AppError | null>(null);
  // Error focus stays inside this form; a document-wide query would hit sibling forms.
  const scope = useRef<HTMLFormElement | null>(null);
  // The runtime contract schema is selected by name, so its shape cannot be
  // derived from T at compile time. Keep that boundary explicit.
  const resolver = useMemo(() => (schema ? (zodResolver(constraintsToZod(schema) as never) as unknown as Resolver<T>) : undefined), [schema]);
  const form = useForm<T, never, T>({ resolver, defaultValues: defaultValues as DefaultValues<T>, mode: 'onBlur', reValidateMode: 'onBlur' });
  const requiredCount = Object.keys(defaultValues).filter(name => fieldConstraint(schema, name).required).length;
  const fieldDesign: FieldDesign = { schema, requiredMode: requiredCount > Object.keys(defaultValues).length / 2 ? 'optional' : 'required' };
  const submit: AppForm<T>['submit'] = event => form.handleSubmit(async values => { setServerError(null); await onSubmit(values); })(event);
  function applyServerError(error: unknown) {
    if (!(error instanceof AppError)) return;
    setServerError(error);
    const fields = error.fields ?? {};
    // Field messages render beside their controls; non-field failures render
    // once in the shared form summary.
    for (const [name, message] of Object.entries(fields)) {
      if (name === '$form' || name === '') continue;
      form.setError(name as Path<T>, { type: 'server', message });
    }
    if (fields.$form || fields['']) form.setError('root', { type: 'server', message: fields.$form ?? fields[''] });
    queueMicrotask(() => {
      const controls = Array.from(scope.current?.querySelectorAll<HTMLElement>('[name]') ?? []);
      const target = controls.find(element => Object.hasOwn(fields, element.getAttribute('name') ?? ''));
      target?.focus();
    });
  }
  return Object.assign(form, { submit, applyServerError, serverError, focusScope: scope, fieldDesign }) as AppForm<T>;
}

export function AppForm<T extends FieldValues>({ form, className, children, requiredMode, layout = 'default', ...props }: { form: AppForm<T>; className?: string; children: ReactNode; requiredMode?: FieldDesign['requiredMode']; layout?: 'default' | 'panel' } & Omit<React.FormHTMLAttributes<HTMLFormElement>, 'onSubmit' | 'children'>) {
  useLocale();
  const rootMessage = form.formState.errors.root?.message as string | undefined;
  // Banner only for errors WITHOUT field targets: field-carrying errors render
  // inline next to their controls (applyServerError maps them), and rendering
  // the message twice breaks strict-mode queries.
  const nonField = form.serverError != null && Object.keys(form.serverError.fields ?? {}).length === 0;
  const serverMessage = rootMessage ?? (nonField ? form.serverError?.message ?? null : null);
  return <FormProvider {...form}><FieldDesignContext.Provider value={{ ...form.fieldDesign, requiredMode: requiredMode ?? form.fieldDesign.requiredMode }}>
    <form {...props} ref={element => { form.focusScope.current = element; }} className={cn(layout === 'panel' ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden' : 'flex min-w-0 flex-col gap-4', className)} noValidate aria-busy={form.formState.isSubmitting} onSubmit={event => {
      event.preventDefault();
      // Nested editors render their own <form>s (link dialogs and similar);
      // their submit events bubble through the React tree — only submit when
      // this form is the event's own target.
      if (event.target !== event.currentTarget) return;
      void form.submit(event);
    }}>
      {/* Pass the resolved message explicitly: FormProvider omits custom properties. */}
      <FormSummary message={serverMessage} />
      {children}
    </form>
  </FieldDesignContext.Provider></FormProvider>;
}

/** Scrollable content region for forms hosted in a side panel or drawer. */
export function AppFormBody({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} data-slot="app-form-body" className={cn('flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5 sm:p-6', className)}>{children}</div>;
}

/** Stable action region for panel forms; short actions stay together at every viewport. */
export function AppFormFooter({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} data-slot="app-form-footer" className={cn('flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 py-4 sm:px-6', className)}>{children}</div>;
}

/** Contract-style field wrapper: label, injected registration, aria-invalid and localized error message. */
export function AppField<T extends FieldValues>({ name, label, hint, rules, onFieldChange, children, className, required: requiredProp, floating: floatingProp }: {
  name: Path<T>;
  label: ReactNode;
  /** Deliberate help text only; constraint-derived captions ("填写 1 至 64 个字符") stay out of the UI. */
  hint?: ReactNode;
  /** Extra react-hook-form registration options (valueAsNumber, validate, blur rules...). */
  rules?: RegisterOptions<T, Path<T>>;
  /** Side effect alongside registration, for pages that reset wizard state on field edits. */
  onFieldChange?: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  children: ReactElement<InputHTMLAttributes<HTMLInputElement>>;
  className?: string;
  required?: boolean;
  /** Stack the label above a native input/textarea so placeholders stay visible; default floats the caption inside the control. */
  floating?: boolean;
}) {
  useLocale();
  const { register, getFieldState, getValues, setValue, clearErrors, formState } = useFormContext<T>();
  const id = useId();
  const message = getFieldState(name, formState).error?.message;
  const registration = register(name, rules);
  const design = useContext(FieldDesignContext);
  const constraint = fieldConstraint(design.schema, name);
  const required = requiredProp ?? (!!rules?.required || children.props.required || constraint.required);
  const floating = floatingProp ?? (children.type === Input || children.type === Textarea);
  const mark = <FieldMark required={required} mode={design.requiredMode} />;
  // Once a field has shown an error the message row stays reserved (invisible
  // after the error resolves): blur validation would otherwise add or remove
  // the row between a submit button's mousedown and mouseup, moving the button
  // so the click lands outside it — on narrow viewports the submit becomes a
  // silent no-op. The very first insertion is held back until the active press
  // ends (useErrorRow), so the initial reveal cannot swallow a click either.
  const errorRow = useErrorRow(message);
  return <div data-app-field="" data-invalid={!!message || undefined} className={cn('flex min-w-0 flex-col gap-1.5', className)}>
    {!floating && <label htmlFor={id} className="text-sm font-medium text-ink">{label}{mark}</label>}
    {isValidElement(children) ? cloneElement(children, {
      id,
      ...(floating ? { label, labelSuffix: mark } : {}),
      name: registration.name,
      'aria-required': required || undefined,
      'aria-label': children.props['aria-label'] ?? (typeof label === 'string' ? label : undefined),
      onChange: event => { if (getFieldState(name).error?.type === 'server') clearErrors(name); registration.onChange(event); children.props.onChange?.(event); onFieldChange?.(event); },
      onBlur: event => {
        // A client blur cannot resolve a server rejection of an unchanged value.
        // Retaining it also prevents links below the error moving during a click.
        if (getFieldState(name).error?.type === 'server') setValue(name, getValues(name), { shouldTouch: true });
        else registration.onBlur(event);
        children.props.onBlur?.(event);
      },
      ref: registration.ref,
      'aria-invalid': !!message,
      'aria-describedby': [hint ? `${id}-hint` : '', message ? `${id}-error` : '', children.props['aria-describedby']].filter(Boolean).join(' ') || undefined,
    } as InputHTMLAttributes<HTMLInputElement>) : children}
    {errorRow.shown && <p id={`${id}-error`} role={message ? 'alert' : undefined} className={cn('text-xs', message ? 'text-danger' : 'invisible')}>{t(errorRow.text)}</p>}
    {hint && <p id={`${id}-hint`} className="text-xs leading-5 text-muted">{hint}</p>}
  </div>;
}

/** Controller-based field for non-native controls (Radix Select, Switch, Checkbox...). */
export type ControlledField = {
  value: unknown;
  onChange: (value: unknown) => void;
  onBlur: () => void;
  disabled?: boolean;
  name: string;
  id: string;
  ref: (element: unknown) => void;
  'aria-invalid': boolean;
  'aria-describedby'?: string;
  'aria-labelledby'?: string;
};

export function AppControllerField<T extends FieldValues>({ name, label, hint, children, className, required: requiredProp, floating = false }: { name: Path<T>; label?: ReactNode; hint?: ReactNode; children: (field: ControlledField) => ReactNode; className?: string; required?: boolean; floating?: boolean }) {
  useLocale();
  const { control, getFieldState, getValues, setValue, clearErrors } = useFormContext<T>();
  const id = useId();
  const design = useContext(FieldDesignContext);
  const required = requiredProp ?? fieldConstraint(design.schema, name).required;
  return <Controller
    control={control}
    name={name}
    render={({ field, fieldState }) => <ControlledFieldShell id={id} label={label} hint={hint} required={required} mode={design.requiredMode} invalid={fieldState.invalid} message={fieldState.error?.message} floating={floating} className={className}>
      {children({ ...field, id,
        onChange: value => { if (getFieldState(name).error?.type === 'server') clearErrors(name); field.onChange(value); },
        onBlur: () => { if (getFieldState(name).error?.type === 'server') setValue(name, getValues(name), { shouldTouch: true }); else field.onBlur(); },
        'aria-labelledby': label ? `${id}-label` : undefined, 'aria-invalid': fieldState.invalid, 'aria-describedby': [hint ? `${id}-hint` : '', fieldState.error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined })}
    </ControlledFieldShell>}
  />;
}

function ControlledFieldShell({ id, label, hint, required, mode, invalid, message, floating, className, children }: {
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
  required: boolean;
  mode: FieldDesign['requiredMode'];
  invalid: boolean;
  message?: string;
  floating: boolean;
  className?: string;
  children: ReactNode;
}) {
  const errorRow = useErrorRow(message);
  return <div data-app-field="" data-invalid={invalid || undefined} className={cn('flex min-w-0 flex-col gap-1.5', className)}>
    {label && <label htmlFor={id} className={cn('text-sm font-medium text-ink', floating && 'sr-only')}><span id={`${id}-label`}>{label}</span><FieldMark required={required} mode={mode} /></label>}
    {children}
    {errorRow.shown && <p id={`${id}-error`} role={message ? 'alert' : undefined} className={cn('min-h-4 text-xs', message ? 'text-danger' : 'invisible')}>{message ? t(message) : t(errorRow.text)}</p>}
    {hint && <p id={`${id}-hint`} className="text-xs leading-5 text-muted">{hint}</p>}
  </div>;
}

/** Form-wide error banner: root/server messages only. Field errors render inline in their AppField,
 *  so the banner never duplicates them and never follows the user across wizard steps. */
export function FormSummary({ message: suppliedMessage }: { message?: string | null } = {}) {
  useLocale();
  const form = useFormContext();
  const root = form.formState.errors.root?.message as string | undefined;
  // Standalone consumers may provide the extended form context themselves.
  // Field errors stay beside their controls; root overrides stay authoritative.
  const server = (form as unknown as { serverError?: AppError | null }).serverError ?? null;
  const nonField = server && Object.keys(server.fields ?? {}).length === 0;
  const message = suppliedMessage ?? root ?? (nonField ? server.message : null);
  if (!message) return null;
  return <div role="alert" aria-label={t('表单校验')} tabIndex={-1} className="mb-3 rounded-md border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
    <p>{t(message)}</p>
  </div>;
}

/** Readonly display row for detail panels. */
export function StaticField({ label, children }: { label: ReactNode; children: ReactNode }) {
  useLocale();
  return <div className="flex flex-col gap-1">
    <span className="text-xs text-muted">{label}</span>
    <span className="text-sm text-ink">{children}</span>
  </div>;
}
