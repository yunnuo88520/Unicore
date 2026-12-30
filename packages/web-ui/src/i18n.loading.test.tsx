// Author: yunnuo <ymz@ebox.vip>
// Description: Cold catalogs, module overrides and late dictionary arrivals preserve mounted state.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const dictionary = vi.hoisted(() => ({ loads: 0, ready: undefined as (() => void) | undefined }));
vi.mock('./locales/en.json', async () => {
  dictionary.loads += 1;
  await new Promise<void>(resolve => { dictionary.ready = resolve; });
  return { default: { '测试词条': 'Test message', '至少 {{count}} 个字符': 'At least {{count}} characters' } };
});
afterEach(() => localStorage.clear());

it('does not load English for Chinese, then rerenders web and shared UI when the dictionary arrives', async () => {
  const { loadMessages, registerMessages, setLocale, t, useI18n } = await import('./i18n');
  const { useI18n: useUiI18n } = await import('@unicore/ui/i18n');
  function SharedLabel() { const { t } = useUiI18n(); return <span>{t('测试词条')}</span>; }
  function View() {
    const { t } = useI18n();
    return <><label>{t('测试词条')}<input aria-label="draft" defaultValue="" /></label><SharedLabel /></>;
  }
  render(<View />);
  expect(dictionary.loads).toBe(0);
  expect(screen.getAllByText('测试词条')).toHaveLength(2);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'unsaved draft' } });
  let pending!: Promise<void>;
  act(() => { setLocale('en'); pending = loadMessages('en'); });
  await waitFor(() => expect(dictionary.loads).toBe(1));
  expect(loadMessages('en')).toBe(pending);
  // An application can register/override wording before the built-in catalog arrives.
  act(() => registerMessages('en', { '业务词条': 'Module wording', '至少 {{count}} 个字符': 'Module minimum {{count}} characters' }));
  await act(async () => { dictionary.ready?.(); await pending; });
  expect(screen.getAllByText('Test message')).toHaveLength(2);
  expect(screen.getByRole('textbox')).toHaveValue('unsaved draft');
  expect(t('业务词条')).toBe('Module wording');
  expect(t('toString')).toBe('toString');
  expect(t('至少 7 个字符')).toBe('Module minimum 7 characters');
  act(() => registerMessages('en', { '测试词条': 'Application wording' }));
  expect(screen.getAllByText('Application wording')).toHaveLength(2);
  act(() => { void setLocale('zh-CN'); registerMessages('zh-CN', { '测试词条': '应用词条' }); });
  expect(screen.getAllByText('应用词条')).toHaveLength(2);
});

it('loads a persisted English preference on initialization', async () => {
  vi.resetModules();
  localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en' }));
  const { loadMessages, currentLocale, t } = await import('./i18n');
  await act(async () => { dictionary.ready?.(); await loadMessages('en'); });
  expect(currentLocale()).toBe('en');
  expect(t('测试词条')).toBe('Test message');
});
