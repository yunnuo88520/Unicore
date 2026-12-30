// Author: yunnuo <ymz@ebox.vip>
// Description: Workspace landmarks and mobile navigation keyboard containment and focus restoration.
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Modal } from '@unicore/ui';
import { WorkspaceLayout } from './workspace-layout';

function Shell() {
  const [open, setOpen] = useState(false);
  return <WorkspaceLayout navigationOpen={open} onNavigationClose={() => setOpen(false)}
    navigation={<nav aria-label="主导航"><a href="#page">Page</a><button>Last navigation action</button></nav>}
    header={() => <button onClick={() => setOpen(true)}>Open navigation</button>}>
    <h1>Content</h1><button>Background action</button>
  </WorkspaceLayout>;
}

it('places the banner before main, skips it, and exposes one named navigation landmark', async () => {
  render(<Shell />);
  const main = screen.getByRole('main');
  const banner = screen.getByRole('banner');
  expect(main).not.toContainElement(banner);
  expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByRole('navigation', { name: '主导航' })).toHaveLength(1);
  expect(screen.getByRole('complementary')).not.toHaveAttribute('aria-label');
  await userEvent.click(screen.getByRole('link', { name: '跳至主要内容' }));
  expect(main).toHaveFocus();
});

it('lets a portalled account menu and its dialog own focus while the navigation stays open', async () => {
  function AccountNavigation() {
    const [editing, setEditing] = useState(false);
    return <><DropdownMenu>
      <DropdownMenuTrigger asChild><button>Account actions</button></DropdownMenuTrigger>
      <DropdownMenuContent><DropdownMenuItem onSelect={() => setEditing(true)}>Edit account</DropdownMenuItem></DropdownMenuContent>
    </DropdownMenu>
      {editing && <Modal title="Account editor" onClose={() => setEditing(false)}><input aria-label="Display name" /></Modal>}
    </>;
  }
  function NestedShell() {
    const [open, setOpen] = useState(false);
    return <WorkspaceLayout navigationOpen={open} onNavigationClose={() => setOpen(false)} navigation={<AccountNavigation />}
      header={() => <button onClick={() => setOpen(true)}>Open navigation</button>}><p>Content</p></WorkspaceLayout>;
  }
  const user = userEvent.setup();
  render(<NestedShell />);
  await user.click(screen.getByRole('button', { name: 'Open navigation' }));
  const account = screen.getByRole('button', { name: 'Account actions' });
  account.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('menuitem', { name: 'Edit account' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(screen.getByRole('dialog', { name: '主导航' })).toBeVisible();
  account.focus();
  await user.keyboard('{Enter}');
  await user.keyboard('{Enter}');
  expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Account editor' })).toBeNull();
  expect(screen.getByRole('dialog', { name: '主导航' })).toBeVisible();
  expect(document.getElementById('workspace-navigation')).toContainElement(document.activeElement as HTMLElement);
});

it.each(['Escape', 'scrim', 'close button'])('contains mobile focus, makes main inert and restores the opener after %s', async close => {
  const user = userEvent.setup();
  render(<Shell />);
  const trigger = screen.getByRole('button', { name: 'Open navigation' });
  await user.click(trigger);
  const drawer = screen.getByRole('dialog', { name: '主导航' });
  expect(screen.getAllByRole('button', { name: '关闭导航' })).toHaveLength(1);
  const first = within(drawer).getByRole('button', { name: '关闭导航' });
  const last = within(drawer).getByRole('button', { name: 'Last navigation action' });
  expect(first).toHaveFocus();
  expect(drawer).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByRole('main')).toHaveAttribute('inert');
  await user.tab({ shift: true });
  expect(last).toHaveFocus();
  await user.tab();
  expect(first).toHaveFocus();
  // Scripted focus cannot escape the drawer either (jsdom does not enforce inert).
  screen.getByRole('button', { name: 'Background action' }).focus();
  expect(first).toHaveFocus();
  if (close === 'Escape') await user.keyboard('{Escape}');
  else if (close === 'scrim') await user.click(document.querySelector<HTMLElement>('.nav-scrim')!);
  else await user.click(first);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('main')).not.toHaveAttribute('inert');
  expect(trigger).toHaveFocus();
});
