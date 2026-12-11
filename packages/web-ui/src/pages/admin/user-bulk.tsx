// Author: yunnuo <ymz@ebox.vip>
// Description: Explicitly reviewed account batches retain per-account authorization, revision checks and partial results.
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AppError, type User, type UserUpdate, type WebClient } from '@unicore/sdk';
import { AppControllerField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Alert, Button, Checkbox, FormDrawer, RadioGroup, RadioGroupItem, SimpleSelect } from '@unicore/ui';
import { defineMessages, t, useLocale } from '../../i18n';
import { buildDepartmentTree, departmentEffectiveEnabled, flattenDepartmentTree, useDepartmentsQuery, usePostsQuery } from '../../queries';
import { UserPostSelect } from './user-selects';

export type UserBulkAction = 'enable' | 'disable' | 'department' | 'posts';
const titles = defineMessages({ enable: '批量启用', disable: '批量禁用', department: '调整部门', posts: '设置岗位' });
type Values = { department_id: string; post_ids: string[]; posts_mode: 'add' | 'remove' | 'replace'; clear_posts: boolean };
type Result = { succeeded: string[]; unchanged: string[]; failed: { user: User; message: string }[] };

export function UserBulkDialog({ web, action, users, onClose, onCompleted }: {
  web: WebClient; action: UserBulkAction; users: User[]; onClose: () => void; onCompleted: (ids: string[]) => void;
}) {
  useLocale();
  const [result, setResult] = useState<Result | null>(null);
  const departments = useDepartmentsQuery(web, { enabled: action === 'department' });
  const posts = usePostsQuery(web, { enabled: action === 'posts' });
  const tree = buildDepartmentTree(departments.data?.items ?? []);
  const effective = departmentEffectiveEnabled(tree);
  const run = useMutation({
    mutationFn: async (values: Values) => {
      const result: Result = { succeeded: [], unchanged: [], failed: [] };
      for (const [index, user] of users.entries()) {
        const input: UserUpdate = { version: user.version, status: user.status };
        if (action === 'enable' || action === 'disable') {
          input.status = action === 'enable' ? 'active' : 'disabled';
          if (user.status === input.status) { result.unchanged.push(user.id); continue; }
        } else if (action === 'department') {
          input.department_id = values.department_id;
          if ((user.department_id ?? '') === values.department_id) { result.unchanged.push(user.id); continue; }
        } else {
          const current = user.post_ids ?? [];
          input.post_ids = values.posts_mode === 'add' ? [...new Set([...current, ...values.post_ids])]
            : values.posts_mode === 'remove' ? current.filter(id => !values.post_ids.includes(id)) : values.post_ids;
          if (JSON.stringify([...current].sort()) === JSON.stringify([...input.post_ids].sort())) { result.unchanged.push(user.id); continue; }
        }
        try { await web.updateUser(user.id, input); result.succeeded.push(user.id); }
        catch (error) {
          result.failed.push({ user, message: error instanceof Error ? error.message : t('操作失败，请重试') });
          if (error instanceof AppError && ['AUTH_REQUIRED', 'SESSION_CHANGED'].includes(error.code)) {
            result.failed.push(...users.slice(index + 1).map(user => ({ user, message: t('会话已失效，未执行此项操作。') })));
            break;
          }
        }
      }
      return result;
    },
    onSuccess: result => { setResult(result); onCompleted([...result.succeeded, ...result.unchanged]); },
  });
  const form = useAppForm<Values>({ defaultValues: { department_id: '__choose__', post_ids: [], posts_mode: 'add', clear_posts: false }, onSubmit: async values => { if (!unavailable && !result && !run.isPending) await run.mutateAsync(values); } });
  const values = form.watch();
  const unavailable = action === 'department' ? departments.isPending || departments.isError || values.department_id === '__choose__'
    : action === 'posts' ? posts.isPending || posts.isError || (!values.post_ids.length && !(values.posts_mode === 'replace' && values.clear_posts)) : false;
  return <FormDrawer title={t(titles[action])} onClose={onClose} pending={run.isPending}>
    {result ? <><AppFormBody>
      <p role="status" className="text-sm font-medium">{t('已更新 {{success}} 个，未变更 {{unchanged}} 个，失败 {{failed}} 个', { success: result.succeeded.length, unchanged: result.unchanged.length, failed: result.failed.length })}</p>
      {!!result.failed.length && <>
        <Alert variant="danger">{t('成功项已保存。失败项保留选中，请取消选择并重新核对账号，再发起操作。')}</Alert>
        <ul className="divide-y divide-line">{result.failed.map(({ user, message }) => <li key={user.id} className="py-3 text-sm"><strong className="font-medium text-ink">{user.username}</strong><p className="mt-1 break-words text-danger">{t(message)}</p></li>)}</ul>
      </>}
    </AppFormBody><AppFormFooter><Button onClick={onClose}>{t('关闭')}</Button></AppFormFooter></> : <AppForm form={form} layout="panel"><AppFormBody>
      <p className="text-sm text-ink">{t('将对 {{count}} 个选中账号执行「{{action}}」。', { count: users.length, action: t(titles[action]) })}</p>
      <div className="flex flex-wrap gap-1.5">{users.map(user => <span key={user.id} className="max-w-full truncate rounded bg-surface-hover px-2 py-1 text-xs text-muted">{user.username}</span>)}</div>
      {(action === 'enable' || action === 'disable') && <Alert>{t('状态变更会撤销现有会话和令牌；最后一个可登录的本地密码超级管理员仍受服务端保护。状态相同的账号会跳过。')}</Alert>}
      {action === 'department' && <>
        <AppControllerField name="department_id" label={t('目标部门')}>{field => <SimpleSelect {...field} value={String(field.value)} onChange={field.onChange} disabled={departments.isPending || departments.isError} options={[
          { value: '__choose__', label: t('请选择目标部门'), disabled: true }, { value: '', label: t('未分配') },
          ...flattenDepartmentTree(tree).filter(({ department }) => effective.get(department.id) ?? department.enabled).map(({ department, depth }) => ({ value: department.id, label: `${'　'.repeat(depth)}${department.name}` })),
        ]} />}</AppControllerField>
        <p className="text-xs text-muted">{t('仅修改部门，保留每个账号的角色和岗位。')}</p>
        {departments.isError && <Alert action={<Button variant="secondary" onClick={() => void departments.refetch()}>{t('重试')}</Button>}>{t('目录读取失败，已保留当前归属。')}</Alert>}
      </>}
      {action === 'posts' && <>
        <AppControllerField name="posts_mode" label={t('调整方式')}>{({ value, onChange, ...field }) => <RadioGroup {...field} aria-label={t('调整方式')} value={String(value)} onValueChange={value => { onChange(value); form.setValue('post_ids', []); form.setValue('clear_posts', false); }}>
          <RadioGroupItem value="add" itemLabel={t('追加岗位')}>{t('追加岗位')}</RadioGroupItem><RadioGroupItem value="remove" itemLabel={t('移除岗位')}>{t('移除岗位')}</RadioGroupItem><RadioGroupItem value="replace" itemLabel={t('替换全部岗位')}>{t('替换全部岗位')}</RadioGroupItem>
        </RadioGroup>}</AppControllerField>
        <AppControllerField name="post_ids" label={t('岗位')}>{({ value, onChange, ...field }) => <UserPostSelect field={field} posts={(posts.data?.items ?? []).filter(post => post.enabled || values.posts_mode === 'remove')} value={value as string[]} retained={values.posts_mode === 'remove' ? (posts.data?.items ?? []).map(post => post.id) : []} onChange={onChange} loading={posts.isPending} error={posts.error} retry={() => void posts.refetch()} />}</AppControllerField>
        {values.posts_mode === 'replace' && <Alert>{t('替换会移除账号原有岗位，只保留本次选择。')}</Alert>}
        {values.posts_mode === 'replace' && !values.post_ids.length && <AppControllerField name="clear_posts">{({ value, onChange, ...field }) => <Checkbox {...field} checked={value === true} onChange={onChange}>{t('确认清空选中用户的所有岗位')}</Checkbox>}</AppControllerField>}
      </>}
    </AppFormBody><AppFormFooter>
      <Button variant="secondary" disabled={run.isPending} onClick={onClose}>{t('取消')}</Button>
      <Button type="submit" variant={action === 'disable' ? 'danger' : 'primary'} disabled={unavailable} pending={run.isPending}>{t('确认{{action}}', { action: t(titles[action]) })}</Button>
    </AppFormFooter></AppForm>}
  </FormDrawer>;
}
