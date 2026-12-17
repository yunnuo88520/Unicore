// Author: yunnuo <ymz@ebox.vip>
// Description: Unit tests for Icon and IconBadge optical sizing, accessibility roles, and custom SVG components.
import { render, screen } from '@testing-library/react';
import { Rocket } from 'lucide-react';
import type { SVGProps } from 'react';
import { expect, it } from 'vitest';
import { Icon, IconBadge } from './icon';

function CustomGlyph({ size = 16, ...props }: SVGProps<SVGSVGElement> & { size?: number | string }) {
  return (
    <svg data-testid="custom-glyph" width={size} height={size} viewBox="0 0 24 24" {...props}>
      <path d="M4 12h16" />
    </svg>
  );
}

it('marks decorative icons aria-hidden and exposes labelled icons as img', () => {
  const { container } = render(<Icon icon={Rocket} size="md" tone="accent" />);
  const svg = container.querySelector('svg');
  expect(svg).toHaveAttribute('aria-hidden', 'true');
  expect(svg).toHaveAttribute('width', '18');
  expect(svg).toHaveClass('text-accent', 'shrink-0');

  render(<Icon icon={CustomGlyph} size={22} strokeWidth={1.5} label="自定义业务图标" />);
  const named = screen.getByRole('img', { name: '自定义业务图标' });
  expect(named).toHaveAttribute('width', '22');
  expect(named).toHaveAttribute('data-explicit-stroke', '');
});

it('renders IconBadge with semantic tones and proportional inner glyph', () => {
  const { container } = render(<IconBadge icon={Rocket} tone="success" size="lg" />);
  const badge = container.querySelector('[data-slot="icon-badge"]');
  expect(badge).toHaveClass('bg-success-soft', 'text-success', 'size-10');
  expect(badge?.querySelector('svg')).toHaveAttribute('width', '20');
});
