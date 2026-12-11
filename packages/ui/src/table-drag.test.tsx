// Author: yunnuo <ymz@ebox.vip>
// Description: Native mouse drag survives pointer cancellation; touch completion and cancellation reject stale targets.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Table, TableBody, TableCell, TableRow } from './table';
import { TableDragHandle, useTableRowDrag } from './table-drag';

it('keeps a native mouse drag active when the browser cancels its pointer stream', () => {
  const onDrop = vi.fn();
  function Harness() {
    const drag = useTableRowDrag({ canDrop: (id, target) => id !== target.id, onDrop, onKeyboardMove: vi.fn() });
    return <Table><TableBody>{['one', 'two'].map(id => <TableRow key={id} {...drag.rowProps({ id })}><TableCell><TableDragHandle label={id} hint="Drag or use arrow keys" {...drag.handleProps(id)} /></TableCell></TableRow>)}</TableBody></Table>;
  }
  render(<Harness />);
  const handle = screen.getByRole('button', { name: 'one' });
  const row = screen.getByRole('button', { name: 'two' }).closest('tr')!;
  row.getBoundingClientRect = () => ({ top: 0, bottom: 60, height: 60 } as DOMRect);
  fireEvent.dragStart(handle);
  fireEvent.pointerCancel(handle, { pointerId: 1, pointerType: 'mouse' });
  expect(handle).toHaveAttribute('aria-pressed', 'true');
  const over = new Event('dragover', { bubbles: true, cancelable: true });
  Object.defineProperty(over, 'clientY', { value: 2 });
  fireEvent(row, over);
  fireEvent.drop(row);
  fireEvent.dragEnd(handle);
  expect(onDrop).toHaveBeenCalledExactlyOnceWith('one', { id: 'two' }, 'before');
  expect(handle).toHaveAttribute('aria-pressed', 'false');
});

it('completes a touch drop, but cancels after leaving the owning table or receiving pointercancel', () => {
  const onDrop = vi.fn();
  function Harness() {
    const drag = useTableRowDrag({ canDrop: (id, target) => id !== target.id, onDrop, onKeyboardMove: vi.fn() });
    return <Table><TableBody>{['one', 'two'].map(id => <TableRow key={id} {...drag.rowProps({ id })}><TableCell><TableDragHandle label={id} hint="Drag or use arrow keys" {...drag.handleProps(id)} /></TableCell></TableRow>)}</TableBody></Table>;
  }
  render(<Harness />);
  const handle = screen.getByRole('button', { name: 'one' });
  const row = screen.getByRole('button', { name: 'two' }).closest('tr')!;
  handle.setPointerCapture = vi.fn();
  row.getBoundingClientRect = () => ({ top: 0, bottom: 60, height: 60 } as DOMRect);
  const hit = vi.fn().mockReturnValue(row);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit });
  const pointer = (type: string, y: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'touch' }, button: { value: 0 }, clientX: { value: 10 }, clientY: { value: y } });
    fireEvent(handle, event);
  };
  pointer('pointerdown', 5); pointer('pointermove', 57); pointer('pointerup', 57);
  expect(onDrop).toHaveBeenCalledExactlyOnceWith('one', { id: 'two' }, 'after');
  onDrop.mockClear();
  pointer('pointerdown', 5); pointer('pointermove', 57);
  const foreign = document.createElement('tr');
  foreign.dataset.tableDragTarget = 'two'; foreign.dataset.tableDragOwner = 'another-table';
  const outside = document.createElement('td'); foreign.appendChild(outside);
  hit.mockReturnValue(outside);
  pointer('pointermove', 59); pointer('pointerup', 59);
  expect(onDrop).not.toHaveBeenCalled();
  hit.mockReturnValue(row);
  pointer('pointerdown', 5); pointer('pointermove', 57); pointer('pointercancel', 57); pointer('pointerup', 57);
  expect(onDrop).not.toHaveBeenCalled();
});
