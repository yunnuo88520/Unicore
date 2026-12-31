// Author: yunnuo <ymz@ebox.vip>
// Description: Reserve one line before validation. Only overflowing explanations expand on focus or hover.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

type Props = { id?: string; message?: string; role?: 'alert' | 'status' };

export function ValidationLine({ id, message, role, children }: Props & { children?: ReactNode }) {
  return <div id={id} data-field-feedback="" className="relative -mt-1 -mb-1 h-4 min-w-0 shrink-0">
    {children ?? (message && <ValidationText role={role} message={message} />)}
  </div>;
}

export function ValidationText({ id, message, role = 'alert' }: Props) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || !message) { setOverflow(false); return; }
    const measure = () => setOverflow(node.scrollWidth > node.clientWidth + 1);
    const engaged = () => {
      try { return document.activeElement === node || node.matches(':hover'); } catch { return document.activeElement === node; }
    };
    measure();
    const observer = new ResizeObserver(() => { if (!engaged()) measure(); });
    observer.observe(node.parentElement!);
    return () => observer.disconnect();
  }, [message]);
  return <p ref={ref} id={id} role={role} tabIndex={overflow ? 0 : undefined}
    className={cn('absolute inset-x-0 top-0 truncate text-xs leading-4', role === 'status' ? 'text-muted' : 'text-danger',
      overflow && 'cursor-help break-words hover:z-10 hover:whitespace-normal hover:bg-surface focus:z-10 focus:whitespace-normal focus:bg-surface')}>{message}</p>;
}
