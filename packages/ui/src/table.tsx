// Author: yunnuo <ymz@ebox.vip>
// Description: Styled table surface for TanStack Table renders; keeps reading order and selection states accessible.
import { forwardRef, useEffect, useRef, type HTMLAttributes, type TdHTMLAttributes, type ThHTMLAttributes } from 'react';
import { cn } from './cn';

export const Table = forwardRef<HTMLTableElement, HTMLAttributes<HTMLTableElement>>(function Table({ className, ...props }, ref) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  // Wide tables scroll inside this wrapper; sticky-column affordances key off whether the
  // content actually overflows. The state lands as a DOM attribute so consumers never re-render.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const table = wrapper?.firstElementChild;
    if (!wrapper || !(table instanceof HTMLElement)) return;
    const measure = () => wrapper.toggleAttribute('data-x-scrollable', table.scrollWidth > wrapper.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);
  return <div ref={wrapperRef} className="w-full min-w-0 overflow-x-auto overscroll-x-contain">
    <table ref={ref} className={cn('w-full caption-bottom border-collapse type-body text-ink', className)} {...props} />
  </div>;
});

export const TableHeader = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(function TableHeader({ className, ...props }, ref) {
  return <thead ref={ref} className={cn('bg-transparent [&_tr]:border-b [&_tr]:border-line', className)} {...props} />;
});

export const TableBody = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(function TableBody({ className, ...props }, ref) {
  return <tbody ref={ref} className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
});

export const TableRow = forwardRef<HTMLTableRowElement, HTMLAttributes<HTMLTableRowElement>>(function TableRow({ className, ...props }, ref) {
  return <tr ref={ref} className={cn('border-b border-line transition-colors hover:bg-surface-hover data-[state=selected]:bg-primary-soft focus-within:bg-surface-hover', className)} {...props} />;
});

export const TableHead = forwardRef<HTMLTableCellElement, ThHTMLAttributes<HTMLTableCellElement>>(function TableHead({ className, ...props }, ref) {
  return <th ref={ref} scope="col" className={cn('h-10 px-3 text-start align-middle text-base font-semibold text-ink whitespace-nowrap', className)} {...props} />;
});

export const TableCell = forwardRef<HTMLTableCellElement, TdHTMLAttributes<HTMLTableCellElement>>(function TableCell({ className, ...props }, ref) {
  return <td ref={ref} className={cn('px-3 py-3 align-middle text-ink', className)} {...props} />;
});

export function TableEmpty({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return <TableRow><TableCell colSpan={colSpan} className="h-24 text-center text-muted">{children}</TableCell></TableRow>;
}
