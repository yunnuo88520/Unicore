// Author: yunnuo <ymz@ebox.vip>
// Description: React Hook Form layer bound to contract schemas: pending, server field errors, first-error focus.
import { t, useLocale } from '@unicore/ui/i18n';
import { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useMemo, useRef, useState, type ReactElement, type ReactNode, type InputHTMLAttributes, type RefAttributes } from 'react';
import { useForm, FormProvider, useFormContext, Controller, type DefaultValues, type FieldValues, type RegisterOptions, type Resolver, type UseFormReturn, type Path } from 'react-hook-form';
import { flushSync } from 'react-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { AppError, constraints, constraintsToZod, type SchemaName } from '@unicore/sdk';
import { cn } from '@unicore/ui/cn';
import { ControlLabelProvider, FloatingError, ValidationLine, ValidationText } from '@unicore/ui';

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

// Defer announcements until the current pointer gesture finishes. Neither
// showing nor clearing the text changes the reserved line height.
const pressWaiters = new Set<() => void>();
const pressedPointers = new Set<number>();
let pressTracking = false;
function trackPointerPresses() {
  if (pressTracking || typeof document === 'undefined') return;
  pressTracking = true;
  const release = (event?: PointerEvent) => {
    if (event) pressedPointers.delete(event.pointerId);
    else pressedPointers.clear();
    if (!pressedPointers.size && pressWaiters.size) {
      const waiters = [...pressWaiters];
      pressWaiters.clear();
      // The click target is fixed by the pointerdown/up targets, both captured
      // before this flush, so revealing the row synchronously during pointerup
      // cannot steal the press. A scheduler-timed render can land arbitrarily
      // late on a loaded runner — commit the reveal in the same tick instead.
      flushSync(() => { for (const waiter of waiters) waiter(); });
    }
  };
  document.addEventListener('pointerdown', event => pressedPointers.add(event.pointerId), true);
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  // The OS may deliver pointerup to another window after focus changes.
  window.addEventListener('blur', () => release());
  window.addEventListener('pagehide', () => release());
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
}

/** Always mount the slot, including before validation. Long explanations expand
 * on hover or keyboard/touch focus above adjacent content, without moving it. */
export function FieldFeedback({ id, message, role = 'alert' }: { id?: string; message?: string; role?: 'alert' | 'status' }) {
  useLocale();
  useEffect(trackPointerPresses, []);
  return <ValidationLine id={id}>{message && <FieldError message={message} role={role} />}</ValidationLine>;
}

function FieldError({ message, role }: { message: string; role: 'alert' | 'status' }) {
  const [held, setHeld] = useState(() => pressedPointers.size > 0);
  useEffect(() => {
    if (!held) return;
    const flush = () => setHeld(false);
    if (!pressedPointers.size) { flush(); return; }
    pressWaiters.add(flush);
    const fallback = setTimeout(flush, 3000);
    return () => { pressWaiters.delete(flush); clearTimeout(fallback); };
  }, [held]);
  return held ? null : <ValidationText message={t(message)} role={role} />;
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
  const form = useForm<T, never, T>({ resolver, defaultValues: defaultValues as DefaultValues<T>, mode: 'onBlur', reValidateMode: 'onChange' });
  const fieldDesign: FieldDesign = { schema, requiredMode: 'required' };
  const submit: AppForm<T>['submit'] = event => form.handleSubmit(async values => { setServerError(null); await onSubmit(values); })(event);
  function applyServerError(error: unknown) {
    if (!(error instanceof AppError)) {
      if (error instanceof Error) form.setError('root', { type: 'server', message: error.message });
      return;
    }
    if (error.code === 'SESSION_CHANGED') return;
    setServerError(error);
    const fields = error.fields ?? {};
    // Do not swallow a rejection for a field absent from this step of a wizard.
    const controls = Array.from(scope.current?.querySelectorAll<HTMLElement>('[name], [data-field-name]') ?? []);
    const names = new Set(controls.map(node => node.dataset.fieldName ?? node.getAttribute('name')));
    const mapped = Object.entries(fields).filter(([name, message]) => name && name !== '$form' && message && names.has(name));
    if (mapped.length) form.clearErrors('root');
    else form.setError('root', { type: 'server', message: fields.$form || fields[''] || error.message });
    for (const [name, message] of mapped) form.setError(name as Path<T>, { type: 'server', message });
    queueMicrotask(() => {
      const first = controls.find(node => mapped.some(([name]) => name === (node.dataset.fieldName ?? node.getAttribute('name'))));
      const name = first?.dataset.fieldName ?? first?.getAttribute('name');
      if (name) form.setFocus(name as Path<T>);
    });
  }
  return Object.assign(form, { submit, applyServerError, serverError, focusScope: scope, fieldDesign }) as AppForm<T>;
}

export function AppForm<T extends FieldValues>({ form, className, children, requiredMode, layout = 'default', ...props }: { form: AppForm<T>; className?: string; children: ReactNode; requiredMode?: FieldDesign['requiredMode']; layout?: 'default' | 'panel' } & Omit<React.FormHTMLAttributes<HTMLFormElement>, 'onSubmit' | 'children'>) {
  useLocale();
  const rootMessage = form.formState.errors.root?.message as string | undefined;
  // Only unscoped rejections use the form-level notification.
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
export function AppField<T extends FieldValues>({ name, label, hint, rules, onFieldChange, children, className, required: requiredProp, floating = false }: {
  name: Path<T>;
  label: ReactNode;
  /** Deliberate help text only; constraint-derived captions ("填写 1 至 64 个字符") stay out of the UI. */
  hint?: ReactNode;
  /** Extra react-hook-form registration options (valueAsNumber, validate, blur rules...). */
  rules?: RegisterOptions<T, Path<T>>;
  /** Side effect after registration/revalidation, for wizard state and conditional field rules. */
  onFieldChange?: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  children: ReactElement<InputHTMLAttributes<HTMLInputElement>>;
  className?: string;
  required?: boolean;
  /** Explicit opt-in for a floating native input/textarea label; fields default to stacked labels. */
  floating?: boolean;
}) {
  useLocale();
  const { register, getFieldState, getValues, setValue, clearErrors, trigger, formState } = useFormContext<T>();
  const id = useId();
  const message = getFieldState(name, formState).error?.message;
  const registration = register(name, rules);
  const childRef = (children.props as RefAttributes<HTMLInputElement>).ref;
  const registrationRef = registration.ref;
  const ref = useMemo(() => (element: HTMLInputElement | null) => {
    registrationRef(element);
    if (typeof childRef === 'function') {
      const cleanup = childRef(element);
      if (typeof cleanup === 'function') return () => { cleanup(); registrationRef(null); };
    } else if (childRef) childRef.current = element;
  }, [childRef, registrationRef]);
  const design = useContext(FieldDesignContext);
  const constraint = fieldConstraint(design.schema, name);
  const required = requiredProp ?? (!!rules?.required || children.props.required || constraint.required);
  const mark = <FieldMark required={required} mode={design.requiredMode} />;
  return <div data-app-field="" data-field-name={name} data-invalid={!!message || undefined} className={cn('flex min-w-0 flex-col gap-1.5', className)}>
    {!floating && <label htmlFor={id} className="text-sm font-medium text-ink">{label}{mark}</label>}
    {hint && <p id={`${id}-hint`} className="text-xs leading-5 text-muted">{hint}</p>}
    <ControlLabelProvider layout={floating ? 'floating' : 'stacked'}>{isValidElement(children) ? cloneElement(children, {
      id,
      ...(floating ? { label, labelSuffix: mark } : {}),
      name: registration.name,
      'aria-required': required || undefined,
      'aria-label': children.props['aria-label'] ?? (typeof label === 'string' ? label : undefined),
      onChange: async event => {
        const error = getFieldState(name).error;
        if (error?.type === 'server') clearErrors(name);
        const changed = registration.onChange(event);
        children.props.onChange?.(event);
        await changed;
        // RHF's reValidateMode starts after submit. Reward a corrected blur
        // error before the first submit too, without validating pristine fields.
        if (error && error.type !== 'server' && !formState.isSubmitted) await trigger(name);
        // Wizard rules can refine a contract after this field's base validation.
        onFieldChange?.(event);
      },
      onBlur: event => {
        // A client blur cannot resolve a server rejection of an unchanged value.
        // Retaining it also prevents links below the error moving during a click.
        if (getFieldState(name).error?.type === 'server') setValue(name, getValues(name), { shouldTouch: true });
        else registration.onBlur(event);
        children.props.onBlur?.(event);
      },
      ref,
      'aria-invalid': !!message,
      'aria-describedby': [hint ? `${id}-hint` : '', message ? `${id}-error` : '', children.props['aria-describedby']].filter(Boolean).join(' ') || undefined,
    } as InputHTMLAttributes<HTMLInputElement>) : children}</ControlLabelProvider>
    <FieldFeedback id={`${id}-error`} message={message} />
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
  'aria-required'?: boolean;
  'aria-describedby'?: string;
  'aria-labelledby'?: string;
};

export function AppControllerField<T extends FieldValues>({ name, label, hint, children, className, required: requiredProp, floating = false, requiredMessage, status }: { name: Path<T>; label?: ReactNode; hint?: ReactNode; children: (field: ControlledField) => ReactNode; className?: string; required?: boolean; floating?: boolean; requiredMessage?: string; status?: string }) {
  useLocale();
  const { control, getFieldState, getValues, setValue, clearErrors, trigger, formState } = useFormContext<T>();
  const id = useId();
  const design = useContext(FieldDesignContext);
  const required = requiredProp ?? fieldConstraint(design.schema, name).required;
  return <Controller
    control={control}
    name={name}
    render={({ field, fieldState }) => {
      const errorMessage = requiredMessage && fieldState.error && fieldState.error.type !== 'server' && (field.value === '' || field.value == null || Array.isArray(field.value) && !field.value.length)
        ? requiredMessage
        : fieldState.error?.message;
      return <ControlledFieldShell name={name} id={id} label={label} hint={hint} required={required} mode={design.requiredMode} invalid={fieldState.invalid} message={errorMessage} status={status} floating={floating} className={className}>
      {children({ ...field, id,
        onChange: value => {
          const error = getFieldState(name).error;
          if (error?.type === 'server') clearErrors(name);
          field.onChange(value);
          if (error && error.type !== 'server' && !formState.isSubmitted) void trigger(name);
        },
        onBlur: () => { if (getFieldState(name).error?.type === 'server') setValue(name, getValues(name), { shouldTouch: true }); else field.onBlur(); },
        'aria-required': required || undefined,
        'aria-labelledby': label ? `${id}-label` : undefined, 'aria-invalid': fieldState.invalid, 'aria-describedby': [hint ? `${id}-hint` : '', fieldState.error || status ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined })}
      </ControlledFieldShell>;
    }}
  />;
}

function ControlledFieldShell({ name, id, label, hint, required, mode, invalid, message, status, floating, className, children }: {
  name: string;
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
  required: boolean;
  mode: FieldDesign['requiredMode'];
  invalid: boolean;
  message?: string;
  /** Non-error information shares the reserved line; a validation error takes precedence. */
  status?: string;
  floating: boolean;
  className?: string;
  children: ReactNode;
}) {
  return <div data-app-field="" data-field-name={name} data-invalid={invalid || undefined} className={cn('flex min-w-0 flex-col gap-1.5', className)}>
    {label && <label htmlFor={id} className={cn('text-sm font-medium text-ink', floating && 'sr-only')}><span id={`${id}-label`}>{label}</span><FieldMark required={required} mode={mode} /></label>}
    {hint && <p id={`${id}-hint`} className="text-xs leading-5 text-muted">{hint}</p>}
    {children}
    <FieldFeedback id={`${id}-error`} message={message ?? status} role={message ? 'alert' : 'status'} />
  </div>;
}

/** Render a root rejection outside the form without duplicating field errors. */
export function FormSummary({ message: suppliedMessage }: { message?: string | null } = {}) {
  useLocale();
  const form = useFormContext();
  const root = form.formState.errors.root?.message as string | undefined;
  // Standalone consumers may provide the extended form context themselves.
  // Explicit root overrides stay authoritative.
  const server = (form as unknown as { serverError?: AppError | null }).serverError ?? null;
  const nonField = server && Object.keys(server.fields ?? {}).length === 0;
  const message = suppliedMessage ?? root ?? (nonField ? server.message : null);
  if (!message) return null;
  return <FloatingError label={t('表单校验')}>{t(message)}</FloatingError>;
}

/** Readonly display row for detail panels. */
export function StaticField({ label, children }: { label: ReactNode; children: ReactNode }) {
  useLocale();
  return <div className="flex flex-col gap-1">
    <span className="text-xs text-muted">{label}</span>
    <span className="text-sm text-ink">{children}</span>
  </div>;
}
