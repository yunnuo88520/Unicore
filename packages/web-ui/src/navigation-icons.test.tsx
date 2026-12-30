// Author: yunnuo <ymz@ebox.vip>
// Description: Failed or incomplete icon chunks keep the workspace usable and allow a fresh resolution.
import { createElement } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.doUnmock('./navigation-icon-library'); });

it('falls back after a chunk failure, clears the failed cache and allows another resolution', async () => {
  vi.resetModules();
  vi.doMock('./navigation-icon-library', () => { throw new Error('chunk unavailable'); });
  const { navigationIcons, resolveNavigationIcon } = await import('./navigation-icons');
  const Glyph = resolveNavigationIcon('Telescope');
  const view = render(createElement(Glyph, { role: 'img', 'aria-label': 'Navigation icon' }));
  await waitFor(() => expect(Object.hasOwn(navigationIcons, 'Telescope')).toBe(false));
  expect(screen.getByRole('img', { name: 'Navigation icon' })).toHaveClass('lucide-circle');
  view.unmount();
  expect(resolveNavigationIcon('Telescope')).not.toBe(Glyph);
});

it('uses Circle for missing exports and inherited object properties', async () => {
  vi.resetModules();
  vi.doMock('./navigation-icon-library', () => ({ catalogIcons: {} }));
  const { resolveNavigationIcon } = await import('./navigation-icons');
  const Glyph = resolveNavigationIcon('Telescope');
  await act(async () => {
    render(createElement(Glyph, { role: 'img', 'aria-label': 'Missing glyph' }));
    await import('./navigation-icon-library');
  });
  expect(screen.getByRole('img', { name: 'Missing glyph' })).toHaveClass('lucide-circle');
  for (const name of ['toString', 'constructor', '__proto__']) expect(resolveNavigationIcon(name)).toBe(resolveNavigationIcon('Circle'));
});
