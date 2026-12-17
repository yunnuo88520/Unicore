// Author: yunnuo <ymz@ebox.vip>
// Description: Shared icon and icon-badge primitives enforcing consistent optical sizing, token tones, and accessible roles for derived applications.
import { forwardRef, type ComponentType, type HTMLAttributes, type SVGProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './cn';

/** Any Lucide icon or custom SVG component accepting standard size/className/aria props. */
export type IconComponent = ComponentType<
  SVGProps<SVGSVGElement> & {
    size?: number | string;
    strokeWidth?: number | string;
  }
>;

export const iconSizes = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 20,
  xl: 24,
} as const;

export type IconSize = keyof typeof iconSizes;

const iconToneVariants = cva('shrink-0', {
  variants: {
    tone: {
      inherit: '',
      ink: 'text-ink',
      muted: 'text-muted',
      subtle: 'text-subtle',
      accent: 'text-accent',
      success: 'text-success',
      warning: 'text-warning',
      danger: 'text-danger',
      info: 'text-info',
    },
  },
  defaultVariants: { tone: 'inherit' },
});

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> &
  VariantProps<typeof iconToneVariants> & {
    icon: IconComponent;
    /** Preset optical scale (`xs=14`, `sm=16`, `md=18`, `lg=20`, `xl=24`) or an explicit pixel number. */
    size?: IconSize | number;
    strokeWidth?: number;
    /** Accessible label; omit for decorative icons (which default to aria-hidden="true"). */
    label?: string;
  };

/** Normalized icon wrapper over Lucide and custom product SVG components. */
export function Icon({
  icon: Glyph,
  size = 'sm',
  tone,
  strokeWidth,
  label,
  className,
  ...props
}: IconProps) {
  const pixelSize = typeof size === 'number' ? size : iconSizes[size];
  const accessibility = label
    ? ({ role: 'img', 'aria-label': label, 'aria-hidden': undefined } as const)
    : ({ 'aria-hidden': true } as const);
  return (
    <Glyph
      width={pixelSize}
      height={pixelSize}
      size={pixelSize}
      strokeWidth={strokeWidth}
      {...(strokeWidth !== undefined ? { 'data-explicit-stroke': '' } : {})}
      className={cn(iconToneVariants({ tone }), className)}
      {...accessibility}
      {...props}
    />
  );
}

const iconBadgeVariants = cva('inline-flex shrink-0 items-center justify-center border', {
  variants: {
    tone: {
      neutral: 'border-line bg-surface-alt text-muted',
      surface: 'border-line bg-surface text-ink shadow-tint',
      primary: 'border-primary-line/70 bg-primary-soft text-accent shadow-tint',
      success: 'border-success-line bg-success-soft text-success',
      warning: 'border-warning-line bg-warning-soft text-warning',
      danger: 'border-danger-line bg-danger-soft text-danger',
      info: 'border-info-line bg-info-soft text-info',
    },
    size: {
      sm: 'size-8 rounded-lg',
      md: 'size-9 rounded-lg',
      lg: 'size-10 rounded-xl',
      xl: 'size-12 rounded-xl',
    },
  },
  defaultVariants: {
    tone: 'primary',
    size: 'md',
  },
});

const badgeGlyphSize: Record<NonNullable<VariantProps<typeof iconBadgeVariants>['size']>, number> = {
  sm: 15,
  md: 17,
  lg: 20,
  xl: 24,
};

export type IconBadgeProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> &
  VariantProps<typeof iconBadgeVariants> & {
    icon: IconComponent;
    iconSize?: IconSize | number;
    strokeWidth?: number;
    label?: string;
  };

/** Framed semantic icon container for section headers, empty states, KPI tiles, and feature cards. */
export const IconBadge = forwardRef<HTMLSpanElement, IconBadgeProps>(function IconBadge(
  { icon, tone, size = 'md', iconSize, strokeWidth, label, className, ...props },
  ref,
) {
  const resolvedGlyphSize = iconSize ?? badgeGlyphSize[size ?? 'md'];
  return (
    <span
      ref={ref}
      data-slot="icon-badge"
      aria-hidden={label ? undefined : true}
      className={cn(iconBadgeVariants({ tone, size }), className)}
      {...props}
    >
      <Icon icon={icon} size={resolvedGlyphSize} strokeWidth={strokeWidth} label={label} />
    </span>
  );
});
