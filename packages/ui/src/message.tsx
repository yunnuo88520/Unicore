// Author: yunnuo <ymz@ebox.vip>
// Description: Shared themed messages with a three-second default lifetime; shortcuts stack independently and an optional max bounds the stack.
// Tone classes follow the danger token family while the `error` method name stays the conventional message API.
import { t, useLocale } from './i18n';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cva } from 'class-variance-authority';
import { Bell, CheckCircle2, CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from './cn';

export type MessageType = 'primary' | 'success' | 'warning' | 'info' | 'error';
export type MessageOptions = { content: ReactNode; type?: MessageType; duration?: number; id?: string };
type MessageItem = Required<MessageOptions>;
export type MessageAPI = { open: (options: MessageOptions) => string; destroy: (id: string) => void } & Record<MessageType, (content: ReactNode) => string>;
export type MessageProviderProps = { children: ReactNode; max?: number };
const Context = createContext<MessageAPI | null>(null);
const icons = { primary: Bell, success: CheckCircle2, warning: TriangleAlert, info: Info, error: CircleAlert };
export const messageToneVariants = cva('', {
  variants: {
    tone: {
      primary: 'border-primary-line bg-primary-soft text-accent',
      success: 'border-success-line bg-success-soft text-success',
      warning: 'border-warning-line bg-warning-soft text-warning',
      info: 'border-info-line bg-info-soft text-info',
      error: 'border-danger-line bg-danger-soft text-danger',
    },
  },
});

// Static access for contexts outside the React tree (SDK callbacks, global handlers);
// calls are no-ops until a MessageProvider mounts and are dropped after it unmounts.
let mounted: MessageAPI | null = null;
function through<K extends keyof MessageAPI>(key: K) {
  return (...parameters: Parameters<MessageAPI[K]>) => (mounted ? (mounted[key] as (...arguments_: unknown[]) => unknown)(...parameters) : '') as ReturnType<MessageAPI[K]>;
}
export const message: MessageAPI = {
  open: through('open'), destroy: through('destroy'), primary: through('primary'),
  success: through('success'), warning: through('warning'), info: through('info'), error: through('error'),
};

export function MessageProvider({ children, max }: MessageProviderProps) {
  useLocale();
  const [items, setItems] = useState<MessageItem[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sequence = useRef(0);
  const limit = typeof max === 'number' && Number.isFinite(max) && max > 0 ? Math.floor(max) : undefined;
  const api = useMemo<MessageAPI>(() => {
    function destroy(id: string) {
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      setItems(current => current.filter(item => item.id !== id));
    }
    function open({ content, type = 'info', duration = 3000, id = `message-${++sequence.current}` }: MessageOptions) {
      clearTimeout(timers.current.get(id));
      const item = { content, type, duration, id };
      setItems(current => {
        const next = [...current.filter(entry => entry.id !== id), item];
        return limit === undefined ? next : next.slice(-limit);
      });
      timers.current.set(id, setTimeout(() => destroy(id), Math.max(0, duration)));
      return id;
    }
    return { open, destroy, ...Object.fromEntries(Object.keys(icons).map(type => [type, (content: ReactNode) => open({ type: type as MessageType, content })])) } as MessageAPI;
  }, [limit]);
  useEffect(() => {
    mounted = api;
    return () => { mounted = null; };
  }, [api]);
  useEffect(() => {
    const active = new Set(items.map(item => item.id));
    for (const [id, timer] of timers.current) {
      if (!active.has(id)) { clearTimeout(timer); timers.current.delete(id); }
    }
  }, [items]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current.clear(); }, []);
  return <Context.Provider value={api}>{children}<MessageViewport items={items} dismiss={api.destroy} /></Context.Provider>;
}

function MessageViewport({ items, dismiss }: { items: MessageItem[]; dismiss: (id: string) => void }) {
  useLocale();
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] mx-auto flex w-fit max-w-[calc(100vw-24px)] flex-col gap-2" role="region" aria-label={t('消息提示')}>
      {items.map(item => {
        const Icon = icons[item.type];
        return <div key={item.id} className={cn('message', `message-${item.type}`, 'pointer-events-auto flex items-center gap-2.5 rounded-lg border px-3 py-2 shadow-floating motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1', messageToneVariants({ tone: item.type }))}
          data-message-type={item.type} role={item.type === 'error' || item.type === 'warning' ? 'alert' : 'status'} aria-atomic="true">
          <Icon size={16} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1 break-words text-sm text-ink">{item.content}</span>
          <button type="button" aria-label={t('关闭消息')} onClick={() => dismiss(item.id)} className="-me-1 flex size-6 shrink-0 items-center justify-center rounded-md text-ink/45 outline-none transition-colors hover:bg-ink/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-focus">
            <X size={14} aria-hidden="true" />
          </button>
        </div>;
      })}
    </div>, document.body);
}

export function useMessage() {
  const api = useContext(Context);
  if (!api) throw new Error('useMessage requires MessageProvider');
  return api;
}
