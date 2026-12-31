// Author: yunnuo <ymz@ebox.vip>
// Description: Session router disposal and runtime module routes share the real workspace assembly.
import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createBrowserHistory, createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import type { AppClient, Bootstrap, SessionEvent } from '@unicore/sdk';
import { Workspace } from './App';
import { createWorkspaceRouter, pageFromPath } from './router';
import { registerUiModule } from './module-registry';
import { canAccess, pageFromHash, routes } from './routes';
import { buildNavigation, defaultNavigation, defaultPageOrder, defaultRank, flattenNavigation } from './navigation';
import { resolveNavigationIcon } from './navigation-icons';

const metadata = { profile: 'web-standalone', installed: true, site_name: 'Fixture', capabilities: { database: true, authentication: false } } as Bootstrap;

it('leaves session storage untouched on pagehide and across session routers', () => {
  const added = vi.spyOn(window, 'addEventListener');
  const write = vi.spyOn(Storage.prototype, 'setItem');
  for (let generation = 0; generation < 2; generation++) {
    const router = createWorkspaceRouter({ history: createBrowserHistory, shell: () => null });
    try {
      window.dispatchEvent(new Event('pagehide'));
      expect(write).not.toHaveBeenCalled();
      expect(added.mock.calls.filter(([name]) => name === 'pagehide')).toHaveLength(0);
    } finally { router.dispose(); }
  }
});

it('resets document and workspace scroll across pages while preserving same-page search scroll', async () => {
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const router = createWorkspaceRouter({ history: () => createMemoryHistory({ initialEntries: ['/home'] }), shell: () => <main className="main-content" /> });
  const view = render(<RouterProvider router={router} />);
  try {
    await act(async () => { await router.load(); });
    const main = screen.getByRole('main');
    main.scrollTop = 160;
    scroll.mockClear();
    await act(async () => { await router.navigate({ to: '/edition' }); });
    expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 0);
    expect(main.scrollTop).toBe(0);
    main.scrollTop = 160;
    scroll.mockClear();
    await act(async () => { await router.navigate({ to: '/edition', search: { tab: 'details' } as never }); });
    expect(scroll).not.toHaveBeenCalled();
    expect(main.scrollTop).toBe(160);
  } finally { view.unmount(); router.dispose(); }
});

it('removes router subscriptions and native history listeners when disposed', () => {
  const added = vi.spyOn(window, 'addEventListener');
  const removed = vi.spyOn(window, 'removeEventListener');
  const router = createWorkspaceRouter({ history: createBrowserHistory, shell: () => null });
  const destroy = vi.spyOn(router.history, 'destroy');
  const popstate = added.mock.calls.find(([name]) => name === 'popstate')?.[1];
  expect(popstate).toBeTypeOf('function');
  const subscriptions = router.subscribers.size;
  expect(subscriptions).toBeGreaterThan(0);
  expect(router.history.subscribers.size).toBe(1);
  router.dispose();
  expect(router.subscribers.size).toBe(subscriptions - 1);
  expect(router.history.subscribers.size).toBe(0);
  expect(destroy).toHaveBeenCalledOnce();
  expect(removed).toHaveBeenCalledWith('popstate', popstate);
});

it('destroys each session history on replacement and unmount, including StrictMode setup', async () => {
  let changed: (event: SessionEvent) => void = () => {};
  const client = { transport: 'http', bootstrap: vi.fn().mockResolvedValue(metadata), subscribeSession: (listener: typeof changed) => { changed = listener; return () => {}; } } as unknown as AppClient;
  const histories: ReturnType<typeof createBrowserHistory>[] = [];
  const history = () => {
    const next = createBrowserHistory();
    vi.spyOn(next, 'destroy');
    histories.push(next);
    return next;
  };
  const view = render(<StrictMode><Workspace client={client} initialBootstrap={metadata} history={history} /></StrictMode>);
  await waitFor(() => expect(histories.length).toBeGreaterThan(1));
  const previous = histories.at(-1)!;
  await act(async () => changed('authenticated'));
  await waitFor(() => expect(previous.destroy).toHaveBeenCalledOnce());
  view.unmount();
  for (const item of histories) {
    expect(item.destroy).toHaveBeenCalledOnce();
    expect(item.subscribers.size).toBe(0);
  }
});

it('mounts a module registered after core imports and includes its live order, icon and access rules', async () => {
  expect(pageFromPath('/runtime-tools')).toBe('not-found');
  expect(defaultPageOrder()).not.toContain('runtime-tools');
  const loader = vi.fn(async () => ({ default: () => <p>Runtime module content</p> }));
  registerUiModule({ slug: 'runtime-tools-fixture', routes: { 'runtime-tools': { label: 'Runtime tools', title: 'Runtime tools', description: '', local: true, database: true, permission: 'tools:read' } },
    order: ['runtime-tools'], icons: { 'runtime-tools': 'Wrench' }, mounts: [mount => mount('/runtime-tools', loader)] });
  expect(Object.hasOwn(routes, 'runtime-tools')).toBe(true);
  expect(pageFromPath('/runtime-tools')).toBe('runtime-tools');
  expect(pageFromHash('#runtime-tools')).toBe('runtime-tools');
  expect(canAccess('runtime-tools', metadata)).toBe(true);
  expect(canAccess('runtime-tools', { ...metadata, capabilities: { ...metadata.capabilities, database: false } })).toBe(false);
  const platform = { ...metadata, profile: 'web-platform', identity_realm: 'user', current_user: { roles: ['super_admin'], permissions: [] } } as unknown as Bootstrap;
  expect(canAccess('runtime-tools', platform)).toBe(false);
  platform.current_user!.permissions = ['tools:read'];
  expect(canAccess('runtime-tools', platform)).toBe(true);
  expect(canAccess('runtime-tools', { ...platform, identity_realm: 'administrator' })).toBe(false);
  expect(defaultPageOrder().at(-1)).toBe('runtime-tools');
  expect(defaultRank('runtime-tools')).toBe(defaultPageOrder().length - 1);
  expect(defaultNavigation(['user'], 'web-standalone').nodes.find(node => node.route_id === 'runtime-tools')?.icon).toBe('Wrench');
  expect(buildNavigation(metadata).sections.flatMap(section => flattenNavigation(section.entries)).find(({ node }) => node.routeId === 'runtime-tools')?.node.icon).toBe(resolveNavigationIcon('Wrench'));
  const client = { transport: 'http', bootstrap: vi.fn().mockResolvedValue(metadata) } as unknown as AppClient;
  const view = render(<Workspace client={client} initialBootstrap={metadata} history={() => createMemoryHistory({ initialEntries: ['/runtime-tools'] })} />);
  expect(await screen.findByText('Runtime module content')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Runtime tools' })).toHaveAttribute('aria-current', 'page');
  expect(loader).toHaveBeenCalledOnce();
  view.unmount();
});

it('desktop assembly keeps local pages and omits platform and web setup flows', () => {
  vi.stubEnv('UNICORE_DESKTOP', 'true');
  const router = createWorkspaceRouter({ history: () => createMemoryHistory(), shell: () => null });
  try {
    for (const path of ['/login', '/register', '/install', '/users', '/menus', '/authorize', '/note-management']) expect(router.routesByPath).not.toHaveProperty(path);
    for (const path of ['/', ...(__FEATURE_NOTES__ ? ['/notes'] : []), '/edition']) expect(Object.hasOwn(router.routesByPath, path)).toBe(true);
  } finally { router.dispose(); vi.unstubAllEnvs(); }
});
