// Author: yunnuo <ymz@ebox.vip>
// Description: Code-based TanStack Router tree shared by the user and administrator entries.
// Access gating stays in the shell (bootstrap-driven); the router owns URL semantics and history.
import { Suspense, Component, createContext, lazy, useContext, useMemo, useCallback, type ComponentType, type ReactNode } from 'react';
import { createRootRoute, createRoute, createRouter, redirect, useRouterState, useNavigate, useSearch, Outlet, createBrowserHistory, createHashHistory, type AnyRoute, type RouterHistory } from '@tanstack/react-router';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { pageOwnsHeading, routes, type Page } from './routes';
import { uiModules, type MountOptions } from './module-registry';
import type { DashboardWidgetRegistry } from './registry';
import type { Theme } from '@unicore/theme';
import { NotFoundPage } from './pages/not-found';
import { ServerErrorPage } from './pages/error';
import { NavigationProgressBar, PageLoader, navigationFinish, navigationStart, pageSkeletonForPath, pageWidthForPath, type PageSkeletonVariant } from './components/page-loader';

export type PageProps = { page: Page; client: AppClient; metadata: Bootstrap; registry: DashboardWidgetRegistry; theme: Theme; setTheme: (theme: Theme) => void; refresh: () => void; routeSearch?: Record<string, string>; setRouteSearch?: (search: Record<string,string>) => void };
export type PageComponent = (props: PageProps) => ReactNode;
export type PageLoaderMap = Partial<Record<Page, () => Promise<{ default: PageComponent }>>>;

type ShellOptions = { client: AppClient; registry: DashboardWidgetRegistry; administratorPage?: PageComponent; consoles?: readonly import('./console-registry').ConsoleDefinition[] };
const ShellOptionsContext = createContext<ShellOptions | null>(null);
const NoticeContext = createContext<string>('');
const PagePropsContext = createContext<PageProps | null>(null);

export function ShellOptionsProvider({ value, children }: { value: ShellOptions; children: ReactNode }) {
  return <ShellOptionsContext.Provider value={value}>{children}</ShellOptionsContext.Provider>;
}
export function NoticeProvider({ value, children }: { value: string; children: ReactNode }) {
  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>;
}
export function PagePropsProvider({ value, children }: { value: PageProps; children: ReactNode }) {
  return <PagePropsContext.Provider value={value}>{children}</PagePropsContext.Provider>;
}
export function useShellOptions(): ShellOptions {
  const options = useContext(ShellOptionsContext);
  if (!options) throw new Error('workspace shell is missing its client options');
  return options;
}
export function useSessionNotice(): string {
  return useContext(NoticeContext);
}
export function usePageProps(): PageProps {
  const props = useContext(PagePropsContext);
  if (!props) throw new Error('workspace pages require the shell provider');
  return props;
}

/** Search params of the nearest matched route, validated by the route definitions. */
export function useRouteSearch<T extends Record<string, string>>(): Partial<T> {
  return useSearch({ strict: false }) as Partial<T>;
}

/** Page render failures surface the standalone 500 status page instead of a broken route. */
class PageErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() { return this.state.error ? <ServerErrorPage /> : this.props.children; }
}

export function createWorkspaceRouter(options: {
  history: () => RouterHistory;
  basepath?: string;
  shell: () => ReactNode;
  consoles?: boolean;
  adminLoaders?: PageLoaderMap;
}) {
  // Router-scoped caches prevent closure retention across session generations.
  const moduleCache = new Map<() => Promise<{ default: PageComponent }>, { default: PageComponent }>();
  const lazyCache = new Map<() => Promise<{ default: PageComponent }>, ComponentType<PageProps>>();

  function lazyPageComponent(loader: () => Promise<{ default: PageComponent }>): ComponentType<PageProps> {
    const cached = lazyCache.get(loader);
    if (cached) return cached;
    const component = lazy(async () => {
      const existing = moduleCache.get(loader);
      if (existing) return existing;
      const loaded = await loader();
      moduleCache.set(loader, loaded);
      return loaded;
    });
    lazyCache.set(loader, component);
    return component;
  }

  function frame(
    effectiveLoader: () => Promise<{ default: PageComponent }>,
    adminEligible = false,
    skeleton: PageSkeletonVariant = 'detail',
    width: ReturnType<typeof pageWidthForPath> = 'default',
    showHeading = true,
  ) {
    function Frame() {
      const base = usePageProps();
      const routeSearch = useSearch({ strict: false }) as Record<string, string>;
      const navigate = useNavigate();
      const setRouteSearch = useCallback((search: Record<string, string>) => { void navigate({ search: search as never, replace: true }); }, [navigate]);
      const props = { ...base, routeSearch, setRouteSearch };
      const { administratorPage } = useShellOptions();
      const administration = props.metadata.identity_realm === 'administrator';
      if (administration && adminEligible && administratorPage) {
        return <PageErrorBoundary>{administratorPage(props)}</PageErrorBoundary>;
      }
      // Once the route loader has settled the module, render synchronously to avoid
      // an extra React.lazy microtask suspension frame.
      const resolved = moduleCache.get(effectiveLoader);
      if (resolved) {
        const Resolved = resolved.default;
        return <PageErrorBoundary><Resolved {...props} /></PageErrorBoundary>;
      }
      const LazyComponent = lazyPageComponent(effectiveLoader);
      return <Suspense fallback={<PageLoader variant={skeleton} width={width} showHeading={showHeading} />}><PageErrorBoundary><LazyComponent {...props} /></PageErrorBoundary></Suspense>;
    }
    return Frame;
  }

  // The progress bar mounts at the router root so every entry and page —
  // including the standalone auth routes — shares one navigation surface.
  const rootRoute = createRootRoute({
    notFoundComponent: NotFoundPage,
    component: () => <><NavigationProgressBar />{options.shell()}</>,
  });
  let retryCurrentRoute: (() => void) | undefined;
  const handleRetry = () => retryCurrentRoute?.();
  // Route helpers erase per-route generics; the tree is assembled dynamically so runtime wiring stays authoritative.
  function pageRoute(path: string, userLoader: () => Promise<{ default: PageComponent }>, routeOptions?: MountOptions): AnyRoute {
    const pageKey = pageFromPath(path);
    const skeleton = routeOptions?.skeleton ?? pageSkeletonForPath(path);
    const width = pageWidthForPath(path);
    const showHeading = pageOwnsHeading(pageKey);
    const effectiveLoader = (routeOptions?.adminEligible ? options.adminLoaders?.[pageKey] : undefined) ?? userLoader;
    return createRoute({
      getParentRoute: () => rootRoute,
      path,
      validateSearch: routeOptions?.search as never,
      // Running the target entry's actual page import in the route loader keeps
      // both the skeleton and top progress bar aligned with real chunk arrival.
      loader: async () => {
        if (!moduleCache.has(effectiveLoader)) {
          moduleCache.set(effectiveLoader, await effectiveLoader());
        }
      },
      pendingComponent: () => <PageLoader variant={skeleton} width={width} showHeading={showHeading} onRetry={handleRetry} />,
      component: frame(effectiveLoader, routeOptions?.adminEligible, skeleton, width, showHeading),
    }) as unknown as AnyRoute;
  }
  const moduleRoutes: AnyRoute[] = [];
  for (const module of uiModules()) {
    for (const mount of module.mounts ?? []) mount((path, loader, routeOptions) => { moduleRoutes.push(pageRoute(path, loader, routeOptions)); });
  }
  const tree = rootRoute.addChildren([
    pageRoute('/', () => import('./pages/overview').then(module => ({ default: module.OverviewPage })), { adminEligible: true, search: { oidc: '' } }),
    pageRoute('/workspace', () => import('./pages/overview').then(module => ({ default: module.OverviewPage })), { search: { oidc: '' } }),
    ...(options.consoles ? [createRoute({ getParentRoute: () => rootRoute, path: '/workspaces/$', component: () => null }) as unknown as AnyRoute] : []),
    ...(!import.meta.env.UNICORE_DESKTOP ? [
    pageRoute('/home', () => import('./pages/home').then(module => ({ default: module.HomePage }))),
    pageRoute('/install', () => import('./pages/install').then(module => ({ default: module.InstallPage }))),
    pageRoute('/login', () => import('./pages/auth').then(module => ({ default: module.LoginPage })), { search: { oidc: '', state: '' } }),
    pageRoute('/register', () => import('./pages/auth').then(module => ({ default: module.LoginPage }))),
    pageRoute('/forgot-password', () => import('./pages/auth').then(module => ({ default: module.LoginPage }))),
    pageRoute('/email-login', () => import('./pages/auth').then(module => ({ default: module.LoginPage }))),
    pageRoute('/resend-verification', () => import('./pages/auth').then(module => ({ default: module.LoginPage }))),
    pageRoute('/registration-success', () => import('./pages/auth').then(module => ({ default: module.LoginPage }))),
    pageRoute('/verify-email', () => import('./pages/auth').then(module => ({ default: module.VerifyEmailPage })), { search: { token: '' } }),
    pageRoute('/reset-password', () => import('./pages/auth').then(module => ({ default: module.ResetPasswordPage })), { search: { token: '' } }),
    ] : []),
    ...moduleRoutes,
    ...(!import.meta.env.UNICORE_DESKTOP ? [
    pageRoute('/access-tokens', () => import('./pages/admin/access-tokens').then(module => ({ default: module.AdminAccessTokensPage })), { adminEligible: true }),
    pageRoute('/site', () => import('./pages/appearance').then(module => ({ default: module.AdminMailSettingsPage })), { adminEligible: true, search: { tab: '' } }),
    pageRoute('/account-policy', () => import('./pages/appearance').then(module => ({ default: module.AdminMailSettingsPage })), { adminEligible: true }),
    pageRoute('/mail', () => import('./pages/appearance').then(module => ({ default: module.AdminMailSettingsPage })), { adminEligible: true }),
    pageRoute('/users', () => import('./pages/admin/users').then(module => ({ default: module.AdminUsersPage })), { adminEligible: true, search: { search: '', role_id: '', post_id: '', department_id: '', include_descendants: '', status: '', login_method: '', page: '1', page_size: '20' } }),
    pageRoute('/administrators', () => import('./pages/admin/users').then(module => ({ default: module.AdminAdministratorsPage })), { adminEligible: true }),
    pageRoute('/roles', () => import('./pages/admin/roles').then(module => ({ default: module.AdminRolesPage })), { adminEligible: true }),
    pageRoute('/posts', () => import('./pages/admin/posts').then(module => ({ default: module.AdminPostsPage })), { adminEligible: true }),
    pageRoute('/departments', () => import('./pages/admin/departments').then(module => ({ default: module.AdminDepartmentsPage })), { adminEligible: true }),
    pageRoute('/menus', () => import('./pages/admin/menus').then(module => ({ default: module.AdminMenusPage })), { adminEligible: true }),
    pageRoute('/dictionaries', () => import('./pages/admin/dictionaries').then(module => ({ default: module.AdminDictionariesPage })), { adminEligible: true }),
    pageRoute('/notification-channels', () => import('./pages/admin/notifications').then(module => ({ default: module.AdminNotificationsPage })), { adminEligible: true }),
    pageRoute('/notification-templates', () => import('./pages/admin/notifications').then(module => ({ default: module.AdminNotificationsPage })), { adminEligible: true }),
    pageRoute('/system-notifications', () => import('./pages/admin/notifications').then(module => ({ default: module.AdminNotificationsPage })), { adminEligible: true }),
    pageRoute('/mail-templates', () => import('./pages/admin/mail-templates').then(module => ({ default: module.AdminMailTemplatesPage })), { adminEligible: true }),
    pageRoute('/announcements', () => import('./pages/admin/announcements').then(module => ({ default: module.AdminAnnouncementsPage })), { adminEligible: true }),
    pageRoute('/storage', () => import('./pages/admin/storage').then(module => ({ default: module.AdminStoragePage })), { adminEligible: true, search: { provider: '', tab: 'config' } }),
    pageRoute('/files', () => import('./pages/admin/files').then(module => ({ default: module.AdminFilesPage })), { adminEligible: true, search: { tab: '' } }),
    pageRoute('/logs', () => import('./pages/admin/logs').then(module => ({ default: module.AdminLogsPage })), { adminEligible: true }),
    pageRoute('/tasks', () => import('./pages/admin/tasks').then(module => ({ default: module.AdminTasksPage })), { adminEligible: true }),
    ...(['monitor', 'monitor-services', 'monitor-resources', 'monitor-events'] as const).flatMap(key => {
      const loader = options.adminLoaders?.[key];
      return loader ? [pageRoute(`/${key}`, loader, { adminEligible: true })] : [];
    }),
    pageRoute('/ai-access', () => import('./pages/admin/ai/access').then(module => ({ default: module.AdminAiAccessPage })), { adminEligible: true }),
    pageRoute('/ai-tools', () => import('./pages/admin/ai/tools').then(module => ({ default: module.AdminAiToolsPage })), { adminEligible: true }),
    pageRoute('/ai-calls', () => import('./pages/admin/ai/calls').then(module => ({ default: module.AdminAiCallsPage })), { adminEligible: true }),
    pageRoute('/ai-oauth', () => import('./pages/admin/ai/oauth').then(module => ({ default: module.AdminAiOauthPage })), { adminEligible: true }),
    pageRoute('/authorize', () => import('./pages/authorize').then(module => ({ default: module.AuthorizePage })), { search: { client_id: '', redirect_uri: '', scope: '', state: '', code_challenge: '', code_challenge_method: '', resource: '' } }),
    ] : []),
    ...(import.meta.env.DEV && !import.meta.env.VITEST ? [pageRoute('/ui-preview', () => import('./pages/ui-preview').then(module => ({ default: module.UiPreviewPage })))] : []),
    pageRoute('/edition', () => import('./pages/edition').then(module => ({ default: module.UserEditionPage })), { adminEligible: true }),
    createRoute({ getParentRoute: () => rootRoute, path: '/settings', beforeLoad: () => { throw redirect({ to: '/site', replace: true }); } }) as unknown as AnyRoute,
  ] as [AnyRoute, ...AnyRoute[]]);
  const router = createRouter({ routeTree: tree, history: options.history(), basepath: options.basepath || '/', defaultPreload: false, defaultErrorComponent: ServerErrorPage, defaultPendingComponent: () => <PageLoader onRetry={handleRetry} />, defaultPendingMs: 0, scrollRestoration: false });
  // TanStack treats a function as truthy during construction and installs
  // sessionStorage persistence even when it returns false. Disable that setup
  // first, then suppress its onRendered reset; our onResolved handler owns scroll.
  router.options.scrollRestoration = () => false;
  retryCurrentRoute = () => { navigationStart(); void router.invalidate(); };
  // Reset both document scroll (Web) and .main-content container scroll (macOS Wails desktop) on cross-page commits.
  let lastPathname: string | null = null;
  let trackedPathname = router.history.location.pathname;
  const unsubscribeResolved = router.subscribe('onResolved', () => {
    const pathname = router.state.location.pathname;
    trackedPathname = pathname;
    if (lastPathname !== null && pathname !== lastPathname) {
      window.scrollTo(0, 0);
      const mainContent = document.querySelector<HTMLElement>('.main-content');
      if (mainContent) mainContent.scrollTop = 0;
    }
    lastPathname = pathname;
    navigationFinish();
  });
  // Only cross-pathname transitions trigger the top progress bar; same-page tab/filter search updates stay quiet.
  const unsubscribeHistory = router.history.subscribe(() => {
    const nextPathname = router.history.location.pathname;
    if (nextPathname !== trackedPathname) {
      trackedPathname = nextPathname;
      navigationStart();
    }
  });
  let disposed = false;
  return Object.assign(router, { dispose: () => {
    if (disposed) return;
    disposed = true;
    unsubscribeResolved();
    unsubscribeHistory();
    router.history.destroy();
    navigationFinish();
    moduleCache.clear();
    lazyCache.clear();
  } });
}

/** Map a router pathname back to the page key used by navigation and permission checks.
 *  location.pathname is already basepath-stripped by the router; do not strip a prefix again here
 *  (an admin entry at /admin would otherwise corrupt the /administrators page key). */
export function pageFromPath(pathname: string): Page {
  const rest = pathname;
  const path = rest.replace(/^\//, '').split('?')[0];
  if (!path || path === 'workspace' || path === 'install' || path === 'login' || path === 'verify-email' || path === 'reset-password') return 'overview';
  if (path === 'settings') return 'site';
  return (Object.hasOwn(routes, path) ? path : 'not-found') as Page;
}

/** Current page key derived from router state. */
export function useCurrentPage(): Page {
  const pathname = useRouterState({ select: state => state.location.pathname });
  return useMemo(() => pageFromPath(pathname), [pathname]);
}

export { useRouterState, Outlet, createBrowserHistory, createHashHistory };
