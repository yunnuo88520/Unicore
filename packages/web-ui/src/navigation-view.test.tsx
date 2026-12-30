// Author: yunnuo <ymz@ebox.vip>
// Description: Session replacement resets directory state while rerenders preserve the current account's toggles.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { Circle } from 'lucide-react';
import { MessageProvider } from '@unicore/ui';
import type { AppClient, SessionEvent } from '@unicore/sdk';
import { NavigationTree } from './navigation-view';
import type { NavEntry, Navigation } from './navigation';
import { SessionBoundary } from './session';

const directory: NavEntry = { id: 'shared-directory', type: 'directory', label: 'Directory', icon: Circle, openMode: 'same_tab', badgeText: '', badgeColor: '', badgeDot: false, disabled: false, children: [] };
const navigation: Navigation = { sections: [{ id: 'business', title: 'Business', showTitle: false, entries: [directory] }] };

it('does not reuse another account directory expansion after a session generation changes', async () => {
  let changed: (event: SessionEvent) => void = () => {};
  const client = { transport: 'http', subscribeSession: (listener: typeof changed) => { changed = listener; return () => {}; } } as unknown as AppClient;
  const view = <MessageProvider><SessionBoundary client={client}>{() => <NavigationTree navigation={navigation} page="overview" rail={false} onNavigate={() => {}} onExpand={() => {}} />}</SessionBoundary></MessageProvider>;
  const { rerender } = render(view);
  const button = screen.getByRole('button', { name: 'Directory' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  rerender(view);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  await act(async () => changed('authenticated'));
  expect(screen.getByRole('button', { name: 'Directory' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('button', { name: 'Directory' })).not.toBe(button);
});
