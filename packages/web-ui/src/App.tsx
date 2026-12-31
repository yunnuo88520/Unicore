/** Author: yunnuo <ymz@ebox.vip>
 * Description: Shared responsive workspace shell on TanStack Router. All business calls use AppClient.
 */
import { useQuery } from '@tanstack/react-query';
import { AnnouncementCenter, OpenAnnouncement } from './announcement-center';
import { ClientControls } from './client-controls';
import { VersionBadge, workspaceHomePath, workspaceLinks } from './shell-tools';
import { useLocale, t } from './i18n';
import { productName } from './product.gen';
import { WorkspaceLayout } from './workspace-layout';
import { consoleAccess, consoleHref, consoleRoute, ConsoleView, type ConsoleDefinition } from './console-registry';
export { defineConsoles, consoleHref, consolePageHref, type ConsoleDefinition, type ConsoleShellProps, type ConsolePageProps, type WorkspaceDestination } from './console-registry';
export { WorkspaceSwitcher } from './workspace-switcher';
export {
  registerUiModule,
  registerNavigationIcons,
  resolveNavigationIcon,
  type UiModule,
  type InboxMeta,
  type UiRoute,
  type PageSkeletonVariant,
  type NavigationIconCategory,
  type NavigationIconEntry,
  type NavigationIconSpec,
} from './module-registry';
import { MessageProvider, PageHeader, TooltipProvider } from '@unicore/ui';
import { BootMessages, BootReady, hasActiveBootSplash } from './boot-splash';
import { SiteFooter } from './site-footer';
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RouterProvider, Outlet, Navigate, createBrowserHistory, useRouter, useRouterState, type RouterHistory } from '@tanstack/react-router';
import { ChevronRight, ChevronsUpDown, ExternalLink, FlaskConical, Info, KeyRound, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Radio, RotateCcw, Settings2, ShieldCheck, UserRound } from 'lucide-react';
import { buildNavigation, isLinkEntry, routePath, type NavEntry } from './navigation';
import { NavigationTree } from './navigation-view';
import { BrandProvider, BrandMark, BrandLockup } from './brand';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { AppError } from '@unicore/sdk';
import { setCustomAccent, useResolvedTheme, useTheme, type Theme } from '@unicore/theme';
import { DashboardWidgetRegistry } from './registry';
import type { AccountSettingsPage } from './account-settings/modal';
import { roleDisplayLabels } from './role-display';
import { UserAvatar, displayLabel } from './user-avatar';
import { SessionBoundary, useSession } from './session';
import { routes, canAccess, isAdminRealm, isAdministrator, pageOwnsHeading, type Page } from './routes';
import { Modal, Button, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, Tooltip } from '@unicore/ui';
import { setPreferences, usePreferences } from '@unicore/theme/preferences';
import {
  createWorkspaceRouter, pageFromPath, PagePropsProvider, ShellOptionsProvider, NoticeProvider,
  useShellOptions, useSessionNotice, usePageProps, type PageProps, type PageComponent, type PageLoaderMap,
} from './router';
import { ErrorPage } from './pages/error';
import { AccountBackdrop } from './components/public-artwork';
import { NotFoundPage } from './pages/not-found';
import { ForbiddenPage, NoAccessPage } from './pages/forbidden';
import { useNavigationPhase } from './components/page-loader';

const InstallPage = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./pages/install').then(module => ({ default: module.InstallPage }))) : () => null;
const HomePage = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./pages/home').then(module => ({ default: module.HomePage }))) : () => null;
const LoginPage = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./pages/auth').then(module => ({ default: module.LoginPage }))) : () => null;
const VerifyEmailPage = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./pages/auth').then(module => ({ default: module.VerifyEmailPage }))) : () => null;
const ResetPasswordPage = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./pages/auth').then(module => ({ default: module.ResetPasswordPage }))) : () => null;
const PasswordDialog = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./password-dialog').then(module => ({ default: module.PasswordDialog }))) : () => null;
const AccountSettingsModal = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./account-settings/modal').then(module => ({ default: module.AccountSettingsModal }))) : () => null;
const LiveLogsButton = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./live-logs').then(module => ({ default: module.LiveLogsButton }))) : () => null;
const AuthorizePage = !import.meta.env.UNICORE_DESKTOP ? lazy(() => import('./pages/authorize').then(module => ({ default: module.AuthorizePage }))) : () => null;

function RedirectToInstall() {
  useEffect(() => { window.location.replace('/install'); }, []);
  return null;
}

function StandaloneSurfaceLoader({ label }: { label: string }) {
  // While the pre-React HTML #boot splash is still covering the viewport, yield
  // to it so cold loads never reset the animation or stack a second loader.
  if (hasActiveBootSplash()) return null;
  return <div className="flex min-h-dvh flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_46%,color-mix(in_srgb,var(--brand-accent)_7%,transparent),transparent_48%)] bg-background p-6 text-[13px] tracking-[0.03em] text-muted" role="status">
    <span className="ui-bounce-dots-lg" aria-hidden="true"><span /><span /><span /><span /></span>
    <span className="mt-5">{label}</span>
  </div>;
}

export { registerMessages, loadMessages, type Messages, type Locale } from './i18n';
export { DashboardWidgetRegistry } from './registry';
export type { PageProps, PageComponent, PageLoaderMap } from './router';

export type WorkspaceProps = {
  client: AppClient;
  registry?: DashboardWidgetRegistry;
  administratorPage?: PageComponent;
  adminLoaders?: PageLoaderMap;
  history?: () => RouterHistory;
  basepath?: string;
  consoles?: readonly ConsoleDefinition[];
  initialBootstrap?: Bootstrap;
};

export function Workspace({ client, registry, administratorPage, adminLoaders, history, basepath, consoles, initialBootstrap }: WorkspaceProps) {
  useLocale();
  const dashboard = useMemo(() => {
    const widgets = new DashboardWidgetRegistry({ standaloneStatus: registry?.standaloneStatus });
    for (const widget of registry?.entries() ?? []) widgets.register(widget);
    return widgets;
  }, [client, registry]);
  return <BootMessages><TooltipProvider><MessageProvider>
    <SessionBoundary client={client} initialBootstrap={initialBootstrap}>
      {notice => <BrandedApp client={client} registry={dashboard} notice={t(notice)} administratorPage={administratorPage} adminLoaders={adminLoaders} history={history} basepath={basepath} consoles={consoles} />}
    </SessionBoundary>
  </MessageProvider></TooltipProvider></BootMessages>;
}

function BrandedApp({ client, registry, notice, administratorPage, adminLoaders, history, basepath, consoles }: Omit<WorkspaceProps, 'registry' | 'initialBootstrap'> & { registry: DashboardWidgetRegistry; notice: string }) {
  useLocale();
  const { metadata } = useSession(client);
  const accent = metadata.data?.branding?.accent;
  useEffect(() => { setCustomAccent(accent ?? ''); }, [accent]);
  const [router, setRouter] = useState<ReturnType<typeof createWorkspaceRouter> | null>(null);
  const hasConsoles = !!consoles?.length;
  const routerInputs = useRef({ history, adminLoaders });
  routerInputs.current = { history, adminLoaders };
  useEffect(() => {
    const next = createWorkspaceRouter({ history: routerInputs.current.history ?? createBrowserHistory, basepath, shell: WorkspaceShell, consoles: hasConsoles, adminLoaders: routerInputs.current.adminLoaders });
    setRouter(next);
    return next.dispose;
  }, [basepath, hasConsoles]);
  return <ShellOptionsProvider value={{ client, registry, administratorPage, consoles }}>
    <NoticeProvider value={notice}>
      <BrandProvider branding={metadata.data?.branding} name={metadata.data?.site_name}>
        {router && <RouterProvider router={router} />}
      </BrandProvider>
    </NoticeProvider>
  </ShellOptionsProvider>;
}

/** The root route component: gates, chrome and the page outlet. Server authorization remains authoritative. */
function WorkspaceShell() {
  useLocale();
  const router = useRouter();
  const { client, registry, consoles } = useShellOptions();
  const notice = useSessionNotice();
  const { metadata } = useSession(client);
  const online = useOnline();
  const navPhase = useNavigationPhase();
  const [theme, setTheme] = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [about, setAbout] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  // The personal center lives in this modal: both account menus open it, the
  // enrollment gate pins it on the security page, and OIDC binding callbacks
  // land here with their one-shot result.
  const [account, setAccount] = useState<{ open: boolean; page: AccountSettingsPage; oidc?: string }>({ open: false, page: 'profile' });
  const [accountLoaded, setAccountLoaded] = useState(false);
  const openAnnouncement = useRef<((id: string) => void) | null>(null);
  const openAccount = (page: AccountSettingsPage = 'profile', oidc?: string) => {
    setAccountLoaded(true);
    setAccount({ open: true, page, oidc });
  };
  const { navCollapsed, layout } = usePreferences();
  const pathname = useRouterState({ select: state => state.location.pathname });
  const searchStr = useRouterState({ select: state => state.location.searchStr });
  const oidc = new URLSearchParams(searchStr).get('oidc');
  const authCallback = oidc !== null;
  const accountCallback = !!oidc && /^(bind_|totp_)/.test(oidc);
  // location.pathname is already basepath-stripped by the router.
  const page = pageFromPath(pathname);
  const data = metadata.data;
  const basename = pathname.replace(/^\//, '').split('?')[0];

  const workspaceTitle = data ? t('{{v0}} · 工作空间', { v0: data.site_name }) : '';
  useEffect(() => { if (workspaceTitle) document.title = workspaceTitle; }, [workspaceTitle]);
  // Enrollment pins the personal center on its security page until 2FA is on.
  useEffect(() => { if (data?.mfa_enrollment_required) openAccount('security'); }, [data?.mfa_enrollment_required]);
  // OIDC binding and enrollment callbacks used to land on the removed
  // account-security page; they now arrive at the workspace root with the
  // bind_/totp_ results and open the modal once. A plain login's oidc values
  // stay owned by the login page.
  useEffect(() => {
    if (!accountCallback || !data?.current_user) return;
    openAccount('security', oidc);
    void router.navigate({ to: data.profile === 'web-platform' && !isAdminRealm(data) ? '/workspace' : '/', search: {}, replace: true });
  }, [oidc, accountCallback, data?.current_user, data?.profile, data?.identity_realm, router]);

  const enrollment = !!data?.mfa_enrollment_required;
  const refresh = () => { void metadata.refetch(); void router.invalidate(); };
  const content = (() => {
    if (!data) {
      // Boot failures share the status-page family; the code mirrors the real HTTP status whenever the transport captured one.
      if (metadata.isError) {
        const status = metadata.error instanceof AppError && metadata.error.code === 'HTTP_ERROR'
          ? metadata.error.message.match(/\((\d{3})\)/)?.[1] ?? '503'
          : '503';
        return <><BootReady /><ErrorPage standalone code={status} title={t('暂时无法连接服务')} detail={t(metadata.error.message)}>
          <Button onClick={() => void metadata.refetch()}><RotateCcw size={15} aria-hidden="true" />{t('重新连接')}</Button>
        </ErrorPage></>;
      }
      return <StandaloneSurfaceLoader label={t('正在加载…')} />;
    }

    // A completed installation must not serve the wizard anymore: the server
    // refuses reinstallation, and pageFromPath normalizes /install to overview,
    // so without this redirect the shell would render the wizard in chrome.
    if (data.installed && basename === 'install') {
      return <Navigate to={data.profile === 'web-platform' && !isAdminRealm(data) ? '/workspace' : '/'} replace />;
    }

    if (data.capabilities.installation && !data.installed && client.web) {
      // Uninstalled instances always canonicalize the URL to /install, including
      // direct hits to /admin/ (different basepath) or Vite dev routes.
      if (isAdminRealm(data)) return <RedirectToInstall />;
      if (basename !== 'install') return <Navigate to="/install" replace />;
      const props: PageProps = { page: 'overview', client, metadata: data, registry, theme, setTheme, refresh: () => void metadata.refetch() };
      return <PagePropsProvider value={props}>
        <div className="relative isolate flex min-h-dvh flex-col bg-background">
          <AccountBackdrop />
          <div className="mx-auto flex w-full max-w-[80rem] flex-1 flex-col px-4 py-4 md:items-center md:justify-center md:px-6 md:py-8">
            <Suspense fallback={<StandaloneSurfaceLoader label={t('页面加载中…')} />}>
              <InstallPage {...props} />
              <BootReady />
            </Suspense>
          </div>
          <SiteFooter metadata={data} compact />
        </div>
      </PagePropsProvider>;
    }
    if (data.maintenance_enabled && data.identity_realm !== 'administrator') {
      return <main className="min-h-dvh bg-background">
        <BootReady />
        <div className="fixed top-[15px] end-[20px] z-[45] rounded-lg border border-line bg-surface px-2 py-[5px] shadow-tint"><ClientControls /></div>
        <ErrorPage standalone code="503" title={t('站点维护中')} detail={<>{t('站点暂时不可用，我们会尽快恢复。')}{data.maintenance_message ? <span className="block whitespace-pre-wrap break-words">{data.maintenance_message}</span> : null}</>}>
          <Button variant="secondary" onClick={() => void metadata.refetch()}><RotateCcw size={15} aria-hidden="true" />{t('重新检查')}</Button>
        </ErrorPage>
      </main>;
    }
    // Unknown paths render as a standalone 404 for every visitor, before any auth gating.
    // /home and the auth flows are not registered page keys either, so only truly unknown paths qualify.
    const custom = data.profile === 'web-platform' && !isAdminRealm(data) ? consoleRoute(consoles ?? [], pathname) : null;
    const knownPath = !!custom || !basename || basename === 'home' || basename === 'workspace' || Object.hasOwn(routes, basename)
      || ['login', 'register', 'forgot-password', 'email-login', 'resend-verification', 'registration-success'].includes(basename);
    if (page === 'not-found' && !knownPath) {
      return <main className="min-h-dvh bg-background"><BootReady /><NotFoundPage /></main>;
    }

    // A local workspace exposes only its own pages, including direct URLs.
    // Absent capabilities are unknown pages rather than platform permission prompts.
    if (data.profile !== 'web-platform' && (
      (Object.hasOwn(routes, basename) && !canAccess(page, data)) ||
      ['home', 'workspace', 'login', 'register', 'forgot-password', 'email-login', 'resend-verification', 'registration-success', 'verify-email', 'reset-password'].includes(basename)
    )) return <main className="min-h-dvh bg-background"><BootReady /><NotFoundPage /></main>;
    // / is the public product homepage when enabled; /workspace is the signed-in user workspace.
    const publicHome = data.identity_realm !== 'administrator';
    const rootAuthFlow = !basename && (data.mfa_pending || authCallback || !!notice);
    if (data.capabilities.authentication && publicHome && data.home_enabled && !rootAuthFlow) {
      if (basename === 'home') return <Navigate to="/" replace />;
      if (!basename) {
        const props: PageProps = { page: 'overview', client, metadata: data, registry, theme, setTheme, refresh: () => void metadata.refetch() };
        return <PagePropsProvider value={props}>
          <Suspense fallback={<StandaloneSurfaceLoader label={t('页面加载中…')} />}>
            <HomePage {...props} />
            <BootReady />
          </Suspense>
        </PagePropsProvider>;
      }
    }
    if (data.capabilities.authentication && publicHome && !data.home_enabled && (basename === 'home' || (!basename && data.current_user && !rootAuthFlow))) {
      return <Navigate to="/workspace" replace />;
    }
    if (data.capabilities.authentication && (!data.current_user || /^(verify-email|reset-password)$/.test(basename)) && client.web) {
      const props: PageProps = { page: 'overview', client, metadata: data, registry, theme, setTheme, refresh: () => void metadata.refetch() };
      // Guests get the real 404 page for unregistered paths instead of a misleading login form;
      // registered pages (workspace and auth ones) keep the login wall. knownPath is shared with the standalone 404 gate above.
      const Flow = basename === 'verify-email' ? VerifyEmailPage : basename === 'reset-password' ? ResetPasswordPage : !data.current_user && !knownPath ? NotFoundPage : LoginPage;
      return <PagePropsProvider value={props}>
        <div className="relative isolate flex min-h-dvh flex-col bg-background">
          {Flow !== NotFoundPage && <AccountBackdrop />}
          <div className="mx-auto flex w-full max-w-[80rem] flex-1 flex-col px-4 py-4 md:items-center md:justify-center md:px-6 md:py-8">
            <Suspense fallback={<StandaloneSurfaceLoader label={t('页面加载中…')} />}>
              <Flow {...props} />
              <BootReady />
            </Suspense>
          </div>
          <SiteFooter metadata={data} compact />
        </div>
      </PagePropsProvider>;
    }

    if (custom) {
      if (data.mfa_enrollment_required) return <Navigate to="/workspace" replace />;
      const access = consoleAccess(custom, data);
      return <><BootReady />{access ? <ConsoleView selection={custom} access={access} client={client} metadata={data} consoles={consoles ?? []} /> : <ForbiddenPage client={client} metadata={data} landing={workspaceHomePath(data)} />}</>;
    }

    // The OAuth consent page renders without workspace chrome for signed-in
    // platform accounts; guests stay on the login wall above until they sign in.
    if (page === 'authorize' && data.current_user) {
      const props: PageProps = { page, client, metadata: data, registry, theme, setTheme, refresh: () => void metadata.refetch() };
      return <PagePropsProvider value={props}>
        <main className="min-h-dvh bg-background">
          <Suspense fallback={<StandaloneSurfaceLoader label={t('页面加载中…')} />}>
            <AuthorizePage {...props} />
            <BootReady />
          </Suspense>
        </main>
      </PagePropsProvider>;
    }

    const administration = data.identity_realm === 'administrator';
    const permitted = canAccess(page, data);
    // Permission denials render as standalone status pages without shell chrome,
    // like the shared error routes. They resolve through the account's landing
    // path (backend workspace_home, console fallback): the workspace root and the
    // signed-in login path redirect there, deep links keep the page-level 403
    // with exits, and an account without any granted page reaches the terminal
    // no-access state instead of a dead-end loop. A deep link from an account
    // that holds the management workspace keeps the page-level 403 even without
    // a landing in this realm — the terminal copy would be false for it. The
    // forced 2FA enrollment keeps its pinned security modal reachable from
    // every denial state.
    if (!permitted) {
      if (data.profile !== 'web-platform') return <main className="min-h-dvh bg-background"><BootReady /><NotFoundPage /></main>;
      const consoleMatch = (consoles ?? []).find(item => consoleAccess({ console: item, pageID: '', rest: [] }, data));
      const landing = workspaceHomePath(data) || (consoleMatch ? consoleHref(consoleMatch.id) : '');
      // Personal-center callbacks must open their modal before navigation;
      // a completed login can immediately resolve its granted workspace.
      if (page === 'overview' && !accountCallback && landing && landing !== pathname) return <Navigate to={landing} replace />;
      if (page !== 'overview' && (landing || data.admin_path)) {
        return <main className="min-h-dvh bg-background">
          <BootReady />
          <ForbiddenPage client={client} metadata={data} landing={landing} adminHref={data.admin_path} />
        </main>;
      }
      return <main className="min-h-dvh bg-background"><BootReady /><NoAccessPage client={client} metadata={data} /></main>;
    }
    const props: PageProps = { page, client, metadata: data, registry, theme, setTheme, refresh };
    return <PagePropsProvider value={props}>
      <BootReady />
      <OpenAnnouncement.Provider value={openAnnouncement}>
      <WorkspaceLayout footer={<SiteFooter metadata={data} />}
        canvas={page === 'overview' ? 'overview' : 'default'}
        navigationOpen={mobileOpen}
        onNavigationClose={() => setMobileOpen(false)}
        navigationCollapsed={navCollapsed}
        navigation={<SideNavigation page={page} data={data} client={client} onNavigate={() => setMobileOpen(false)} onAbout={() => { setMobileOpen(false); setAbout(true); }} administration={administration} onOpenAccount={() => openAccount('profile')} onOpenPassword={() => setPasswordOpen(true)} refresh={refresh} />}
        header={title => <TopBar title={title} data={data} client={client} connection={!online ? 'offline' : metadata.isError ? 'error' : navPhase === 'timeout' ? 'degraded' : metadata.isSuccess ? 'connected' : 'pending'} mobileOpen={mobileOpen} onOpenMobile={() => setMobileOpen(true)} onOpenAccount={() => openAccount('profile')} onOpenPassword={() => setPasswordOpen(true)} refresh={refresh} navToggleVisible={layout !== 'full'} />}
        overlays={<>
          {passwordOpen && client.web && <Suspense fallback={null}><PasswordDialog web={client.web} onClose={() => setPasswordOpen(false)} /></Suspense>}
          {about && <About onClose={() => setAbout(false)} />}
        </>}
      >
        {enrollment && <p role="alert" className="mb-4 rounded-lg border border-line bg-primary-soft p-4 text-sm text-ink">{t('实例要求启用双重验证，请先完成安全设置。')}</p>}
        {enrollment
          ? <StateCard tone="pending" icon={<ShieldCheck size={24}/>} title={t('正在打开安全设置')} detail={t('实例要求启用双重验证，请先完成安全设置。')}/>
          : <div key={page} className="ui-motion-fade flex min-w-0 flex-col gap-3">
              {!pageOwnsHeading(page) && <PageHeader title={t(routes[page].label)} />}
              <Outlet />
            </div>}
      </WorkspaceLayout>
      </OpenAnnouncement.Provider>
    </PagePropsProvider>;
  })();
  // Keep one modal at a stable position outside page gates. Enrollment pins it
  // but does not own its lifetime: enabling TOTP refreshes policy while the
  // security panel still holds the one-time recovery codes and OIDC result.
  return <>{content}
    {client.web && data?.current_user && (accountLoaded || account.open || !!account.oidc) && <Suspense fallback={null}><AccountSettingsModal key={data.current_user.id} open={account.open} onClose={() => setAccount(state => ({ ...state, open: false }))} defaultPage={account.page} pinned={enrollment} client={client} metadata={data} refresh={refresh} oidc={account.oidc} /></Suspense>}
  </>;

}

function SideNavigation({ page, data, client, onNavigate, onAbout, administration, onOpenAccount, onOpenPassword, refresh }: {
  page: Page; data: Bootstrap; client: AppClient; onNavigate: () => void; onAbout: () => void;
  administration: boolean; onOpenAccount: () => void; onOpenPassword: () => void; refresh: () => void;
}) {
  useLocale();
  const router = useRouter();
  const { navCollapsed, layout } = usePreferences();
  const appearance = useResolvedTheme();
  const desktop = useMinWidth(768);
  const rail = navCollapsed && desktop && layout !== 'full';
  function goPage(next: Page) { onNavigate(); void router.navigate({ to: routePath(next, data) }); }
  function activate(node: NavEntry) {
    if (node.disabled || node.type === 'directory') return;
    onNavigate();
    if (isLinkEntry(node)) {
      if (node.openMode === 'new_tab') window.open(node.url.startsWith('/') ? router.buildLocation({ to: node.url }).href : node.url, '_blank', 'noopener,noreferrer');
      else if (node.url.startsWith('/')) void router.navigate({ to: node.url });
      else window.location.assign(node.url);
    } else if (node.routeId) {
      if (node.openMode === 'new_tab') window.open(router.buildLocation({ to: routePath(node.routeId, data) }).href, '_blank', 'noopener,noreferrer');
      else goPage(node.routeId);
    }
  }
  const wordmarkLogo = appearance === 'dark' ? data.branding?.logo_dark || data.branding?.logo : data.branding?.logo;
  const wordmark = data.branding?.display_mode === 'wordmark' && !!wordmarkLogo;
  const logoMode = !rail && wordmarkLogo ? 'logo-mode-text' : 'logo-mode-icon';
  const toggle = <Tooltip label={t('收起导航')}>
    <button type="button" className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors outline-none hover:bg-surface-inset hover:text-ink focus-visible:ring-2 focus-visible:ring-focus"
      aria-label={t('收起导航')} aria-expanded="true" aria-controls="workspace-navigation" onClick={() => setPreferences({ navCollapsed: true })}>
      <PanelLeftClose size={18} aria-hidden="true" />
    </button>
  </Tooltip>;
  return <>
    <div className={`sidebar-header ${logoMode}${rail ? ' collapsed-mode' : wordmark ? '' : ' show-title'}`} data-brand-header={rail ? 'compact' : wordmark ? 'wordmark' : 'icon-title'}>
      {rail ? <a href={routePath('overview', data)} aria-label={data.site_name} title={data.site_name} className="sidebar-header-logo" onClick={event => { event.preventDefault(); goPage('overview'); }}>
        <BrandLockup name={data.site_name} size={32} maxWidth={32} compact />
      </a> : <div className="brand-area">
          <a href={routePath('overview', data)} aria-label={data.site_name} title={data.site_name} className="sidebar-header-logo" onClick={event => { event.preventDefault(); goPage('overview'); }}>
            {wordmark ? <BrandLockup name={data.site_name} size={32} maxWidth={100} />
              : <BrandMark size={32} maxWidth={100} branding={data.branding} name={data.site_name} />}
          </a>
          <div className="brand-info">
            {!wordmark && <a href={routePath('overview', data)} title={data.site_name} className="sidebar-header-title text-md font-medium text-ink" onClick={event => { event.preventDefault(); goPage('overview'); }}>{data.site_name}</a>}
            {data.version && <VersionBadge client={client} metadata={data} onOpen={() => goPage('edition')} />}
          </div>
        </div>}
      {desktop && layout !== 'full' && !rail && <div className="sidebar-header-toggle">{toggle}</div>}
    </div>
    <NavigationTree navigation={buildNavigation(data)} page={page} rail={rail} onNavigate={activate} onExpand={() => setPreferences({ navCollapsed: false })} />
    {data.current_user && <div className="sidebar-utilities shrink-0">
      <SidebarFooter data={data} client={client} administration={administration} rail={rail} onOpenAccount={onOpenAccount} onOpenPassword={onOpenPassword} refresh={refresh} onAbout={onAbout} />
    </div>}
  </>;
}

/** Sidebar footer for signed-in platform accounts. */
function SidebarFooter({ data, client, administration, rail, onOpenAccount, onOpenPassword, refresh, onAbout }: {
  data: Bootstrap; client: AppClient; administration: boolean; rail: boolean; onOpenAccount: () => void; onOpenPassword: () => void; refresh: () => void; onAbout: () => void;
}) {
  useLocale();
  const user = data.current_user;
  const profile = useQuery({ queryKey: ['account-profile'], queryFn: () => client.web!.accountProfile(), enabled: data.profile === 'web-platform' && !!user && !!client.web && !data.mfa_enrollment_required, staleTime: 60_000 });
  if (!user) return null;
  const trigger = rail
    ? <button type="button" className="mx-auto flex size-8 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label={t('侧栏账号菜单')}>
        <UserAvatar name={displayLabel(user.display_name, user.username)} url={profile.data?.avatar_url} />
      </button>
    : <button type="button" className="flex w-full items-center gap-2.5 rounded-xl bg-surface-inset p-2 text-start outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-focus" aria-label={t('侧栏账号菜单')}>
        <UserAvatar name={displayLabel(user.display_name, user.username)} url={profile.data?.avatar_url} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-sm font-semibold leading-tight text-ink">{displayLabel(user.display_name, user.username) || data.site_name}</strong>
          <small className="block truncate text-xs leading-tight text-muted">{user.email || roleDisplayLabels(user.roles, user.role_names).join(', ')}</small>
        </span>
        <ChevronsUpDown size={16} className="ms-auto shrink-0 text-subtle" aria-hidden="true" />
      </button>;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent side={rail ? 'right' : 'top'} align="end" aria-label={t('侧栏账号菜单')} className="min-w-60">
      <AccountMenuItems data={data} client={client} avatarURL={profile.data?.avatar_url} administration={administration} onOpenAccount={onOpenAccount} onOpenPassword={onOpenPassword} refresh={refresh} onAbout={onAbout} />
    </DropdownMenuContent>
  </DropdownMenu>;
}

/** Both account triggers use the same identity summary and action spacing. */
function AccountMenuItems({ data, client, avatarURL, administration, onOpenAccount, onOpenPassword, refresh, onAbout }: {
  data: Bootstrap; client: AppClient; avatarURL?: string; administration: boolean; onOpenAccount: () => void; onOpenPassword: () => void; refresh: () => void; onAbout?: () => void;
}) {
  useLocale();
  const router = useRouter();
  const { consoles } = useShellOptions();
  const user = data.current_user;
  if (!user) return null;
  const name = displayLabel(user.display_name, user.username) || data.site_name;
  return <>
    <DropdownMenuLabel className="flex items-center gap-3 px-2 py-3">
      <UserAvatar name={name} url={avatarURL} />
      <span className="min-w-0">
        <strong className="block truncate text-base font-medium text-ink">{name}</strong>
        <small className="block max-w-52 truncate text-xs font-normal text-muted">{user.email || roleDisplayLabels(user.roles, user.role_names).join(', ')}</small>
      </span>
    </DropdownMenuLabel>
    {client.web && <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
      {data.admin_path && !administration && <DropdownMenuItem onSelect={() => window.location.assign(data.admin_path!)}><LayoutDashboard size={18} aria-hidden="true" />{t('管理工作台')}</DropdownMenuItem>}
      {administration && <DropdownMenuItem onSelect={() => window.location.assign('/workspace')}><LayoutDashboard size={18} aria-hidden="true" />{t('工作空间')}</DropdownMenuItem>}
      {consoles?.filter(console => consoleAccess({ console, pageID: '', rest: [] }, data)).map(console =>
        <DropdownMenuItem key={console.id} onSelect={() => void router.navigate({ to: consoleHref(console.id) })}><LayoutDashboard size={18} aria-hidden="true" />{t(console.title)}</DropdownMenuItem>)}
      <DropdownMenuItem onSelect={onOpenAccount}><UserRound size={18} aria-hidden="true" />{t('个人中心')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={onOpenPassword}><KeyRound size={18} aria-hidden="true" />{t('修改密码')}</DropdownMenuItem>
      {onAbout && <DropdownMenuItem onSelect={onAbout}><Info size={18} aria-hidden="true" />{t('关于 {{name}}', { name: productName })}</DropdownMenuItem>}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup><DropdownMenuItem tone="danger" onSelect={() => { void client.web!.logout().then(() => { void router.navigate({ to: '/' }); refresh(); }, refresh); }}><LogOut size={18} aria-hidden="true" />{t('退出登录')}</DropdownMenuItem></DropdownMenuGroup>
    </>}
  </>;
}

function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  return online;
}

function useMinWidth(px: number) {
  const [match, setMatch] = useState(() => window.matchMedia(`(min-width: ${px}px)`).matches);
  useEffect(() => {
    const media = window.matchMedia(`(min-width: ${px}px)`);
    const update = () => setMatch(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [px]);
  return match;
}

function TopBar({ title, data, client, connection, mobileOpen, onOpenMobile, onOpenAccount, onOpenPassword, refresh, navToggleVisible }: {
  title: ReactNode; data: Bootstrap; client: AppClient; connection: 'connected' | 'pending' | 'degraded' | 'offline' | 'error';
  mobileOpen: boolean; onOpenMobile: () => void; onOpenAccount: () => void; onOpenPassword: () => void; refresh: () => void; navToggleVisible: boolean;
}) {
  useLocale();
  const desktop = useMinWidth(768);
  const { navCollapsed } = usePreferences();
  // The account menu labels the identity realm, not the super_admin grant.
  const administration = isAdminRealm(data);
  const user = data.current_user;
  const profile = useQuery({ queryKey: ['account-profile'], queryFn: () => client.web!.accountProfile(), enabled: data.profile === 'web-platform' && !!user && !!client.web && !data.mfa_enrollment_required, staleTime: 60_000 });
  return <>
    <div className="flex min-w-0 items-center gap-2 max-md:gap-1.5">
      {(!desktop || !navToggleVisible) && <button className="mobile-menu size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-hover hover:text-ink max-md:-ms-1" aria-label={t('打开导航')} aria-expanded={mobileOpen} aria-controls="workspace-navigation" onClick={onOpenMobile}><Menu size={18} /></button>}
      {desktop && navToggleVisible && navCollapsed && <Tooltip label={t('展开导航')}>
        <button type="button" className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted outline-none hover:bg-surface-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-focus" aria-label={t('展开导航')} aria-expanded="false" aria-controls="workspace-navigation" onClick={() => setPreferences({ navCollapsed: false })}>
          <PanelLeftOpen size={18} aria-hidden="true" />
        </button>
      </Tooltip>}
      {title}
    </div>
    <div className="flex shrink-0 items-center gap-2 max-md:gap-1.5">
      <span className="flex items-center gap-1.5 text-[length:var(--font-10)] text-muted max-sm:hidden">
        <span className={`size-[5px] rounded-full ${connection === 'connected' ? 'bg-success shadow-[0_0_0_3px_var(--success-soft)]' : connection === 'pending' ? 'animate-pulse bg-muted' : connection === 'degraded' ? 'bg-warning shadow-[0_0_0_3px_var(--warning-soft)]' : 'bg-danger'}`} />
        {connection === 'connected' ? t('核心已连接') : connection === 'pending' ? t('连接中') : connection === 'degraded' ? t('连接超时') : connection === 'offline' ? t('网络已断开') : t('连接失败')}
      </span>
      <span className="mx-1 h-4 w-px bg-line max-sm:hidden" aria-hidden="true" />
      {/* Standalone has no accounts or login flow: its bell rides the local surface without a session user. */}
      {(client.notifications || client.web) && (data.profile === 'web-standalone' || data.profile === 'desktop' || data.profile === 'web-platform' && user && !data.mfa_enrollment_required) && <AnnouncementCenter inbox={(client.notifications || client.web)!} web={client.web} administrator={data.identity_realm === 'administrator'} standalone={data.profile !== 'web-platform'} />}
      {isAdministrator(data) && user && client.web && !data.mfa_enrollment_required && <Suspense fallback={null}><LiveLogsButton web={client.web} /></Suspense>}
      <ClientControls />
      {data.profile === 'web-platform' && user && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex size-7 items-center justify-center overflow-hidden rounded-full" aria-label={t('账号菜单')}>
              <UserAvatar name={displayLabel(user.display_name, user.username)} url={profile.data?.avatar_url} className="size-7 text-[length:var(--font-11)]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" aria-label={t('账号菜单')} className="min-w-60">
            <AccountMenuItems data={data} client={client} avatarURL={profile.data?.avatar_url} administration={administration} onOpenAccount={onOpenAccount} onOpenPassword={onOpenPassword} refresh={refresh} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  </>;
}

function StateCard({ tone, icon, title, detail, action }: { tone: 'pending' | 'error'; icon: ReactNode; title: string; detail: string; action?: ReactNode }) {
  useLocale();
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`state-card flex flex-col items-center gap-2 rounded-xl border bg-surface px-6 py-10 text-center shadow-card ${tone === 'error' ? 'border-danger-line' : 'border-line'}`}>
    {icon}
    <h1 className="text-xl font-semibold tracking-tight text-ink">{t(title)}</h1>
    <p className="max-w-md text-sm text-muted">{t(detail)}</p>
    {action}
  </div>;
}

function About({ onClose }: { onClose: () => void }) {
  useLocale();
  return <Modal title={productName} onClose={onClose} className="flex flex-col items-center gap-3 text-center">
    <BrandMark size={44} />
    <h2 className="text-lg font-semibold text-ink">{productName}</h2>
    <p className="text-sm text-muted">{t('为 Web、桌面与命令行构建可复用的应用基座。')}</p>
    {workspaceLinks.documentation && <a className="inline-flex items-center gap-1 text-sm text-accent hover:underline" href={workspaceLinks.documentation} target="_blank" rel="noopener noreferrer">
      {t('开发文档')}<ExternalLink size={13} aria-hidden="true" />
    </a>}
  </Modal>;
}
