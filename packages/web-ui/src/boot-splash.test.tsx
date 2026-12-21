// Author: yunnuo <ymz@ebox.vip>
// Description: Verify single-splash handoff: #boot stays active until BootReady commits, then fades out and removes cleanly.
import { act, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BootReady, dismissBootSplash, hasActiveBootSplash } from './boot-splash';

afterEach(() => {
  document.getElementById('boot')?.remove();
  vi.useRealTimers();
});

function mountBootOverlay() {
  const el = document.createElement('div');
  el.id = 'boot';
  document.body.appendChild(el);
  return el;
}

it('reports inactive when no #boot element exists in the document', () => {
  expect(hasActiveBootSplash()).toBe(false);
  expect(() => dismissBootSplash()).not.toThrow();
});

it('fades out and removes #boot once BootReady commits', () => {
  vi.useFakeTimers();
  const el = mountBootOverlay();
  expect(hasActiveBootSplash()).toBe(true);

  render(<BootReady />);

  expect(hasActiveBootSplash()).toBe(false);
  expect(el.classList.contains('boot-out')).toBe(true);
  expect(el.getAttribute('aria-hidden')).toBe('true');
  expect(el.isConnected).toBe(true);

  act(() => { vi.advanceTimersByTime(240); });
  expect(el.isConnected).toBe(false);
});
