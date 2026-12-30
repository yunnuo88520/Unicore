// Author: yunnuo <ymz@ebox.vip>
// Description: Readable account details keep advanced permission diagnostics behind an explicit tab.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User, WebClient } from '@unicore/sdk';
import { AppFormBody, AppFormFooter } from '@unicore/form';
import { FloatingError, Alert, Badge, Button, FormDrawer, Tabs } from '@unicore/ui';
import { t, useLocale } from '../../i18n';
import { roleDisplayLabel, roleDisplayLabels } from '../../role-display';
import { displayLabel, UserAvatar } from '../../user-avatar';

export function UserDetailsDialog({ web, user, canAccess, departmentNames, postNames, onClose }: {
  web: WebClient; user: User; canAccess: boolean; departmentNames: Map<string, string>; postNames: Map<string, string>; onClose: () => void;
}) {
  useLocale();
  const [tab, setTab] = useState('profile');
  const access = useQuery({ queryKey: ['user-access', user.id], queryFn: () => web.userAccess(user.id), enabled: canAccess && tab === 'access' });
  const data = access.data;
  const current = data?.user ?? user;
  const label = displayLabel(current.display_name, current.username) || current.username;
  return <FormDrawer title={t('用户详情')} onClose={onClose}>
    <AppFormBody>
      <div className="flex items-center gap-3"><UserAvatar name={label} className="size-10" /><div className="min-w-0"><h3 className="break-words font-medium text-ink">{label}</h3><p className="break-all text-xs text-muted">{current.username}</p></div></div>
      {canAccess && <Tabs id="user-details" label={t('用户详情')} value={tab} onChange={setTab} items={[{ id: 'profile', label: t('账号资料') }, { id: 'access', label: t('权限诊断') }]} />}
      <div role={canAccess ? 'tabpanel' : undefined} id={`user-details-panel-${tab}`} aria-labelledby={canAccess ? `user-details-tab-${tab}` : undefined}>
      {tab === 'profile' ? <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-4 text-sm [&_dt]:text-muted [&_dd]:break-words [&_dd]:text-ink">
        <dt>{t('邮箱')}</dt><dd>{current.email}</dd>
        <dt>{t('手机号')}</dt><dd>{current.phone || '—'}</dd>
        <dt>{t('部门')}</dt><dd>{current.department_name || departmentNames.get(current.department_id ?? '') || t('未分配')}</dd>
        <dt>{t('岗位')}</dt><dd>{current.post_names?.join('、') || current.post_ids?.map(id => postNames.get(id) || id).join('、') || t('未分配')}</dd>
        <dt>{t('角色')}</dt><dd>{roleDisplayLabels(current.roles, current.role_names).join('、')}</dd>
        <dt>{t('状态')}</dt><dd><Badge variant={current.status === 'active' ? 'success' : 'subtle'}>{current.status === 'active' ? t('已启用') : current.status === 'pending' ? t('待验证') : t('已禁用')}</Badge></dd>
        <dt>{t('登录方式')}</dt><dd>{current.login_methods?.map(method => method === 'local_password' ? t('本地密码') : t('企业登录')).join('、') || '—'}</dd>
        <dt>{t('双因素认证')}</dt><dd>{current.totp_enabled ? t('已开启') : t('未开启')}</dd>
      </dl> : <div className="flex flex-col gap-5 text-sm">
        <p className="text-xs leading-relaxed text-muted">{t('用于排查账号为什么无法登录、看不到菜单或不能操作。此处仅查看，授权请在角色管理中调整。')}</p>
        {access.isPending && <p role="status">{t('正在加载…')}</p>}
        {access.isError && (data
          ? <FloatingError action={<Button pending={access.isFetching} onClick={() => void access.refetch()}>{t('重试')}</Button>}>{t(access.error.message)}</FloatingError>
          : <Alert variant="danger" action={<Button pending={access.isFetching} onClick={() => void access.refetch()}>{t('重试')}</Button>}>{t(access.error.message)}</Alert>)}
        {data && <>
          <Alert>{data.login_allowed ? t('账号与所属部门允许登录；实际登录还须满足凭据和双因素策略。') : t('账号或所属部门已停用，当前无法登录。')}</Alert>
          <section><h3 className="font-medium">{t('权限来源')}</h3><ul className="mt-2 divide-y divide-line">{data.roles.map(role => <li key={role.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 break-words">{roleDisplayLabel(role)}</span><Badge variant={role.enabled ? 'success' : 'subtle'}>{role.enabled ? t('已启用') : t('已停用，不提供权限')}</Badge></li>)}</ul></section>
          <section><h3 className="font-medium">{t('可见菜单')}</h3>{[data.user_navigation, data.administrator_navigation].map((navigation, index) => <div key={index} className="mt-3"><p className="text-xs text-muted">{index ? t('管理工作台') : t('用户工作台')}</p><p className="mt-1 break-words">{navigation.nodes.filter(node => node.type === 'page' || node.type === 'link').map(node => t(node.label)).join('、') || t('无可见菜单')}</p></div>)}</section>
          <details className="rounded-lg border border-line p-3"><summary className="cursor-pointer font-medium">{t('技术明细')}</summary>
            <section className="mt-4"><h3 className="font-medium">{t('当前 API 授权')}</h3><p className="mt-2 break-words font-mono text-xs text-muted">{data.user.roles.includes('super_admin') ? t('超级管理员拥有全部 API 权限；接口仍会执行资源和安全校验。') : data.user.operation_ids?.join('、') || t('无权限')}</p><p className="mt-2 text-xs text-muted">{t('API 调用还须持有对应权限点；按钮还须获得动作授权。令牌只使用绑定的单个角色。')}</p></section>
            <section className="mt-4"><h3 className="font-medium">{t('各权限点的数据范围')}</h3><ul className="mt-2 space-y-2">{data.scopes.map(scope => <li key={scope.permission} className="break-words text-xs text-muted"><code>{scope.permission}</code>：{scope.all ? t('全部数据') : scope.department_ids.length ? t('本人及部门：{{ids}}', { ids: scope.department_ids.map(id => departmentNames.get(id) || id).join('、') }) : t('仅本人')}</li>)}</ul></section>
          </details>
        </>}
      </div>}
      </div>
    </AppFormBody><AppFormFooter><Button onClick={onClose}>{t('关闭')}</Button></AppFormFooter>
  </FormDrawer>;
}
