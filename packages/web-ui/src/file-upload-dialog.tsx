// Author: yunnuo <ymz@ebox.vip>
// Description: Shared resumable upload dialog with byte progress, pause, retry and explicit abandonment.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, File, FileArchive, FileImage, FileSpreadsheet, FileText, LoaderCircle, Pause, Play, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { AppError, type AppClient, type FileEntry, type UploadProgress, type UploadStage } from '@unicore/sdk';
import { t, useLocale } from './i18n';
import { Alert, Badge, Button, Dialog, DialogContent, DialogDescription, DialogTitle, SimpleSelect, Progress, useMessage, selectOptions } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';

const bytes = (n: number) => n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GiB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : `${(n / 1024).toFixed(1)} KiB`;

const normalizeExtensions = (values?: readonly string[]) => {
  if (!values?.length) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const clean = raw.trim().toLowerCase().replace(/^\./, '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
};

const matchesExtensions = (name: string, extensions: readonly string[]) => {
  const lower = name.toLowerCase();
  return extensions.some(ext => lower.endsWith(`.${ext}`));
};

const matchesAccept = (file: globalThis.File, accept: string) => {
  const tokens = accept.split(',').map(item => item.trim().toLowerCase()).filter(Boolean);
  if (!tokens.length) return true;
  const fileName = file.name.toLowerCase();
  const fileType = file.type.toLowerCase();
  return tokens.some(token => {
    if (token.startsWith('.')) return fileName.endsWith(token);
    if (token.endsWith('/*')) return fileType.startsWith(token.slice(0, -1));
    return fileType === token;
  });
};

const formatAcceptDisplay = (accept: string) => accept
  .split(',')
  .map(item => item.trim())
  .filter(Boolean)
  .map(token => {
    if (token.startsWith('.')) return token;
    if (token.startsWith('image/')) return token === 'image/*' ? 'image/*' : token.slice('image/'.length).toUpperCase();
    return token;
  })
  .join(', ');

// Type-aware glyph mirrors the EboxUI FileUpload reference: a compact icon per
// common extension family instead of one generic file outline.
const glyphExtensions: Record<'image' | 'spreadsheet' | 'archive' | 'text', readonly string[]> = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif'],
  spreadsheet: ['xlsx', 'xls', 'csv', 'ods'],
  archive: ['zip', 'gz', 'tgz', 'tar', '7z', 'rar', 'bz2', 'xz'],
  text: ['txt', 'md', 'pdf', 'doc', 'docx', 'ppt', 'pptx', 'odt', 'rtf', 'json', 'xml', 'log'],
};

// Rounded-rect progress path beginning at top-center and running clockwise,
// ported from the EboxUI FileUpload reference.
function ringPath(width: number, height: number, inset: number, radius: number) {
  const x0 = inset, y0 = inset, x1 = width - inset, y1 = height - inset;
  const arc = (endX: number, endY: number) => `A ${radius} ${radius} 0 0 1 ${endX} ${endY}`;
  return [`M ${width / 2} ${y0}`, `H ${x1 - radius}`, arc(x1, y0 + radius), `V ${y1 - radius}`, arc(x1 - radius, y1), `H ${x0 + radius}`, arc(x0, y1 - radius), `V ${y0 + radius}`, arc(x0 + radius, y0), 'Z'].join(' ');
}

// Drives the staggered reveal states between phase contents.
function useStaggerState(active: boolean): 'shown' | 'hiding' | 'hidden' {
  const [previous, setPrevious] = useState(active);
  const [hiding, setHiding] = useState(false);
  if (previous !== active) { setPrevious(active); setHiding(!active); }
  useEffect(() => {
    if (!hiding) return;
    const timer = setTimeout(() => setHiding(false), 200);
    return () => clearTimeout(timer);
  }, [hiding]);
  return active ? 'shown' : hiding ? 'hiding' : 'hidden';
}

const staggerContainer = (state: 'shown' | 'hiding' | 'hidden') => cn('t-stagger', state === 'shown' && 'is-shown', state === 'hiding' && 'is-hiding');
const staggerLine = (state: 'shown' | 'hiding' | 'hidden') => cn(
  state === 'shown' && 'translate-y-0 opacity-100 blur-0 [transition:opacity_var(--stagger-dur)_var(--stagger-ease),translate_var(--stagger-dur)_var(--stagger-ease),filter_var(--stagger-dur)_var(--stagger-ease)]',
  state === 'hiding' && 'translate-y-0 opacity-0 blur-0 [transition:opacity_200ms_ease]',
  state === 'hidden' && 'translate-y-3 opacity-0 blur-[3px] transition-none',
);

function FileGlyph({ name }: { name: string }) {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  const Icon = glyphExtensions.image.includes(extension) ? FileImage
    : glyphExtensions.spreadsheet.includes(extension) ? FileSpreadsheet
      : glyphExtensions.archive.includes(extension) ? FileArchive
        : glyphExtensions.text.includes(extension) ? FileText
          : File;
  return <Icon size={20} aria-hidden="true" />;
}

// The progress engine is the EboxUI choreography, kept 1:1: a 90ms tick walks
// the ring 0→100 in small steps regardless of how sparse real byte events are,
// caps at 99 until the real upload finishes (single sweep, never backwards),
// then holds the success state for 1.6s before handing back to the caller.
const TICK_MS = 90;
const COMPLETE_HOLD_MS = 1600;

type ValidationRules = {
  accept?: string;
  businessExtensions: readonly string[];
  policyExtensions: readonly string[];
  sizeLimit: number;
  exceededBusinessLimit: boolean;
  maxSize?: number;
  typeLabel: string;
  typeErrorMessage?: string;
};

type FileValidationResult = {
  invalidType: boolean;
  invalidExtension: boolean;
  tooLarge: boolean;
  errorMessage?: string;
};

function validateFileCandidate(file: globalThis.File, rules: ValidationRules, skip = false): FileValidationResult {
  if (skip) return { invalidType: false, invalidExtension: false, tooLarge: false };
  const invalidBusinessExtension = rules.businessExtensions.length > 0 && !matchesExtensions(file.name, rules.businessExtensions);
  const invalidAccept = !!rules.accept && !matchesAccept(file, rules.accept);
  const invalidType = invalidBusinessExtension || invalidAccept;
  const invalidExtension = rules.policyExtensions.length > 0 && !matchesExtensions(file.name, rules.policyExtensions);
  const tooLarge = file.size > rules.sizeLimit;
  let errorMessage: string | undefined;
  if (invalidType) errorMessage = rules.typeErrorMessage ?? t('不支持的文件格式，请上传 {{types}}', { types: rules.typeLabel });
  else if (invalidExtension) errorMessage = t('文件扩展名不在允许列表中');
  else if (tooLarge) errorMessage = rules.exceededBusinessLimit ? t('文件不能超过 {{size}}', { size: rules.maxSize! }) : t('文件超过管理员设置的大小上限');
  return { invalidType, invalidExtension, tooLarge, errorMessage };
}

type QueueItemStatus = 'queued' | 'uploading' | 'paused' | 'done' | 'error';

type QueueItem = {
  id: string;
  file: globalThis.File;
  status: QueueItemStatus;
  stage: UploadStage;
  hashBytes: number;
  progress: UploadProgress;
  sessionId?: string;
  result?: FileEntry;
  error?: string;
};

const queueItemPercent = (item: QueueItem) => item.status === 'done'
  ? 100
  : item.stage === 'hashing' && item.status === 'uploading'
    ? Math.round(item.hashBytes / (item.file.size || 1) * 100)
    : Math.round(item.progress.loaded / (item.progress.total || item.file.size || 1) * 100);

export type FileUploadDialogProps = {
  client: AppClient;
  resume?: FileEntry;
  onClose: () => void;
  onUploaded?: (file: FileEntry) => void;
  /** Allow queueing and sequentially uploading multiple files (ignored when `resume` is set). */
  multiple?: boolean;
  /** Maximum number of files allowed in multi-file mode. */
  maxFiles?: number;
  /** Called once after all queued files in multi-file mode finish uploading. */
  onBatchUploaded?: (files: FileEntry[]) => void;
  title?: string;
  description?: string;
  /** HTML accept filter: supports `.ext` extensions, `type/*` wildcards, and MIME types. */
  accept?: string;
  /** Business-level extension whitelist (e.g. `['iso', 'img']`), independent of global storage policy. */
  allowedExtensions?: readonly string[];
  /** Business-level max file size in bytes; effective limit is `min(policy.max_size, maxSize)`. */
  maxSize?: number;
  /** Default relative upload folder (must be listed in global `storage.upload_paths` if configured). */
  uploadPath?: string;
  /** Hide the global `storage.upload_paths` selector for single-purpose business flows (e.g. avatars, firmware). */
  hideUploadPath?: boolean;
  /** Custom alert copy when a file violates `accept` or `allowedExtensions`. */
  typeErrorMessage?: string;
};

export function FileUploadDialog({ client, resume, onClose, onUploaded, multiple = false, maxFiles, onBatchUploaded, title, description, accept, allowedExtensions, maxSize, uploadPath: defaultUploadPath, hideUploadPath = false, typeErrorMessage }: FileUploadDialogProps) {
  useLocale();
  const api = client.files!;
  const multipleMode = multiple && !resume;
  const [uploadPath, setUploadPath] = useState(defaultUploadPath ?? '');
  const message = useMessage();
  const cache = useQueryClient();
  const [file, setFile] = useState<globalThis.File | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const queueRef = useRef<QueueItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchPaused, setBatchPaused] = useState(false);
  const batchCancelledRef = useRef(false);
  const seqRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<UploadStage>('hashing');
  const [session, setSession] = useState(resume?.file_id);
  const [paused, setPaused] = useState(!!resume);
  const [hashBytes, setHashBytes] = useState(0);
  const [progress, setProgress] = useState<UploadProgress>({ loaded: 0, total: resume?.size ?? 0, completedParts: 0, totalParts: 0 });
  const [displayed, setDisplayed] = useState(0);
  const [realDone, setRealDone] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const resultRef = useRef<FileEntry | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const zone = useRef<HTMLButtonElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const policy = useQuery({ queryKey: ['file-upload-policy'], queryFn: () => api.uploadPolicy() });
  const status = useQuery({ queryKey: ['upload-session', resume?.file_id], queryFn: () => api.uploadStatus(resume!.file_id), enabled: !!resume });
  useEffect(() => {
    if (status.data) {
      const value = status.data;
      setProgress({ loaded: value.parts.reduce((sum, part) => sum + part.size, 0), total: value.file.size, completedParts: value.parts.length, totalParts: value.part_count });
    }
  }, [status.data]);

  const applyQueue = (updater: (prev: QueueItem[]) => QueueItem[]) => {
    const next = updater(queueRef.current);
    queueRef.current = next;
    setQueue(next);
    return next;
  };
  const patchQueueItem = (id: string, patch: Partial<QueueItem>) => applyQueue(prev => prev.map(item => (item.id === id ? { ...item, ...patch } : item)));

  const upload = useMutation({
    mutationFn: async () => {
      abort.current = new AbortController();
      setPaused(false); setHashBytes(0);
      try {
        return await api.uploadFile(file!, {
          resumeId: session,
          uploadPath: uploadPath || policy.data?.upload_paths?.[0],
          signal: abort.current.signal,
          onStage: setStage,
          onHashProgress: setHashBytes,
          onProgress: setProgress,
          onSession: value => { setSession(value.file.file_id); void cache.invalidateQueries({ queryKey: ['files'] }); },
        });
      } catch (error) {
        if (error instanceof AppError && error.code === 'REQUEST_CANCELLED') { setPaused(true); return null; }
        setPaused(true);
        throw error;
      }
    },
    onSuccess: result => {
      // Real completion only arms the handoff; the tick decides when the ring
      // reaches 100 so even a 1KiB file gets the full reference choreography.
      if (!result) return;
      resultRef.current = result;
      setRealDone(true);
    },
  });
  const pendingUpload = multipleMode ? batchRunning : upload.isPending;
  // The tick: small forward steps, capped at 99 until the real upload is done.
  useEffect(() => {
    if (!(pendingUpload || realDone)) return;
    const timer = setInterval(() => {
      setDisplayed(value => {
        if (value >= 100) return 100;
        const next = realDone ? Math.min(100, value + 6 + Math.random() * 8) : Math.min(99, value + 2 + Math.random() * 4);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [pendingUpload, realDone]);
  useEffect(() => {
    if (displayed >= 100) setShowComplete(true);
  }, [displayed]);
  // Success hold, then hand the file(s) back to the caller and close.
  const finished = resultRef.current;
  useEffect(() => {
    if (!showComplete) return;
    if (multipleMode) {
      const completed = queueRef.current.flatMap(item => item.result ? [item.result] : []);
      if (!completed.length) return;
      const timer = setTimeout(() => {
        if (onBatchUploaded) onBatchUploaded(completed);
        else if (!onUploaded) message.success(completed.length === 1 ? t('文件上传完成') : t('已上传 {{count}} 个文件', { count: completed.length }));
        onClose();
      }, COMPLETE_HOLD_MS);
      return () => clearTimeout(timer);
    }
    if (!finished) return;
    const timer = setTimeout(() => {
      if (onUploaded) onUploaded(finished); else message.success(t('文件上传完成'));
      onClose();
    }, COMPLETE_HOLD_MS);
    return () => clearTimeout(timer);
  }, [showComplete]); // eslint-disable-line react-hooks/exhaustive-deps -- the held result is stable for this dialog lifetime
  const discard = useMutation({
    mutationFn: () => api.deleteFile(session!),
    onSuccess: () => { message.success(t('上传已取消，临时分片将自动清理')); onClose(); },
  });
  const pending = multipleMode ? batchRunning : (upload.isPending || discard.isPending);
  const pick = (value: globalThis.File | null) => { setFile(value); upload.reset(); setDisplayed(0); setRealDone(false); setShowComplete(false); };
  const policyExtensions = normalizeExtensions(policy.data?.allowed_extensions);
  const businessExtensions = normalizeExtensions(allowedExtensions);
  const policyLimit = policy.data?.max_size ?? Infinity;
  const sizeLimit = Math.min(policyLimit, maxSize ?? Infinity);
  const exceededBusinessLimit = maxSize !== undefined && maxSize < policyLimit;
  const effectiveExtensions = businessExtensions.length && policyExtensions.length
    ? businessExtensions.filter(ext => policyExtensions.includes(ext))
    : businessExtensions.length ? businessExtensions : policyExtensions;
  const acceptTokens = [
    ...(accept ? [accept] : []),
    ...(businessExtensions.length ? businessExtensions.map(ext => `.${ext}`) : []),
    ...(!accept && !businessExtensions.length ? policyExtensions.map(ext => `.${ext}`) : []),
  ];
  const inputAccept = acceptTokens.length ? acceptTokens.join(',') : undefined;
  const typeLabel = businessExtensions.length
    ? businessExtensions.map(ext => `.${ext}`).join(', ')
    : accept ? formatAcceptDisplay(accept) : '';
  const validationRules: ValidationRules = {
    accept,
    businessExtensions,
    policyExtensions,
    sizeLimit,
    exceededBusinessLimit,
    maxSize,
    typeLabel,
    typeErrorMessage,
  };
  const singleValidation = validateFileCandidate(file!, validationRules, !file || !!session);
  const { invalidType, invalidExtension, tooLarge } = singleValidation;
  const typeHint = effectiveExtensions.length
    ? t('允许的扩展名：{{extensions}}', { extensions: effectiveExtensions.join(', ') })
    : accept
      ? t('允许的文件类型：{{types}}', { types: formatAcceptDisplay(accept) })
      : t('不限文件类型');
  const resolvedQueue = queue.map(item => {
    const check = validateFileCandidate(item.file, validationRules, !!item.sessionId || item.status === 'done');
    const displayStatus: QueueItemStatus = check.errorMessage ? 'error' : item.status;
    return {
      item,
      check,
      displayStatus,
      errorMessage: check.errorMessage ?? (item.status === 'error' ? item.error : undefined),
      canRetry: displayStatus === 'error' && !check.errorMessage,
    };
  });
  const activeItem = multipleMode ? queue.find(item => item.status === 'uploading') : undefined;
  const doneCount = resolvedQueue.filter(entry => entry.displayStatus === 'done').length;
  const hasPausedSession = resolvedQueue.some(entry => entry.displayStatus === 'paused' && !!entry.item.sessionId);
  const hasAnySession = resolvedQueue.some(entry => !!entry.item.sessionId);
  const runnableEntries = resolvedQueue.filter(entry => entry.displayStatus === 'queued' || entry.displayStatus === 'paused' || entry.canRetry);

  const addFiles = (incomingList: FileList | globalThis.File[] | null) => {
    if (!incomingList?.length) return;
    let candidates = Array.from(incomingList);
    if (maxFiles !== undefined) {
      const remaining = Math.max(0, maxFiles - queueRef.current.length);
      if (candidates.length > remaining) {
        message.warning(t('已超出上限，最多可选择 {{count}} 个文件', { count: maxFiles }));
        candidates = candidates.slice(0, remaining);
      }
    }
    if (!candidates.length) return;
    setDisplayed(0); setRealDone(false); setShowComplete(false); setBatchPaused(false);
    const items: QueueItem[] = candidates.map(candidate => {
      const check = validateFileCandidate(candidate, validationRules);
      seqRef.current += 1;
      return {
        id: `q-${seqRef.current}`,
        file: candidate,
        status: check.errorMessage ? 'error' : 'queued',
        stage: 'hashing',
        hashBytes: 0,
        progress: { loaded: 0, total: candidate.size, completedParts: 0, totalParts: 0 },
        error: check.errorMessage,
      };
    });
    applyQueue(prev => [...prev, ...items]);
  };

  const removeQueueItem = (id: string) => {
    const target = queueRef.current.find(item => item.id === id);
    if (target?.sessionId && target.status === 'paused') {
      void api.deleteFile?.(target.sessionId)?.catch?.(() => {});
    }
    applyQueue(prev => prev.filter(item => item.id !== id));
  };

  const clearQueue = () => {
    for (const item of queueRef.current) {
      if (item.sessionId && item.status === 'paused') {
        void api.deleteFile?.(item.sessionId)?.catch?.(() => {});
      }
    }
    applyQueue(() => []);
    setBatchPaused(false); setDisplayed(0); setRealDone(false); setShowComplete(false);
    if (input.current) input.current.value = '';
  };

  const runBatch = async (onlyIds?: string[]) => {
    const targetIds = onlyIds ?? queueRef.current
      .filter(item => {
        const check = validateFileCandidate(item.file, validationRules, !!item.sessionId || item.status === 'done');
        const statusNow: QueueItemStatus = check.errorMessage ? 'error' : item.status;
        return statusNow === 'queued' || statusNow === 'paused' || (statusNow === 'error' && !check.errorMessage);
      })
      .map(item => item.id);
    if (!targetIds.length) return;
    batchCancelledRef.current = false;
    setBatchRunning(true);
    setBatchPaused(false);
    setDisplayed(0);
    setRealDone(false);
    setShowComplete(false);
    try {
      for (const id of targetIds) {
        if (batchCancelledRef.current) break;
        const current = queueRef.current.find(item => item.id === id);
        if (!current || current.status === 'done') continue;
        const check = validateFileCandidate(current.file, validationRules, !!current.sessionId);
        if (check.errorMessage) {
          patchQueueItem(id, { status: 'error', error: check.errorMessage });
          continue;
        }
        patchQueueItem(id, { status: 'uploading', stage: 'hashing', hashBytes: 0, error: undefined });
        const controller = new AbortController();
        abort.current = controller;
        try {
          const entry = await api.uploadFile(current.file, {
            resumeId: current.sessionId,
            uploadPath: uploadPath || policy.data?.upload_paths?.[0],
            signal: controller.signal,
            onStage: s => patchQueueItem(id, { stage: s }),
            onHashProgress: loaded => patchQueueItem(id, { hashBytes: loaded }),
            onProgress: p => patchQueueItem(id, { progress: p }),
            onSession: s => {
              patchQueueItem(id, { sessionId: s.file.file_id });
              void cache.invalidateQueries({ queryKey: ['files'] });
            },
          });
          patchQueueItem(id, {
            status: 'done',
            result: entry,
            stage: 'confirming',
            progress: { loaded: current.file.size, total: current.file.size, completedParts: current.progress.totalParts || 1, totalParts: current.progress.totalParts || 1 },
          });
          onUploaded?.(entry);
        } catch (err) {
          if (err instanceof AppError && err.code === 'REQUEST_CANCELLED') {
            batchCancelledRef.current = true;
            setBatchPaused(true);
            patchQueueItem(id, { status: 'paused' });
            break;
          }
          patchQueueItem(id, { status: 'error', error: err instanceof Error ? err.message : t('上传失败') });
        } finally {
          if (abort.current === controller) abort.current = null;
        }
      }
    } finally {
      setBatchRunning(false);
      if (!batchCancelledRef.current) {
        const finalQueue = queueRef.current;
        const allFinished = finalQueue.length > 0 && finalQueue.every(item => item.status === 'done');
        if (allFinished) setRealDone(true);
      }
    }
  };

  const percent = stage === 'hashing' && upload.isPending
    ? Math.round(hashBytes / (file?.size || 1) * 100)
    : Math.round(progress.loaded / (progress.total || 1) * 100);
  const selected = multipleMode ? undefined : (file ?? resume);
  const active = multipleMode ? (batchRunning || (realDone && !batchPaused)) : (upload.isPending || (realDone && !paused));
  const lock = active || showComplete;
  const closeDisabled = pending || lock || (multipleMode ? (batchRunning && activeItem?.stage === 'confirming') : (stage === 'confirming' && upload.isPending));
  // Perimeter ring geometry follows the live drop-zone border box, like the
  // reference. The node lives in state so a replaced button re-arms measurement:
  // one synchronous read at attach plus a ResizeObserver for later resizes.
  const [zoneNode, setZoneNode] = useState<HTMLButtonElement | null>(null);
  const [box, setBox] = useState({ width: 533, height: 176 });
  useLayoutEffect(() => {
    if (!zoneNode) return;
    const measure = () => { if (zoneNode.offsetWidth > 0) setBox({ width: zoneNode.offsetWidth, height: zoneNode.offsetHeight }); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(zoneNode);
    return () => observer.disconnect();
  }, [zoneNode, active]);
  const idleReveal = useStaggerState(!active);
  const busyReveal = useStaggerState(active);
  const busyFileName = multipleMode ? (activeItem?.file.name ?? queue[queue.length - 1]?.file.name ?? '') : (file?.name ?? resume?.original_name ?? '');
  const busyStage = multipleMode ? (activeItem?.stage ?? 'confirming') : stage;
  const busyProgress = multipleMode ? (activeItem?.progress ?? { loaded: 0, total: 0, completedParts: 0, totalParts: 0 }) : progress;
  const showUploadPath = !hideUploadPath && !!policy.data?.upload_paths?.length && (multipleMode ? !hasAnySession : !session);
  const resumeBatch = multipleMode && runnableEntries.some(entry => entry.displayStatus === 'paused');

  return <Dialog open onOpenChange={open => { if (!open && !closeDisabled) onClose(); }}>
    <DialogContent showClose={false} aria-label={title ?? (resume ? t('继续上传') : t('上传文件'))}>
      <div className="mb-3 flex flex-col gap-1 pe-8">
        <DialogTitle>{title ?? (resume ? t('继续上传') : t('上传文件'))}</DialogTitle>
        <DialogDescription>{description ?? (session ? t('关闭或刷新后，可从文件列表继续；超期分片会自动清理。') : t('文件保持私有，访问需要业务授权。'))}</DialogDescription>
      </div>
      <Button variant="ghost" size="icon" className="absolute end-4 top-4" aria-label={t('关闭对话框')} disabled={closeDisabled} onClick={onClose}><X size={17} aria-hidden="true" /></Button>
      <form className="flex flex-col gap-3" aria-busy={active || undefined} onSubmit={event => {
        event.preventDefault();
        if (multipleMode) {
          if (runnableEntries.length > 0 && !policy.isPending && !policy.isError) void runBatch();
          return;
        }
        if (file && !tooLarge && !invalidExtension && !invalidType) { setDisplayed(0); setRealDone(false); setShowComplete(false); upload.mutate(); }
      }}>
        {!multipleMode && upload.error && <Alert variant="danger">{t(upload.error.message)}</Alert>}
        <input ref={input} className="sr-only" type="file" multiple={multipleMode} accept={inputAccept} aria-label={t('选择文件')} disabled={pending} tabIndex={-1} onChange={event => {
          if (multipleMode) {
            addFiles(event.target.files);
            event.target.value = '';
          } else {
            pick(event.target.files?.[0] ?? null);
          }
        }} />
        <button ref={node => { zone.current = node; setZoneNode(node); }} type="button" data-autofocus
          className={cn('upload-zone relative flex h-44 shrink-0 flex-col items-center justify-center gap-2 overflow-visible rounded-2xl border-2 bg-surface px-4 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus',
            active ? 'border-line' : dragging ? 'border-primary bg-primary-soft' : 'border-dashed border-line-strong hover:border-primary hover:bg-primary-soft')}
          aria-busy={active || undefined}
          disabled={pending}
          onClick={() => { if (!active) input.current?.click(); }}
          onDragOver={event => { event.preventDefault(); if (!active) setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => {
            event.preventDefault(); setDragging(false);
            if (!active) {
              if (multipleMode) addFiles(event.dataTransfer.files);
              else {
                if (event.dataTransfer.files.length > 1) message.info(t('每次上传一个文件，请分别添加'));
                pick(event.dataTransfer.files[0] ?? null);
              }
            }
          }}>
          {/* Explicit width/height: an SVG is a replaced element, so bare
              -inset-0.5 solves the width but derives height from the viewBox
              ratio; the calc classes force a full stretch in both axes. */}
          {active && <svg aria-hidden viewBox={`0 0 ${box.width} ${box.height}`} preserveAspectRatio="none" className="pointer-events-none absolute -inset-0.5 h-[calc(100%+4px)] w-[calc(100%+4px)]">
            <rect x={1} y={1} width={box.width - 2} height={box.height - 2} rx={15} fill="none" stroke="currentColor" strokeWidth={2} className="text-line" />
            <path d={ringPath(box.width, box.height, 1, 15)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" pathLength={100}
              strokeDasharray={`${Math.min(102, displayed)} 200`} className="text-accent transition-[stroke-dasharray] duration-200 ease-linear" />
          </svg>}
          {active && <span aria-hidden className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-1.5 py-0.5 text-2xs font-medium tabular-nums text-on-primary">{Math.round(displayed)}%</span>}
          <span aria-hidden className={cn('pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2', staggerContainer(idleReveal), active && 'opacity-0')}>
            <span className={cn('flex size-11 items-center justify-center rounded-lg bg-primary-soft text-accent', staggerLine(idleReveal))}><Upload size={24} aria-hidden="true" /></span>
            <strong className={cn('text-sm font-medium text-ink', staggerLine(idleReveal))}>
              {dragging
                ? t('松开即可添加文件')
                : session
                  ? t('重新选择原文件以继续')
                  : multipleMode
                    ? (queue.length ? t('点击继续添加，或拖入更多文件') : t('将文件拖到这里，支持多选'))
                    : (file ? t('点击替换，或拖入其他文件') : t('将文件拖到这里'))}
            </strong>
            <span className={cn('text-xs text-muted', staggerLine(idleReveal))}>{typeHint}</span>
            <span className={cn('text-xs text-muted', staggerLine(idleReveal))}>
              {policy.data
                ? (multipleMode && maxFiles !== undefined
                  ? t('单文件最大 {{size}} · 最多可同时上传 {{count}} 个文件', { size: bytes(sizeLimit), count: maxFiles })
                  : t('单文件最大 {{size}} · 支持分片续传', { size: bytes(sizeLimit) }))
                : t('正在读取策略…')}
            </span>
          </span>
          {(active || busyReveal === 'hiding') && <span aria-hidden className={cn('pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5', staggerContainer(busyReveal))}>
            <span className={cn('flex size-11 items-center justify-center rounded-lg border border-line bg-surface text-muted', staggerLine(busyReveal))}><FileGlyph name={busyFileName} /></span>
            <strong className={cn('max-w-[90%] truncate text-sm font-medium text-ink', staggerLine(busyReveal))}>{busyFileName}</strong>
            {active && !showComplete && <span className={cn('relative block h-5 w-full text-xs text-muted', staggerLine(busyReveal))}>
              <span className={cn('absolute inset-x-0', busyStage === 'hashing' ? staggerLine('shown') : staggerLine('hidden'))}>{t('正在核对文件内容')}</span>
              <span className={cn('absolute inset-x-0', busyStage === 'uploading' ? staggerLine('shown') : staggerLine('hidden'))}>{t('已上传 {{loaded}} / {{total}} · {{done}} / {{count}} 个分片', { loaded: bytes(busyProgress.loaded), total: bytes(busyProgress.total), done: busyProgress.completedParts, count: busyProgress.totalParts })}</span>
              <span className={cn('absolute inset-x-0', busyStage === 'confirming' ? staggerLine('shown') : staggerLine('hidden'))}>{t('正在确认文件')}</span>
            </span>}
            {showComplete && <span className={cn('relative block h-5 w-full text-xs text-muted', staggerLine(busyReveal))}><span className={cn('absolute inset-x-0', staggerLine(busyReveal))}>{t('上传完成')}</span></span>}
          </span>}
        </button>
        {!multipleMode && selected && <div className="upload-file-card flex items-center gap-2.5 rounded-lg border border-line bg-surface-alt px-3 py-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-muted"><FileGlyph name={file?.name ?? resume?.original_name ?? ''} /></span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-sm text-ink" title={file?.name ?? resume?.original_name}>{file?.name ?? resume?.original_name}</strong>
            <small className="block text-2xs text-muted">{bytes(selected.size)}{resume && !file ? ` · ${t('等待选择原文件')}` : ''}</small>
          </div>
          {file && <span className="shrink-0 whitespace-nowrap rounded-full bg-primary-soft px-2 py-0.5 text-2xs font-medium text-accent">{t('已选择')}</span>}
          {file && !pending && !lock && <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t('移除已选文件')} onClick={() => { pick(null); if (input.current) input.current.value = ''; zone.current?.focus(); }}><X size={17} /></Button>}
        </div>}
        {multipleMode && resolvedQueue.length > 0 && <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>{doneCount > 0 ? t('已完成 {{done}} / {{total}} 个文件', { done: doneCount, total: resolvedQueue.length }) : t('已选择 {{count}} 个文件', { count: resolvedQueue.length })}</span>
            {!pending && !lock && <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={clearQueue}>{t('清空选择')}</Button>}
          </div>
          <ul className="flex max-h-56 flex-col gap-2 overflow-y-auto" aria-label={t('上传队列')}>
            {resolvedQueue.map(({ item, displayStatus, errorMessage, canRetry }) => {
              const rowPercent = queueItemPercent(item);
              return <li key={item.id} className="upload-file-card flex flex-col gap-1.5 rounded-lg border border-line bg-surface-alt px-3 py-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-muted"><FileGlyph name={item.file.name} /></span>
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-sm text-ink" title={item.file.name}>{item.file.name}</strong>
                    <small className="block text-2xs text-muted">
                      {bytes(item.file.size)}
                      {displayStatus === 'uploading' || displayStatus === 'paused' ? ` · ${rowPercent}%` : ''}
                    </small>
                  </div>
                  {displayStatus === 'done' && <Badge variant="success"><Check size={12} aria-hidden="true" />{t('已完成')}</Badge>}
                  {displayStatus === 'uploading' && <Badge variant="primary" dot>{t('上传中')}</Badge>}
                  {displayStatus === 'paused' && <Badge variant="warning">{t('已暂停')}</Badge>}
                  {displayStatus === 'error' && <Badge variant="danger">{t('上传失败')}</Badge>}
                  {displayStatus === 'queued' && <Badge variant="subtle">{t('待上传')}</Badge>}
                  {canRetry && !pending && !lock && <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs" onClick={() => void runBatch([item.id])}><RotateCcw size={13} aria-hidden="true" />{t('重试')}</Button>}
                  {displayStatus !== 'uploading' && !pending && !lock && <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t('移除文件 {{name}}', { name: item.file.name })} onClick={() => removeQueueItem(item.id)}><X size={16} aria-hidden="true" /></Button>}
                </div>
                {(displayStatus === 'uploading' || displayStatus === 'paused') && <Progress value={rowPercent} aria-label={item.file.name} />}
                {displayStatus === 'error' && errorMessage && <p role="alert" className="text-xs text-danger">{errorMessage}</p>}
              </li>;
            })}
          </ul>
        </div>}
        {showUploadPath && <label className="flex flex-col gap-1.5 text-sm font-medium">{t('上传路径')}<SimpleSelect aria-label={t('上传路径')} value={uploadPath || policy.data!.upload_paths![0]} disabled={pending} onChange={event => setUploadPath(event)} options={selectOptions(<>{policy.data!.upload_paths!.map(path => <option key={path} value={path}>{path}</option>)}</>)} /></label>}
        {!multipleMode && invalidType && <p role="alert" className="text-sm text-danger">{typeErrorMessage ?? t('不支持的文件格式，请上传 {{types}}', { types: typeLabel })}</p>}
        {!multipleMode && invalidExtension && !invalidType && <p role="alert" className="text-sm text-danger">{t('文件扩展名不在允许列表中')}</p>}
        {!multipleMode && tooLarge && <p role="alert" className="text-sm text-danger">{exceededBusinessLimit ? t('文件不能超过 {{size}}', { size: bytes(maxSize!) }) : t('文件超过管理员设置的大小上限')}</p>}
        {!multipleMode && !active && (session || discard.isPending) && <div role="status" className="flex flex-col gap-1.5 rounded-lg border border-line px-3 py-2.5">
          <div className="flex items-center gap-2">
            {discard.isPending ? <LoaderCircle size={16} className="animate-spin text-accent" aria-hidden="true" /> : <Pause size={16} className="text-muted" aria-hidden="true" />}
            <strong className="text-sm text-ink">{discard.isPending ? t('正在取消上传') : t('上传已暂停')}</strong>
            <span className="ms-auto text-sm font-medium tabular-nums text-ink">{percent}%</span>
          </div>
          <Progress value={percent} aria-label={t('上传进度')} />
          <small className="text-2xs text-muted">{t('已上传 {{loaded}} / {{total}} · {{done}} / {{count}} 个分片', { loaded: bytes(progress.loaded), total: bytes(progress.total), done: progress.completedParts, count: progress.totalParts })}</small>
        </div>}
        <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
          {!multipleMode && session && !pending && !lock && <Button variant="ghost" className="text-danger hover:text-danger" disabled={discard.isPending} onClick={() => discard.mutate()}><Trash2 size={14} aria-hidden="true" />{t('放弃上传')}</Button>}
          {/* Pausing must stay available while parts are in flight; the lock only guards the post-completion hold. */}
          <Button variant="secondary" disabled={(!pendingUpload && lock) || (!multipleMode && discard.isPending) || (multipleMode ? (batchRunning && activeItem?.stage === 'confirming') : (stage === 'confirming' && upload.isPending))}
            onClick={() => { if (pendingUpload) abort.current?.abort(); else onClose(); }}>
            {pendingUpload
              ? <><Pause size={15} aria-hidden="true" />{t('暂停上传')}</>
              : multipleMode
                ? (hasPausedSession ? t('稍后继续') : resolvedQueue.length > 0 && doneCount === resolvedQueue.length ? t('完成') : t('取消'))
                : (session ? t('稍后继续') : t('取消'))}
          </Button>
          <Button type="submit" pending={pending}
            disabled={multipleMode
              ? (lock || pending || policy.isPending || policy.isError || runnableEntries.length === 0)
              : (lock || !file || pending || tooLarge || invalidExtension || invalidType || policy.isPending || policy.isError || (!!resume && (status.isPending || status.isError)))}>
            {!pending && ((multipleMode ? resumeBatch : paused) ? <Play size={16} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />)}
            {pending ? t('处理中…') : (multipleMode ? resumeBatch : !!session) ? t('继续上传') : t('开始上传')}
          </Button>
        </div>
        {policy.isError && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
          {t(policy.error.message)}
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => void policy.refetch()}>{t('重试')}</Button>
        </p>}
        {status.isError && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
          {t('上传会话不可用，请删除后重新上传')}
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => void status.refetch()}>{t('重试')}</Button>
        </p>}
      </form>
    </DialogContent>
  </Dialog>;
}
