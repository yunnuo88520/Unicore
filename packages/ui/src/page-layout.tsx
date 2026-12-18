// Author: yunnuo <ymz@ebox.vip>
// Description: Shared page, section, form-section, and description-list layout primitives so pages converge on consistent proportions.
import type { HTMLAttributes, ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './card';
import { cn } from './cn';
import { ControlLabelProvider } from './input';
import { PageHeader } from './page-header';

const containerWidths = {
  narrow: 'max-w-3xl',
  form: 'max-w-5xl',
  wide: 'mx-auto max-w-[96rem]',
  default: 'w-full',
  full: 'w-full',
} as const;

const containerGaps = {
  sm: 'gap-4',
  md: 'gap-6',
  lg: 'gap-8',
} as const;

export type PageContainerProps = HTMLAttributes<HTMLDivElement> & {
  /** Content max-width preset: `form` caps at 5xl, `wide` centers at 96rem for settings, `narrow` caps focused flows at 3xl. */
  width?: keyof typeof containerWidths;
  gap?: keyof typeof containerGaps;
};

/** Standard vertical flow container for workspace pages; preserves min-w-0 inside grid/flex shells. */
export function PageContainer({ width = 'default', gap = 'md', className, children, ...props }: PageContainerProps) {
  return <div
    data-slot="page-container"
    data-width={width}
    className={cn('flex w-full min-w-0 flex-col', containerWidths[width], containerGaps[gap], className)}
    {...props}
  >
    {children}
  </div>;
}

export type PageSectionProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  as?: 'h2' | 'h3';
};

/** Named sub-section within a page: pairs a semantic h2/h3 PageHeader with consistent body spacing. */
export function PageSection({ title, description, actions, as = 'h2', className, children, ...props }: PageSectionProps) {
  return <section data-slot="page-section" className={cn('flex min-w-0 flex-col gap-3.5', className)} {...props}>
    <PageHeader as={as} title={title} description={description} actions={actions} />
    {children}
  </section>;
}

export type FormSectionProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Decorative section mark rendered beside the heading; must be aria-hidden. */
  icon?: ReactNode;
  /** `split` places title/description beside an outlined card on wide screens; `card` keeps a single vertical card. */
  layout?: 'split' | 'card';
  headingAs?: 'h2' | 'h3';
  footer?: ReactNode;
  contentClassName?: string;
};

/** Structured configuration or form section with automatic stacked input labels and bounded column widths. */
export function FormSection({
  title,
  description,
  actions,
  icon,
  layout = 'split',
  headingAs: Heading = 'h2',
  footer,
  className,
  contentClassName,
  children,
  ...props
}: FormSectionProps) {
  const body = <ControlLabelProvider layout="stacked">{children}</ControlLabelProvider>;
  if (layout === 'card') {
    return <section data-slot="form-section" className={cn('min-w-0', className)} {...props}>
      <Card variant="outlined" className="overflow-hidden border-line-strong shadow-card">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 border-primary-line/50 bg-primary-soft/70">
          <div className="flex min-w-0 items-start gap-3">
            {icon && <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary-line/70 bg-surface text-accent shadow-tint">{icon}</span>}
            <div className="min-w-0">
              <Heading className="text-md font-semibold text-ink">{title}</Heading>
              {description && <CardDescription className="mt-1">{description}</CardDescription>}
            </div>
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </CardHeader>
        <CardContent className={cn('flex min-w-0 flex-col gap-4 p-5 sm:p-6', contentClassName)}>
          {body}
        </CardContent>
        {footer && <CardFooter className="flex-wrap justify-end gap-2 px-5 py-3.5 sm:px-6">{footer}</CardFooter>}
      </Card>
    </section>;
  }
  return <section
    data-slot="form-section"
    className={cn('grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-8', className)}
    {...props}
  >
    <div className="min-w-0 lg:pt-1">
      <Heading className="flex items-center gap-2 text-md font-semibold text-ink">
        {icon && <span className="text-accent">{icon}</span>}
        {title}
      </Heading>
      {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
      {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    <Card variant="outlined" className="min-w-0 border-line-strong shadow-card">
      <CardContent className={cn('flex min-w-0 flex-col gap-4 p-5 sm:p-6', contentClassName)}>
        {body}
      </CardContent>
      {footer && <CardFooter className="flex-wrap justify-end gap-2 px-5 py-3.5 sm:px-6">{footer}</CardFooter>}
    </Card>
  </section>;
}

export type FormGridProps = HTMLAttributes<HTMLDivElement> & {
  columns?: 1 | 2 | 3;
};

/** Automatic pairs follow container width; explicit column plans remain available for settings. */
export function FormGrid({ columns, className, children, ...props }: FormGridProps) {
  return <div
    data-slot="form-grid"
    className={cn(
      columns === 3
        ? 'grid min-w-0 grid-cols-1 items-start gap-4 sm:grid-cols-2 2xl:grid-cols-3'
        : columns === 2
          ? 'grid min-w-0 grid-cols-1 items-start gap-4 sm:grid-cols-2'
          : columns === 1 ? 'flex min-w-0 flex-col gap-4' : 'form-flow min-w-0',
      className,
    )}
    {...props}
  >
    {children}
  </div>;
}

export type FormActionsBarProps = HTMLAttributes<HTMLDivElement> & {
  hint?: ReactNode;
};

/** Consistent bottom action row for page-level forms; aligns optional status hint on the start and actions on the end. */
export function FormActionsBar({ hint, className, children, ...props }: FormActionsBarProps) {
  return <div data-slot="form-actions-bar" className={cn('flex min-w-0 flex-wrap items-center justify-end gap-3 border-t border-line pt-4', className)} {...props}>
    {hint && <div className="me-auto min-w-0 text-sm text-muted">{hint}</div>}
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>;
}

export type DescriptionItem = {
  id?: string;
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  span?: 1 | 2;
};

const descriptionColumns = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
} as const;

export type DescriptionListProps = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  items: readonly DescriptionItem[];
  columns?: keyof typeof descriptionColumns;
  variant?: 'outlined' | 'soft';
};

/** Structured read-only key/value summary card for infrastructure, network, or runtime status details. */
export function DescriptionList({
  title,
  description,
  actions,
  items,
  columns = 2,
  variant = 'outlined',
  className,
  ...props
}: DescriptionListProps) {
  return <Card variant={variant} data-slot="description-list" className={cn('min-w-0', className)} {...props}>
    {(title || description || actions) && <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {title && <CardTitle>{title}</CardTitle>}
        {description && <CardDescription className="mt-1">{description}</CardDescription>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </CardHeader>}
    <CardContent>
      <dl className={cn('grid min-w-0 gap-x-6 gap-y-4', descriptionColumns[columns])}>
        {items.map((item, index) => <div key={item.id ?? index} className={cn('min-w-0', item.span === 2 && 'sm:col-span-2')}>
          <dt className="text-sm font-medium text-muted">{item.label}</dt>
          <dd className="mt-1 min-w-0 break-words text-sm text-ink">{item.value}</dd>
          {item.hint && <p className="mt-1 text-sm leading-relaxed text-muted">{item.hint}</p>}
        </div>)}
      </dl>
    </CardContent>
  </Card>;
}
