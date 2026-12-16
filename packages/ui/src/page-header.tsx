// Author: yunnuo <ymz@ebox.vip>
// Description: Page or panel section header: heading with optional description on one side, actions on the other.
// Chrome-free: drop it into a CardContent (or any container) and let the caller own the surface.
import { createContext, useContext, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';

/** A shell can place the page's single h1 beside its tools without duplicating the title. */
export const PageTitleTarget = createContext<HTMLElement | null>(null);

export type PageHeaderProps = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Decorative identity mark shown beside the heading; must be aria-hidden. */
  icon?: ReactNode;
  as?: 'h1' | 'h2' | 'h3';
};

export function PageHeader({ title, description, actions, icon, className, as: Heading = 'h1', ...props }: PageHeaderProps) {
  const target = useContext(PageTitleTarget);
  if (target && Heading === 'h1') {
    return <>
      {createPortal(<h1 className="text-xl font-semibold text-ink [overflow-wrap:anywhere] max-md:text-base">{title}</h1>, target)}
      {actions && <div className={cn('flex flex-wrap items-center justify-end gap-2', className)} data-page-header {...props}>{actions}</div>}
    </>;
  }
  return <div className={cn('flex flex-wrap items-start justify-between gap-3', className)} data-page-header {...props}>
    <div className="flex min-w-0 items-start gap-3">
      {icon && <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary-line bg-primary-soft text-accent shadow-tint">{icon}</span>}
      <div className="min-w-0">
        <Heading className={cn('font-medium text-ink', Heading === 'h1' ? 'text-xl' : 'text-lg')}>{title}</Heading>
        {description && <p className="mt-1.5 max-w-3xl text-sm text-muted">{description}</p>}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>;
}
