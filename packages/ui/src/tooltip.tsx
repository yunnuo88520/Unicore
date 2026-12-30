// Author: yunnuo <ymz@ebox.vip>
// Description: Radix tooltip with the legacy single-child label API; viewport collision is handled by Radix.
import { createContext, useContext, type ComponentProps, type ReactElement, type HTMLAttributes } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { t, useLocale } from './i18n';

const TooltipProviderContext = createContext(false);

export function TooltipProvider({ delayDuration = 200, skipDelayDuration = 100, children, ...props }: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipProviderContext.Provider value={true}>
    <TooltipPrimitive.Provider delayDuration={delayDuration} skipDelayDuration={skipDelayDuration} {...props}>{children}</TooltipPrimitive.Provider>
  </TooltipProviderContext.Provider>;
}

export function Tooltip({ label, side, children }: { label: string; side?: 'top' | 'right' | 'bottom' | 'left'; children: ReactElement<HTMLAttributes<HTMLElement>> }) {
  useLocale();
  const sharedProvider = useContext(TooltipProviderContext);
  const content = <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} collisionPadding={8}
          className="z-[60] max-w-64 rounded-md bg-ink px-2 py-1 text-xs text-background shadow-modal ui-motion-floating">
          {t(label)}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>;
  return sharedProvider ? content : <TooltipProvider>{content}</TooltipProvider>;
}
