// Author: yunnuo <ymz@ebox.vip>
// Description: Rich notification statuses, pause-aware auto-close, accessible live regions and six-position stacks.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Notification, NotificationViewport, type NotificationPosition } from './notification';

afterEach(() => vi.useRealTimers());

it('renders semantic status, raw content, timestamp, custom icon, actions and a described caller-owned close', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  function CustomIcon({ className }: { className?: string }) {
    return <span data-testid="custom-icon" className={className} />;
  }
  render(<Notification status="success" icon={CustomIcon} title="Changes saved" description="Workspace settings updated." timestamp="just now"
    actions={[{ id: 'later', label: 'Later' }, { id: 'download', label: 'Download', variant: 'primary' }]} onDismiss={dismiss} />);
  const live = screen.getByRole('status');
  const card = screen.getByRole('group', { name: 'Changes saved' });
  expect(card).toHaveAttribute('data-notification-status', 'success');
  expect(live).toHaveTextContent('Changes saved');
  expect(live).toHaveTextContent('Workspace settings updated.');
  expect(live).not.toHaveTextContent('just now');
  expect(within(live).queryByRole('button')).not.toBeInTheDocument();
  expect(card).toHaveTextContent('just now');
  expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download' })).toHaveClass('text-on-primary');
  const close = within(card).getByRole('button', { name: /Dismiss notification|关闭通知/ });
  expect(close).toHaveAccessibleName(/Changes saved/);
  fireEvent.click(close);
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(150));
  expect(dismiss).toHaveBeenCalledOnce();
});

it('maps legacy tone, announces urgent errors without interactive content and renders avatar presence', () => {
  render(<><Notification tone="danger" title="Upload failed" description="Check the file size." />
    <Notification status="information" avatar={{ alt: 'Livia Saris', initials: 'LS', presence: 'busy' }} title="Livia Saris" description="Mentioned you." /></>);
  const alerts = screen.getAllByRole('alert');
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toHaveTextContent('Upload failed');
  expect(within(alerts[0]).queryByRole('button')).not.toBeInTheDocument();
  const avatar = screen.getByRole('img', { name: 'Livia Saris' });
  expect(avatar).toHaveTextContent('LS');
  expect(screen.getByText(/Busy|忙碌/)).toBeInTheDocument();
});

it('keeps rich titles as caller-owned content and describes generic close labels', () => {
  render(<Notification title={<span>Business record</span>} description="Server supplied content." onDismiss={() => {}} />);
  expect(screen.getByText('Business record')).toBeInTheDocument();
  const close = screen.getByRole('button', { name: /Dismiss notification|关闭通知/ });
  expect(close).toHaveAccessibleName(/^(Dismiss notification|关闭通知)$/);
  expect(close).toHaveAccessibleDescription('Business record');
});

it('runs an auto-close deadline with a pausable countdown animation', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  render(<Notification title="Backup ready" autoDismissDuration={1000} onDismiss={dismiss} />);
  const bar = document.querySelector<HTMLElement>('[data-notification-countdown]');
  expect(bar).not.toBeNull();
  expect(bar!.style.animationDuration).toBe('1000ms');
  expect(bar!.style.animationDelay).toBe('0ms');
  expect(bar!.style.animationPlayState).toBe('running');
  act(() => vi.advanceTimersByTime(999));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(150));
  expect(dismiss).toHaveBeenCalledOnce();
});

it('pauses auto-close for hover and focus, then resumes with the remaining time', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  render(<Notification title="Backup ready" autoDismissDuration={1000} onDismiss={dismiss} />);
  const card = screen.getByRole('group', { name: 'Backup ready' });
  const bar = document.querySelector<HTMLElement>('[data-notification-countdown]');
  act(() => vi.advanceTimersByTime(300));
  fireEvent.pointerEnter(card, { pointerType: 'mouse' });
  expect(bar!.style.animationPlayState).toBe('paused');
  act(() => vi.advanceTimersByTime(2000));
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.focus(within(card).getByRole('button', { name: /Dismiss notification|关闭通知/ }));
  fireEvent.pointerLeave(card);
  expect(bar!.style.animationPlayState).toBe('paused');
  act(() => vi.advanceTimersByTime(2000));
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.blur(within(card).getByRole('button', { name: /Dismiss notification|关闭通知/ }), { relatedTarget: document.body });
  expect(bar!.style.animationPlayState).toBe('running');
  act(() => vi.advanceTimersByTime(699));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(150));
  expect(dismiss).toHaveBeenCalledOnce();
});

const positions: Array<[NotificationPosition, string[]]> = [
  ['top-left', ['top-3', 'start-3']], ['top-center', ['top-3', 'left-1/2', '-translate-x-1/2']], ['top-right', ['top-3', 'end-3']],
  ['bottom-left', ['bottom-3', 'start-3']], ['bottom-center', ['bottom-3', 'left-1/2', '-translate-x-1/2']], ['bottom-right', ['bottom-3', 'end-3']],
];
it.each(positions)('portals the %s stack with a bounded scrolling layer', (position, classes) => {
  const { container } = render(<><div data-testid="host"><NotificationViewport position={position}><Notification title="Saved" /></NotificationViewport></div></>);
  const region = screen.getByRole('region');
  expect(region).toHaveAttribute('data-notification-position', position);
  expect(region).toHaveClass('z-[65]', 'max-h-[calc(100dvh-24px)]', 'overflow-y-auto', ...classes);
  expect(container).not.toContainElement(region);
  expect(within(region).getByRole('status')).toHaveTextContent('Saved');
});

it('hides an empty viewport', () => {
  render(<NotificationViewport position="top-center" />);
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
});

it('preserves reading time when the application window loses focus', () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  render(<Notification title="Background result" autoDismissDuration={3000} onDismiss={dismiss} />);
  act(() => vi.advanceTimersByTime(2000));
  fireEvent(window, new Event('blur'));
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByText('Background result')).toBeVisible();
  fireEvent(window, new Event('focus'));
  act(() => vi.advanceTimersByTime(999));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(151));
  expect(dismiss).toHaveBeenCalledTimes(1);
});
