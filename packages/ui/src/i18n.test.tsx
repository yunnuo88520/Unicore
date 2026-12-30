// Author: yunnuo <ymz@ebox.vip>
// Description: Calendar, controls and charts share source-key injection and standalone bilingual defaults.
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLocale, setTranslator, t, translateMessage, useLocale } from './i18n';
import { useCalendarI18n } from './calendar/messages';
import { useControlI18n } from './controls/messages';
import { useChart } from './charts/shared';
import { compositeT } from './composites/messages';
afterEach(() => { act(() => { setLocale('zh-CN'); setTranslator(value => value); }); });
function Labels() {
  useLocale();
  const calendar = useCalendarI18n(), controls = useControlI18n(), chart = useChart({ title: 'Fixture' });
  return <>{[calendar.t('Previous month'), controls.t('Loading'), chart.messages.empty, compositeT('Tasks')].map((label, i) => <p key={i}>{label}</p>)}</>;
}
it('injects Chinese source keys for every UI family in English and updates mounted labels', () => {
  setLocale('en');
  render(<Labels />);
  expect(screen.getByText('Previous month')).toBeInTheDocument();
  expect(screen.getByText('Loading')).toBeInTheDocument();
  expect(screen.getByText('No chart data')).toBeInTheDocument();
  const messages: Record<string, string> = { '上个月': 'Custom previous', '加载中': 'Custom loading', '暂无图表数据': 'Custom chart', '任务': 'Custom tasks' };
  act(() => setTranslator(source => messages[source] ?? source));
  for (const label of Object.values(messages)) expect(screen.getByText(label)).toBeInTheDocument();
  act(() => { setTranslator(value => value); setLocale('zh-CN'); });
  for (const label of Object.keys(messages)) expect(screen.getByText(label)).toBeInTheDocument();
});

it.each(['en', 'zh-CN'])('preserves literal interpolation tokens in host-translated data for %s', locale => {
  const source = '名称 {{name}}';
  setTranslator((key, parameters, requestedLocale) => {
    const text = requestedLocale === 'en' ? 'Name {{name}}' : key;
    return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(parameters?.[name] ?? `{{${name}}}`));
  });
  const parameters = { name: '{{secret}}', secret: 'must stay literal' };
  expect(t(source, parameters, locale)).toBe(locale === 'en' ? 'Name {{secret}}' : '名称 {{secret}}');
  expect(translateMessage(source, 'Name {{name}}', parameters, locale)).toBe(locale === 'en' ? 'Name {{secret}}' : '名称 {{secret}}');
});

it('interpolates identity translators and standalone defaults once', () => {
  setTranslator(value => value);
  const parameters = { name: '{{secret}}', secret: 'must stay literal' };
  expect(t('名称 {{name}}', parameters)).toBe('名称 {{secret}}');
  expect(translateMessage('名称 {{name}}', 'Name {{name}}', parameters, 'en')).toBe('Name {{secret}}');
});
