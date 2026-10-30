"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function StockActionsPopover({ anchor, onClose, children }: {
  anchor: HTMLButtonElement;
  onClose: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const height = panel.offsetHeight;
      const margin = 12;
      const below = window.innerHeight - rect.bottom - margin;
      const top = below >= height + 8 || below >= rect.top - margin
        ? rect.bottom + 8
        : rect.top - height - 8;
      panel.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`;
      panel.style.left = `${Math.max(margin, Math.min(rect.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - margin))}px`;
    };
    position();
    panel.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });

    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !anchor.contains(event.target)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchor.focus({ preventScroll: true });
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>("button"));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }
      if (event.key === "Tab") onClose();
    };
    document.addEventListener("pointerdown", dismiss);
    panel.addEventListener("keydown", onKey);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      panel.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={panelRef}
      role="group"
      aria-label="Veprimet e ngjyres"
      onClick={(event) => event.stopPropagation()}
      className="fixed z-[110] max-h-[calc(100dvh-24px)] w-48 max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-[0_12px_40px_rgba(15,23,42,0.18)] [&_button]:min-h-10 [&_button]:text-[13px] [&_button]:outline-none [&_button:focus-visible]:bg-slate-100"
    >
      {children}
    </div>,
    document.body,
  );
}
