// Author: yunnuo <ymz@ebox.vip>
// Description: Single-profile installs stay locked through submission; old servers retain both choices.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import type { Profile, WebClient } from '@unicore/sdk';
import { setPreferences } from '@unicore/theme/preferences';
import { InstallWizard } from './install';

function wizard(profiles?: Profile[]) {
  const web = {
    installStatus: vi.fn().mockResolvedValue({ status: 'UNINITIALIZED', profile: 'web-platform', database_options: ['sqlite'], checks: [], ...(profiles ? { enabled_profiles: profiles } : {}) }),
    verifyDatabase: vi.fn().mockResolvedValue({ success: true, database_name: 'local', table_count: 0, initialized: false, reset_allowed: true }),
    completeInstall: vi.fn().mockResolvedValue({ profile: profiles?.[0] ?? 'web-platform', site_url: '/', settings_url: '/settings' }),
  };
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={query}><InstallWizard web={web as unknown as WebClient} initialProfile="web-platform" onDone={vi.fn()} /></QueryClientProvider>);
  return web;
}

it.each(['web-platform', 'web-standalone'] as const)('locks %s and submits that profile', async profile => {
  setPreferences({ locale: 'zh-CN' });
  const web = wizard([profile]);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('一次性安装凭据', { exact: true }), 'x'.repeat(32));
  await user.click(screen.getByRole('button', { name: '下一步' }));
  expect(screen.queryByRole('radiogroup', { name: '运行形态' })).not.toBeInTheDocument();
  expect(screen.getByText(`此应用已固定运行形态：${profile === 'web-platform' ? '多用户平台' : '单机模式'}`)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '下一步' }));
  await user.click(screen.getByRole('radio', { name: 'SQLite' }));
  await user.click(screen.getByRole('button', { name: '测试连接' }));
  await screen.findByText('连接测试成功');
  await user.click(screen.getByRole('button', { name: '下一步' }));
  if (profile === 'web-platform') {
    await user.click(screen.getByRole('button', { name: '下一步' }));
    const password = screen.getByLabelText('管理员密码', { exact: true });
    expect(password).toHaveAttribute('aria-invalid', 'true');
    await user.type(password, 'short');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    await user.clear(password);
    await user.type(screen.getByLabelText('管理员账号'), 'admin');
    await user.type(screen.getByLabelText('管理员邮箱'), 'admin@example.test');
    await user.type(password, 'strong-password-123');
    await waitFor(() => expect(password).toHaveAttribute('aria-invalid', 'false'));
    expect(password).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '下一步' }));
  } else expect(screen.queryByLabelText('管理员账号')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '完成安装' }));
  await waitFor(() => expect(web.completeInstall).toHaveBeenCalledWith('x'.repeat(32), expect.objectContaining({ profile })));
});

it('keeps both choices for older servers with no allowlist', async () => {
  setPreferences({ locale: 'zh-CN' });
  wizard();
  await userEvent.type(screen.getByLabelText('一次性安装凭据', { exact: true }), 'x'.repeat(32));
  await userEvent.click(screen.getByRole('button', { name: '下一步' }));
  expect(screen.getByRole('radio', { name: '多用户平台' })).toBeChecked();
  expect(screen.getByRole('radio', { name: '单机模式' })).toBeInTheDocument();
});

it('keeps an explicit empty allowlist closed', async () => {
  setPreferences({ locale: 'zh-CN' });
  const web = wizard([]);
  await waitFor(() => expect(web.installStatus).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: '下一步' })).toBeDisabled();
});
