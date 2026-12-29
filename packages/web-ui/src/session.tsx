// Author: yunnuo <ymz@ebox.vip>
// Description: Own query caches and component state for exactly one browser session generation.
import { defineMessages, t, useLocale } from './i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { MutationCache, QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppError, type AppClient, type Bootstrap, type SessionEvent } from '@unicore/sdk';
import { useMessage } from './message';

const sessionKey = 'unicore.session.changed';
const notices = defineMessages({ expired: '会话已失效，请重新登录。', passwordChanged: '密码已更新，所有设备的旧会话已退出，请重新登录。' });
export function SessionBoundary({ client, initialBootstrap, children }: { client: AppClient; initialBootstrap?: Bootstrap; children: (notice: string) => ReactNode }) {
  useLocale();
  const [generation, setGeneration] = useState(0);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    function changed(event: SessionEvent) {
      setNotice(event === 'expired' ? notices.expired : event === 'password-changed' ? notices.passwordChanged : '');
      setGeneration(value => value + 1);
      if (event !== 'external') {
        // This is only an invalidation signal. No identity, CSRF or credential is persisted.
        try { localStorage.setItem(`${sessionKey}.${client.sessionScope ?? 'local'}`, crypto.randomUUID()); } catch { /* Private browsing may deny storage. */ }
      }
    }
    const unsubscribe = client.subscribeSession?.(changed);
    const external = (event: StorageEvent) => { if (event.key === `${sessionKey}.${client.sessionScope ?? 'local'}`) client.resetSession?.(); };
    window.addEventListener('storage', external);
    return () => { unsubscribe?.(); window.removeEventListener('storage', external); };
  }, [client]);
  return <QueryScope key={generation} client={client} initialBootstrap={generation === 0 ? initialBootstrap : undefined}>{children(notice)}</QueryScope>;
}

// A keyed query cache scope: everything mounted inside resolves against its
// own QueryClient, and unmounting cancels and clears it. The session shell
// keys it by session generation; the console view keys it by console id so
// switching workspaces never reuses another console's queries or page state.
export function CacheScope({ client, children }: { client: AppClient; children: ReactNode }) {
  return <QueryScope client={client}>{children}</QueryScope>;
}

function QueryScope({ client, initialBootstrap, children }: { client: AppClient; initialBootstrap?: Bootstrap; children: ReactNode }) {
  useLocale();
  const message = useMessage();
  const [queries] = useState(() => {
    const queryClient = new QueryClient({
      mutationCache: new MutationCache({
        // The cache toast is only a fallback: mutations with their own onError
        // surface the failure in context, and the page-level message must always
        // render — so the cache yields whenever a page handles the error itself.
        onMutate: () => message.destroy('mutation-error'),
        onError: (error, _variables, _context, mutation) => {
          if (error instanceof AppError && error.code === 'SESSION_CHANGED') return;
          if (mutation?.options?.onError || mutation?.meta?.errorFeedback === 'local') return;
          message.open({ id: 'mutation-error', type: 'error', content: t(error.message) });
        },
      }),
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } },
    });
    if (initialBootstrap) {
      queryClient.setQueryData(['bootstrap', client.transport], initialBootstrap);
    }
    return queryClient;
  });
  useEffect(() => () => { void queries.cancelQueries(); queries.clear(); }, [queries]);
  return <QueryClientProvider client={queries}><BootstrapRevalidator client={client} />{children}</QueryClientProvider>;
}

// Revisiting the tab must land fresh metadata in the query cache: a bare
// client.bootstrap() call warms nothing, so the administrator realm — which
// polls no more than the workspace — kept rendering stale navigation and
// permissions. Invalidating the bootstrap family refetches every mounted
// consumer and writes the result back for both realms.
function BootstrapRevalidator({ client }: { client: AppClient }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const revalidate = () => {
      if (document.visibilityState === 'visible' && client.subscribeSession) {
        void queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      }
    };
    document.addEventListener('visibilitychange', revalidate);
    return () => document.removeEventListener('visibilitychange', revalidate);
  }, [client, queryClient]);
  return null;
}

export function useSession(client: AppClient) {
  const metadata = useQuery({
    queryKey: ['bootstrap', client.transport],
    queryFn: ({ signal }) => client.bootstrap({ signal }),
    // Short freshness window avoids an immediate duplicate bootstrap when
    // AdminWorkspace seeds the initial response, while explicit invalidations
    // (tab visibilitychange, refresh) still refetch immediately.
    staleTime: 2_000,
    refetchInterval: query => query.state.data?.profile === 'web-platform' && query.state.data.identity_realm !== 'administrator' ? 30000 : false,
  });
  const status = metadata.isPending ? 'loading' : metadata.isError ? 'error' : !metadata.data.capabilities.authentication ? 'unavailable' : metadata.data.current_user ? 'authenticated' : 'anonymous';
  return { metadata, status } as const;
}
