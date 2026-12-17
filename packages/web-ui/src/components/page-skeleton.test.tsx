/** Author: yunnuo <ymz@ebox.vip> */
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PageTitleTarget } from '@unicore/ui';
import { PageLoader, pageSkeletonForPage, pageSkeletonForPath, pageWidthForPath } from './page-loader';
import { registerUiModule } from '../module-registry';
import { pageOwnsHeading } from '../routes';

afterEach(() => {
  vi.useRealTimers();
});

it.each([
  ['/', 'dashboard'],
  ['/workspace', 'dashboard'],
  ['/users', 'list'],
  ['/note-management', 'list'],
  ['/notes', 'cards'],
  ['/site', 'form'],
  ['/monitor', 'dashboard'],
  ['/monitor-resources', 'cards'],
  ['/monitor-services', 'cards'],
  ['/monitor-events', 'list'],
  ['/menus', 'list'],
  ['/dictionaries', 'detail'],
  ['/files', 'list'],
  ['/api-docs', 'detail'],
] as const)('registers %s with the %s skeleton', (path, variant) => {
  expect(pageSkeletonForPath(path)).toBe(variant);
});

it('normalizes page keys and reads module-declared route skeleton & width', () => {
  expect(pageSkeletonForPage('users')).toBe('list');
  expect(pageSkeletonForPage('unknown')).toBe('detail');
  registerUiModule({
    slug: 'skeleton-test-module',
    routes: {
      'custom-report': { label: '报表', title: '报表', description: '自定义模块页', skeleton: 'dashboard', width: 'wide' },
    },
  });
  expect(pageSkeletonForPath('/custom-report')).toBe('dashboard');
  expect(pageWidthForPath('/custom-report')).toBe('wide');
});

it('shares page heading ownership with the shell', () => {
  expect(pageOwnsHeading('roles')).toBe(true);
  expect(pageOwnsHeading('dictionaries')).toBe(true);
  expect(pageOwnsHeading('api-docs')).toBe(false);
  expect(pageOwnsHeading('site')).toBe(true);
  expect(pageOwnsHeading('notes')).toBe(false);
  expect(pageOwnsHeading('note-management')).toBe(false);
});

it('omits a duplicate title when the workspace shell already owns the page heading', () => {
  const { container } = render(<PageLoader variant="form" showHeading={false} />);
  expect(container.querySelector('[data-skeleton-region="page-heading"]')).not.toBeInTheDocument();
});

it('defers rendering when delayMs is set so fast transitions do not flash a skeleton', () => {
  vi.useFakeTimers();
  render(<PageLoader variant="list" delayMs={150} />);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(149); });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1); });
  expect(screen.getByRole('status')).toHaveAttribute('data-page-skeleton', 'list');
});

it('portals the heading skeleton into PageTitleTarget and aligns container width inside WorkspaceLayout', () => {
  const topbarSlot = document.createElement('div');
  document.body.appendChild(topbarSlot);
  const { container } = render(
    <PageTitleTarget.Provider value={topbarSlot}>
      <PageLoader variant="form" width={pageWidthForPath('/site')} showHeading />
    </PageTitleTarget.Provider>,
  );
  expect(topbarSlot.querySelector('[data-skeleton-region="page-heading"]')).toBeInTheDocument();
  expect(container.querySelector('[data-skeleton-region="page-heading"]')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveAttribute('data-width', 'wide');
  expect(screen.getByRole('status')).toHaveClass('py-0');
  topbarSlot.remove();
});

it.each([
  ['dashboard', 'dashboard-metrics'],
  ['list', 'list-table'],
  ['cards', 'card-grid'],
  ['form', 'form-fields'],
  ['detail', 'detail-body'],
] as const)('renders a distinct %s page outline', (variant, region) => {
  const { container } = render(<PageLoader variant={variant} />);
  expect(screen.getByRole('status')).toHaveAttribute('data-page-skeleton', variant);
  expect(container.querySelector(`[data-skeleton-region="${region}"]`)).toBeInTheDocument();
});
