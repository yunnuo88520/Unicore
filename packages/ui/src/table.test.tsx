// Author: yunnuo <ymz@ebox.vip>
// Description: Table primitive: the scroll wrapper flags horizontal overflow for sticky-column affordances.
import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

let fireObserver: (() => void) | null = null;

afterEach(() => { fireObserver = null; });

// Replace the global no-op stub with one that hands the measure callback back to the test.
function stubResizeObserver() {
  class ObserverStub {
    constructor(callback: ResizeObserverCallback) { fireObserver = () => callback([], this as unknown as ResizeObserver); }
    observe() {} unobserve() {} disconnect() {}
  }
  Object.defineProperty(window, 'ResizeObserver', { writable: true, value: ObserverStub });
}

function simpleTable() {
  return <Table>
    <TableHeader><TableRow><TableHead>名称</TableHead></TableRow></TableHeader>
    <TableBody><TableRow><TableCell>值</TableCell></TableRow></TableBody>
  </Table>;
}

it('flags the scroll wrapper only while the content overflows horizontally', () => {
  stubResizeObserver();
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(900);
  const scrollWidth = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1240);
  const view = render(simpleTable());
  const wrapper = view.container.firstElementChild as HTMLElement;
  expect(wrapper).toHaveAttribute('data-x-scrollable');

  // The observer keeps the flag fresh without a React re-render: content shrinking below
  // the wrapper width clears it through the same measurement path.
  scrollWidth.mockReturnValue(900);
  expect(fireObserver).toBeTruthy();
  fireObserver!();
  expect(wrapper).not.toHaveAttribute('data-x-scrollable');
});

it('leaves the scroll wrapper unflagged when the table fits its container', () => {
  stubResizeObserver();
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(900);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(860);
  const view = render(simpleTable());
  expect(view.container.firstElementChild).not.toHaveAttribute('data-x-scrollable');
});
