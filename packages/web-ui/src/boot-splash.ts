// Author: yunnuo <ymz@ebox.vip>
// Description: Coordinate handoff from the pre-React HTML #boot splash overlay to the first ready React surface so cold loads show exactly one continuous loader.
import { useEffect, useState, type ReactNode } from 'react';
import { initialMessagesReady } from './i18n';

const BOOT_ID = 'boot';
const BOOT_OUT_CLASS = 'boot-out';
const FALLBACK_REMOVE_MS = 240;

function bootElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById(BOOT_ID);
}

/** True while the HTML boot splash is still covering the viewport and has not started fading out. */
export function hasActiveBootSplash(): boolean {
  const el = bootElement();
  return !!el && !el.classList.contains(BOOT_OUT_CLASS);
}

/** Idempotently fade out and remove the HTML #boot overlay once the first real view has committed. */
export function dismissBootSplash(): void {
  const el = bootElement();
  if (!el || el.classList.contains(BOOT_OUT_CLASS)) return;
  el.classList.add(BOOT_OUT_CLASS);
  el.setAttribute('aria-hidden', 'true');
  const remove = () => {
    if (el.isConnected) el.remove();
  };
  el.addEventListener('transitionend', remove, { once: true });
  window.setTimeout(remove, FALLBACK_REMOVE_MS);
}

/** Mount inside any ready surface (including inside React <Suspense> boundaries) to release #boot once committed. */
export function BootReady() {
  useEffect(() => {
    dismissBootSplash();
  }, []);
  return null;
}

/** Keep cold English views, including cached loading fallbacks, behind #boot until the catalog settles. */
export function BootMessages({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(initialMessagesReady === undefined);
  useEffect(() => {
    let active = true;
    if (initialMessagesReady) void initialMessagesReady.then(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  return ready ? children : null;
}
