/** Author: yunnuo <ymz@ebox.vip> */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { Workspace } from './App';
import { registerMessages, setLocale } from './i18n';
import { AppError, type AppClient, type Bootstrap } from '@unicore/sdk';

const metadata: Bootstrap = { profile: 'web-standalone', version: '0.1.0', commit: 'dev', build_time: 'unknown', stage: 'M1', deployment_kind: 'development', installed: true, site_name: 'Unicore', admin_path: '/admin', capabilities: { execute: true, api_docs: false, authentication: false, database: false, installation: false, settings: false, license: false, updater: false, features: { notes: true } } };
function client(): AppClient { return { transport: 'http', bootstrap: vi.fn().mockResolvedValue(metadata), execute: vi.fn().mockResolvedValue({ characters: 42, words: 6, lines: 3, bytes: 66, sha256: 'abc123' }) }; }
beforeEach(() => { window.location.hash = ''; localStorage.clear(); });
it('keeps local preferences in the top bar and removes demo navigation', async () => {
  const api = client();
  api.settings = vi.fn(); api.patchSettings = vi.fn(); api.monitorSnapshot = vi.fn();
  render(<Workspace client={api} />);
  // Slow CI runners exceed the 1s default while workers contend for jsdom; the
  // sibling tests below already pin explicit timeouts for the same reasons.
  const heading = await screen.findByRole('heading', { name: '工作台概览', level: 1 }, { timeout: 5000 });
  const mainContent = document.getElementById('main-content');
  expect(mainContent).not.toContainElement(heading);
  expect(screen.getByRole('banner')).toContainElement(heading);
  expect(mainContent).not.toHaveClass('pb-8');
  const brandHeader = document.querySelector('[data-brand-header="icon-title"]');
  expect(brandHeader).not.toBeNull();
  expect(brandHeader?.querySelector('.sidebar-header-logo')).toHaveAttribute('aria-label', 'Unicore');
  expect(brandHeader?.querySelector('.version-badge')).toHaveTextContent('v0.1.0');
  expect(brandHeader?.querySelector('.version-badge')).not.toHaveClass('bg-primary-soft');
  expect(brandHeader?.querySelector('.version-badge')).toHaveClass('text-2xs', 'text-muted', 'hover:text-ink');
  expect(document.querySelector('.topbar h1')).toBe(heading);
  expect(document.querySelector('.topbar nav')).toBeNull();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  for (const name of ['核心实验室', '文件管理', '外观设置']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  expect(document.querySelector('.sidebar-utilities')).toBeNull();
  expect(screen.queryByRole('heading', { name: '本地工作台' })).not.toBeInTheDocument();
  expect(mainContent?.querySelector('.overview-panel')).not.toHaveTextContent('系统更新');
  expect(screen.queryByRole('heading', { name: '我的项目' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '最近动态' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: '运行状态摘要' })).toHaveTextContent('暂无运行数据');
  expect(screen.queryByText(/Wails Bridge|Web 平台|CLI/)).not.toBeInTheDocument();
  expect(api.monitorSnapshot).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: '切换主题' }));
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
  expect(api.settings).not.toHaveBeenCalled(); expect(api.patchSettings).not.toHaveBeenCalled();
});
it('offers retry when bootstrap fails', async () => {
  const api = client(); vi.mocked(api.bootstrap).mockRejectedValue(new AppError('NETWORK_ERROR', '服务离线'));
  render(<Workspace client={api} />);
  await userEvent.click(await screen.findByRole('button', { name: '重新连接' }, { timeout: 5000 }));
  expect(await screen.findByRole('button', { name: '重新连接' }, { timeout: 5000 })).toBeVisible();
});

it('redirects a completed installation away from /install', async () => {
  const api = client();
  window.history.replaceState(null, '', '/install');
  render(<Workspace client={api} />);
  // The shell normalizes /install to overview, so without the installed
  // redirect the wizard would render inside the workspace chrome.
  await screen.findByRole('heading', { name: '工作台概览', level: 1 }, { timeout: 5000 });
  expect(window.location.pathname).toBe('/');
});

it('renders catalogue role names in both account menus', { timeout: 20000 }, async () => {
  const memberMetadata: Bootstrap = {
    ...metadata,
    profile: 'web-platform',
    identity_realm: 'user',
    capabilities: { ...metadata.capabilities, authentication: true, database: true, installation: true, settings: true },
    current_user: { id: 'u1', username: 'member', email: '', status: 'active', roles: ['role-uuid-1', 'user'], role_names: ['运营', 'user'], permissions: ['notes:access'], created_at: 1, last_login_at: 1, version: 1, totp_enabled: false, menu_ids: ['overview'] },
    navigation: {
      version: 1,
      sections: [{ id: 'business', name: '业务', surfaces: ['user', 'administrator'], visible: true, sort: 10, show_title: true }],
      nodes: [{ id: 'overview', section_id: 'business', surfaces: ['user', 'administrator'], type: 'page', label: '', icon: 'LayoutDashboard', route_id: 'overview', visible: true, open_mode: 'same_tab', sort: 0, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false }],
    },
  } as Bootstrap;
  const api = client(); vi.mocked(api.bootstrap).mockResolvedValue(memberMetadata);
  // Earlier tests navigate the shared browser history; members land on the
  // workspace root, and any other path renders the forbidden page instead.
  window.history.replaceState(null, '', '/');
  render(<Workspace client={api} />);
  // The workspace mounts after the bootstrap resolves.
  const topBar = await screen.findByRole('button', { name: '账号菜单' }, { timeout: 8000 });
  // The sidebar footer trigger subtitles the member with resolved role names.
  const sidebar = screen.getByRole('button', { name: '侧栏账号菜单' });
  await waitFor(() => expect(sidebar).toHaveTextContent('运营, 用户'));
  // The top bar dropdown label resolves the same names.
  await userEvent.click(topBar);
  const dialog = screen.getByRole('menu');
  expect(dialog).toHaveTextContent('运营, 用户');
});

const webClient = () => ({ logout: vi.fn().mockResolvedValue(undefined), accountProfile: vi.fn().mockResolvedValue({ display_name: '', avatar_url: '' }), users: vi.fn().mockResolvedValue({ items: [], total: 0 }) });

it.each([undefined, '/'])('lands a zero-grant member on the terminal state even with stale home %s', { timeout: 20000 }, async (home) => {
  const memberMetadata: Bootstrap = {
    ...metadata,
    profile: 'web-platform',
    identity_realm: 'user',
    workspace_home: home,
    capabilities: { ...metadata.capabilities, authentication: true, database: true, installation: true, settings: true },
    current_user: { id: 'u2', username: 'stranger', email: '', status: 'active', roles: ['role-uuid-2'], role_names: ['访客'], permissions: [], created_at: 1, last_login_at: 1, version: 1, totp_enabled: false, menu_ids: [] },
    navigation: {
      version: 1,
      sections: [{ id: 'business', name: '业务', surfaces: ['user', 'administrator'], visible: true, sort: 10, show_title: true }],
      nodes: [{ id: 'overview', section_id: 'business', surfaces: ['user', 'administrator'], type: 'page', label: '', icon: 'LayoutDashboard', route_id: 'overview', visible: true, open_mode: 'same_tab', sort: 0, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false }],
    },
  } as Bootstrap;
  const api = client(); vi.mocked(api.bootstrap).mockResolvedValue(memberMetadata);
  (api as unknown as { web: Record<string, unknown> }).web = webClient();
  window.history.replaceState(null, '', '/');
  render(<Workspace client={api} />);
  // The root no longer loops the 403: the terminal state names the situation
  // and keeps the exit reachable.
  expect(await screen.findByRole('heading', { name: '暂无可访问的工作台' }, { timeout: 8000 })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '没有访问权限' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /退出登录/ }));
  await waitFor(() => expect((api as unknown as { web: { logout: ReturnType<typeof vi.fn> } }).web.logout).toHaveBeenCalled());
});

it.each(['/', '/?oidc=success'])('redirects %s without overview to the granted landing path', { timeout: 20000 }, async (path) => {
  const operatorMetadata: Bootstrap = {
    ...metadata,
    profile: 'web-platform',
    identity_realm: 'administrator',
    capabilities: { ...metadata.capabilities, authentication: true, database: true, installation: true, settings: true },
    current_user: { id: 'u3', username: 'operator', email: '', status: 'active', roles: ['ops'], role_names: ['运营管理员'], permissions: ['users:read'], created_at: 1, last_login_at: 1, version: 1, totp_enabled: false, menu_ids: ['administration', 'users'] },
    workspace_home: '/users',
    admin_path: '/admin',
    navigation: {
      version: 1,
      sections: [{ id: 'system', name: '系统管理', surfaces: ['administrator'], visible: true, sort: 30, show_title: true }],
      nodes: [
        { id: 'administration', section_id: 'system', surfaces: ['administrator'], type: 'directory', label: '超级管理员', icon: 'Users', visible: true, open_mode: 'same_tab', sort: 20, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false },
        { id: 'users', section_id: 'system', parent_id: 'administration', surfaces: ['administrator'], type: 'page', label: '', icon: 'UserRound', route_id: 'users', visible: true, open_mode: 'same_tab', sort: 10, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false },
        { id: 'edition', section_id: 'system', parent_id: 'administration', surfaces: ['administrator'], type: 'page', label: '', icon: 'PackageCheck', route_id: 'edition', visible: true, open_mode: 'same_tab', sort: 20, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false },
      ],
    },
  } as Bootstrap;
  const api = client(); vi.mocked(api.bootstrap).mockResolvedValue(operatorMetadata);
  (api as unknown as { web: Record<string, unknown> }).web = webClient();
  window.history.replaceState(null, '', path);
  render(<Workspace client={api} />);
  // The root redirects to the backend-resolved landing instead of denying.
  await vi.waitFor(() => expect(window.location.pathname).toBe('/users'), { timeout: 8000 });
  expect(screen.queryByRole('heading', { name: '没有访问权限' })).toBeNull();
});

it('keeps a page-level 403 with workspace exits for denied deep links', { timeout: 20000 }, async () => {
  const operatorMetadata: Bootstrap = {
    ...metadata,
    profile: 'web-platform',
    identity_realm: 'administrator',
    capabilities: { ...metadata.capabilities, authentication: true, database: true, installation: true, settings: true },
    current_user: { id: 'u4', username: 'operator', email: '', status: 'active', roles: ['ops'], role_names: ['运营管理员'], permissions: ['users:read'], created_at: 1, last_login_at: 1, version: 1, totp_enabled: false, menu_ids: ['administration', 'users'] },
    workspace_home: '/users',
    admin_path: '/admin',
    navigation: {
      version: 1,
      sections: [{ id: 'system', name: '系统管理', surfaces: ['administrator'], visible: true, sort: 30, show_title: true }],
      nodes: [
        { id: 'administration', section_id: 'system', surfaces: ['administrator'], type: 'directory', label: '超级管理员', icon: 'Users', visible: true, open_mode: 'same_tab', sort: 20, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false },
        { id: 'users', section_id: 'system', parent_id: 'administration', surfaces: ['administrator'], type: 'page', label: '', icon: 'UserRound', route_id: 'users', visible: true, open_mode: 'same_tab', sort: 10, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false },
        { id: 'edition', section_id: 'system', parent_id: 'administration', surfaces: ['administrator'], type: 'page', label: '', icon: 'PackageCheck', route_id: 'edition', visible: true, open_mode: 'same_tab', sort: 20, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false },
      ],
    },
  } as Bootstrap;
  const api = client(); vi.mocked(api.bootstrap).mockResolvedValue(operatorMetadata);
  (api as unknown as { web: Record<string, unknown> }).web = webClient();
  window.history.replaceState(null, '', '/edition');
  render(<Workspace client={api} />);
  expect(await screen.findByRole('heading', { name: '没有访问权限' }, { timeout: 8000 })).toBeVisible();
  expect(screen.getByRole('button', { name: '返回我的工作台' })).toBeVisible();
  expect(screen.getByRole('button', { name: /退出登录/ })).toBeVisible();
});

it('serves the public homepage directly at / and points signed-in users to /workspace', { timeout: 20000 }, async () => {
  const homeMetadata: Bootstrap = {
    ...metadata,
    profile: 'web-platform',
    identity_realm: 'user',
    home_enabled: true,
    workspace_home: '/',
    capabilities: { ...metadata.capabilities, authentication: true, database: true, installation: true, settings: true },
    current_user: { id: 'u5', username: 'member', email: '', status: 'active', roles: ['user'], role_names: ['user'], permissions: ['notes:access'], created_at: 1, last_login_at: 1, version: 1, totp_enabled: false, menu_ids: ['overview'] },
    navigation: {
      version: 1,
      sections: [{ id: 'business', name: '业务', surfaces: ['user', 'administrator'], visible: true, sort: 10, show_title: true }],
      nodes: [{ id: 'overview', section_id: 'business', surfaces: ['user', 'administrator'], type: 'page', label: '', icon: 'LayoutDashboard', route_id: 'overview', visible: true, open_mode: 'same_tab', sort: 0, badge_text: '', badge_color: '', badge_dot: false, operation_ids: [], disabled: false }],
    },
  } as Bootstrap;
  const api = client(); vi.mocked(api.bootstrap).mockResolvedValue(homeMetadata);
  (api as unknown as { web: Record<string, unknown> }).web = { ...webClient(), authPolicy: vi.fn().mockResolvedValue({ registration_enabled: false }) };
  window.history.replaceState(null, '', '/home');
  render(<Workspace client={api} />);
  await vi.waitFor(() => expect(window.location.pathname).toBe('/'), { timeout: 8000 });
  expect(await screen.findByRole('heading', { name: '一份核心，多种工作方式' }, { timeout: 8000 })).toBeVisible();
  expect(screen.getAllByRole('link', { name: '进入工作空间' })[0]).toHaveAttribute('href', '/workspace');
});

it('preserves the mounted workspace page when a background bootstrap revalidation fails', { timeout: 20000 }, async () => {
  const api = client();
  api.subscribeSession = () => () => {};
  window.history.replaceState(null, '', '/');
  render(<Workspace client={api} />);
  const heading = await screen.findByRole('heading', { name: '工作台概览', level: 1 }, { timeout: 5000 });
  const overview = document.querySelector('.overview-panel');
  expect(overview).toBeVisible();
  vi.mocked(api.bootstrap).mockRejectedValueOnce(new AppError('NETWORK_ERROR', '瞬时抖动'));
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  await waitFor(() => expect(screen.getByText('连接失败')).toBeInTheDocument());
  expect(heading).toBeVisible();
  expect(overview).toBeVisible();
  expect(screen.queryByRole('heading', { name: '暂时无法连接服务' })).toBeNull();
});

it('refreshes the browser title when module wording changes without changing locale', async () => {
  render(<Workspace client={client()} />);
  await waitFor(() => expect(document.title).toBe('Unicore · 工作空间'));
  act(() => setLocale('en'));
  await waitFor(() => expect(document.title).toBe('Unicore · Workspace'));
  try {
    act(() => registerMessages('en', { '{{v0}} · 工作空间': '{{v0}} · Module workspace' }));
    await waitFor(() => expect(document.title).toBe('Unicore · Module workspace'));
  } finally {
    act(() => { registerMessages('en', { '{{v0}} · 工作空间': '{{v0}} · Workspace' }); setLocale('zh-CN'); });
  }
});
