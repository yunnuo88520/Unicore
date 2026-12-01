// Author: yunnuo <ymz@ebox.vip>
// Description: Business reuse tests for FileUploadDialog: extensions, MIME wildcards, size limits, and upload path controls.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AppClient, UploadPolicy } from '@unicore/sdk';
import { MessageProvider } from '@unicore/ui';
import { FileUploadDialog, type FileUploadDialogProps } from './file-upload-dialog';

function renderDialog(
  props: Omit<FileUploadDialogProps, 'client' | 'onClose'> & { policy?: Partial<UploadPolicy> },
) {
  const { policy, ...rest } = props;
  const fullPolicy: UploadPolicy = {
    max_size: 100 * 1024 * 1024,
    part_size: 8 * 1024 * 1024,
    parallelism: 3,
    resume_hours: 24,
    upload_paths: ['general', 'firmware'],
    allowed_extensions: [],
    ...policy,
  };
  const client = {
    transport: 'http',
    files: {
      uploadPolicy: vi.fn().mockResolvedValue(fullPolicy),
      uploadStatus: vi.fn(),
      uploadFile: vi.fn(),
      deleteFile: vi.fn(),
    },
  } as unknown as AppClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cache}>
      <MessageProvider>
        <FileUploadDialog client={client} onClose={() => {}} {...rest} />
      </MessageProvider>
    </QueryClientProvider>,
  );
}

describe('FileUploadDialog business constraints', () => {
  it('accepts .iso files with empty browser MIME type when allowedExtensions or .ext accept is used', async () => {
    renderDialog({
      title: '上传系统镜像',
      description: '仅支持上传 ISO 镜像文件。',
      allowedExtensions: ['iso'],
      hideUploadPath: true,
    });
    expect(await screen.findByText('允许的扩展名：iso')).toBeInTheDocument();
    expect(screen.getByText('仅支持上传 ISO 镜像文件。')).toBeInTheDocument();
    expect(screen.queryByLabelText('上传路径')).not.toBeInTheDocument();

    const input = screen.getByLabelText('选择文件') as HTMLInputElement;
    expect(input).toHaveAttribute('accept', '.iso');
    const isoFile = new File(['iso-bytes'], 'ubuntu-24.04.iso', { type: '' });
    await userEvent.upload(input, isoFile);

    await waitFor(() => expect(screen.getByRole('button', { name: '开始上传' })).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('rejects non-matching extensions with dynamic error text instead of hardcoded image copy', async () => {
    renderDialog({
      accept: '.iso,.img',
    });
    await screen.findByText('允许的文件类型：.iso, .img');
    const user = userEvent.setup({ applyAccept: false });
    const input = screen.getByLabelText('选择文件') as HTMLInputElement;
    const wrong = new File(['zip'], 'archive.zip', { type: 'application/zip' });
    await user.upload(input, wrong);

    expect(await screen.findByRole('alert')).toHaveTextContent('不支持的文件格式，请上传 .iso, .img');
    expect(screen.queryByText(/PNG、JPEG/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始上传' })).toBeDisabled();
  });

  it('supports wildcard image/* MIME accept and business maxSize error message', async () => {
    renderDialog({
      accept: 'image/*',
      maxSize: 1024,
      typeErrorMessage: '请选择图片文件',
    });
    await screen.findByText('允许的文件类型：image/*');
    const input = screen.getByLabelText('选择文件') as HTMLInputElement;
    const bigPng = new File([new Uint8Array(2048)], 'photo.png', { type: 'image/png' });
    await userEvent.upload(input, bigPng);

    expect(await screen.findByRole('alert')).toHaveTextContent('文件不能超过 1.0 KiB');
    expect(screen.getByRole('button', { name: '开始上传' })).toBeDisabled();
  });
});
