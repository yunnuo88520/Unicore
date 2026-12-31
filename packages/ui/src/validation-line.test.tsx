// Author: yunnuo <ymz@ebox.vip>
// Description: Feedback keeps one reserved line across empty, error and informational states.
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ValidationLine } from './validation-line';

it('keeps the same fixed slot while updating or clearing an accessible error', () => {
  const view = render(<ValidationLine id="field-error" />);
  const slot = view.container.firstElementChild;
  expect(slot).toBeEmptyDOMElement();
  expect(slot).toHaveClass('h-4', 'shrink-0');
  view.rerender(<ValidationLine id="field-error" message="Choose a value" />);
  expect(view.container.firstElementChild).toBe(slot);
  expect(slot).toContainElement(screen.getByRole('alert'));
  expect(screen.getByRole('alert')).toHaveClass('absolute', 'truncate');
  expect(view.container.querySelectorAll('#field-error')).toHaveLength(1);
  view.rerender(<ValidationLine id="field-error" />);
  expect(view.container.firstElementChild).toBe(slot);
  expect(slot).toBeEmptyDOMElement();
});

it('uses a neutral status message in the same reserved slot for asynchronous information', () => {
  render(<ValidationLine role="status" message="No available roles" />);
  expect(screen.getByRole('status')).toHaveClass('text-muted');
  expect(screen.queryByRole('alert')).toBeNull();
});
