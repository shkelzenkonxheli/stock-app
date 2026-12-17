"use client";

import { useLayoutEffect, type RefObject } from "react";

export function useDialogFocus(ref: RefObject<HTMLElement | null>, active: boolean) {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!active || !dialog) return;
    const current = document.activeElement;
    const opener = current instanceof HTMLElement && current !== document.body && !dialog.contains(current)
      ? current : dialog.closest("form")?.querySelector<HTMLElement>("[data-picker-trigger]");

    function controls() {
      return [...dialog!.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]")]
        .filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") && element.getClientRects().length > 0);
    }

    function trap(event: KeyboardEvent) {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const focus = document.activeElement;
      const available = controls();
      const first = available[0];
      const last = available.at(-1);
      if (!dialog!.contains(focus) || (!event.shiftKey && focus === last) || (event.shiftKey && focus === first)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }

    const frame = requestAnimationFrame(() => {
      if (!dialog.contains(document.activeElement)) controls()[0]?.focus({ preventScroll: true });
    });
    document.addEventListener("keydown", trap);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", trap);
      requestAnimationFrame(() => {
        if (opener?.isConnected && (document.activeElement === document.body || dialog.contains(document.activeElement))) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, [active, ref]);
}
