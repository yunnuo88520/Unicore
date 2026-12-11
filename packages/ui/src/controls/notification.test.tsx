// Author: yunnuo <ymz@ebox.vip>
// Description: Rich notification statuses, action descriptors, avatar presence, auto-close and viewport placement.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Notification, NotificationViewport } from './notification';

afterEach(() => vi.useRealTimers());

it('renders semantic status, timestamp, custom icon, actions and caller-owned close', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  function CustomIcon({ className }: { className?: string }) {
    return <span data-testid="custom-icon" className={className} />;
  }
  render(<Notification status="success" icon={CustomIcon} title="Changes saved" description="Workspace settings updated." timestamp="just now"
    actions={[{ id: 'later', label: 'Later' }, { id: 'download', label: 'Download', variant: 'primary' }]} onDismiss={dismiss} />);
  const notification = screen.getByRole('status');
  expect(notification).toHaveAttribute('data-notification-status', 'success');
  expect(notification).toHaveTextContent('Changes saved');
  expect(notification).toHaveTextContent('Workspace settings updated.');
  expect(notification).toHaveTextContent('just now');
  expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download' })).toHaveClass('text-on-primary');
  fireEvent.click(screen.getByRole('button', { name: /Dismiss notification|关闭通知/ }));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(150));
  expect(dismiss).toHaveBeenCalledOnce();
});

it('maps legacy tone, announces urgent errors and renders avatar presence with initials fallback', () => {
  render(<><Notification tone="danger" title="Upload failed" description="Check the file size." />
    <Notification status="information" avatar={{ alt: 'Livia Saris', initials: 'LS', presence: 'busy' }} title="Livia Saris" description="Mentioned you." /></>);
  const alerts = screen.getAllByRole('alert');
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toHaveAttribute('data-notification-status', 'error');
  const avatar = screen.getByRole('img', { name: 'Livia Saris' });
  expect(avatar).toHaveTextContent('LS');
  expect(screen.getByText(/Busy|忙碌/)).toBeInTheDocument();
});

it('runs an auto-close deadline and exposes a countdown bar', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  render(<Notification title="Backup ready" autoDismissDuration={1000} onDismiss={dismiss} />);
  const bar = document.querySelector<HTMLElement>('[data-notification-countdown]');
  expect(bar).not.toBeNull();
  expect(bar!.style.width).toBe('100%');
  act(() => vi.advanceTimersByTime(32));
  expect(bar!.style.width).toBe('0%');
  act(() => vi.advanceTimersByTime(967));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(151));
  expect(dismiss).toHaveBeenCalledOnce();
});

it('portals a positioned stack and hides an empty viewport', () => {
  const { container } = render(<><div data-testid="host"><NotificationViewport position="bottom-left"><Notification title="Saved" /></NotificationViewport></div>
    <NotificationViewport position="top-center" /></>);
  const region = screen.getByRole('region');
  expect(region).toHaveAttribute('data-notification-position', 'bottom-left');
  expect(region).toHaveClass('bottom-3', 'start-3');
  expect(container).not.toContainElement(region);
  expect(within(region).getByRole('status')).toHaveTextContent('Saved');
  expect(screen.getAllByRole('region')).toHaveLength(1);
});
