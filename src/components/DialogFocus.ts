import { useEffect } from 'react';
export function useDialogFocus(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const old = document.activeElement as HTMLElement | null;
    const panel = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).at(-1);
    if (!panel) return;
    const controls = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),textarea,select,a[href],[tabindex="0"]',
        ),
      ).filter((el) => el.getClientRects().length);
    if (!panel.contains(document.activeElement)) (controls()[0] ?? panel).focus();
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
      if (e.key !== 'Tab') return;
      const items = controls();
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (i < 0 || (e.shiftKey ? i === 0 : i === items.length - 1)) {
        e.preventDefault();
        items[e.shiftKey ? items.length - 1 : 0]?.focus();
      }
    };
    document.addEventListener('keydown', keys, true);
    return () => {
      document.removeEventListener('keydown', keys, true);
      if (old?.isConnected) old.focus({ preventScroll: true });
    };
  }, [open]);
}
