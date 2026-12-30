// Author: yunnuo <ymz@ebox.vip>
// Description: Tooltips retain a standalone fallback and share hover timing under the application provider.
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Tooltip, TooltipProvider } from './tooltip';

afterEach(() => vi.useRealTimers());

it('opens a standalone tooltip on keyboard focus without an explicit provider', async () => {
  render(<Tooltip label="Standalone hint"><button>Icon</button></Tooltip>);
  await userEvent.tab();
  expect(await screen.findByRole('tooltip')).toHaveTextContent('Standalone hint');
});

it('skips the initial hover delay when moving between tooltips in one provider', () => {
  vi.useFakeTimers();
  render(<TooltipProvider delayDuration={200} skipDelayDuration={100} disableHoverableContent>
    <Tooltip label="First hint"><button>First icon</button></Tooltip>
    <Tooltip label="Second hint"><button>Second icon</button></Tooltip>
  </TooltipProvider>);
  const first = screen.getByRole('button', { name: 'First icon' });
  fireEvent.pointerMove(first, { pointerType: 'mouse' });
  expect(screen.queryByRole('tooltip')).toBeNull();
  act(() => vi.advanceTimersByTime(200));
  expect(screen.getByRole('tooltip')).toHaveTextContent('First hint');
  fireEvent.pointerLeave(first, { pointerType: 'mouse' });
  fireEvent.pointerMove(screen.getByRole('button', { name: 'Second icon' }), { pointerType: 'mouse' });
  expect(screen.getByRole('tooltip')).toHaveTextContent('Second hint');
});
