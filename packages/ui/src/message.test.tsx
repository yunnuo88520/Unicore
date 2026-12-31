// Author: yunnuo <ymz@ebox.vip>
// Description: Package-level message API, semantic roles, replacement and provider cleanup.
import { ConfirmDialog } from './dialog';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DialogFeedback, FloatingError, message, MessageProvider, useMessage, type MessageAPI, type MessageType } from './message';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

function mountMessages(props: { max?: number } = {}) {
  let api: MessageAPI;
  function Consumer() { api = useMessage(); return <span>Application</span>; }
  const view = render(<MessageProvider {...props}><Consumer /></MessageProvider>);
  return { ...view, api: api! };
}

it.each([
  ['primary', 'status', 'text-accent', 'bg-surface', 'border-primary-line'],
  ['success', 'status', 'text-success', 'bg-surface', 'border-success-line'],
  ['info', 'status', 'text-info', 'bg-surface', 'border-info-line'],
  ['warning', 'alert', 'text-warning', 'bg-surface', 'border-warning-line'],
  ['error', 'alert', 'text-danger', 'bg-surface', 'border-danger-line'],
] as const)('announces %s with the appropriate role and semantic surface', (type, role, tone, surface, line) => {
  const { api, container } = mountMessages();
  act(() => { api[type]('Operation result'); });
  const notification = screen.getByRole(role);
  expect(notification).toHaveTextContent('Operation result');
  expect(notification.closest('[data-message-type]')).toHaveAttribute('data-message-type', type);
  expect(notification).toHaveAttribute('aria-atomic', 'true');
  expect(notification.closest('[data-message-type]')).toHaveClass(tone, surface, line);
  expect(screen.getByRole('region')).toContainElement(notification);
  expect(container).not.toContainElement(notification);
});

it('defaults open to info and expires at exactly three seconds', () => {
  const { api } = mountMessages();
  let id = '';
  act(() => { id = api.open({ content: 'Saved' }); });
  expect(id).not.toBe('');
  expect(screen.getByRole('status').closest('[data-message-type]')).toHaveAttribute('data-message-type', 'info');
  act(() => vi.advanceTimersByTime(2999));
  expect(screen.getByText('Saved')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText('Saved')).not.toBeInTheDocument();
});

it('replaces an explicit id and resets its deadline without removing another message', () => {
  const { api } = mountMessages();
  act(() => {
    api.open({ id: 'record', content: 'First', duration: 1000 });
    api.open({ id: 'other', content: 'Independent', duration: 5000 });
  });
  act(() => vi.advanceTimersByTime(800));
  act(() => { expect(api.open({ id: 'record', content: 'Updated', duration: 2000 })).toBe('record'); });
  expect(screen.queryByText('First')).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1999));
  expect(screen.getAllByText('Updated')).toHaveLength(1);
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText('Updated')).not.toBeInTheDocument();
  expect(screen.getByText('Independent')).toBeInTheDocument();
});

it('stacks same-type shortcuts independently and preserves other tones', () => {
  const { api } = mountMessages();
  act(() => { api.success('First'); api.success('Latest'); api.error('Failure'); });
  expect(screen.getByText('First')).toBeInTheDocument();
  expect(screen.getByText('Latest')).toBeInTheDocument();
  expect(screen.getByText('Failure')).toBeInTheDocument();
  expect(screen.getByRole('region').querySelectorAll('[data-message-type]')).toHaveLength(3);
});

it('drops the oldest message when an explicit max bounds the stack', () => {
  const { api } = mountMessages({ max: 2 });
  act(() => {
    api.open({ content: 'First' });
    api.open({ content: 'Second' });
    api.open({ content: 'Third' });
  });
  expect(screen.queryByText('First')).not.toBeInTheDocument();
  expect(screen.getByText('Second')).toBeInTheDocument();
  expect(screen.getByText('Third')).toBeInTheDocument();
  expect(screen.getByRole('region').querySelectorAll('[data-message-type]')).toHaveLength(2);
});

it('appends all five tones in call order when max is five', () => {
  const { api } = mountMessages({ max: 5 });
  const tones: MessageType[] = ['primary', 'success', 'warning', 'info', 'error'];
  act(() => { tones.forEach(type => api[type](`${type} result`)); });
  expect(Array.from(screen.getByRole('region').querySelectorAll('[data-message-type]')).map(node => node.getAttribute('data-message-type'))).toEqual(tones);
  expect(screen.getAllByRole('status')).toHaveLength(3);
  expect(screen.getAllByRole('alert')).toHaveLength(2);
});

it('dismisses only the requested message through destroy or its close button', () => {
  const { api } = mountMessages();
  act(() => {
    api.open({ id: 'first', content: 'First' });
    api.open({ id: 'second', content: 'Second' });
  });
  act(() => { api.destroy('unknown'); api.destroy('first'); });
  expect(screen.queryByText('First')).not.toBeInTheDocument();
  expect(screen.getByText('Second')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '关闭消息' }));
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(vi.getTimerCount()).toBe(0);
});

it('forwards the static API while mounted and drops calls before mount and after unmount', () => {
  expect(message.info('Before mount')).toBe('');
  const { unmount } = mountMessages();
  let id = '';
  act(() => { id = message.open({ content: <strong>Caller-owned content</strong>, duration: 5000 }); });
  expect(screen.getByText('Caller-owned content').tagName).toBe('STRONG');
  act(() => { message.destroy(id); message.warning('Static warning'); });
  expect(screen.queryByText('Caller-owned content')).not.toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Static warning');
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  const types: MessageType[] = ['primary', 'success', 'warning', 'info', 'error'];
  for (const type of types) expect(message[type]('After unmount')).toBe('');
  expect(message.open({ content: 'After unmount' })).toBe('');
  message.destroy(id);
  expect(vi.getTimerCount()).toBe(0);
});

it('requires a provider for the hook', () => {
  function Unwrapped() { useMessage(); return null; }
  expect(() => render(<Unwrapped />)).toThrow('useMessage requires MessageProvider');
});

it('replaces identical errors across ids and restarts the lifetime', () => {
  const { api } = mountMessages();
  act(() => { api.open({ type: 'error', id: 'one', content: 'Offline' }); });
  act(() => vi.advanceTimersByTime(2000));
  act(() => { api.open({ type: 'error', id: 'two', content: 'Offline' }); });
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  act(() => vi.advanceTimersByTime(2999));
  expect(screen.getByRole('alert')).toHaveTextContent('Offline');
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps the recovery action outside the form and restores it after a newer failure', () => {
  function Editor({ offline = false }) {
    return <div role="dialog"><DialogFeedback><form>
      <FloatingError action={<button type="button">Reload</button>}>Conflict</FloatingError>
      {offline && <FloatingError>Offline</FloatingError>}
      <input />
    </form></DialogFeedback></div>;
  }
  const view = render(<Editor />);
  expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'));
  expect(screen.getByRole('alert').closest('form')).toBeNull();
  expect(screen.getByRole('textbox').matches(':first-child')).toBe(true);
  view.rerender(<Editor offline />);
  expect(screen.getByRole('alert')).toHaveTextContent('Offline');
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.getByRole('alert')).toHaveTextContent('Conflict');
  expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
});

it('coalesces repeated success feedback and bounds the default stack to three', () => {
  const { api } = mountMessages();
  act(() => { api.success('Saved'); api.success('Saved'); });
  expect(screen.getAllByText('Saved')).toHaveLength(1);
  act(() => { api.info('Second'); api.info('Third'); api.info('Fourth'); });
  expect(screen.queryByText('Saved')).toBeNull();
  expect(screen.getAllByRole('status')).toHaveLength(3);
});

it('keeps duration zero until explicitly dismissed', () => {
  const { api } = mountMessages();
  let id = '';
  act(() => { id = api.open({ content: 'Working', duration: 0 }); });
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.getByText('Working')).toBeVisible();
  act(() => api.destroy(id));
  expect(screen.queryByText('Working')).toBeNull();
});

it('pauses over a message and resumes the remaining lifetime', () => {
  const { api } = mountMessages();
  act(() => api.info('Details'));
  act(() => vi.advanceTimersByTime(2000));
  const notice = screen.getByText('Details').closest('[data-message-type]')!;
  fireEvent.pointerEnter(notice);
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByText('Details')).toBeVisible();
  fireEvent.pointerLeave(notice);
  act(() => vi.advanceTimersByTime(999));
  expect(screen.getByText('Details')).toBeVisible();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText('Details')).toBeNull();
});

it('pauses on keyboard focus and window blur without losing the remaining lifetime', () => {
  const { api } = mountMessages();
  act(() => api.warning('Read this'));
  act(() => vi.advanceTimersByTime(2000));
  const close = screen.getByRole('button', { name: '关闭消息' });
  fireEvent.focus(close);
  act(() => vi.advanceTimersByTime(10000));
  fireEvent.blur(close, { relatedTarget: document.body });
  fireEvent(window, new Event('blur'));
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByText('Read this')).toBeVisible();
  fireEvent(window, new Event('focus'));
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.queryByText('Read this')).toBeNull();
});

it('delivers imperative failures inside the active dialog and preserves successful results after close', () => {
  let api: MessageAPI;
  function Parent({ open }: { open: boolean }) {
    api = useMessage();
    return open && <div role="alertdialog"><DialogFeedback><button>Confirm</button></DialogFeedback></div>;
  }
  const view = render(<MessageProvider><Parent open /></MessageProvider>);
  act(() => api.error('Refused'));
  expect(screen.getByRole('alertdialog')).toContainElement(screen.getByRole('alert'));
  expect(within(screen.getByRole('alert')).queryByRole('button')).toBeNull();
  act(() => api.success('Saved'));
  view.rerender(<MessageProvider><Parent open={false} /></MessageProvider>);
  expect(screen.queryByText('Refused')).toBeNull();
  expect(screen.getByText('Saved')).toBeVisible();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.queryByText('Saved')).toBeNull();
});

it('deduplicates fallback and declarative failures and keeps updated recovery callbacks', () => {
  const retry = vi.fn();
  const updated = vi.fn();
  let api: MessageAPI;
  function Editor({ onRetry }: { onRetry: () => void }) {
    api = useMessage();
    return <div role="dialog"><DialogFeedback><form><FloatingError action={<button type="button" onClick={onRetry}>Retry</button>}>Offline</FloatingError><input /></form></DialogFeedback></div>;
  }
  const view = render(<MessageProvider><Editor onRetry={retry} /></MessageProvider>);
  act(() => api.error('Offline'));
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Retry' }).closest('[role="alert"]')).toBeNull();
  view.rerender(<MessageProvider><Editor onRetry={updated} /></MessageProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(retry).not.toHaveBeenCalled();
  expect(updated).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
});

it('restores parent feedback after a nested confirmation closes', () => {
  function Surface({ nested = false }) {
    return <MessageProvider><div role="dialog"><DialogFeedback>
      <FloatingError action={<button>Reload</button>}>Draft conflict</FloatingError>
      {nested && <div role="alertdialog"><DialogFeedback><FloatingError>Reload failed</FloatingError></DialogFeedback></div>}
    </DialogFeedback></div></MessageProvider>;
  }
  const view = render(<Surface />);
  expect(screen.getByRole('alert')).toHaveTextContent('Draft conflict');
  view.rerender(<Surface nested />);
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('alertdialog')).toContainElement(screen.getByRole('alert'));
  view.rerender(<Surface />);
  expect(screen.getByRole('alert')).toHaveTextContent('Draft conflict');
});


it('dismisses a focused message with Escape without canceling its Radix confirmation', () => {
  const cancel = vi.fn();
  let api: MessageAPI;
  function Parent() {
    api = useMessage();
    return <ConfirmDialog title="Delete" confirmLabel="Confirm" cancelLabel="Cancel" onConfirm={() => {}} onCancel={cancel} />;
  }
  render(<MessageProvider><Parent /></MessageProvider>);
  act(() => api.error('Refused'));
  const close = screen.getByRole('button', { name: '关闭消息' });
  act(() => close.focus());
  fireEvent.keyDown(close, { key: 'Escape', code: 'Escape' });
  expect(cancel).not.toHaveBeenCalled();
  expect(screen.getByRole('alertdialog')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
});


it('reapplies deduplication when a successful result leaves a closed modal', () => {
  let api: MessageAPI;
  function Parent({ open = false }) {
    api = useMessage();
    return open && <div role="dialog"><DialogFeedback><input /></DialogFeedback></div>;
  }
  const view = render(<MessageProvider><Parent /></MessageProvider>);
  act(() => api.success('Saved'));
  view.rerender(<MessageProvider><Parent open /></MessageProvider>);
  act(() => api.success('Saved'));
  view.rerender(<MessageProvider><Parent /></MessageProvider>);
  expect(screen.getAllByText('Saved')).toHaveLength(1);
});

it('updates the queue capacity when the provider configuration changes', () => {
  let api: MessageAPI;
  function Parent() { api = useMessage(); return null; }
  const view = render(<MessageProvider max={5}><Parent /></MessageProvider>);
  act(() => { api.info('First'); api.info('Second'); api.info('Third'); });
  view.rerender(<MessageProvider max={2}><Parent /></MessageProvider>);
  expect(screen.queryByText('First')).toBeNull();
  expect(screen.getAllByRole('status')).toHaveLength(2);
});

it('resumes auto-dismiss when a hovered or focused toast is hidden by a modal and restored', () => {
  let api: MessageAPI;
  function Parent({ open = false }) {
    api = useMessage();
    return open ? <div role="dialog"><DialogFeedback><input /></DialogFeedback></div> : null;
  }
  const view = render(<MessageProvider><Parent /></MessageProvider>);
  act(() => api.success('Saved'));
  const notice = screen.getByRole('status').closest('[data-message-type]')!;
  fireEvent.pointerEnter(notice, { pointerType: 'mouse' });
  act(() => screen.getByRole('button', { name: '关闭消息' }).focus());
  // Opening a modal unmounts the hidden root notice without firing pointerLeave/blur.
  view.rerender(<MessageProvider><Parent open /></MessageProvider>);
  expect(screen.queryByText('Saved')).toBeNull();
  view.rerender(<MessageProvider><Parent open={false} /></MessageProvider>);
  expect(screen.getByText('Saved')).toBeVisible();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.queryByText('Saved')).toBeNull();
});
