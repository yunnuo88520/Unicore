// Author: yunnuo <ymz@ebox.vip>
import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { RequestTrendCard } from './request-trend';

it('compares recorded UTC hours without filling unobserved hours with zero', () => {
  const midnight = Date.UTC(2026, 11, 18) / 1000;
  render(<RequestTrendCard hours={[
    { hour: midnight - 23 * 3600, count: 12 },
    { hour: midnight + 3600, count: 0 },
    { hour: midnight + 2 * 3600, count: 8 },
  ]} />);
  const data = within(screen.getByRole('table', { name: '每小时请求数据' }));
  expect(data.getByRole('row', { name: '01:00 0 12' })).toBeInTheDocument();
  expect(data.getByRole('row', { name: '02:00 8 —' })).toBeInTheDocument();
  expect(data.queryByRole('rowheader', { name: '03:00' })).not.toBeInTheDocument();
});

it('states when yesterday has no samples', () => {
  render(<RequestTrendCard hours={[{ hour: Date.UTC(2026, 11, 18) / 1000, count: 0 }]} />);
  expect(screen.getByText('昨天暂无采集记录')).toBeVisible();
});
