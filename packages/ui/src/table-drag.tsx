// Author: yunnuo <ymz@ebox.vip>
// Description: Reusable table row drag handles for native mouse drag, touch/pen pointers and keyboard reordering.
import { useId, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes } from 'react';
import { GripVertical } from 'lucide-react';
import { Button } from './button';
import { cn } from './cn';

export type TableDropPosition = 'before' | 'inside' | 'after';
type Target = { id: string };
type Landing<T> = { target: T; position: TableDropPosition };

export function useTableRowDrag<T extends Target>({ canDrop, onDrop, onKeyboardMove, disabled = false }: {
  canDrop: (source: string, target: T, position: TableDropPosition) => boolean;
  onDrop: (source: string, target: T, position: TableDropPosition) => void;
  onKeyboardMove: (source: string, direction: -1 | 1) => void;
  disabled?: boolean;
}) {
  const owner = useId();
  const targets = useRef(new Map<string, { target: T; insideOnly: boolean }>());
  const source = useRef<string | null>(null);
  const landing = useRef<Landing<T> | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; source: string; active: boolean } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ id: string; mode: TableDropPosition } | null>(null);
  const end = () => { source.current = null; landing.current = null; pointer.current = null; setDragId(null); setDropHint(null); };
  const start = (id: string) => { source.current = id; setDragId(id); };
  const over = (row: HTMLElement, clientY: number) => {
    const record = targets.current.get(row.dataset.tableDragTarget ?? '');
    if (disabled || !source.current || !record || row.dataset.tableDragOwner !== owner) { landing.current = null; setDropHint(null); return false; }
    const rect = row.getBoundingClientRect();
    const position = record.insideOnly ? 'inside' : clientY < rect.top + rect.height / 3 ? 'before' : clientY > rect.bottom - rect.height / 3 ? 'after' : 'inside';
    if (!canDrop(source.current, record.target, position)) { landing.current = null; setDropHint(null); return false; }
    landing.current = { target: record.target, position };
    setDropHint(previous => previous?.id === record.target.id && previous.mode === position ? previous : { id: record.target.id, mode: position });
    return true;
  };
  const finish = () => {
    const id = source.current; const at = landing.current;
    if (!disabled && id && at && canDrop(id, at.target, at.position)) onDrop(id, at.target, at.position);
    end();
  };
  const rowProps = (target: T, insideOnly = false): HTMLAttributes<HTMLTableRowElement> & { 'data-table-drag-target': string; 'data-table-drag-owner': string } => {
    targets.current.set(target.id, { target, insideOnly });
    return {
      'data-table-drag-target': target.id, 'data-table-drag-owner': owner,
      onDragOver: event => { if (over(event.currentTarget, event.clientY)) { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'; } },
      onDrop: event => { if (!source.current) return; event.preventDefault(); if (landing.current?.target.id === target.id) finish(); else end(); },
    };
  };
  const handleProps = (id: string): ButtonHTMLAttributes<HTMLButtonElement> => ({
    disabled, draggable: !disabled, 'aria-pressed': dragId === id,
    onDragStart: event => { if (disabled) { event.preventDefault(); return; } start(id); if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); } },
    onDragEnd: end,
    onKeyDown: event => { if (event.key === 'Escape') { event.preventDefault(); end(); } else if (!disabled && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); onKeyboardMove(id, event.key === 'ArrowUp' ? -1 : 1); } },
    onPointerDown: event => {
      if (disabled || event.pointerType === 'mouse' || event.button !== 0) return;
      event.preventDefault();
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, source: id, active: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: event => {
      const state = pointer.current;
      if (!state || state.id !== event.pointerId) return;
      if (!state.active && Math.hypot(event.clientX - state.x, event.clientY - state.y) < 6) return;
      if (!state.active) { state.active = true; start(state.source); }
      const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('tr[data-table-drag-target]');
      if (element) over(element, event.clientY); else { landing.current = null; setDropHint(null); }
      const scroll = event.currentTarget.closest('main') ?? document.scrollingElement;
      if (scroll) { const rect = scroll.getBoundingClientRect(); if (event.clientY < rect.top + 48) scroll.scrollTop -= 16; else if (event.clientY > Math.min(rect.bottom, window.innerHeight) - 48) scroll.scrollTop += 16; }
    },
    onPointerUp: event => { if (pointer.current?.id === event.pointerId) finish(); },
    // Native mouse dragging cancels its pointer stream after dragstart. Only
    // cancel a pointer-driven touch/pen gesture here; dragend owns mouse cleanup.
    onPointerCancel: event => { if (pointer.current?.id === event.pointerId) end(); },
    onLostPointerCapture: () => { if (pointer.current) end(); },
  });
  return { dragId, dropHint, rowProps, handleProps };
}

export function TableDragHandle({ label, hint, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; hint: string }) {
  return <Button type="button" variant="ghost" size="icon" className={cn('size-7 shrink-0 touch-none cursor-grab text-subtle active:cursor-grabbing', className)} aria-label={label} aria-description={hint} title={hint} {...props}><GripVertical size={15} aria-hidden="true" /></Button>;
}
