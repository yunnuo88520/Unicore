// Author: yunnuo <ymz@ebox.vip>
// Description: Calendar wording shares host injection, explicit locale and live catalog updates.
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale, setTranslator } from '../i18n';
import { useCalendarI18n } from './messages';
afterEach(() => { act(() => { setLocale('zh-CN'); setTranslator(key => key); }); });
function Labels({ locale }: { locale?: string }) {
  const { t } = useCalendarI18n(locale);
  return <span>{t('Previous month')}</span>;
}
it('uses host translations and updates mounted calendars after translator replacement', () => {
  setLocale('zh-CN');
  render(<Labels />);
  expect(screen.getByText('上个月')).toBeInTheDocument();
  act(() => setTranslator((source, _params, locale) => source === '上个月' ? locale === 'en' ? 'Host previous month' : '宿主上个月' : source));
  expect(screen.getByText('宿主上个月')).toBeInTheDocument();
  act(() => setLocale('en'));
  expect(screen.getByText('Host previous month')).toBeInTheDocument();
});
it('keeps standalone English fallbacks and explicit locale overrides', () => {
  setLocale('zh-CN');
  const view = render(<Labels locale="en-US" />);
  expect(screen.getByText('Previous month')).toBeInTheDocument();
  view.rerender(<Labels locale="zh-CN" />);
  expect(screen.getByText('上个月')).toBeInTheDocument();
});
