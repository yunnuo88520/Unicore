// Author: yunnuo <ymz@ebox.vip>
// Description: Tests for PageContainer, PageSection, FormSection, FormGrid, FormActionsBar, and DescriptionList.
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Button, DescriptionList, FormActionsBar, FormGrid, FormSection, Input, PageContainer, PageSection } from './index';

it('caps form containers and renders stacked inputs inside FormSection', () => {
  const { container } = render(
    <PageContainer width="form">
      <FormSection title="规格与配额" description="配置默认 CPU 与内存上限。">
        <FormGrid>
          <Input label="默认 CPU" defaultValue="2" />
          <Input label="默认内存" defaultValue="2048" />
        </FormGrid>
      </FormSection>
      <FormActionsBar hint="保存后对新实例生效">
        <Button type="submit">保存设置</Button>
      </FormActionsBar>
    </PageContainer>,
  );
  const page = container.querySelector('[data-slot="page-container"]');
  expect(page).toHaveClass('max-w-5xl');
  expect(screen.getByRole('heading', { level: 2, name: '规格与配额' })).toBeInTheDocument();
  expect(screen.getByLabelText('默认 CPU')).toHaveClass('h-9');
  expect(screen.getByText('保存后对新实例生效')).toBeInTheDocument();
});

it('renders card layout FormSection, PageSection and DescriptionList without nested headings', () => {
  render(
    <PageContainer>
      <PageSection title="资源池" actions={<Button>新建</Button>}>
        <DescriptionList
          title="端口段状态"
          items={[
            { label: '映射范围', value: '6000–6999' },
            { label: '基准域', value: '未配置', span: 2 },
          ]}
        />
      </PageSection>
      <FormSection layout="card" headingAs="h3" title="高级参数" footer={<Button>应用</Button>}>
        <Input label="超时秒数" defaultValue="30" />
      </FormSection>
    </PageContainer>,
  );
  expect(screen.getByRole('heading', { level: 2, name: '资源池' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: '端口段状态' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: '高级参数' })).toBeInTheDocument();
  expect(screen.getByText('6000–6999')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '应用' })).toBeInTheDocument();
});

it('centers wide settings canvases and expands field grids to three columns on 2xl screens', () => {
  const { container } = render(
    <PageContainer width="wide">
      <FormGrid columns={3}>
        <Input label="站点名称" />
        <Input label="站点地址" />
        <Input label="管理员邮箱" />
      </FormGrid>
    </PageContainer>,
  );
  expect(container.querySelector('[data-slot="page-container"]')).toHaveClass('mx-auto', 'max-w-[96rem]');
  expect(container.querySelector('[data-slot="form-grid"]')).toHaveClass('2xl:grid-cols-3');
});
