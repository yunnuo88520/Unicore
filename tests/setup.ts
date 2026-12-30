// Author: yunnuo <ymz@ebox.vip>
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, expect } from 'vitest';

afterEach(() => cleanup());
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
// Shared tables, grids and Radix overlays measure content through this browser API.
// jsdom has no layout engine; tests that assert resizing supply their own observer.
class ResizeObserverStub implements ResizeObserver { observe() {} unobserve() {} disconnect() {} }
if (typeof globalThis.ResizeObserver === 'undefined') {
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, writable: true, value: ResizeObserverStub });
}
// Radix Select drives opening through pointer capture; jsdom implements neither it nor scrolling.
Object.defineProperty(window.HTMLElement.prototype, 'scrollIntoView', { writable: true, value: () => {} });
Object.defineProperty(window.Element.prototype, 'hasPointerCapture', { writable: true, value: () => false });
Object.defineProperty(window.Element.prototype, 'releasePointerCapture', { writable: true, value: () => {} });


// Vitest aliases window to the worker global. Use the real jsdom storage when Node exposes Web Storage too.
const browserWindow = (globalThis as typeof globalThis & { jsdom: { window: Window } }).jsdom.window;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: browserWindow.localStorage });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: browserWindow.sessionStorage });

// Existing page fixtures assert settled translations. Loader-specific tests exercise the cold catalog separately.
beforeAll(async () => {
  const path = (expect.getState().testPath ?? '').replaceAll('\\', '/');
  if (path.includes('/packages/web-ui/') && !path.endsWith('/i18n.loading.test.tsx')) {
    const { loadMessages } = await import('../packages/web-ui/src/i18n');
    await loadMessages('en');
  }
});
