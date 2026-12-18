// Author: yunnuo <ymz@ebox.vip>
// Description: Contract validation stops transport calls, announces fields and focuses the first invalid control.
import { render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AppError } from '@unicore/sdk';
import { AppForm, AppFormBody, AppFormFooter, AppField, AppControllerField, FieldFeedback, useAppForm } from './form';
import { FormDrawer, FormDrawerCancel, Input, Textarea } from '@unicore/ui';
import { DatePicker } from '@unicore/ui/calendar';
import { Cascader, TagInput } from '@unicore/ui/controls';

it('keeps the same feedback line from first paint and removes corrected errors', () => {
  const view = render(<FieldFeedback id="example" />);
  const slot = view.container.querySelector('[data-slot="field-feedback"]');
  expect(slot).toBeEmptyDOMElement();
  view.rerender(<FieldFeedback id="example" message="Rejected" hint="Format" />);
  expect(slot).toContainElement(screen.getByRole('alert'));
  expect(screen.getByText('Format')).toHaveClass('sr-only');
  view.rerender(<FieldFeedback id="example" hint="Format" />);
  expect(slot).toContainElement(screen.getByText('Format'));
  expect(screen.queryByText('Rejected')).toBeNull();
});

it('connects picker triggers and tags to their external labels, hints, focus and server errors', async () => {
  function PickerForm() {
    const form = useAppForm({ defaultValues: { date: '', path: [], tags: [] }, onSubmit: vi.fn() });
    return <AppForm form={form}>
      <AppControllerField name="date" label="Date" hint="Format">{({ value, ...field }) => <DatePicker {...field} value={String(value)} />}</AppControllerField>
      <AppControllerField name="path" label="Path" hint="Choose">{({ value, onChange, ...field }) => <Cascader {...field} label="Path" options={[]} value={value as string[]} onValueChange={onChange} />}</AppControllerField>
      <AppControllerField name="tags" label="Tags" hint="Custom help">{({ value, onChange, ...field }) => <TagInput {...field} disabled label="Tags" value={value as string[]} onValueChange={onChange} />}</AppControllerField>
      {['date','path','tags'].map(key => <button type="button" key={key} onClick={() => form.applyServerError(new AppError('INVALID_INPUT', 'Invalid', '', { [key]: 'Rejected' }))}>{key}</button>)}
    </AppForm>;
  }
  const { container } = render(<PickerForm />);
  expect(container.querySelectorAll('label')).toHaveLength(3);
  for (const name of ['date', 'path', 'tags']) {
    await userEvent.click(screen.getByText(name));
    const control = container.querySelector(`[name="${name}"]`)!;
    expect(control).toHaveAttribute('aria-invalid', 'true');
    expect(control).toHaveAccessibleDescription(/Rejected/);
    if (name !== 'tags') {
      expect(control).toHaveFocus();
      expect(control).toHaveClass('font-normal', 'text-start', 'aria-expanded:ring-focus/15');
      expect(control.className).not.toContain('active:scale');
    } else {
      expect(control.parentElement).toHaveAttribute('data-invalid', 'true');
      expect(control).toHaveAccessibleDescription('Custom help Rejected');
      expect(container.querySelector(`label[for="${control.id}"]`)).toHaveClass('opacity-55');
    }
  }
});

function DrawerHarness({ close, pending = false }: { close: () => void; pending?: boolean }) {
  const form = useAppForm({ defaultValues: { name: '' }, onSubmit: vi.fn() });
  return <FormDrawer title="Editor" onClose={close} pending={pending}><AppForm form={form} layout="panel"><AppFormBody>
    <AppField name="name" label="Name"><Input /></AppField>
    <button type="button" onClick={() => form.applyServerError(new AppError('INVALID_INPUT', 'Server rejected', ''))}>Reject</button>
  </AppFormBody><AppFormFooter><FormDrawerCancel /></AppFormFooter></AppForm></FormDrawer>;
}

it('focuses a non-field error inside the scrolling panel body', async () => {
  render(<DrawerHarness close={vi.fn()} />);
  await userEvent.click(screen.getByText('Reject'));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveFocus();
  expect(alert.parentElement).toHaveAttribute('data-slot', 'app-form-body');
});

it('guards cancel, escape and header close, keeps drafts and blocks pending dismissal', async () => {
  const close = vi.fn(), user = userEvent.setup();
  const view = render(<DrawerHarness close={close} />);
  const input = screen.getByLabelText('Name');
  await user.type(input, 'draft');
  for (const action of ['取消', 'Escape', '关闭Editor']) {
    if (action === 'Escape') await user.keyboard('{Escape}');
    else await user.click(screen.getByRole('button', { name: action }));
    await user.click(await screen.findByRole('button', { name: '返回编辑' }));
    expect(input).toHaveValue('draft'); expect(close).not.toHaveBeenCalled();
  }
  view.rerender(<DrawerHarness close={close} pending />);
  await user.keyboard('{Escape}'); await user.click(screen.getByText('取消'));
  expect(screen.queryByRole('alertdialog')).toBeNull(); expect(close).not.toHaveBeenCalled();
  view.rerender(<DrawerHarness close={close} />);
  await user.keyboard('{Escape}'); await user.click(await screen.findByText('放弃修改'));
  expect(close).toHaveBeenCalledTimes(1);
});

it('defaults to stacked labels and required stars even when the schema is mostly required', async () => {
  function Example() {
    const form = useAppForm({ schema: 'UserCreate', defaultValues: { username: '', email: '', password: '', display_name: 'Bob' }, onSubmit: vi.fn() });
    return <AppForm form={form}><AppField name="username" label="Account"><Input disabled /></AppField>
      <AppField name="display_name" label="Notes"><Textarea maxLength={10} /></AppField>
      <button type="button" onClick={() => form.reset()}>Reset</button></AppForm>;
  }
  render(<Example />);
  expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.queryByText('（选填）')).toBeNull();
  expect(screen.getByLabelText('Account')).toHaveClass('h-9');
  expect(screen.getByText('Account').closest('label')).toHaveClass('opacity-55');
  expect(screen.getByLabelText('Notes')).toHaveAccessibleDescription('3 / 10');
  await userEvent.type(screen.getByLabelText('Notes'), '1'); expect(screen.getByText('4 / 10')).toBeVisible();
  await userEvent.click(screen.getByText('Reset')); expect(screen.getByText('3 / 10')).toBeVisible();
});

function Harness({ onSubmit, serverError }: { onSubmit: (values: { recipient: string }) => void; serverError?: AppError | null }) {
  const form = useAppForm({ schema: 'MailTestInput', defaultValues: { recipient: '' }, onSubmit });
  return <AppForm form={form}>
    <AppField name="recipient" label="测试邮箱"><input /></AppField>
    {serverError && <button type="button" onClick={() => form.applyServerError(serverError)}>应用服务端错误</button>}
    <button type="submit">保存</button>
  </AppForm>;
}

it('blocks invalid contracts and focuses/announces the field without a duplicate banner', async () => {
  const submit = vi.fn();
  render(<Harness onSubmit={submit} />);
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByLabelText('测试邮箱')).toHaveFocus();
  expect(screen.getByLabelText('测试邮箱')).toHaveAttribute('aria-invalid', 'true');
  // Field errors render inline only; the form-wide banner must not repeat them.
  expect(screen.queryByRole('alert', { name: '表单校验' })).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('至少 3 个字符');
});

it('shows server field errors inline and submits valid values once resolved', async () => {
  const submit = vi.fn();
  render(<Harness onSubmit={submit} serverError={new AppError('INVALID_INPUT', '请检查输入', 'request', { recipient: '邮箱格式不正确' })} />);
  await userEvent.click(screen.getByRole('button', { name: '应用服务端错误' }));
  expect(screen.getByLabelText('测试邮箱')).toHaveFocus();
  expect(screen.queryByRole('alert', { name: '表单校验' })).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('邮箱格式不正确');
  await userEvent.type(screen.getByLabelText('测试邮箱'), 'user@example.test');
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(submit).toHaveBeenCalledWith({ recipient: 'user@example.test' });
});

it.each(['registered', 'controlled'])('keeps %s server errors on blur until the value is edited', async kind => {
  function ServerForm() {
    const form = useAppForm({ defaultValues: { recipient: 'existing@example.test' }, onSubmit: () => {} });
    return <AppForm form={form}>
      {kind === 'registered' ? <AppField name="recipient" label="邮箱"><input /></AppField>
        : <AppControllerField name="recipient" label="邮箱">{field => <input {...field} value={String(field.value)} onChange={event => field.onChange(event.target.value)} />}</AppControllerField>}
      <button type="button" onClick={() => form.applyServerError(new AppError('CONFLICT', '重复邮箱', '', { recipient: '邮箱已注册' }))}>应用错误</button>
      <a href="/login">返回登录</a>
    </AppForm>;
  }
  render(<ServerForm />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: '应用错误' }));
  expect(screen.getByLabelText('邮箱')).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('alert')).toHaveTextContent('邮箱已注册');
  await user.type(screen.getByLabelText('邮箱'), '2');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps the form-wide banner only for $form-level server errors', async () => {
  const submit = vi.fn();
  render(<Harness onSubmit={submit} serverError={new AppError('INVALID_INPUT', '请求无效', 'request', { $form: '请先保存 SMTP 配置并成功发送测试邮件' })} />);
  await userEvent.click(screen.getByRole('button', { name: '应用服务端错误' }));
  expect(screen.getByRole('alert', { name: '表单校验' })).toHaveTextContent('请先保存 SMTP 配置并成功发送测试邮件');
  expect(screen.getAllByRole('alert')).toHaveLength(1);
});

it('renders a root override once instead of duplicating the server rejection', async () => {
  function RejectedForm() {
    const form = useAppForm({ defaultValues: { recipient: '' }, onSubmit: () => {
      form.applyServerError(new AppError('PERMISSION_DENIED', '没有访问权限'));
      form.setError('root', { type: 'server', message: '此账号没有管理工作台访问权限，请从用户入口登录。' });
    } });
    return <AppForm form={form}><button type="submit">登录</button></AppForm>;
  }
  render(<RejectedForm />);
  await userEvent.click(screen.getByRole('button', { name: '登录' }));
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('alert')).toHaveTextContent('此账号没有管理工作台访问权限，请从用户入口登录。');
  expect(screen.queryByText('没有访问权限', { exact: true })).toBeNull();
});

function TwinForms({ serverError }: { serverError: AppError }) {
  const first = useAppForm({ schema: 'MailTestInput', defaultValues: { recipient: '' }, onSubmit: () => {} });
  const second = useAppForm({ schema: 'MailTestInput', defaultValues: { recipient: '' }, onSubmit: () => {} });
  return <>
    <AppForm form={first} aria-label="甲表单"><AppField name="recipient" label="甲字段"><input /></AppField></AppForm>
    <AppForm form={second} aria-label="乙表单">
      <AppField name="recipient" label="乙字段"><input /></AppField>
      <button type="button" onClick={() => second.applyServerError(serverError)}>触发乙表单错误</button>
    </AppForm>
  </>;
}

it('scopes server error focus to the form that submitted, not the first match on the page', async () => {
  render(<TwinForms serverError={new AppError('INVALID_INPUT', '请求无效', 'request', { recipient: '邮箱格式不正确' })} />);
  await userEvent.click(screen.getByRole('button', { name: '触发乙表单错误' }));
  expect(screen.getByLabelText('乙字段')).toHaveFocus();
  expect(screen.getByLabelText('甲字段')).not.toHaveFocus();
});

function NestedHarness({ onSubmit }: { onSubmit: (values: { recipient: string }) => void }) {
  const form = useAppForm({ schema: 'MailTestInput', defaultValues: { recipient: '' }, onSubmit });
  // Mirror the real editor dialogs: Radix portals their <form> to document.body
  // while the React tree still nests it under the page form.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  return <AppForm form={form}>
    <AppField name="recipient" label="测试邮箱"><input /></AppField>
    <button type="submit">外层提交</button>
    {mounted && createPortal(<form onSubmit={event => event.preventDefault()}>
      <button type="submit">内层提交</button>
    </form>, document.body)}
  </AppForm>;
}

it('ignores submit events bubbling from nested forms (editor dialogs)', async () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<NestedHarness onSubmit={onSubmit} />);
  await user.click(screen.getByRole('button', { name: '内层提交' }));
  expect(onSubmit).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('测试邮箱'), 'recipient@example.test');
  await user.click(screen.getByRole('button', { name: '外层提交' }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});


it('validates on blur and keeps field help associated before and after correction', async () => {
  const { Input } = await import('@unicore/ui');
  function BlurForm() {
    const form = useAppForm({ schema: 'MailTestInput', defaultValues: { recipient: '' }, onSubmit: () => {} });
    return <AppForm form={form}><AppField name="recipient" label="收件邮箱" hint="请填写完整邮箱"><Input type="email" /></AppField><button type="button">离开</button></AppForm>;
  }
  render(<BlurForm />);
  const user = userEvent.setup();
  const input = screen.getByLabelText('收件邮箱');
  await user.type(input, 'bad');
  expect(screen.queryByRole('alert')).toBeNull();
  await user.tab();
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(input).toHaveAccessibleDescription(/请填写完整邮箱/);
  await user.clear(input);
  await user.type(input, 'good@example.test');
  expect(screen.getByRole('alert')).toBeVisible();
  await user.tab();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(input).toHaveAccessibleDescription('请填写完整邮箱');
});
