// Author: yunnuo <ymz@ebox.vip>
// Description: Denial states for signed-in platform accounts: a page-level 403 with workspace exits, and the terminal no-access state when the account holds no granted page at all. Server authorization stays authoritative.
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { Button } from '@unicore/ui';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { t, useI18n } from '../i18n';
import { ErrorPage, GoBackButton } from './error';

/** Re-resolve the bootstrap: a role grant lands on the next fetch, so denial states recover without a re-login. */
function useRecheck(client: AppClient) {
  const cache = useQueryClient();
  return () => void cache.invalidateQueries({ queryKey: ['bootstrap', client.transport] });
}

/** Shared exit for every denial state: sign out and land back on the entry flow. */
function LogoutButton({ client }: { client: AppClient }) {
  const router = useRouter();
  const recheck = useRecheck(client);
  return <Button onClick={() => { void client.web!.logout().then(() => { recheck(); void router.navigate({ to: '/' }); }); }}>
    <LogOut size={15} aria-hidden="true" />{t('退出登录')}
  </Button>;
}

/** A registered page the account may not open. Rendered while the account
 * holds a reachable workspace — a landing path in this realm or the management
 * workspace in the other — so every exit leads somewhere real. */
export function ForbiddenPage({ client, metadata, landing, adminHref }: { client: AppClient; metadata: Bootstrap; landing?: string; adminHref?: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const recheck = useRecheck(client);
  return <ErrorPage standalone code="403" title={t('没有访问权限')} detail={<>{t('此页面需要相应权限，请联系实例管理员。')}</>}>
    <GoBackButton />
    {landing && <Button variant="secondary" onClick={() => void navigate({ to: landing })}>{t('返回我的工作台')}</Button>}
    {adminHref && <Button variant="secondary" onClick={() => window.location.assign(adminHref)}>{t('返回管理工作台')}</Button>}
    {client.web && metadata.current_user && <LogoutButton client={client} />}
  </ErrorPage>;
}

/** The account is signed in but no registered page is granted: a terminal
 * state with real exits instead of a dead-end 403 loop. The forced 2FA
 * enrollment keeps its escape hatch through the shell's pinned security modal. */
export function NoAccessPage({ client, metadata }: { client: AppClient; metadata: Bootstrap }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const recheck = useRecheck(client);
  const publicHome = metadata.identity_realm !== 'administrator' && !!metadata.home_enabled;
  return <ErrorPage standalone code="403" title={t('暂无可访问的工作台')} detail={<>{t('账号已登录，但尚未被授予任何页面权限，请联系实例管理员分配角色。')}</>}>
    <Button variant="ghost" onClick={recheck}>{t('重新检查')}</Button>
    {publicHome && <Button variant="secondary" onClick={() => void navigate({ to: '/home' })}>{t('前往产品首页')}</Button>}
    {client.web && metadata.current_user && <LogoutButton client={client} />}
  </ErrorPage>;
}
