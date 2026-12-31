// Author: yunnuo <ymz@ebox.vip>
// Description: Role-bound personal credentials on the shared data table kit, with bounded editors and one-time secret disclosure.
// Lives inside the account settings modal; the admin access-token console reuses TokenManager with manage=true.
import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { Combobox } from '@unicore/ui/controls';
import { Bot, Copy, KeyRound } from 'lucide-react';
import type { AdminPersonalTokenInput, AppClient, PersonalToken, PersonalTokenCreated, PersonalTokenInput, PersonalTokenRenewInput, WebClient } from '@unicore/sdk';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm, type ControlledField } from '@unicore/form';
import { Badge, Button, Card, CardContent, ConfirmDialog, FloatingError, FormDrawer, Input, Modal, SimpleSelect, Textarea, useMessage } from '@unicore/ui';
import { DataTable, DataTableToolbar, DataTablePagination, DataTableRowActions, useDataTableSelection } from '../components/data-table';
import { defineMessages, t, useLocale } from '../i18n';
import { useColumnVisibility } from '../column-visibility';
import { ListPageShell } from '../components/page-shells';
import { BulkActionDialog } from '../components/bulk-action-dialog';
import { roleDisplayLabel } from '../role-display';

const lifetimes = defineMessages([
  { value: '1', label: '1 天' }, { value: '7', label: '7 天' }, { value: '30', label: '30 天' }, { value: '90', label: '90 天' }, { value: '0', label: '永久' },
]);
const columnLabels = defineMessages({ name: '名称', status: '状态', role: '绑定角色', username: '所属用户', expires_at: '到期时间', created_at: '创建时间', last_used_at: '最近使用' });
// The owner column exists only in the admin view; the personal view never offers it.
const menuKeys = (manage: boolean) => (Object.keys(columnLabels) as (keyof typeof columnLabels)[]).filter(key => manage || key !== 'username');

const features = tableFeatures({});
const helper = createColumnHelper<typeof features, PersonalToken>();
const EMPTY_TOKENS: PersonalToken[] = [];

type TokensTableMeta = { date: (value: number) => string; busy: boolean; onRenew: (token: PersonalToken) => void; onRevoke: (token: PersonalToken) => void; onDelete: (token: PersonalToken) => void };

const statusOf = (token: PersonalToken) => {
  const expired = token.expires_at !== 0 && token.expires_at <= Date.now() / 1000;
  return token.revoked ? { label: t('已作废'), variant: 'danger' as const } : expired ? { label: t('已过期'), variant: 'warning' as const } : { label: t('有效'), variant: 'success' as const };
};

const buildColumns = (manage: boolean) => helper.columns([
  helper.accessor('name', {
    header: () => t('名称'),
    cell: info => <span className="flex min-w-0 flex-col">
      <strong className="break-all font-medium text-ink">{info.getValue()}</strong>
      {info.row.original.remark && <small className="whitespace-pre-wrap break-words text-2xs text-muted">{info.row.original.remark}</small>}
    </span>,
  }),
  helper.display({
    id: 'status',
    header: () => t('状态'),
    cell: info => { const status = statusOf(info.row.original); return <Badge size="md" variant={status.variant}>{status.label}</Badge>; },
  }),
  helper.display({
    id: 'role',
    header: () => t('绑定角色'),
    cell: info => <span className="break-all text-muted">{roleDisplayLabel({ id: info.row.original.role_id, name: info.row.original.role_name })}</span>,
  }),
  ...(manage ? [helper.display({
    id: 'username',
    header: () => t('所属用户'),
    cell: info => <span className="break-all text-muted">{info.row.original.username}</span>,
  })] : []),
  helper.accessor('expires_at', {
    header: () => t('到期时间'),
    cell: info => <span className="whitespace-nowrap text-muted">{info.getValue() ? (info.table.options.meta as TokensTableMeta).date(info.getValue()) : t('永久')}</span>,
  }),
  helper.accessor('created_at', {
    header: () => t('创建时间'),
    cell: info => <span className="whitespace-nowrap text-muted">{(info.table.options.meta as TokensTableMeta).date(info.getValue())}</span>,
  }),
  helper.accessor('last_used_at', {
    header: () => t('最近使用'),
    cell: info => <span className="whitespace-nowrap text-muted">{info.getValue() ? (info.table.options.meta as TokensTableMeta).date(info.getValue()) : t('尚未使用')}</span>,
  }),
  helper.display({
    id: 'actions',
    header: () => t('操作'),
    cell: info => {
      const meta = info.table.options.meta as TokensTableMeta;
      const token = info.row.original;
      return <DataTableRowActions label={t('操作：{{name}}', { name: token.name })} items={[
        { label: t('续期'), disabled: token.revoked || meta.busy, onSelect: () => meta.onRenew(token) },
        { label: t('作废'), disabled: token.revoked || meta.busy, onSelect: () => meta.onRevoke(token) },
        { label: t('删除'), danger: true, disabled: meta.busy, onSelect: () => meta.onDelete(token) },
      ]} />;
    },
  }),
]);

export function AccountTokensPanel({ client, metadata }: { client: AppClient; metadata: { current_user?: { id: string } | null } }) {
  if (!client.web || !metadata.current_user) return null;
  return <TokenManager web={client.web} userID={metadata.current_user.id} />;
}

export function TokenManager({ web, userID, manage = false }: { web: WebClient; userID: string; manage?: boolean }) {
  const locale = useLocale();
  const message = useMessage();
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<PersonalToken>();
  const [deleting, setDeleting] = useState<PersonalToken>();
  const [bulk, setBulk] = useState<{ action: 'revoke' | 'delete'; tokens: PersonalToken[] }>();
  const [renewing, setRenewing] = useState<PersonalToken>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['personal-tokens', userID, manage, search, page],
    queryFn: () => manage ? web.adminPersonalTokens(search, page) : web.personalTokens(search, page),
    placeholderData: keepPreviousData,
  });
  useEffect(() => {
    if (!query.data) return;
    const last = Math.max(1, Math.ceil(query.data.total / query.data.page_size));
    if (page > last) setPage(last);
  }, [query.data, page]);
  const revoke = useMutation({ mutationFn: (id: string) => manage ? web.adminRevokePersonalToken(id) : web.revokePersonalToken(id), onSuccess: () => { setRevoking(undefined); message.success(t('访问令牌已作废')); void query.refetch(); } });
  const remove = useMutation({ mutationFn: (id: string) => manage ? web.adminRevokePersonalToken(id, true) : web.revokePersonalToken(id, true), onSuccess: (_result, id) => { setDeleting(undefined); selection.remove(id); message.success(t('访问令牌已删除')); void query.refetch(); } });
  const selection = useDataTableSelection(features, {
    rows: query.data?.items ?? EMPTY_TOKENS, getKey: token => token.id,
    isSelectable: () => !query.isFetching && !bulk && !revoke.isPending && !remove.isPending,
    labels: { selectAll: t('选择本页令牌'), selectRow: token => t('选择令牌 {{name}}', { name: token.name }) },
  });
  const selectionKey = JSON.stringify([search, page]);
  const previousKey = useRef(selectionKey);
  if (previousKey.current !== selectionKey) { previousKey.current = selectionKey; selection.clear(); }
  const date = (value: number) => new Date(value * 1000).toLocaleString(locale);
  const columns = useMemo(() => buildColumns(manage), [manage]);
  const { columnVisibility, menu, toggle } = useColumnVisibility(manage ? 'admin-tokens' : 'personal-tokens',
    menuKeys(manage).map(id => ({ id, label: t(columnLabels[id]) })));
  const table = useTable({
    features,
    columns: [selection.column, ...columns],
    data: query.data?.items ?? EMPTY_TOKENS,
    getRowId: token => token.id,
    meta: { date, busy: revoke.isPending || remove.isPending || !!bulk, onRenew: setRenewing, onRevoke: setRevoking, onDelete: setDeleting } satisfies TokensTableMeta,
    state: { columnVisibility },
  });
  const content = <div className="flex min-w-0 flex-col gap-4">
    {!manage && <McpHint web={web} />}
    {!manage && <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted">{t('每个令牌绑定一个角色，仅使用该角色的当前权限和数据范围。')}</p>
      <Button size="sm" onClick={() => setCreating(true)}>{t('创建访问令牌')}</Button>
    </div>}
    <div className="flex min-w-0 flex-col gap-4">
      <DataTableToolbar
        actions={manage && <Button onClick={() => setCreating(true)}>{t('创建访问令牌')}</Button>}
        search={{ label: t('搜索访问令牌'), placeholder: t(manage ? '搜索名称、用户或备注' : '搜索名称或备注'), value: search, onChange: value => { setSearch(value); setPage(1); } }}
        columnMenu={{ entries: menu, onToggle: toggle }} />
      <DataTable table={table} actionLayout="menu" selection={{ ...selection.selection, align: manage ? 'content' : 'viewport', busy: !!bulk || query.isFetching, actions: [
        { id: 'revoke', label: t('批量作废'), disabled: !selection.selected.some(token => !token.revoked), onSelect: () => setBulk({ action: 'revoke', tokens: [...selection.selected] }) },
        { id: 'delete', label: t('删除选中项'), variant: 'danger', onSelect: () => setBulk({ action: 'delete', tokens: [...selection.selected] }) },
      ] }} pending={query.isPending} busy={query.isFetching} error={query.error} onRetry={() => void query.refetch()}
        className={`table-fixed ${manage ? 'sm:min-w-[1120px]' : 'sm:min-w-[1000px]'}`}
        compactHiddenColumns={['username', 'created_at', 'last_used_at']}
        columnClassNames={{ name: 'max-sm:w-36', status: 'w-20', role: 'w-40 max-sm:w-28', username: 'w-32', expires_at: 'w-44', created_at: 'w-44', last_used_at: 'w-44', actions: 'w-14' }}
        empty={{ icon: KeyRound, title: t('暂无访问令牌'), hint: t('创建访问令牌，按绑定角色调用开放 API。') }} />
      {query.data && <DataTablePagination page={page} pageSize={query.data.page_size} total={query.data.total} onPageChange={setPage} disabled={query.isFetching} />}
    </div>
    {bulk && <BulkActionDialog title={t(bulk.action === 'delete' ? '批量删除访问令牌' : '批量作废访问令牌')}
      description={t(bulk.action === 'delete' ? '删除后令牌立即失效并从列表移除，历史调用与审计记录保留。' : '作废后令牌立即失效，无法恢复；已作废的项目会跳过。')}
      actionLabel={t(bulk.action === 'delete' ? '确认删除' : '确认作废')} danger
      items={bulk.tokens.map(token => ({ id: token.id, label: token.name, value: token,
        skipReason: bulk.action === 'revoke' && token.revoked ? t('令牌已作废') : undefined }))}
      run={token => manage ? web.adminRevokePersonalToken(token.id, bulk.action === 'delete') : web.revokePersonalToken(token.id, bulk.action === 'delete')}
      onApplied={ids => { selection.removeMany(ids); void query.refetch(); }} onClose={() => setBulk(undefined)} />}
    {deleting && <ConfirmDialog title={t('删除访问令牌')} description={t('删除后令牌立即失效并从列表移除，历史调用与审计记录保留。')} confirmLabel={t('确认删除')} cancelLabel={t('取消')} danger pending={remove.isPending} onConfirm={() => remove.mutate(deleting.id)} onCancel={() => setDeleting(undefined)} />}
    {creating && <CreateToken web={web} userID={userID} manage={manage} onClose={() => setCreating(false)} onCreated={() => void query.refetch()} />}
    {renewing && <RenewToken web={web} token={renewing} manage={manage} onClose={() => setRenewing(undefined)} onSaved={() => { setRenewing(undefined); void query.refetch(); }} />}
    {revoking && <ConfirmDialog title={t('作废访问令牌')} description={t('作废后立即失效，且无法通过续期恢复。')} confirmLabel={t('确认作废')} cancelLabel={t('取消')} danger pending={revoke.isPending} onConfirm={() => revoke.mutate(revoking.id)} onCancel={() => setRevoking(undefined)} />}
  </div>;
  return manage ? <ListPageShell title={t('访问令牌管理')}>{content}</ListPageShell> : content;
}
function LifetimeField() {
  return <AppControllerField name="expires_in_days" label={t('有效期')}>{field => <SimpleSelect {...field} value={String(field.value)} onChange={value => field.onChange(Number(value))} options={lifetimes.map(option => ({ ...option, label: t(option.label) }))} />}</AppControllerField>;
}
function CreateToken({ web, userID, manage, onClose, onCreated }: { web: WebClient; userID: string; manage: boolean; onClose: () => void; onCreated: () => void }) {
  useLocale();
  const [created, setCreated] = useState<PersonalTokenCreated>();
  const form = useAppForm<AdminPersonalTokenInput>({ schema: 'AdminPersonalTokenInput', defaultValues: { name: '', role_id: '', remark: '', expires_in_days: 30, user_id: manage ? '' : userID }, onSubmit: values => { save.mutate(values); } });
  const target = form.watch('user_id');
  const roles = useQuery({ queryKey: ['personal-token-roles', userID, manage, target], queryFn: () => manage ? web.adminPersonalTokenRoles(target) : web.personalTokenRoles(), enabled: !!target && !created });
  useEffect(() => { if (roles.data?.items.length === 1) form.setValue('role_id', roles.data.items[0].id, { shouldValidate: true }); }, [roles.data, form]);
  const save = useMutation({ mutationFn: (input: AdminPersonalTokenInput) => {
    if (manage) return web.adminCreatePersonalToken(input);
    const { user_id: _owner, ...personal } = input;
    return web.createPersonalToken(personal as PersonalTokenInput);
  }, onSuccess: result => { setCreated(result); onCreated(); }, onError: form.applyServerError });
  return <FormDrawer title={t('创建访问令牌')} onClose={onClose} pending={save.isPending}>
    {created ? <div className="flex min-h-0 flex-1 flex-col"><AppFormBody><p role="status">{t('令牌仅显示这一次。请立即复制并妥善保存，关闭后无法再次查看。')}</p><Input label={t('新访问令牌')} autoComplete="off" readOnly value={created.token} onFocus={event => event.currentTarget.select()} /></AppFormBody><AppFormFooter><Button onClick={onClose}>{t('完成')}</Button></AppFormFooter></div> : <AppForm form={form} layout="panel"><AppFormBody>
      {manage && <AppControllerField name="user_id" label={t('所属用户')} requiredMessage={t('请选择所属用户')} hint={t('输入用户名或邮箱搜索，再选择令牌所属用户')}>{field => <UserPicker web={web} field={field} onChange={id => { field.onChange(id); form.setValue('role_id', ''); }} />}</AppControllerField>}
      <AppField name="name" label={t('令牌名称')} rules={{ required: t('此项为必填') }}><Input maxLength={80} autoComplete="off" /></AppField>
      <AppControllerField name="role_id" label={t('绑定角色')} requiredMessage={t('请选择绑定角色')} hint={t('只能选择该用户已拥有的一个角色。令牌仅可调用可委托的开放操作；系统治理类接口（设置、存储、更新、监控、日志等）仅限管理员登录使用。')}
        status={target && roles.isSuccess && !roles.data.items.length ? t('当前用户没有可绑定的角色') : undefined}>
        {field => <SimpleSelect {...field} label={t('绑定角色')} value={String(field.value)} onChange={field.onChange} disabled={!target || roles.isPending || !!roles.error || save.isPending} placeholder={t('请选择角色')} options={(roles.data?.items ?? []).map(role => ({ value: role.id, label: roleDisplayLabel(role) }))} />}
      </AppControllerField>
      {roles.error && <FloatingError action={<Button type="button" variant="secondary" onClick={() => void roles.refetch()}>{t('重试')}</Button>}>{t('无法读取用户角色')}</FloatingError>}
      <LifetimeField />
      <AppField name="remark" label={t('备注')} required={false}><Textarea maxLength={500} rows={3} /></AppField>
      </AppFormBody><AppFormFooter><Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>{t('取消')}</Button><Button type="submit" pending={save.isPending} disabled={!form.watch('role_id') || !target}>{t('生成令牌')}</Button></AppFormFooter>
    </AppForm>}
  </FormDrawer>;
}
function UserPicker({ web, field, onChange }: { web: WebClient; field: ControlledField; onChange: (id: string) => void }) {
  useLocale();
  const value = String(field.value ?? '');
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ value: string; label: string; description: string }>();
  useEffect(() => {
    const timer = setTimeout(() => setKeyword(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const ready = !!keyword && keyword === search.trim() && !value;
  const users = useQuery({ queryKey: ['personal-token-users', keyword, page], queryFn: () => web.personalTokenUsers(keyword, page), enabled: ready });
  const options = value && selected ? [selected] : ready ? (users.data?.items ?? []).filter(user => user.status === 'active').map(user => ({ value: user.id, label: user.username, description: user.email })) : [];
  return <Combobox ref={field.ref} id={field.id} name={field.name} onBlur={field.onBlur} aria-required={field['aria-required']} aria-labelledby={field['aria-labelledby']} aria-invalid={field['aria-invalid']} aria-describedby={field['aria-describedby']}
    label={t('所属用户')} placeholder={t('输入用户名或邮箱搜索并选择')} value={value} selectedOption={selected} onValueChange={id => { setSelected(options.find(option => option.value === id)); onChange(id); }} options={options}
    query={search} onQueryChange={query => { setSearch(query); setPage(1); }} minQueryLength={1} minQueryHint={t('输入用户名或邮箱关键词开始搜索')} translateOptions={false} maxLength={100}
    loading={!ready && !value || users.isFetching} error={ready && users.error ? t('无法读取用户列表') : undefined} onRetry={() => void users.refetch()} emptyLabel={t('暂无可选用户')}
    footer={ready && users.data && users.data.total > users.data.page_size ? <div className="flex justify-between gap-2 border-t border-line p-1"><Button type="button" variant="ghost" disabled={page <= 1 || users.isFetching} onClick={() => setPage(v => v - 1)}>{t('上一页')}</Button><Button type="button" variant="ghost" disabled={page * users.data.page_size >= users.data.total || users.isFetching} onClick={() => setPage(v => v + 1)}>{t('下一页')}</Button></div> : undefined} />;
}

function RenewToken({ web, token, manage, onClose, onSaved }: { web: WebClient; token: PersonalToken; manage: boolean; onClose: () => void; onSaved: () => void }) {
  useLocale();
  const message = useMessage();
  const form = useAppForm<PersonalTokenRenewInput>({ schema: 'PersonalTokenRenewInput', defaultValues: { expires_in_days: 30 }, onSubmit: input => { save.mutate(input); } });
  const save = useMutation({ mutationFn: (input: PersonalTokenRenewInput) => manage ? web.adminRenewPersonalToken(token.id, input) : web.renewPersonalToken(token.id, input), onSuccess: () => { message.success(t('访问令牌已续期')); onSaved(); }, onError: form.applyServerError });
  return <Modal title={t('续期访问令牌')} onClose={onClose} pending={save.isPending}><AppForm form={form} className="flex flex-col gap-4"><p className="break-all text-sm">{token.name}</p><p className="text-sm text-muted">{t('有效令牌从原到期时间延长，已过期或永久令牌从现在计算；原令牌保持不变。')}</p><LifetimeField /><div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t border-line bg-surface pt-3"><Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>{t('取消')}</Button><Button type="submit" pending={save.isPending}>{t('确认续期')}</Button></div></AppForm></Modal>;
}

// McpHint shows the personal MCP connection hint beside token issuance: the
// service endpoint with a copy action and the least-privilege role guidance.
// It queries the platform contract only; the admin manage view stays untouched.
function McpHint({ web }: { web: WebClient }) {
  useLocale();
  const message = useMessage();
  const info = useQuery({ queryKey: ['mcp-access-info'], queryFn: () => web.getMyMcpAccessInfo!(), enabled: !!web.getMyMcpAccessInfo, staleTime: 60000 });
  if (!web.getMyMcpAccessInfo || !info.data?.enabled) return null;
  const data = info.data;
  return <Card><CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
    <Bot size={18} className="shrink-0 text-accent" aria-hidden="true" />
    <div className="min-w-[180px] flex-1">
      <p className="font-medium">{t('用于 MCP 接入')}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-muted">
        {data.access_granted
          ? t('创建令牌时选择最小权限角色，将接入地址填入支持 MCP 的客户端即可调用开放给你的工具。')
          : t('你的角色尚未获得 MCP 接入授权；请联系管理员为角色分配“使用 MCP 接入”权限。')}
      </p>
    </div>
    <span className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 truncate font-mono text-xs text-muted" title={data.endpoint}>{data.endpoint}</code>
      <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t('复制接入地址')}
        onClick={() => { void navigator.clipboard.writeText(data.endpoint); message.success(t('接入地址已复制')); }}>
        <Copy size={13} aria-hidden="true" />
      </Button>
    </span>
  </CardContent></Card>;
}
