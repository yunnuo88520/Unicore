// Author: yunnuo <ymz@ebox.vip>
// Description: One stable line for field help and validation, with accessible overflow.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { t, useLocale } from './i18n';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

export function FieldFeedback({ id, message, hint }: { id: string; message?: string; hint?: ReactNode }) {
  useLocale();
  const text = message ? t(message) : hint;
  const line = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const node = line.current;
    if (!node || !text) return;
    const measure = () => setOverflow(node.firstElementChild!.scrollWidth > node.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text]);

  return <div data-slot="field-feedback" className="relative h-[1lh] min-w-0 shrink-0 text-sm leading-[1.5]">
    {hint && message && <span id={`${id}-hint`} className="sr-only">{hint}</span>}
    {text && <div ref={line} className="overflow-hidden">
      <p id={`${id}-${message ? 'error' : 'hint'}`} role={message ? 'alert' : undefined} className={message ? 'truncate text-danger' : 'truncate text-muted'} style={overflow ? { marginInlineEnd: 20 } : undefined}>{text}</p>
    </div>}
    {text && overflow && <Popover>
      <PopoverTrigger asChild><button type="button" aria-label={t('查看详情')} title={t('查看详情')} aria-describedby={`${id}-${message ? 'error' : 'hint'}`} className="absolute inset-0 flex items-center justify-end text-muted focus-visible:outline-focus">
        <ChevronDown size={16} aria-hidden="true" />
      </button></PopoverTrigger>
      <PopoverContent className="max-h-[min(16rem,var(--radix-popover-content-available-height))] max-w-[calc(100vw-2rem)] overflow-auto text-sm [overflow-wrap:anywhere]">{text}</PopoverContent>
    </Popover>}
  </div>;
}
