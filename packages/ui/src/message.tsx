// Author: yunnuo <ymz@ebox.vip>
// Description: Context-scoped messages with one bounded queue, keyed updates and accessible modal delivery.
import { t, useLocale } from './i18n';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cva } from 'class-variance-authority';
import { Bell, CheckCircle2, CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from './cn';

export type MessageType = 'primary' | 'success' | 'warning' | 'info' | 'error';
export type MessageOptions = { content: ReactNode; type?: MessageType; duration?: number; id?: string; action?: ReactNode; label?: string };
export type MessageAPI = { open: (options: MessageOptions) => string; destroy: (id: string) => void } & Record<MessageType, (content: ReactNode) => string>;
export type MessageProviderProps = { children: ReactNode; max?: number };
type Item = MessageOptions & { id: string; type: MessageType; duration: number; scope: string; revision: number; floating?: boolean };
type Snapshot = { items: Item[]; scopes: string[] };
const icons = { primary: Bell, success: CheckCircle2, warning: TriangleAlert, info: Info, error: CircleAlert };
export const messageToneVariants = cva('', { variants: { tone: {
  primary: 'border-primary-line text-accent', success: 'border-success-line text-success',
  warning: 'border-warning-line text-warning', info: 'border-info-line text-info', error: 'border-danger-line text-danger',
} } });

function createStore(max: number) {
  let snapshot: Snapshot = { items: [], scopes: [] };
  let sequence = 0;
  const listeners = new Set<() => void>();
  const origins = new Map<string, HTMLElement>();
  function publish(next: Snapshot) { snapshot = next; listeners.forEach(listener => listener()); }
  function destroy(id: string) { publish({ ...snapshot, items: snapshot.items.filter(item => item.id !== id) }); }
  function open(options: MessageOptions, scope?: string, floating = false) {
    const owner = scope ?? snapshot.scopes.at(-1) ?? '';
    const type = options.type ?? 'info';
    const duration = options.duration ?? (options.action ? 0 : 3000);
    const duplicate = snapshot.items.find(item => item.scope === owner && item.type === type &&
      typeof options.content === 'string' && item.content === options.content);
    // A fallback must not replace a recovery action supplied by its owner.
    if (duplicate?.action && !options.action) return duplicate.id;
    const id = options.id ?? duplicate?.id ?? `message-${++sequence}`;
    const item: Item = { ...options, id, type, scope: owner, duration: Number.isFinite(duration) ? Math.max(0, duration) : 3000, revision: ++sequence, floating };
    let items = snapshot.items.filter(entry => entry.id !== id && entry !== duplicate);
    items.push(item);
    const transient = items.filter(entry => entry.scope === owner && !entry.action);
    const discarded = new Set(transient.slice(0, Math.max(0, transient.length - max)));
    items = items.filter(entry => !discarded.has(entry));
    publish({ ...snapshot, items });
    return id;
  }
  function api(scope?: string): MessageAPI {
    return { open: options => open(options, scope), destroy,
      ...Object.fromEntries(Object.keys(icons).map(type => [type, (content: ReactNode) => open({ type: type as MessageType, content }, scope)])) } as MessageAPI;
  }
  return {
    api, open, destroy,
    configure: (capacity: number) => {
      const next = Number.isFinite(capacity) && capacity > 0 ? Math.floor(capacity) : 3;
      if (next === max) return;
      max = next;
      const discarded = new Set<string>();
      for (const scope of new Set(snapshot.items.map(item => item.scope))) {
        const transient = snapshot.items.filter(item => item.scope === scope && !item.action);
        transient.slice(0, Math.max(0, transient.length - max)).forEach(item => discarded.add(item.id));
      }
      publish({ ...snapshot, items: snapshot.items.filter(item => !discarded.has(item.id)) });
    },
    origin: (scope: string) => origins.get(scope),
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    register: (scope: string, dialog: Element | null) => {
      const remember = (event: Event) => {
        if (!(event.target instanceof Element) || event.target.closest('[data-message-type]')) return;
        const target = event.target.closest<HTMLElement>('button, input, textarea, select, a[href], [tabindex]');
        if (target) origins.set(scope, target);
      };
      dialog?.addEventListener('pointerdown', remember, true);
      dialog?.addEventListener('keydown', remember, true);
      publish({ ...snapshot, scopes: [...snapshot.scopes, scope] });
      return () => {
        dialog?.removeEventListener('pointerdown', remember, true);
        dialog?.removeEventListener('keydown', remember, true);
        origins.delete(scope);
        const scopes = snapshot.scopes.filter(value => value !== scope);
        const parent = scopes.at(-1) ?? '';
        const promoted = snapshot.items.filter(item => item.scope === scope && !item.floating && ['success', 'info', 'primary'].includes(item.type));
        publish({ scopes, items: snapshot.items.filter(item => item.scope !== scope) });
        // Reuse keyed updates and capacity rules when a result moves up a scope.
        promoted.forEach(item => open(item, parent));
      };
    },
    update: (id: string, action: ReactNode, label?: string) => {
      const item = snapshot.items.find(value => value.id === id);
      if (item && (item.action !== action || item.label !== label)) publish({ ...snapshot, items: snapshot.items.map(value => value === item ? { ...value, action, label } : value) });
    },
  };
}
type Store = ReturnType<typeof createStore>;
const StoreContext = createContext<Store | null>(null);
const ScopeContext = createContext<string | undefined>(undefined);

// Compatibility for SDK callbacks. Component code uses useMessage for its scope.
const mounted: MessageAPI[] = [];
function through<K extends keyof MessageAPI>(key: K) {
  return (...parameters: Parameters<MessageAPI[K]>) => {
    const api = mounted.at(-1);
    return (api ? (api[key] as (...args: unknown[]) => unknown)(...parameters) : '') as ReturnType<MessageAPI[K]>;
  };
}
export const message: MessageAPI = { open: through('open'), destroy: through('destroy'), primary: through('primary'), success: through('success'), warning: through('warning'), info: through('info'), error: through('error') };

export function MessageProvider({ children, max = 3 }: MessageProviderProps) {
  const [store] = useState(() => createStore(Number.isFinite(max) && max > 0 ? Math.floor(max) : 3));
  const api = useMemo(() => store.api(), [store]);
  useLayoutEffect(() => store.configure(max), [store, max]);
  useEffect(() => {
    mounted.push(api);
    return () => { const index = mounted.indexOf(api); if (index >= 0) mounted.splice(index, 1); };
  }, [api]);
  return <StoreContext.Provider value={store}>{children}<MessageViewport scope="" /></StoreContext.Provider>;
}

export function useMessage() {
  const store = useContext(StoreContext);
  const scope = useContext(ScopeContext);
  const api = useMemo(() => store?.api(scope), [store, scope]);
  if (!api) throw new Error('useMessage requires MessageProvider');
  return api;
}

function useDeadline(item: Item, paused: boolean, dismiss: () => void) {
  const remaining = useRef(item.duration);
  const revision = useRef(item.revision);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inactive, setInactive] = useState(document.hidden);
  const callback = useRef(dismiss);
  callback.current = dismiss;
  useEffect(() => {
    const blur = () => setInactive(true);
    const focus = () => setInactive(document.hidden);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => { window.removeEventListener('blur', blur); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus); };
  }, []);
  useEffect(() => {
    if (paused) { setHovered(false); setFocused(false); }
  }, [paused]);
  useEffect(() => {
    if (revision.current !== item.revision) { revision.current = item.revision; remaining.current = item.duration; }
    if (!item.duration || paused || hovered || focused || inactive) return;
    const started = Date.now();
    const timer = setTimeout(() => callback.current(), remaining.current);
    return () => { clearTimeout(timer); remaining.current = Math.max(0, remaining.current - (Date.now() - started)); };
  }, [item.revision, item.duration, paused, hovered, focused, inactive]);
  return { onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType !== 'touch') setHovered(true); },
    onPointerLeave: () => setHovered(false), onFocus: () => setFocused(true),
    onBlur: (event: React.FocusEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); } };
}

function MessageNotice({ item, visible, store }: { item: Item; visible: boolean; store: Store }) {
  const events = useDeadline(item, !visible, () => store.destroy(item.id));
  const root = useRef<HTMLDivElement>(null);
  const origin = useRef(store.origin(item.scope) ?? document.activeElement);
  if (!visible) return null;
  const Icon = icons[item.type];
  const dismiss = () => {
    if (root.current?.contains(document.activeElement) && origin.current instanceof HTMLElement && origin.current.isConnected) origin.current.focus({ preventScroll: true });
    store.destroy(item.id);
  };
  return <div ref={root} {...events} data-message-type={item.type} data-floating-error={item.floating ? '' : undefined}
    className={cn('message', `message-${item.type}`, 'pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-2.5 rounded-lg border bg-surface px-3 py-2 text-sm shadow-floating [overflow-wrap:anywhere] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1', messageToneVariants({ tone: item.type }))}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!item.action) dismiss(); } }}>
    <Icon size={16} aria-hidden="true" className="shrink-0" />
    <span role={item.type === 'error' || item.type === 'warning' ? 'alert' : 'status'} aria-label={item.label} aria-atomic="true" className="min-w-0 flex-1 text-ink">{item.content}</span>
    {item.action && <span className="shrink-0">{item.action}</span>}
    {!item.action && <button type="button" aria-label={t('关闭消息')} onClick={dismiss} className="-me-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted outline-none hover:bg-ink/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-focus"><X size={14} aria-hidden="true" /></button>}
  </div>;
}

function MessageViewport({ scope }: { scope: string }) {
  useLocale();
  const store = useContext(StoreContext)!;
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const items = snapshot.items.filter(item => item.scope === scope);
  const active = (snapshot.scopes.at(-1) ?? '') === scope;
  // A newer failure can temporarily replace recovery feedback, without deleting it.
  const recovery = items.some(item => item.action);
  const list = <>{items.map(item => <MessageNotice key={item.id} item={item} store={store} visible={active && (!recovery || item === items.at(-1))} />)}</>;
  if (scope) return <div role="region" aria-label={t('消息提示')} className="pointer-events-none flex max-h-[calc(100dvh-180px)] flex-col gap-2 overflow-y-auto overscroll-contain">{list}</div>;
  return createPortal(<div role="region" aria-label={t('消息提示')} className="pointer-events-none fixed inset-x-3 top-3 z-[70] mx-auto flex max-h-[calc(100dvh-24px)] w-fit max-w-[calc(100vw-24px)] flex-col gap-2 overflow-y-auto overscroll-contain">{list}</div>, document.body);
}

// Radix observes Escape on the document before React bubbles it to the notice.
// Reserve that key for the focused message so it does not dismiss the editor.
export function preventMessageEscape(event: KeyboardEvent) {
  if (event.target instanceof Element && event.target.closest('[data-message-type]')) event.preventDefault();
}

/** Modal-owned feedback stays inside its accessible subtree and outside its form. */
export function DialogFeedback({ children }: { children: ReactNode }) {
  const store = useContext(StoreContext);
  if (!store) return <MessageProvider><DialogFeedback>{children}</DialogFeedback></MessageProvider>;
  return <DialogFeedbackScope store={store}>{children}</DialogFeedbackScope>;
}
function DialogFeedbackScope({ children, store }: { children: ReactNode; store: Store }) {
  const scope = useId();
  const host = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  const [compactPosition, setCompactPosition] = useState<'outside' | 'inside' | null>(null);
  useLayoutEffect(() => store.register(scope, host.current?.closest('[role="dialog"], [role="alertdialog"]') ?? null), [scope, store]);
  useLayoutEffect(() => {
    const node = host.current;
    const dialog = node?.closest('[role="dialog"], [role="alertdialog"]');
    if (!dialog || !node) return;
    const avoidFocus = () => {
      if (dialog.getAttribute('role') === 'alertdialog') {
        // Compact confirmations have no spare body area. Keep their title and
        // decision buttons clear while remaining in the accessible subtree.
        setCompactPosition(dialog.getBoundingClientRect().top > node.scrollHeight + 16 ? 'outside' : 'inside');
        return;
      }
      if (!node.querySelector('[data-message-type]')) { setAbove(false); return; }
      const active = document.activeElement;
      if (!active || !dialog.contains(active) || node.contains(active)) return;
      const focus = active.getBoundingClientRect();
      const notice = node.getBoundingClientRect();
      if (focus.bottom > notice.top && focus.top < notice.bottom) setAbove(focus.top > dialog.getBoundingClientRect().top + dialog.clientHeight / 2);
    };
    const observer = new ResizeObserver(avoidFocus);
    observer.observe(node);
    avoidFocus();
    window.addEventListener('resize', avoidFocus);
    dialog.addEventListener('focusin', avoidFocus);
    dialog.addEventListener('scroll', avoidFocus, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', avoidFocus); dialog.removeEventListener('focusin', avoidFocus); dialog.removeEventListener('scroll', avoidFocus, true); };
  }, []);
  return <ScopeContext.Provider value={scope}>{children}<div ref={host} className={cn('pointer-events-none absolute inset-x-3 z-[70]', compactPosition === 'outside' ? 'bottom-full mb-3' : compactPosition === 'inside' ? 'top-16' : above ? 'top-20' : 'bottom-20')}><MessageViewport scope={scope} /></div></ScopeContext.Provider>;
}

/** Declarative compatibility for form rejections and persistent recovery actions. */
export function FloatingError(props: { children: string; label?: string; action?: ReactNode }) {
  const store = useContext(StoreContext);
  if (!store) return <MessageProvider><FloatingError {...props} /></MessageProvider>;
  return <RegisteredError {...props} store={store} />;
}
function RegisteredError({ children, label, action, store }: { children: string; label?: string; action?: ReactNode; store: Store }) {
  const id = useId();
  const scope = useContext(ScopeContext);
  const actionable = !!action;
  useLayoutEffect(() => {
    const key = store.open({ id, type: 'error', content: children, label, action, duration: actionable ? 0 : 5000 }, scope, true);
    return () => { if (key === id) store.destroy(id); };
  }, [children, actionable, id, scope, store]);
  useLayoutEffect(() => { store.update(id, action, label); }, [action, label, id, store]);
  return null;
}
