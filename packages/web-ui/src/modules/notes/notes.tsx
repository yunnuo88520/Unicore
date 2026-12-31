// Author: yunnuo <ymz@ebox.vip>
// Description: Notes workspace: card grid, shared drawer editing, ownership attachments and pagination over AppClient.
import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Download, NotebookPen, Paperclip, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { AppClient, FileEntry, NoteEntry, NoteQuery } from '@unicore/sdk';
import { currentLocale, t, useLocale } from '../../i18n';
import { FileUploadDialog } from '../../file-upload-dialog';
import { canAction } from '../../permissions';
import { Badge, Button, Card, CardContent, EmptyState, FloatingError, FormDrawer, Input, Modal, Skeleton, SimpleSelect, Textarea, useMessage, selectOptions } from '@unicore/ui';
import { AppControllerField, AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { SearchField } from '@unicore/ui/controls';
import type { PageProps } from '../../router';

const initialQuery: NoteQuery = { search: '', status: '', sort: 'updated_at', direction: 'desc', page: 1 };

export function NotesPage({ client, metadata, routeSearch }: PageProps) {
  useLocale();
  const api = client.notes!;
  const fileClient = client.businessFiles?.('notes') ?? client.files;
  const administrator = metadata.identity_realm === 'administrator';
  // The page stays gated by notes:access for the create entry; row edit/delete
  // follow the server-projected per-row capabilities, so readable rows from a
  // shared scope stay read-only while own rows with the action grant keep buttons.
  const canCreate = canAction(metadata, 'createNote');
  const cache = useQueryClient();
  const message = useMessage();
  const [query, setQuery] = useState<NoteQuery>(() => ({ ...initialQuery, search: (routeSearch?.search ?? '').slice(0, 128) }));
  const [search, setSearch] = useState((routeSearch?.search ?? '').slice(0, 128));
  const [editing, setEditing] = useState<NoteEntry | 'new' | null>(routeSearch?.create === '1' && canCreate ? 'new' : null);
  const [removing, setRemoving] = useState<NoteEntry | null>(null);
  // keepPreviousData: page and filter switches keep the previous cards
  // visible under a busy marker instead of flashing the loading state.
  const list = useQuery({ queryKey: ['notes', query], queryFn: () => api.listNotes(query, 'mine'), placeholderData: keepPreviousData });
  const refresh = () => void cache.invalidateQueries({ queryKey: ['notes'] });
  const remove = useMutation({
    mutationFn: (note: NoteEntry) => api.deleteNote(note.id, note.version),
    onSuccess: () => { message.success(t('笔记已删除')); setRemoving(null); refresh(); },
  });
  const download = useMutation({
    mutationFn: async ({id,noteID}: {id:string;noteID:string}) => {
      if (fileClient?.downloadFile) return fileClient.downloadFile(id);
      const access = await fileClient!.fileAccess(id,noteID);
      const a = document.createElement('a');
      a.href = access.url; a.rel = 'noreferrer'; a.download = '';
      document.body.append(a); a.click(); a.remove();
    },
  });
  return <section className="flex flex-col gap-4" aria-label={administrator ? t('笔记管理') : t('个人笔记')}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-ink">{administrator ? t('笔记管理') : t('个人笔记')}</h2>
        <p className="mt-0.5 text-xs text-muted">{administrator ? t('管理实例内全部用户笔记，可按需编辑或删除。') : t('把想法写下来，按自己的节奏推进。')}</p>
      </div>
      {canCreate && <Button onClick={() => setEditing('new')}><Plus size={16} />{t('新建笔记')}</Button>}
    </header>
    <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); setQuery(q => ({ ...q, search, page: 1 })); }}>
      <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1 sm:max-w-80">
        <SearchField label={t('搜索笔记')} maxLength={128} value={search} onValueChange={setSearch} className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary">{t('搜索')}</Button>
      </div>
      <SimpleSelect presentation="dropdown" aria-label={t('笔记状态')} value={query.status} onChange={event => setQuery(q => ({ ...q, status: event as NoteQuery['status'], page: 1 }))} className="min-w-0 flex-1 sm:w-28 sm:flex-none" options={selectOptions(<>
        <option value="">{t('全部状态')}</option>
        <option value="open">{t('进行中')}</option>
        <option value="done">{t('已完成')}</option>
      </>)} />
      <SimpleSelect presentation="dropdown" aria-label={t('笔记排序')} value={query.sort} onChange={event => setQuery(q => ({ ...q, sort: event as NoteQuery['sort'], page: 1 }))} className="min-w-0 flex-1 sm:w-28 sm:flex-none" options={selectOptions(<>
        <option value="updated_at">{t('最近更新')}</option>
        <option value="title">{t('按标题')}</option>
      </>)} />
      <Button type="button" variant="secondary" onClick={() => setQuery(q => ({ ...q, direction: q.direction === 'desc' ? 'asc' : 'desc', page: 1 }))}>
        {query.direction === 'desc' ? t('降序') : t('升序')}
      </Button>
    </form>
    {list.isPending
      ? <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => <Card key={index} className="flex flex-col gap-2 p-4">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-2 h-4 w-20" />
          </Card>)}
        </div>
      : list.isError
        ? <Card variant="outlined"><EmptyState role="alert" description={t(list.error.message)} className="py-10"
            action={<Button variant="secondary" pending={list.isFetching} onClick={() => void list.refetch()}>{t('重试')}</Button>} /></Card>
        : !list.data.items.length
          ? <Card variant="outlined"><EmptyState icon={NotebookPen} title={query.search || query.status ? t('没有符合条件的笔记') : t('让第一条想法落在这里')} description={t('新建一条笔记，记录值得跟进的事。')} /></Card>
          : <>
              <div className="grid items-start gap-3 transition-opacity duration-200 sm:grid-cols-2 xl:grid-cols-3" aria-busy={list.isFetching || undefined} style={list.isFetching ? { opacity: 0.7 } : undefined}>
                {list.data.items.map(note => <Card key={note.id} variant="outlined" className="flex flex-col gap-2 rounded-lg p-4">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant={note.status === 'done' ? 'success' : 'subtle'} className="gap-1">
                      {note.status === 'done' ? <CheckCircle2 size={13} aria-hidden="true" /> : <Circle size={13} aria-hidden="true" />}
                      {note.status === 'done' ? t('已完成') : t('进行中')}
                    </Badge>
                    <div className="flex items-center gap-1">
                      {note.capabilities.update && canAction(metadata, 'updateNote') && <Button variant="ghost" size="icon" aria-label={t('编辑 {{v0}}', { v0: note.title })} onClick={() => setEditing(note)}><Pencil size={16} /></Button>}
                      {note.capabilities.delete && canAction(metadata, 'deleteNote') && <Button variant="ghost" size="icon" aria-label={t('删除 {{v0}}', { v0: note.title })} onClick={() => setRemoving(note)}><Trash2 size={16} /></Button>}
                    </div>
                  </div>
                  <h3 className="text-md font-semibold text-ink">{note.title}</h3>
                  <p className="whitespace-pre-wrap text-sm text-muted">{note.body || t('还没有正文，随时补充你的想法。')}</p>
                  {note.attachment_ids.length > 0 && fileClient && <div className="flex flex-wrap gap-1.5">
                    {note.attachment_ids.map((id, index) => <Button key={id} variant="link" size="sm" className="h-auto px-0" disabled={download.isPending} onClick={() => download.mutate({id,noteID:note.id})}>
                      <Paperclip size={13} />{t('附件 {{count}}', { count: index + 1 })}<Download size={12} />
                    </Button>)}
                  </div>}
                  <small className="mt-auto text-2xs text-subtle">{t('更新于 {{date}}', { date: new Date(note.updated_at * 1000).toLocaleString(currentLocale()) })}</small>
                </Card>)}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <small className="text-xs text-muted">{t('共 {{total}} 条笔记 · 第 {{page}} 页', { total: list.data.total, page: query.page })}</small>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" disabled={query.page === 1} onClick={() => setQuery(q => ({ ...q, page: q.page - 1 }))}>{t('上一页')}</Button>
                  <Button variant="secondary" size="sm" disabled={query.page * list.data.page_size >= list.data.total} onClick={() => setQuery(q => ({ ...q, page: q.page + 1 }))}>{t('下一页')}</Button>
                </div>
              </div>
            </>}
    {editing && <NoteEditor key={editing === 'new' ? 'new' : editing.id} client={client} metadata={metadata} note={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    {removing && <Modal title={t('删除笔记')} onClose={() => setRemoving(null)} pending={remove.isPending}>
      <p className="text-sm text-ink">{t('确定删除“{{name}}”？此操作不可撤销，附件原文件会保留。', { name: removing.title })}</p>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button variant="secondary" disabled={remove.isPending} onClick={() => setRemoving(null)}>{t('取消')}</Button>
        <Button pending={remove.isPending} onClick={() => remove.mutate(removing)}>{t('确认删除')}</Button>
      </div>
    </Modal>}
  </section>;
}

type NoteValues = { title: string; body: string; status: 'open' | 'done'; attachment_ids: string[]; version?: number };

function NoteEditor({ client, metadata, note, onClose, onSaved }: {
  client: AppClient; metadata: PageProps['metadata']; note?: NoteEntry; onClose: () => void; onSaved: () => void;
}) {
  useLocale();
  const message = useMessage();
  const fileClient = client.businessFiles?.('notes') ?? client.files;
  const uploadClient = { ...client, files: fileClient };
  const [fileSearch, setFileSearch] = useState('');
  const [uploading, setUploading] = useState<FileEntry | boolean>(false);
  const canUpload = !!fileClient && canAction(metadata, 'notesCreateMultipartUpload');
  const save = useMutation({ meta: { errorFeedback: 'local' },
    mutationFn: (values: NoteValues) => note ? client.notes!.updateNote(note.id, { ...values, version: values.version ?? note.version }) : client.notes!.createNote(values),
    onSuccess: () => { message.success(note ? t('笔记已保存') : t('笔记已创建')); onSaved(); },
  });
  const form = useAppForm<NoteValues>({
    schema: note ? 'NoteUpdate' : 'NoteInput',
    defaultValues: { title: note?.title ?? '', body: note?.body ?? '', status: note?.status ?? 'open', attachment_ids: note?.attachment_ids ?? [], ...(note ? { version: note.version } : {}) },
    onSubmit: values => save.mutate(values, { onError: error => form.applyServerError(error) }),
  });
  const files = useQuery({
    queryKey: ['note-files', fileSearch],
    queryFn: () => fileClient!.listFiles(fileSearch, 1),
    enabled: !!fileClient && canAction(metadata, 'notesListFiles'),
  });
  const owned = files.data?.items.filter(f => metadata.profile !== 'web-platform' || (f.creator_id === metadata.current_user?.id && f.creator_realm === 'user')) ?? [];
  const mine = owned.filter(f => f.state === 'ready');
  const unfinished = owned.filter(f => f.state === 'pending' || f.state === 'copying');
  const value = form.watch();
  function setAttachments(next: string[]) { form.setValue('attachment_ids', next, { shouldDirty: true }); }
  return <><FormDrawer title={note ? t('编辑笔记') : t('新建笔记')} pending={save.isPending} onClose={onClose}>
    <AppForm form={form} layout="panel" className="note-form">
      <AppFormBody>
      {note && <input type="hidden" {...form.register('version')} />}
      <AppField name="title" label={t('标题')}>
        <Input required maxLength={120} placeholder={t('给这条笔记一个名字')} />
      </AppField>
      <AppField name="body" label={t('正文')}>
        <Textarea name="body" maxLength={5000} rows={6} placeholder={t('写下细节、计划或下一步…')} />
      </AppField>
      <AppControllerField name="status" label={t('状态')}>{field => <SimpleSelect {...field} className="w-40" value={String(field.value ?? '')} onChange={field.onChange} options={selectOptions(<>
          <option value="open">{t('进行中')}</option>
          <option value="done">{t('已完成')}</option>
        </>)} />}</AppControllerField>
      {fileClient && (canAction(metadata, 'notesListFiles') || canUpload || value.attachment_ids.length > 0) && <fieldset className="flex flex-col gap-2 rounded-lg border border-line p-3">
        <legend className="flex items-center gap-1.5 px-1 text-sm font-medium text-ink"><Paperclip size={14} aria-hidden="true" />{t('附件')}</legend>
        <p className="text-xs text-muted">{t('上传或选择已授权的本人文件。最多 5 个；移除引用不删除原文件。')}</p>
        {canUpload && <Button variant="secondary" disabled={value.attachment_ids.length >= 5 || save.isPending} onClick={() => setUploading(true)}>{t('上传文件')}</Button>}
        <Input aria-label={t('搜索可选附件')} placeholder={t('搜索本人文件')} maxLength={128} value={fileSearch} onChange={event => setFileSearch(event.target.value)} />
        <SimpleSelect presentation="combobox" aria-label={t('添加已有附件')} disabled={value.attachment_ids.length >= 5} value="" onChange={event => { if (event) setAttachments([...value.attachment_ids, event]); }} options={selectOptions(<>
          <option value="">{t('选择本人文件')}</option>
          {mine.filter(f => !value.attachment_ids.includes(f.file_id)).map(f => <option key={f.file_id} value={f.file_id}>{f.original_name}</option>)}
        </>)} />
        {canUpload && unfinished.map(file => <div key={file.file_id} className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm">{file.original_name}</span>
          <Button variant="secondary" disabled={value.attachment_ids.length >= 5 || save.isPending} aria-label={t('继续上传 {{name}}', { name: file.original_name })} onClick={() => setUploading(file)}>{t('继续上传')}</Button>
        </div>)}
        {files.isError && <FloatingError action={<Button type="button" variant="secondary" pending={files.isFetching} onClick={() => void files.refetch()}>{t('重试')}</Button>}>{t(files.error.message)}</FloatingError>}
        {value.attachment_ids.map((id, index) => <div key={id} className="flex items-center gap-2 rounded-md bg-surface-alt px-2.5 py-1.5">
          <Paperclip size={14} className="shrink-0 text-muted" aria-hidden="true" />
          <span className="min-w-0 truncate text-sm text-ink">{mine.find(f => f.file_id === id)?.original_name ?? t('已选附件 {{v0}}', { v0: index + 1 })}</span>
          <Button variant="ghost" size="icon" className="ms-auto size-7" aria-label={t('移除附件 {{v0}}', { v0: index + 1 })} onClick={() => setAttachments(value.attachment_ids.filter(f => f !== id))}><X size={15} /></Button>
        </div>)}
      </fieldset>}
      </AppFormBody>
      <AppFormFooter>
        <Button variant="secondary" disabled={save.isPending} onClick={onClose}>{t('取消')}</Button>
        <Button type="submit" pending={save.isPending}>{save.isPending ? t('保存中…') : t('保存笔记')}</Button>
      </AppFormFooter>
    </AppForm>
  </FormDrawer>
    {uploading && <FileUploadDialog
      client={uploadClient}
      resume={typeof uploading === 'object' ? uploading : undefined}
      multiple={typeof uploading !== 'object'}
      maxFiles={Math.max(1, 5 - value.attachment_ids.length)}
      hideUploadPath
      onClose={() => { setUploading(false); void files.refetch(); }}
      onUploaded={file => {
        const selected = form.getValues('attachment_ids');
        if (selected.length < 5 && !selected.includes(file.file_id)) setAttachments([...selected, file.file_id]);
        void files.refetch();
        if (typeof uploading === 'object') message.success(t('附件已上传，保存笔记后关联'));
      }}
      onBatchUploaded={() => { message.success(t('附件已上传，保存笔记后关联')); }}
    />}
  </>;
}
