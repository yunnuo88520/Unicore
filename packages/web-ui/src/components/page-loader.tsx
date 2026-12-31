// Author: yunnuo <ymz@ebox.vip>
// Description: Route-level loading surface: a structured skeleton fallback aligned with WorkspaceLayout/PageContainer geometry and the top navigation progress bar.
// The bar is fed exclusively by cross-route navigation events, so search-param updates, background polling and query refetches never trigger it.
import { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClockAlert, RotateCcw } from 'lucide-react';
import { Button, PageTitleTarget, Skeleton, type PageContainerProps } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t } from '../i18n';
import { uiModules, type UiRoute } from '../module-registry';
import { routes } from '../routes';

/** Five universal page skeleton prototypes; routes declare their own variant on UiRoute. */
export type PageSkeletonVariant = 'dashboard' | 'list' | 'cards' | 'form' | 'detail';

// Only non-menu entry/auth routes live here; workspace and module pages declare
// skeleton & width directly on their UiRoute definition.
const ENTRY_SKELETONS: Record<string, PageSkeletonVariant> = {
  workspace: 'dashboard',
  home: 'dashboard',
  install: 'form',
  login: 'form',
  register: 'form',
  'forgot-password': 'form',
  'email-login': 'form',
  'resend-verification': 'form',
  'registration-success': 'form',
  'verify-email': 'form',
  'reset-password': 'form',
};

const containerWidths: Record<NonNullable<PageContainerProps['width']>, string> = {
  narrow: 'max-w-3xl',
  form: 'max-w-5xl',
  wide: 'mx-auto max-w-[96rem]',
  default: 'w-full',
  full: 'w-full',
};

function resolveRouteMeta(page: string): Partial<UiRoute> | undefined {
  if (Object.hasOwn(routes, page)) return routes[page as keyof typeof routes] as Partial<UiRoute>;
  for (const mod of uiModules()) {
    if (Object.hasOwn(mod.routes, page)) return mod.routes[page];
  }
  return undefined;
}

export function pageSkeletonForPage(page: string): PageSkeletonVariant {
  return resolveRouteMeta(page)?.skeleton ?? ENTRY_SKELETONS[page] ?? 'detail';
}

export function pageSkeletonForPath(path: string): PageSkeletonVariant {
  const key = path === '/' || path === '/workspace' ? 'overview' : path.replace(/^\/+|\/+$/g, '');
  return pageSkeletonForPage(key);
}

export function pageWidthForPage(page: string): NonNullable<PageContainerProps['width']> {
  return resolveRouteMeta(page)?.width ?? 'default';
}

export function pageWidthForPath(path: string): NonNullable<PageContainerProps['width']> {
  const key = path === '/' || path === '/workspace' ? 'overview' : path.replace(/^\/+|\/+$/g, '');
  return pageWidthForPage(key);
}

type Phase = 'idle' | 'active' | 'finish' | 'timeout';

let phase: Phase = 'idle';
let progress = 0;
let activePageLoaders = 0;
const listeners = new Set<() => void>();
let showTimer: ReturnType<typeof setTimeout> | undefined;
let trickleTimer: ReturnType<typeof setInterval> | undefined;
let finishTimer: ReturnType<typeof setTimeout> | undefined;
let guardTimer: ReturnType<typeof setTimeout> | undefined;

const emit = () => listeners.forEach(notify => notify());

/** Subscribe to the current cross-route navigation phase (idle, active, finish, timeout). */
export function useNavigationPhase(): Phase {
  const [current, setCurrent] = useState<Phase>(phase);
  useEffect(() => {
    const notify = () => setCurrent(phase);
    listeners.add(notify);
    notify();
    return () => { listeners.delete(notify); };
  }, []);
  return current;
}

function stopTrickle() {
  if (trickleTimer !== undefined) {
    clearInterval(trickleTimer);
    trickleTimer = undefined;
  }
}

/** Navigation started: reveal the bar after a short delay so quick switches never flash it. */
export function navigationStart() {
  clearTimeout(showTimer);
  clearTimeout(finishTimer);
  clearTimeout(guardTimer);
  stopTrickle();
  showTimer = setTimeout(() => {
    phase = 'active';
    progress = 14;
    emit();
    // Asymptotically glide toward 92% so slow loads feel fluid without ever stalling or overshooting.
    trickleTimer = setInterval(() => {
      if (phase !== 'active') return;
      const remaining = 92 - progress;
      if (remaining <= 0.4) return;
      progress = Math.min(92, Number((progress + Math.max(0.6, remaining * 0.16)).toFixed(1)));
      emit();
    }, 240);
  }, 150);
  // Safety net: a load stuck far beyond every reasonable chunk stays visible
  // but flips into an explicit timeout state with a reload action — silently
  // hiding the bar while the router is still waiting would leave the page
  // without any loading indicator.
  guardTimer = setTimeout(() => {
    if (phase === 'active') {
      stopTrickle();
      phase = 'timeout';
      progress = Math.max(progress, 92);
      emit();
    }
  }, 12000);
}

/** Navigation settled (including error renders): sweep smoothly to 100% and fade out. */
export function navigationFinish() {
  clearTimeout(showTimer);
  clearTimeout(guardTimer);
  stopTrickle();
  if (phase === 'idle') return;
  phase = 'finish';
  progress = 100;
  emit();
  finishTimer = setTimeout(() => {
    phase = 'idle';
    progress = 0;
    emit();
  }, 320);
}

// Smooth 0-100 top navigation progress bar: GPU-composited scaleX progression
// with a subtle accent tip glow, sweeping cleanly to 100% and fading out on settle.
const PROGRESS_KEYFRAMES = `
@keyframes np-sheen { 0% { transform: translateX(-120%) } 100% { transform: translateX(220%) } }
@keyframes np-fade { 0%, 45% { opacity: 1 } 100% { opacity: 0 } }
.nav-progress { position: fixed; inset-inline: 0; top: var(--shell-titlebar-height, 0px); z-index: 90; height: 2.5px; pointer-events: none; overflow: hidden; background: color-mix(in srgb, var(--color-accent) 12%, transparent); }
.nav-progress .np-fill { position: relative; height: 100%; width: 100%; transform-origin: left center; border-radius: 0 999px 999px 0; background: linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 72%, var(--color-primary)), var(--color-accent)); box-shadow: 0 0 10px color-mix(in srgb, var(--color-accent) 45%, transparent); transition: transform 260ms cubic-bezier(.22, 1, .36, 1); will-change: transform; overflow: hidden; }
.nav-progress .np-fill::after { content: ''; position: absolute; inset: 0; width: 35%; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--color-on-primary) 45%, transparent), transparent); animation: np-sheen 1.25s linear infinite; }
.nav-progress.is-finish { animation: np-fade 320ms var(--motion-ease-exit) forwards; }
.nav-progress.is-finish .np-fill { transition: transform 160ms var(--motion-ease-enter); }
.nav-progress.is-finish .np-fill::after { animation: none; opacity: 0; }
.nav-progress.is-timeout .np-fill { background: var(--color-warning); box-shadow: none; }
.nav-progress.is-timeout .np-fill::after { animation: none; opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .nav-progress .np-fill { transition: transform 120ms linear; box-shadow: none; }
  .nav-progress .np-fill::after { animation: none; opacity: 0; }
}`;

/** The top progress bar; mount once per entry, ideally at the router root. */
export function NavigationProgressBar() {
  const [state, setState] = useState<{ phase: Phase; progress: number; hasSurface: boolean }>({ phase: 'idle', progress: 0, hasSurface: activePageLoaders > 0 });
  useEffect(() => {
    const notify = () => setState({ phase, progress, hasSurface: activePageLoaders > 0 });
    listeners.add(notify);
    notify();
    return () => { listeners.delete(notify); };
  }, []);
  if (state.phase === 'idle') return null;
  const scale = Math.max(0.02, Math.min(1, state.progress / 100));
  return <div>
    <style>{PROGRESS_KEYFRAMES}</style>
    <div aria-hidden="true">
      <div className={cn('nav-progress', state.phase === 'finish' && 'is-finish', state.phase === 'timeout' && 'is-timeout')} data-progress={Math.round(state.progress)}>
        <span className="np-fill block" style={{ transform: `scaleX(${scale})` }} />
      </div>
    </div>
    {state.phase === 'timeout' && !state.hasSurface && <div role="alert" style={{ top: 'calc(var(--shell-titlebar-height, 0px) + 11px)' }} className="pointer-events-none fixed inset-x-0 z-[90] flex justify-center px-3">
      <span className="pointer-events-auto flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs shadow-floating motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1">
        {t('页面加载超时，请检查网络后重试')}
        <Button variant="secondary" size="sm" className="h-6" onClick={() => window.location.reload()}>{t('重新加载')}</Button>
      </span>
    </div>}
  </div>;
}

function PageHeadingSkeleton() {
  return <div data-skeleton-region="page-heading" className="flex flex-col gap-2">
    <Skeleton className="h-6 w-52" />
    <Skeleton className="h-4 w-80 max-w-full" />
  </div>;
}

function DashboardSkeleton() {
  return <>
    <div data-skeleton-region="dashboard-metrics" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex min-h-32 flex-col gap-3 rounded-xl border border-overview-line/80 bg-surface p-4">
        <Skeleton className="h-4 w-24 max-w-full" /><Skeleton className="h-8 w-20" /><Skeleton className="h-4 w-28 max-w-full" />
      </div>)}
    </div>
    <div data-skeleton-region="dashboard-content" className="grid gap-4 lg:grid-cols-12">
      <div className="flex h-72 flex-col gap-4 rounded-xl border border-overview-line/80 bg-surface p-5 lg:col-span-8">
        <Skeleton className="h-4 w-40" /><Skeleton className="h-full w-full rounded-lg" />
      </div>
      <div className="flex h-72 flex-col gap-3 rounded-xl border border-overview-line/80 bg-surface p-5 lg:col-span-4">
        <Skeleton className="h-4 w-32" />{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-9 w-full" />)}
      </div>
    </div>
  </>;
}

function TableSurfaceSkeleton() {
  return <>
    <div data-skeleton-region="list-table" className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex h-10 items-center gap-4 border-b border-line px-4">
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-3.5 flex-1" />)}
      </div>
      {Array.from({ length: 5 }, (_, row) => <div key={row} className="flex h-12 items-center gap-4 border-b border-line px-4 last:border-0">
        {Array.from({ length: 4 }, (_, column) => <Skeleton key={column} className={`h-4 ${column === 0 ? 'w-1/4' : column === 3 ? 'w-16 shrink-0' : 'flex-1'}`} />)}
      </div>)}
    </div>
    <div className="flex justify-end"><Skeleton className="h-8 w-52" /></div>
  </>;
}

function ListSkeleton() {
  return <>
    <div data-skeleton-region="list-controls" className="flex flex-wrap items-center gap-2.5">
      <Skeleton className="h-9 w-full sm:w-56" />
      <Skeleton className="h-9 w-36" />
      <Skeleton className="ms-auto h-9 w-24" />
    </div>
    <TableSurfaceSkeleton />
  </>;
}

/** Shared section-proportioned form skeleton used by both route loading and FormPageShell pending states. */
export function FormFieldsSkeleton() {
  return <div data-skeleton-region="form-fields" className="flex min-w-0 flex-col gap-6">
    <div className="flex flex-col gap-5 rounded-xl border border-line-strong bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-3.5 w-72 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>)}
      </div>
    </div>
    <div className="flex justify-end gap-2 border-t border-line pt-4">
      <Skeleton className="h-9 w-24" />
      <Skeleton className="h-9 w-28" />
    </div>
  </div>;
}

function CardsSkeleton() {
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <Skeleton className="h-9 w-full max-w-xs" /><Skeleton className="h-9 w-28" />
    </div>
    <div data-skeleton-region="card-grid" className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
        <Skeleton className="h-5 w-24" /><Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" /><Skeleton className="mt-2 h-4 w-20" />
      </div>)}
    </div>
  </>;
}

function DetailSkeleton() {
  return <div data-skeleton-region="detail-body" className="flex max-w-4xl flex-col gap-4">
    <Skeleton className="h-5 w-2/3" />
    <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-4/5" />
    <Skeleton className="mt-4 h-48 w-full" />
    <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-3/4" />
  </div>;
}

/** Route fallback shape uses one of five universal prototypes so chunk loading preserves the destination's layout without flashing on fast transitions. */
export function PageLoader({
  variant = 'detail',
  showHeading = true,
  width,
  delayMs = 0,
  onRetry,
  className,
}: {
  variant?: PageSkeletonVariant;
  showHeading?: boolean;
  width?: PageContainerProps['width'];
  /** Optional reveal delay (e.g. 150ms in Suspense fallbacks) to prevent sub-frame skeleton flashes on fast loads. */
  delayMs?: number;
  /** Optional route-level retry invoked before falling back to a full page reload. */
  onRetry?: () => void;
  className?: string;
}) {
  const [visible, setVisible] = useState(delayMs <= 0);
  const navPhase = useNavigationPhase();
  useEffect(() => {
    activePageLoaders++;
    emit();
    return () => {
      activePageLoaders = Math.max(0, activePageLoaders - 1);
      emit();
    };
  }, []);
  useEffect(() => {
    if (delayMs <= 0) {
      setVisible(true);
      return;
    }
    setVisible(false);
    const timer = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  const titleTarget = useContext(PageTitleTarget);
  if (!visible && navPhase !== 'timeout') return null;
  const inWorkspace = titleTarget !== null;
  const resolvedWidth = width ?? (variant === 'form' ? 'form' : 'default');
  if (navPhase === 'timeout') {
    return <div
      role="alert"
      data-slot="page-container"
      data-width={resolvedWidth}
      data-page-timeout=""
      className={cn(
        'flex w-full min-w-0 flex-col items-center justify-center py-16 text-center',
        containerWidths[resolvedWidth],
        className,
      )}
    >
      <div className="flex max-w-md flex-col items-center gap-3 rounded-xl border border-line bg-surface px-6 py-8 shadow-card">
        <span className="flex size-10 items-center justify-center rounded-full bg-warning-soft text-warning" aria-hidden="true">
          <ClockAlert size={20} />
        </span>
        <h2 className="text-base font-semibold text-ink">{t('页面加载超时')}</h2>
        <p className="text-sm leading-relaxed text-muted">{t('网络连接不稳定或响应过慢，请检查网络后重试。')}</p>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {onRetry && <Button type="button" onClick={onRetry}><RotateCcw size={14} aria-hidden="true" />{t('重试')}</Button>}
          <Button type="button" variant={onRetry ? 'secondary' : 'primary'} onClick={() => window.location.reload()}>{t('重新加载')}</Button>
        </div>
      </div>
    </div>;
  }
  const surface = {
    dashboard: <DashboardSkeleton />,
    list: <ListSkeleton />,
    cards: <CardsSkeleton />,
    form: <FormFieldsSkeleton />,
    detail: <DetailSkeleton />,
  }[variant];
  return <div
    role="status"
    aria-busy="true"
    data-slot="page-container"
    data-width={resolvedWidth}
    data-page-skeleton={variant}
    className={cn(
      'flex w-full min-w-0 flex-col gap-6 motion-safe:ui-skeleton-reveal',
      containerWidths[resolvedWidth],
      inWorkspace ? 'py-0' : 'py-6',
      className,
    )}
  >
    <span className="sr-only">{t('页面加载中…')}</span>
    {showHeading && (inWorkspace
      ? createPortal(<Skeleton data-skeleton-region="page-heading" className="h-6 w-36" />, titleTarget)
      : <PageHeadingSkeleton />)}
    {surface}
  </div>;
}
