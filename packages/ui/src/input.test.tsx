// Author: yunnuo <ymz@ebox.vip>
// Description: Input family renders native semantics with shared control styling.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ControlLabelProvider, controlVariants, Input, Label, NativeSelect, Textarea } from './input';

it('keeps invalid floating captions neutral and announces only opted-in counters', () => {
  const { container } = render(<><Input label="Account" aria-invalid maxLength={10} /><Input label="Name" showCount defaultValue="123" maxLength={5} /><Textarea label="Notes" aria-invalid maxLength={10} aria-describedby="help" /></>);
  for (const label of container.querySelectorAll('label')) expect(label.className).not.toContain('text-danger');
  expect(screen.getByLabelText('Account')).not.toHaveAttribute('aria-describedby');
  expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('3 / 5');
  const notes = screen.getByLabelText('Notes');
  fireEvent.change(notes, { target: { value: '123456789' } });
  expect(notes.getAttribute('aria-describedby')).toBe(`help ${notes.id}-count`);
  expect(screen.getByText('9 / 10')).toHaveClass('text-warning', 'text-sm', 'text-end');
  expect(screen.getByText('9 / 10')).toHaveAttribute('aria-live', 'polite');
});

it('input forwards value and type to the native element', () => {
  render(<Input value="文本" type="email" onChange={() => {}} aria-label="邮箱" />);
  const input = screen.getByLabelText('邮箱');
  expect(input).toHaveAttribute('type', 'email');
  expect(input).toHaveValue('文本');
});

it('textarea and native select stay controllable', () => {
  render(<>
    <Textarea value="多行" onChange={() => {}} aria-label="备注" />
    <NativeSelect value="b" onChange={() => {}} aria-label="选项">
      <option value="a">A</option>
      <option value="b">B</option>
    </NativeSelect>
  </>);
  expect(screen.getByLabelText('备注')).toHaveValue('多行');
  expect(screen.getByLabelText('选项')).toHaveValue('b');
});

it('label associates through htmlFor', () => {
  render(<><Label htmlFor="name">名称</Label><Input id="name" /></>);
  expect(screen.getByLabelText('名称')).toBeInTheDocument();
});

it('keeps required marks out of floating field names', () => {
  render(<><Input label="名称" required /><Textarea label="说明" required /></>);
  expect(screen.getByLabelText('名称')).toHaveAccessibleName('名称');
  expect(screen.getByLabelText('说明')).toHaveAccessibleName('说明');
  expect(screen.getByRole('textbox', { name: '名称' })).toBeRequired();
  expect(screen.getByRole('textbox', { name: '说明' })).toBeRequired();
});

it('preserves a host label without duplicating its identifier', () => {
  render(<><span id="host-label">外部名称</span><Input id="host" label="框内名称" aria-labelledby="host-label" /></>);
  expect(screen.getByRole('textbox')).toHaveAccessibleName('外部名称');
  expect(document.querySelectorAll('[id="host-label"]')).toHaveLength(1);
});

it('exports the control surface through cva for composition', () => {
  expect(controlVariants().split(' ')).toEqual(expect.arrayContaining([
    'border-line-strong', 'bg-surface', 'focus-visible:border-focus', 'focus-visible:ring-focus/15',
    'aria-invalid:border-danger', 'aria-invalid:ring-danger/15', 'motion-reduce:transition-none',
  ]));
});

it('keeps aria-label-only textareas visually unlabelled', () => {
  render(<Textarea aria-label="备注" />);
  expect(screen.getByRole('textbox', { name: '备注' })).toBeInTheDocument();
  expect(document.querySelector('label')).not.toBeInTheDocument();
});

it('uses compact stacked labels when provided by a drawer surface', () => {
  render(<ControlLabelProvider layout="stacked"><Input label="名称" /><Textarea label="说明" /></ControlLabelProvider>);
  expect(screen.getByRole('textbox', { name: '名称' })).toHaveClass('h-9');
  expect(screen.getByRole('textbox', { name: '名称' })).not.toHaveAttribute('placeholder', ' ');
  expect(screen.getByRole('textbox', { name: '说明' })).toBeInTheDocument();
  expect(document.querySelectorAll('label')).toHaveLength(2);
});

it('keeps examples available after a floating label moves out of the field', () => {
  render(<><Input label="Email" leadingIcon={<span>@</span>} placeholder="user@example.test" /><Textarea label="Notes" placeholder="Example" /></>);
  expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('placeholder', 'user@example.test');
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveAttribute('placeholder', 'Example');
});

it('hides the native WebView2 password reveal so only the shared eye button shows', () => {
  render(<>
    <Input label="密码" type="password" />
    <Input label="用户名" type="text" />
  </>);
  expect(screen.getByLabelText('密码')).toHaveClass('[&::-ms-reveal]:hidden');
  expect(screen.getByLabelText('用户名')).not.toHaveClass('[&::-ms-reveal]:hidden');
});

it('keeps a real label and preserves a new password while toggling visibility', async () => {
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup();
  render(<Input label="新密码" type="password" autoComplete="new-password" />);
  const input = screen.getByLabelText('新密码');
  const eye = screen.getByRole('button', { name: '显示新密码' });
  expect(eye.querySelector('.lucide-eye-off')).toBeInTheDocument();
  expect(eye).toHaveAttribute('aria-controls', input.id);
  expect(eye).toHaveAttribute('title', '显示新密码');
  await user.type(input, 'A-strong-password-2048');
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '4');
  await user.click(screen.getByRole('button', { name: '显示新密码' }));
  expect(input).toHaveAttribute('type', 'text');
  expect(eye.querySelector('.lucide-eye')).toBeInTheDocument();
  expect(eye).toHaveAttribute('title', '隐藏新密码');
  expect(input).toHaveValue('A-strong-password-2048');
  expect(input).toHaveFocus();
  expect(document.querySelector(`label[for="${input.id}"]`)).toHaveTextContent('新密码');
  await user.click(screen.getByRole('button', { name: '隐藏新密码' }));
  expect(input).toHaveAttribute('type', 'password');
  expect(eye.querySelector('.lucide-eye-off')).toBeInTheDocument();
  expect(input).toHaveFocus();
});
