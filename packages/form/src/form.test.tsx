// Author: yunnuo <ymz@ebox.vip>
// Description: Contract validation stops transport calls, announces fields and focuses the first invalid control.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createRef, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AppError } from '@unicore/sdk';
import { AppForm, AppField, AppControllerField, useAppForm } from './form';

it.each(['callback', 'object'])('preserves the child %s ref alongside registration and clears it on unmount', async kind => {
  const object = createRef<HTMLInputElement>();
  const callback = vi.fn((element: HTMLInputElement | null) => { object.current = element; });
  function RefForm() {
    const form = useAppForm({ defaultValues: { name: '' }, onSubmit: () => {} });
    return <AppForm form={form}>
      <AppField name="name" label="Name"><input ref={kind === 'callback' ? callback : object} /></AppField>
      <button type="button" onClick={() => form.setFocus('name')}>Focus field</button>
    </AppForm>;
  }
  const view = render(<RefForm />);
  const input = screen.getByRole('textbox', { name: 'Name' });
  expect(object.current).toBe(input);
  await userEvent.click(screen.getByRole('button', { name: 'Focus field' }));
  expect(input).toHaveFocus();
  view.unmount();
  expect(object.current).toBeNull();
  if (kind === 'callback') expect(callback).toHaveBeenLastCalledWith(null);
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

it('floats a $form-level rejection outside the form', async () => {
  const submit = vi.fn();
  render(<Harness onSubmit={submit} serverError={new AppError('INVALID_INPUT', '请求无效', 'request', { $form: '请先保存 SMTP 配置并成功发送测试邮件' })} />);
  await userEvent.click(screen.getByRole('button', { name: '应用服务端错误' }));
  expect(screen.getByRole('alert', { name: '表单校验' })).toHaveTextContent('请先保存 SMTP 配置并成功发送测试邮件');
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('alert').closest('form')).toBeNull();
});

it('uses the existing slot and suppresses a redundant root message when a field matches', async () => {
  render(<Harness onSubmit={vi.fn()} serverError={new AppError('INVALID_INPUT', 'Invalid', '', { $form: 'Check inputs', recipient: 'Invalid recipient' })} />);
  const input = screen.getByLabelText('测试邮箱');
  const slot = input.parentElement!.querySelector('[data-field-feedback]');
  expect(slot).toBeEmptyDOMElement();
  await userEvent.click(screen.getByRole('button', { name: '应用服务端错误' }));
  expect(slot).toContainElement(screen.getByRole('alert'));
  expect(input).toHaveAccessibleDescription('Invalid recipient');
  await userEvent.type(input, 'a');
  expect(slot).toBeInTheDocument();
  expect(slot).toBeEmptyDOMElement();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('surfaces a failure once when the field is absent from this step', async () => {
  render(<Harness onSubmit={vi.fn()} serverError={new AppError('INVALID_INPUT', 'Check settings', '', { other: 'Missing' })} />);
  await userEvent.click(screen.getByRole('button', { name: '应用服务端错误' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Check settings');
  expect(screen.getByRole('alert').closest('form')).toBeNull();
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

it('holds the first error row until the active press ends so the click cannot be swallowed', async () => {
  render(<Harness onSubmit={vi.fn()} />);
  const user = userEvent.setup();
  const input = screen.getByLabelText('测试邮箱');
  // A button press is already down when the field blurs: between pointerdown and
  // pointerup, exactly like the real click that first reveals a field error.
  fireEvent.pointerDown(document.body);
  await user.tab();
  await user.tab();
  await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
  // The validation error arrived mid-press: the row must not occupy layout yet.
  expect(screen.queryByText('至少 3 个字符')).toBeNull();
  fireEvent.pointerUp(document.body);
  await waitFor(() => expect(screen.getByText('至少 3 个字符')).toBeTruthy());
});

it('keeps holding the row while another press of the same gesture stays active', async () => {
  render(<Harness onSubmit={vi.fn()} />);
  const user = userEvent.setup();
  const input = screen.getByLabelText('测试邮箱');
  fireEvent.pointerDown(document.body, { pointerId: 1 });
  fireEvent.pointerDown(document.body, { pointerId: 2 });
  await user.tab();
  await user.tab();
  await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
  fireEvent.pointerUp(document.body, { pointerId: 1 });
  fireEvent.pointerCancel(document.body, { pointerId: 1 });
  expect(screen.queryByText('至少 3 个字符')).toBeNull();
  fireEvent.pointerUp(document.body, { pointerId: 2 });
  await waitFor(() => expect(screen.getByText('至少 3 个字符')).toBeTruthy());
});

it('releases held errors on window blur and does not delay keyboard validation in another form', async () => {
  const user = userEvent.setup();
  const first = render(<Harness onSubmit={vi.fn()} />);
  const input = screen.getByLabelText('测试邮箱');
  input.focus();
  fireEvent.pointerDown(document.body, { pointerId: 3 });
  await user.tab();
  await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.blur(window);
  expect(screen.getByRole('alert')).toBeVisible();
  first.unmount();
  fireEvent.focus(window);
  render(<Harness onSubmit={vi.fn()} />);
  screen.getByLabelText('测试邮箱').focus();
  await user.tab();
  expect(await screen.findByRole('alert')).toBeVisible();
});

it('reveals the first error row immediately when the blur comes from the keyboard', async () => {
  render(<Harness onSubmit={vi.fn()} />);
  const user = userEvent.setup();
  const input = screen.getByLabelText('测试邮箱');
  input.focus();
  await user.tab();
  await user.tab();
  await waitFor(() => expect(screen.getByText('至少 3 个字符')).toBeTruthy());
});

it('delivers the press that triggers the first blur error and reveals the row afterwards', async () => {
  const submit = vi.fn();
  render(<Harness onSubmit={submit} />);
  const user = userEvent.setup({ delay: 20 });
  const input = screen.getByLabelText('测试邮箱');
  input.focus();
  // The press itself blurs the field; whether the async validation resolves
  // mid-press or after the click, the click must reach the button — its target
  // was bound by the unchanged down/up layout — so submit validation runs and
  // blocks the transport, and the row is visible once the action completes.
  await user.click(screen.getByRole('button', { name: '保存' }));
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByText('至少 3 个字符')).toBeTruthy();
});
