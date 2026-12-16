// Author: yunnuo <ymz@ebox.vip>
// Description: Tests for ListPageShell and FormPageShell page archetypes.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { Button, FormGrid, FormSection, Input } from '@unicore/ui';
import { FormPageShell, ListPageShell } from './page-shells';

type Row = { name: string };
const features = tableFeatures({});
const helper = createColumnHelper<typeof features, Row>();
const columns = helper.columns([helper.accessor('name', { header: () => '名称', cell: info => info.getValue() })]);

function SampleList() {
  const table = useTable({ features, columns, data: [{ name: 'node-1' }] });
  return <ListPageShell
    title="镜像库"
    description="管理镜像资产"
    actions={<Button>上传镜像</Button>}
    toolbar={{
      search: { label: '搜索镜像', placeholder: '搜索', value: '', onChange: () => {} },
    }}
    table={{ table }}
    pagination={{ page: 1, pageSize: 20, total: 1, onPageChange: () => {} }}
  />;
}

it('renders ListPageShell with a count only in the persistent pagination footer', () => {
  render(<SampleList />);
  expect(screen.getByRole('heading', { level: 1, name: '镜像库' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '上传镜像' }).closest('[data-slot="data-table-toolbar"]')).not.toBeNull();
  expect(screen.queryByText('镜像总数')).not.toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'node-1' })).toBeInTheDocument();
  expect(screen.getByText('共 1 条')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '上一页' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled();
});

it('renders FormPageShell loading, error retry, and bounded form submit states', async () => {
  const onRetry = vi.fn();
  const onSubmit = vi.fn(event => event.preventDefault());
  const view = render(<FormPageShell title="平台配置" pending />);
  expect(screen.getByRole('status', { name: '正在加载…' })).toBeInTheDocument();

  view.rerender(<FormPageShell title="平台配置" error={{ message: '加载失败' }} onRetry={onRetry} />);
  expect(screen.getByRole('alert')).toHaveTextContent('加载失败');
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(onRetry).toHaveBeenCalledOnce();

  view.rerender(
    <FormPageShell title="平台配置" onSubmit={onSubmit} footer={<Button type="submit">保存</Button>}>
      <FormSection title="基础">
        <FormGrid>
          <Input label="CPU" defaultValue="2" />
        </FormGrid>
      </FormSection>
    </FormPageShell>,
  );
  expect(screen.getByLabelText('CPU')).toHaveClass('h-9');
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(onSubmit).toHaveBeenCalledOnce();
});
