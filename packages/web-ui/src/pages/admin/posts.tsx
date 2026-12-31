// Author: yunnuo <ymz@ebox.vip>
// Description: Independent post directory with searchable catalog metadata, inline status and membership separated from role authorization.
import { FloatingError } from '@unicore/ui/message';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper, createPaginatedRowModel, rowPaginationFeature, tableFeatures, useTable, type PaginationState } from '@tanstack/react-table';
import { Briefcase, Pencil, Plus, Trash2, UsersRound } from 'lucide-react';
import { AppError } from '@unicore/sdk';
import type { Bootstrap, Post, PostSaveInput, WebClient } from '@unicore/sdk';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Button, ConfirmDialog, FormDrawer, Input, Modal, SimpleSelect, Switch, Textarea, Tooltip, useMessage } from '@unicore/ui';
import { currentLocale, t, useLocale } from '../../i18n';
import { invalidateAfter, usePostsQuery } from '../../queries';
import { usePermissions } from '../../permissions';
import { canAccess } from '../../routes';
import { ListPageShell } from '../../components/page-shells';
import type { PageProps } from '../../router';

const features = tableFeatures({ rowPaginationFeature, paginatedRowModel: createPaginatedRowModel() });
const helper = createColumnHelper<typeof features, Post>();
const EMPTY_POSTS: Post[] = [];
const savedMessage = 'post-saved';
const timeText = (seconds: number) => new Date(seconds * 1000).toLocaleString(currentLocale(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
type StatusFilter = 'all' | 'enabled' | 'disabled';

type PostsTableMeta = {
  usersPath: string;
  canUpdate: boolean;
  canDelete: boolean;
  canMembers: boolean;
  pending: boolean;
  onEdit: (post: Post) => void;
  onRemove: (post: Post) => void;
  onMembers: (post: Post) => void;
  onToggle: (post: Post) => void;
};

function postSaveInput(post: Post, enabled: boolean): PostSaveInput {
  return { version: post.version, code: post.code, name: post.name, sort: post.sort, description: post.description, enabled };
}

const columns = helper.columns([
  helper.accessor('code', {
    header: () => t('编码'),
    cell: info => <code className="font-mono">{info.getValue()}</code>,
  }),
  helper.accessor('name', {
    header: () => t('名称'),
    cell: info => <strong className="font-medium text-ink">{info.getValue()}</strong>,
  }),
  helper.accessor('member_count', {
    header: () => t('在岗人数'),
    cell: info => (info.table.options.meta as PostsTableMeta).canMembers
      ? <a className="text-accent hover:underline" href={`${(info.table.options.meta as PostsTableMeta).usersPath}?post_id=${encodeURIComponent(info.row.original.id)}`}>{info.getValue() ?? 0}</a>
      : <span className="tabular-nums">{info.getValue() ?? 0}</span>,
  }),
  helper.accessor('sort', {
    header: () => t('排序'),
    cell: info => <span className="tabular-nums">{info.getValue()}</span>,
  }),
  helper.accessor('enabled', {
    header: () => t('状态'),
    cell: info => {
      const post = info.row.original;
      const meta = info.table.options.meta as PostsTableMeta;
      return <span className="flex items-center gap-2">
        <Switch aria-label={t(post.enabled ? '点击停用岗位 {{name}}' : '点击启用岗位 {{name}}', { name: post.name })}
          checked={post.enabled} disabled={!meta.canUpdate || meta.pending} showStateText={false} onChange={() => meta.onToggle(post)} />
        <span className={post.enabled ? 'text-ink' : 'text-muted'}>{post.enabled ? t('已启用') : t('已禁用')}</span>
      </span>;
    },
  }),
  helper.accessor('created_at', {
    header: () => t('创建时间'),
    cell: info => <time className="whitespace-nowrap text-muted">{info.getValue() ? timeText(info.getValue()) : '—'}</time>,
  }),
  helper.accessor('description', {
    header: () => t('说明'),
    cell: info => <span className="block max-w-64 break-words text-muted">{info.getValue() || '—'}</span>,
  }),
  helper.display({
    id: 'actions',
    header: () => t('操作'),
    cell: info => {
      const post = info.row.original;
      const meta = info.table.options.meta as PostsTableMeta;
      const blocked = post.member_count > 0;
      return <div className="flex items-center gap-1">
        {meta.canMembers && <Button variant="ghost" size="icon" aria-label={t('成员')} onClick={() => meta.onMembers(post)}><UsersRound size={14} /></Button>}
        {meta.canUpdate && <Button variant="ghost" size="icon" aria-label={t('编辑岗位 {{name}}', { name: post.name })} onClick={() => meta.onEdit(post)}><Pencil size={14} /></Button>}
        {meta.canDelete && <>
          <Tooltip label={blocked ? t('岗位仍有成员引用，请先调整成员归属') : t('删除岗位')}>
            <Button variant="ghost" size="icon" aria-label={t('删除岗位 {{name}}', { name: post.name })}
              aria-disabled={blocked || undefined} aria-description={blocked ? t('岗位仍有成员引用，请先调整成员归属') : undefined}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-55" disabled={meta.pending}
              onClick={() => meta.onRemove(post)}><Trash2 size={14} /></Button>
          </Tooltip>
        </>}
      </div>;
    },
  }),
]);

export function AdminPostsPage({ client, metadata }: PageProps) {
  useLocale();
  if (!client.web) return null;
  return <PostPanel web={client.web} metadata={metadata} />;
}

function PostPanel({ web, metadata }: { web: WebClient; metadata: Bootstrap }) {
  useLocale();
  const message = useMessage();
  const cache = useQueryClient();
  const { can } = usePermissions(metadata);
  const canUpdate = can('updatePost');
  const canDelete = can('deletePost');
  const canMembers = can('listUsers');

  const list = usePostsQuery(web);
  const [editor, setEditor] = useState<Post | 'new' | null>(null);
  function openEditor(target: Post | 'new') {
    message.destroy(savedMessage);
    setEditor(target);
  }
  const [removing, setRemoving] = useState<Post | null>(null);
  const [members, setMembers] = useState<Post | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [pageState, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 });
  const firstPage = () => setPagination(current => ({ ...current, pageIndex: 0 }));
  const remove = useMutation({
    mutationFn: (post: Post) => web.deletePost(post.id),
    onSuccess: () => { setRemoving(null); message.success(t('岗位已删除')); void invalidateAfter(cache, 'posts'); },
    // The confirm dialog stays open so the guarded result is visible in context.
    onError: error => {
      message.error(t(error.message));
      if (error instanceof AppError && error.code === 'POST_IN_USE') void invalidateAfter(cache, 'posts');
    },
  });
  const status = useMutation({
    mutationFn: ({ post, enabled }: { post: Post; enabled: boolean }) => web.updatePost(post.id, postSaveInput(post, enabled)),
    onSuccess: (_data, target) => {
      message.success(t(target.enabled ? '岗位已启用' : '岗位已停用'));
      void invalidateAfter(cache, 'posts');
    },
    onError: error => message.error(t(error.message)),
  });
  const posts = useMemo(() => list.data?.items ?? EMPTY_POSTS, [list.data]);
  const needle = search.trim().toLowerCase();
  const filteredPosts = useMemo(() => posts.filter(post => {
    if (statusFilter === 'enabled' && !post.enabled) return false;
    if (statusFilter === 'disabled' && post.enabled) return false;
    if (!needle) return true;
    return `${post.code} ${post.name} ${post.description}`.toLowerCase().includes(needle);
  }), [posts, statusFilter, needle]);
  const pagination = { ...pageState, pageIndex: Math.min(pageState.pageIndex, Math.max(0, Math.ceil(filteredPosts.length / pageState.pageSize) - 1)) };
  const table = useTable({
    features,
    columns,
    data: filteredPosts,
    state: { pagination },
    onPaginationChange: setPagination,
    autoResetPageIndex: false,
    meta: {
      usersPath: `${metadata.admin_path || '/admin'}/users`,
      canUpdate,
      canDelete,
      canMembers,
      pending: status.isPending,
      onEdit: openEditor,
      onRemove: post => { if (post.member_count === 0) setRemoving(post); },
      onMembers: post => setMembers(post),
      onToggle: post => status.mutate({ post, enabled: !post.enabled }),
    } satisfies PostsTableMeta,
    getRowId: post => post.id,
  });
  return <ListPageShell
    title={t('岗位管理')}
    description={t('岗位用于组织成员，不会隐式授予角色或权限。')}
    actions={can('createPost') && <Button onClick={() => openEditor('new')}><Plus size={15} />{t('新建岗位')}</Button>}
    toolbar={{
      search: {
        label: t('搜索岗位名称 / 编码'),
        placeholder: t('搜索岗位名称 / 编码'),
        value: search,
        onChange: value => { setSearch(value); firstPage(); },
      },
      filters: <SimpleSelect aria-label={t('筛选岗位状态')} className="w-36" value={statusFilter}
        onChange={event => { setStatusFilter(event as StatusFilter); firstPage(); }}
        options={[
          { value: 'all', label: t('全部状态') },
          { value: 'enabled', label: t('已启用') },
          { value: 'disabled', label: t('已禁用') },
        ]} />,
    }}
    table={{
      table,
      columnClassNames: {
        code: 'max-sm:px-2',
        name: 'min-w-16 max-sm:px-2 sm:min-w-24',
        member_count: 'whitespace-nowrap max-sm:min-w-20 max-sm:px-2',
        enabled: 'whitespace-nowrap',
        description: 'min-w-40',
        actions: 'max-sm:px-2',
      },
      pending: list.isPending,
      busy: list.isFetching,
      error: list.error,
      onRetry: () => void list.refetch(),
      empty: {
        icon: Briefcase,
        title: search || statusFilter !== 'all' ? t('没有匹配的岗位') : t('暂无岗位'),
        hint: search || statusFilter !== 'all' ? t('调整搜索或状态筛选后重试。') : t('岗位用于组织成员，不会隐式授予角色或权限。'),
      },
    }}
    pagination={{ table, total: filteredPosts.length, disabled: list.isFetching, onPageSizeChange: pageSize => setPagination({ pageIndex: 0, pageSize }) }}
    overlays={<>
      {editor && <PostEditor key={editor === 'new' ? 'new' : `${editor.id}:${editor.version}`} onReload={async () => {
        if (editor === 'new') return;
        const fresh = (await list.refetch({ throwOnError: true })).data?.items.find(item => item.id === editor.id);
        if (!fresh) throw new Error(t('记录已不存在或不在可见范围内'));
        setEditor(fresh);
      }} web={web} post={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); void invalidateAfter(cache, 'posts'); }} />}
      {removing && <ConfirmDialog danger title={t('删除岗位')} description={t('确定删除岗位「{{name}}」？此操作无法撤销。', { name: removing.name })} confirmLabel={t('确认删除')} cancelLabel={t('取消')} pending={remove.isPending} onConfirm={() => remove.mutate(removing)} onCancel={() => setRemoving(null)} />}
      {members && <PostMembers usersPath={canAccess('users', metadata) ? `${metadata.admin_path || '/admin'}/users` : undefined} web={web} post={members} onClose={() => setMembers(null)} />}
    </>}
  />;
}

function PostEditor({ web, post, onClose, onSaved, onReload }: { web: WebClient; post?: Post; onClose: () => void; onSaved: () => void; onReload: () => Promise<void> }) {
  useLocale();
  const message = useMessage();
  const [conflicted, setConflicted] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [reloadError, setReloadError] = useState<Error | null>(null);
  const [reloading, setReloading] = useState(false);
  const save = useMutation({
    meta: { errorFeedback: 'local' },
    mutationFn: (input: PostSaveInput) => post ? web.updatePost(post.id, input) : web.createPost(input),
    onSuccess: () => { message.open({ id: savedMessage, type: 'success', content: t('岗位已保存') }); onSaved(); },
  });
  const form = useAppForm<PostSaveInput>({ schema: 'PostSaveInput', defaultValues: { ...(post ? { version: post.version } : {}), code: post?.code ?? '', name: post?.name ?? '', sort: post?.sort ?? 0, enabled: post?.enabled ?? true, description: post?.description ?? '' }, onSubmit: async values => {
    if (conflicted || save.isPending) return;
    try {
      await save.mutateAsync({ ...values, code: values.code.trim().toLowerCase(), name: values.name.trim() });
    } catch (error) {
      if (error instanceof AppError && error.code === 'ENTITY_CONFLICT') setConflicted(true);
      else if (error instanceof AppError && error.code === 'POST_CONFLICT') {
        form.setError('code', { type: 'server', message: error.message }, { shouldFocus: true });
      } else form.applyServerError(error);
    }
  } });
  return <FormDrawer title={t(post ? '编辑岗位' : '新建岗位')} pending={save.isPending} onClose={onClose}><AppForm form={form} layout="panel">
    <AppFormBody>
    {conflicted && <FloatingError action={<Button type="button" variant="secondary" size="sm" onClick={() => setConfirmReload(true)}>{t('重新读取')}</Button>}>
      {reloadError ? t(reloadError.message) : t('记录已被其他人修改，草稿仍保留。请重新读取最新内容后再确认，不能直接覆盖。')}
    </FloatingError>}
    {confirmReload && <ConfirmDialog title={t('重新读取')} description={t('重新读取会丢弃当前草稿，是否继续？')} confirmLabel={t('重新读取')} cancelLabel={t('取消')} pending={reloading} onCancel={() => setConfirmReload(false)} onConfirm={async () => {
      setReloading(true); setReloadError(null);
      try { await onReload(); }
      catch (error) { setReloadError(error as Error); }
      finally { setReloading(false); setConfirmReload(false); }
    }} />}
    <AppField name="code" label={t('岗位编码')} onFieldChange={event => form.setValue('code', event.target.value.trim().toLowerCase())}><Input autoComplete="off" maxLength={64} /></AppField>
    <AppField name="name" label={t('岗位名称')}><Input maxLength={64} /></AppField>
    <AppField name="sort" label={t('排序')} rules={{ valueAsNumber: true }}><Input type="number" min={0} max={2147483647} step="1" /></AppField>
    <AppControllerField name="enabled" label={t('状态')}>{field => <Switch aria-label={t('启用岗位')} checked={!!field.value} onChange={field.onChange} />}</AppControllerField>
    <AppField name="description" label={t('说明')}><Textarea maxLength={500} /></AppField>
    </AppFormBody><AppFormFooter><Button variant="secondary" disabled={save.isPending} onClick={onClose}>{t('取消')}</Button><Button type="submit" disabled={conflicted} pending={save.isPending}>{t('保存')}</Button></AppFormFooter>
  </AppForm></FormDrawer>;
}

function PostMembers({ web, post, onClose, usersPath }: { web: WebClient; post: Post; onClose: () => void; usersPath?: string }) {
  useLocale();
  const [page, setPage] = useState(1);
  const list = useQuery({ queryKey: ['users', 'post-members', post.id, page], queryFn: () => web.users('', page, { postId: post.id }) });
  return <Modal title={t('岗位成员：{{name}}', { name: post.name })} onClose={onClose}>
    {list.isError && list.data && <FloatingError action={<Button variant="secondary" size="sm" pending={list.isFetching} onClick={() => void list.refetch()}>{t('重试')}</Button>}>{t(list.error.message)}</FloatingError>}
    {list.isError && !list.data ? <div role="alert">{t(list.error.message)} <Button onClick={() => void list.refetch()}>{t('重试')}</Button></div> : <ul className="flex flex-col gap-2">{list.data?.items.map(user => <li key={user.id}>{user.username} · {user.email}</li>)}{!list.data?.items.length && <li>{list.isPending ? t('正在加载…') : t('暂无成员')}</li>}</ul>}
    <p className="mt-3 text-xs text-muted">{t('成员名单仅显示你有权查看的账号。')}</p>
    {usersPath && <a className="mt-2 inline-block text-sm text-accent hover:underline" href={`${usersPath}?post_id=${encodeURIComponent(post.id)}`}>{t('管理成员')}</a>}
    <div className="mt-4 flex justify-between gap-2"><Button variant="secondary" disabled={page <= 1 || list.isFetching} onClick={() => setPage(value => value - 1)}>{t('上一页')}</Button><Button variant="secondary" disabled={!list.data || page * list.data.page_size >= list.data.total || list.isFetching} onClick={() => setPage(value => value + 1)}>{t('下一页')}</Button></div>
  </Modal>;
}
