// Author: yunnuo <ymz@ebox.vip>
// Description: Shared overlay titles, interpolated close labels and breadcrumb landmarks follow live locale changes.
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Breadcrumb, Drawer, DrawerContent, FormDrawer, Modal } from '@unicore/ui';
import { setTranslator } from '@unicore/ui/i18n';
import { setLocale, t } from './i18n';

afterEach(() => { act(() => setLocale('zh-CN')); setTranslator(t); });

it.each(['modal', 'form drawer'])('translates the %s title before interpolating its close label in both languages', kind => {
  setLocale('en');
  const props = { title: '用户列表', onClose: () => {}, children: <input aria-label="Draft" defaultValue="Keep draft" /> };
  render(kind === 'modal' ? <Modal {...props} /> : <FormDrawer {...props} />);
  const input = screen.getByRole('textbox', { name: 'Draft' });
  expect(screen.getByRole('dialog', { name: 'Users' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close Users' })).toBeVisible();
  act(() => setLocale('zh-CN'));
  expect(screen.getByRole('dialog', { name: '用户列表' })).toBeVisible();
  expect(screen.getByRole('button', { name: '关闭用户列表' })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Draft' })).toBe(input);
  expect(input).toHaveValue('Keep draft');
});

it('renders an already localized drawer closeLabel without translating it again', () => {
  setLocale('en');
  const translate = vi.fn((value: string, parameters?: Record<string, unknown>) => t(value, parameters));
  setTranslator(translate);
  render(<Drawer open><DrawerContent title="用户列表" closeLabel="Localized close"><p>Body</p></DrawerContent></Drawer>);
  expect(screen.getByRole('button', { name: 'Localized close' })).toBeVisible();
  expect(translate.mock.calls.some(([key]) => key === 'Localized close')).toBe(false);
});

it('updates the breadcrumb accessible name when switching languages', () => {
  render(<Breadcrumb><span>Current</span></Breadcrumb>);
  expect(screen.getByRole('navigation', { name: '面包屑导航' })).toBeVisible();
  act(() => setLocale('en'));
  expect(screen.getByRole('navigation', { name: 'Breadcrumb navigation' })).toBeVisible();
});
