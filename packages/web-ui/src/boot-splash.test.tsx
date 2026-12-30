// Author: yunnuo <ymz@ebox.vip>
// Description: Verify single-splash handoff: #boot stays active until BootReady commits, then fades out and removes cleanly.
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

afterEach(() => {
  document.getElementById('boot')?.remove();
  localStorage.clear();
  vi.doUnmock('./locales/en.json');
  vi.useRealTimers();
});

function mountBootOverlay() {
  const el = document.createElement('div');
  el.id = 'boot';
  document.body.appendChild(el);
  return el;
}

it('reports inactive when no #boot element exists in the document', async () => {
  const { hasActiveBootSplash, dismissBootSplash } = await import('./boot-splash');
  expect(hasActiveBootSplash()).toBe(false);
  expect(() => dismissBootSplash()).not.toThrow();
});

it('fades out and removes #boot immediately for Chinese without loading English', async () => {
  const load = vi.fn(() => new Promise(() => {}));
  vi.doMock('./locales/en.json', load);
  const { BootMessages, BootReady, hasActiveBootSplash } = await import('./boot-splash');
  vi.useFakeTimers();
  const el = mountBootOverlay();
  expect(hasActiveBootSplash()).toBe(true);

  render(<BootMessages><BootReady /></BootMessages>);
  expect(load).not.toHaveBeenCalled();

  expect(hasActiveBootSplash()).toBe(false);
  expect(el.classList.contains('boot-out')).toBe(true);
  expect(el.getAttribute('aria-hidden')).toBe('true');
  expect(el.isConnected).toBe(true);

  act(() => { vi.advanceTimersByTime(240); });
  expect(el.isConnected).toBe(false);
});

it.each(['loaded', 'failed'] as const)('retains the persisted English boot splash until the catalog has %s', async outcome => {
  localStorage.setItem('unicore.preferences.v1', JSON.stringify({ locale: 'en' }));
  let resolve!: (module: { default: Record<string, string> }) => void;
  let reject!: (error: Error) => void;
  const pending = new Promise<{ default: Record<string, string> }>((ok, fail) => { resolve = ok; reject = fail; });
  const load = vi.fn(() => pending);
  vi.doMock('./locales/en.json', load);
  const { BootMessages, BootReady, hasActiveBootSplash } = await import('./boot-splash');
  const { initialMessagesReady, t } = await import('./i18n');
  const el = mountBootOverlay();
  // This deliberately does not subscribe: cached fallback labels must first
  // render after the initial catalog settles, without a source-language frame.
  function View() { return <span data-testid="first-frame">{t('测试词条')}</span>; }
  const view = render(<BootMessages><View /><BootReady /></BootMessages>);
  await waitFor(() => expect(load).toHaveBeenCalledOnce());
  expect(hasActiveBootSplash()).toBe(true);
  expect(el).not.toHaveClass('boot-out');
  expect(view.queryByTestId('first-frame')).toBeNull();

  await act(async () => {
    if (outcome === 'loaded') resolve({ default: { '测试词条': 'Test message' } });
    else reject(new Error('offline'));
    await initialMessagesReady;
  });
  expect(t('测试词条')).toBe(outcome === 'loaded' ? 'Test message' : '测试词条');
  expect(view.getByTestId('first-frame')).toHaveTextContent(outcome === 'loaded' ? 'Test message' : '测试词条');
  expect(hasActiveBootSplash()).toBe(false);
  expect(el).toHaveClass('boot-out');
  act(() => { el.dispatchEvent(new Event('transitionend')); });
  expect(el.isConnected).toBe(false);
});
