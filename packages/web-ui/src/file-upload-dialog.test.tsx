// Author: yunnuo <ymz@ebox.vip>
// Description: Business reuse tests for FileUploadDialog: extensions, MIME wildcards, size limits, and upload path controls.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppError, type AppClient, type FileEntry, type UploadPolicy } from '@unicore/sdk';
import { MessageProvider } from '@unicore/ui';
import { FileUploadDialog, type FileUploadDialogProps } from './file-upload-dialog';

const makeFileEntry = (id: string, name: string, size = 12): FileEntry => ({
  file_id: id,
  original_name: name,
  storage_type: 'local',
  location_id: 'loc-1',
  mime_type: 'application/octet-stream',
  size,
  creator_id: 'user-1',
  creator_realm: 'platform',
  created_at: 1704067200,
  expires_at: 0,
  state: 'ready',
  capabilities: { download: true, delete: true },
});

function renderDialog(
  props: Omit<FileUploadDialogProps, 'client' | 'onClose'> & {
    policy?: Partial<UploadPolicy>;
    onClose?: () => void;
    uploadFile?: ReturnType<typeof vi.fn>;
  },
) {
  const { policy, onClose = vi.fn(), uploadFile = vi.fn(), ...rest } = props;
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
      uploadFile,
      deleteFile: vi.fn().mockResolvedValue(undefined),
    },
  } as unknown as AppClient;
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={cache}>
      <MessageProvider>
        <FileUploadDialog client={client} onClose={onClose} {...rest} />
      </MessageProvider>
    </QueryClientProvider>,
  );
  return { ...result, client, onClose, uploadFile };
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

describe('FileUploadDialog multi-file queue', () => {
  it('enforces maxFiles, keeps invalid items visible, and uploads valid items sequentially', async () => {
    const onUploaded = vi.fn();
    const onClose = vi.fn();
    const uploadFile = vi.fn().mockImplementation(async (file: File) => makeFileEntry(`id-${file.name}`, file.name, file.size));
    renderDialog({
      multiple: true,
      maxFiles: 2,
      allowedExtensions: ['iso'],
      onUploaded,
      onClose,
      uploadFile,
    });
    await screen.findByText('单文件最大 100.0 MiB · 最多可同时上传 2 个文件');

    const user = userEvent.setup({ applyAccept: false });
    const input = screen.getByLabelText('选择文件') as HTMLInputElement;
    expect(input).toHaveAttribute('multiple');

    const f1 = new File(['iso-1'], 'disk1.iso', { type: '' });
    const f2 = new File(['zip-2'], 'wrong.zip', { type: 'application/zip' });
    const f3 = new File(['iso-3'], 'ignored.iso', { type: '' });
    await user.upload(input, [f1, f2, f3]);

    expect(await screen.findByText('已超出上限，最多可选择 2 个文件')).toBeInTheDocument();
    expect(screen.getByText('disk1.iso')).toBeInTheDocument();
    expect(screen.getByText('wrong.zip')).toBeInTheDocument();
    expect(screen.queryByText('ignored.iso')).not.toBeInTheDocument();
    expect(within(screen.getByText('wrong.zip').closest('li')!).getByRole('alert')).toHaveTextContent('不支持的文件格式，请上传 .iso');

    await user.click(screen.getByRole('button', { name: '开始上传' }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
    expect(onUploaded.mock.calls[0][0].original_name).toBe('disk1.iso');
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    // Remove the invalid item after partial upload.
    await user.click(screen.getByRole('button', { name: '移除文件 wrong.zip' }));
    expect(screen.queryByText('wrong.zip')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '完成' })).toBeInTheDocument();
  });

  it('calls onBatchUploaded and closes when all queued files succeed', async () => {
    const onUploaded = vi.fn();
    const onBatchUploaded = vi.fn();
    const onClose = vi.fn();
    const order: string[] = [];
    const uploadFile = vi.fn().mockImplementation(async (file: File) => {
      order.push(file.name);
      return makeFileEntry(`id-${file.name}`, file.name, file.size);
    });
    renderDialog({ multiple: true, onUploaded, onBatchUploaded, onClose, uploadFile });
    await screen.findByText('不限文件类型');

    const zone = screen.getByText('将文件拖到这里，支持多选').closest('button')!;
    const a = new File(['aaa'], 'alpha.txt', { type: 'text/plain' });
    const b = new File(['bbb'], 'beta.txt', { type: 'text/plain' });
    fireEvent.drop(zone, { dataTransfer: { files: [a, b] } });

    expect(await screen.findByText('已选择 2 个文件')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '开始上传' }));

    await waitFor(() => expect(onBatchUploaded).toHaveBeenCalledTimes(1), { timeout: 6000 });
    expect(order).toEqual(['alpha.txt', 'beta.txt']);
    expect(onUploaded).toHaveBeenCalledTimes(2);
    expect(onBatchUploaded.mock.calls[0][0].map((entry: FileEntry) => entry.original_name)).toEqual(['alpha.txt', 'beta.txt']);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 6000 });
  });

  it('supports pause/resume preserving resumeId and per-item retry on transient failures', async () => {
    const onBatchUploaded = vi.fn();
    let attempt = 0;
    const uploadFile = vi.fn().mockImplementation(async (file: File, options?: {
      resumeId?: string;
      signal?: AbortSignal;
      onSession?: (session: { file: FileEntry }) => void;
    }) => {
      attempt += 1;
      if (attempt === 1) {
        options?.onSession?.({ file: makeFileEntry('sess-1', file.name, file.size) });
        return await new Promise<FileEntry>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => {
            reject(new AppError('REQUEST_CANCELLED', '请求已取消'));
          }, { once: true });
        });
      }
      if (file.name === 'second.txt' && attempt === 3) {
        throw new Error('网络抖动');
      }
      return makeFileEntry(options?.resumeId ?? `done-${file.name}`, file.name, file.size);
    });

    renderDialog({ multiple: true, onBatchUploaded, uploadFile });
    await screen.findByText('不限文件类型');

    const input = screen.getByLabelText('选择文件') as HTMLInputElement;
    await userEvent.upload(input, [
      new File(['111'], 'first.txt', { type: 'text/plain' }),
      new File(['222'], 'second.txt', { type: 'text/plain' }),
    ]);

    const secondRow = screen.getByText('second.txt').closest('li')!;
    const feedbackSlot = secondRow.querySelector('[data-field-feedback]');
    expect(feedbackSlot).toHaveClass('h-4', 'shrink-0');

    await userEvent.click(screen.getByRole('button', { name: '开始上传' }));
    const pauseBtn = await screen.findByRole('button', { name: '暂停上传' });
    await userEvent.click(pauseBtn);

    expect(await screen.findByText('已暂停')).toBeInTheDocument();
    const resumeBtn = screen.getByRole('button', { name: '继续上传' });
    await userEvent.click(resumeBtn);

    // first.txt resumes with sess-1; second.txt fails on attempt 3
    expect(await screen.findByText('网络抖动')).toBeInTheDocument();
    expect(screen.getByText('网络抖动').closest('[data-field-feedback]')).toBe(feedbackSlot);
    expect(within(screen.getByRole('list', { name: '上传队列' })).getByText('second.txt').closest('li')).toBe(secondRow);
    expect(uploadFile.mock.calls[1][1]?.resumeId).toBe('sess-1');

    // Retry failed second.txt
    await userEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(onBatchUploaded).toHaveBeenCalledTimes(1), { timeout: 6000 });
    expect(secondRow.querySelector('[data-field-feedback]')).toBe(feedbackSlot);
    expect(feedbackSlot).not.toHaveTextContent('网络抖动');
    expect(onBatchUploaded.mock.calls[0][0].map((entry: FileEntry) => entry.original_name)).toEqual(['first.txt', 'second.txt']);
  });
});
