// Author: yunnuo <ymz@ebox.vip>
// Description: Revisiting the tab refetches bootstrap through the query cache for both realms.
import { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { MessageProvider } from '@unicore/ui';
import { AppError, type AppClient, type SessionEvent } from '@unicore/sdk';
import userEvent from '@testing-library/user-event';
import { setLocale, t, useLocale } from './i18n';
import { CacheScope, SessionBoundary, useSession } from './session';

let visibilityDescriptor: PropertyDescriptor | undefined;
beforeEach(() => {
  visibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});
afterEach(() => {
  act(() => setLocale('zh-CN'));
  if (visibilityDescriptor) Object.defineProperty(document, 'visibilityState', visibilityDescriptor);
  else Reflect.deleteProperty(document, 'visibilityState');
});

it.each(['en', 'zh-CN'] as const)('translates unhandled mutation errors in %s', async locale => {
  setLocale(locale);
  const { client } = probeClient([]);
  const error = '连接服务失败，请检查网络或稍后重试';
  function MutationProbe() {
    const mutation = useMutation({ mutationFn: async () => { throw new AppError('NETWORK_ERROR', error); } });
    return <button onClick={() => mutation.mutate()}>Mutate</button>;
  }
  render(<MessageProvider><CacheScope client={client}><MutationProbe /></CacheScope></MessageProvider>);
  await userEvent.click(screen.getByRole('button', { name: 'Mutate' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(t(error));
});

it.each(['expired', 'password-changed'] as const)('keeps the %s notice key live across locale changes', async event => {
  let changed: (event: SessionEvent) => void = () => {};
  const { client } = probeClient([]);
  client.subscribeSession = listener => { changed = listener; return () => {}; };
  function Notice({ value }: { value: string }) {
    useLocale();
    return <output data-key={value}>{t(value)}</output>;
  }
  setLocale('en');
  render(<MessageProvider><SessionBoundary client={client}>{notice => <Notice value={notice} />}</SessionBoundary></MessageProvider>);
  await act(async () => changed(event));
  const key = event === 'expired' ? '会话已失效，请重新登录。' : '密码已更新，所有设备的旧会话已退出，请重新登录。';
  const notice = screen.getByRole('status');
  expect(notice).toHaveAttribute('data-key', key);
  expect(notice).toHaveTextContent(t(key));
  act(() => setLocale('zh-CN'));
  expect(notice).toHaveTextContent(key);
  act(() => setLocale('en'));
  expect(notice).toHaveTextContent(t(key));
});

function probeClient(responses: unknown[], options: { subscribe?: boolean } = {}) {
  let call = 0;
  const bootstrap = vi.fn(() => Promise.resolve(responses[Math.min(call++, responses.length - 1)]));
  const client = {
    transport: {},
    sessionScope: 'test',
    subscribeSession: options.subscribe === false ? undefined : () => () => {},
    bootstrap,
  } as unknown as AppClient;
  return { client, bootstrap };
}

function Probe({ client }: { client: AppClient }) {
  const { metadata } = useSession(client);
  return <div>{metadata.data?.current_user?.username ?? 'pending'}</div>;
}

const metadata = (username: string, realm: 'user' | 'administrator' = 'user') => ({ profile: 'web-platform', identity_realm: realm, capabilities: { authentication: true }, current_user: { username } });

function workspace(client: AppClient) {
  return render(
    <MessageProvider>
      <SessionBoundary client={client}>{() => <Probe client={client} />}</SessionBoundary>
    </MessageProvider>,
  );
}

it.each(['user', 'administrator'] as const)('revisiting the %s tab refetches bootstrap and writes the result back to the query cache', async realm => {
  const { client, bootstrap } = probeClient([metadata('before', realm), metadata('after', realm)]);
  workspace(client);
  await waitFor(() => expect(screen.getByText('before')).toBeTruthy());
  expect(bootstrap).toHaveBeenCalledTimes(1);
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  // The refreshed metadata must replace the cached snapshot: a bare
  // client.bootstrap() call would warm nothing and the probe keeps rendering
  // the stale administrator navigation and permissions.
  await waitFor(() => expect(screen.getByText('after')).toBeTruthy());
  expect(bootstrap).toHaveBeenCalledTimes(2);
});

it('stays idle while the tab is hidden', async () => {
  const { client, bootstrap } = probeClient([metadata('only')]);
  workspace(client);
  await waitFor(() => expect(bootstrap).toHaveBeenCalledTimes(1));
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(bootstrap).toHaveBeenCalledTimes(1);
});

it('keeps clients without session subscription idle', async () => {
  const { client, bootstrap } = probeClient([metadata('only')], { subscribe: false });
  workspace(client);
  await waitFor(() => expect(bootstrap).toHaveBeenCalledTimes(1));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(bootstrap).toHaveBeenCalledTimes(1);
});

it('a keyed cache scope tears its queries and state down when the key changes', async () => {
  const client = probeClient([], { subscribe: false }).client;
  const fetches = vi.fn(() => Promise.resolve('value'));
  const gone = vi.fn();
  function CachedProbe() {
    const query = useQuery({ queryKey: ['probe'], queryFn: fetches, staleTime: Infinity });
    useEffect(() => () => gone(), []);
    return <div>{query.data ?? 'pending'}</div>;
  }
  function SwitchingWorkspaces({ consoleId }: { consoleId: string }) {
    return <CacheScope key={consoleId} client={client}><CachedProbe /></CacheScope>;
  }
  const view = render(<MessageProvider><SwitchingWorkspaces consoleId="alpha" /></MessageProvider>);
  await screen.findByText('value');
  expect(fetches).toHaveBeenCalledTimes(1);
  // Switching to another console remounts the scope: the previous cache is
  // cleared (its probe unmounts) and the new console refetches from scratch.
  view.rerender(<MessageProvider><SwitchingWorkspaces consoleId="beta" /></MessageProvider>);
  await screen.findByText('value');
  await waitFor(() => expect(gone).toHaveBeenCalled());
  expect(fetches).toHaveBeenCalledTimes(2);
  view.unmount();
});

it('seeds initialBootstrap without issuing a duplicate boot fetch while preserving tab revalidation', async () => {
  const initial = metadata('seeded', 'administrator');
  const { client, bootstrap } = probeClient([metadata('refreshed', 'administrator')]);
  render(
    <MessageProvider>
      <SessionBoundary client={client} initialBootstrap={initial as never}>
        {() => <Probe client={client} />}
      </SessionBoundary>
    </MessageProvider>,
  );
  expect(screen.getByText('seeded')).toBeInTheDocument();
  expect(bootstrap).not.toHaveBeenCalled();
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(screen.getByText('refreshed')).toBeTruthy());
  expect(bootstrap).toHaveBeenCalledTimes(1);
});
