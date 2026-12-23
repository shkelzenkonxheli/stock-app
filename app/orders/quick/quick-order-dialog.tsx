"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { QuickOrdersForm, type QuickOrdersFormProps } from "./quick-orders-form";

export function QuickOrderDialog({ triggerClassName, ...props }: QuickOrdersFormProps & { triggerClassName?: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (submissionId && dialog && !dialog.open) dialog.showModal();
  }, [submissionId]);

  const close = useCallback(() => dialogRef.current?.close(), []);
  const complete = useCallback(() => {
    setSaved(true);
    close();
  }, [close]);

  return (
    <>
      <button ref={triggerRef} type="button" className={triggerClassName}
        onClick={() => { setSaved(false); setSubmissionId(crypto.randomUUID()); }}>
        Porosi e shpejtë
      </button>
      {saved && <p role="status" className="self-center text-sm font-medium text-emerald-700">Porosia u ruajt.</p>}
      <dialog ref={dialogRef} aria-labelledby={titleId}
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          if (saving || event.currentTarget.querySelector('[aria-modal="true"]')) event.preventDefault();
        }}
        onClose={(event) => {
          if (event.target !== event.currentTarget) return;
          setSubmissionId(null);
          setSaving(false);
          triggerRef.current?.focus();
        }}
        className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-3xl overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/60 sm:w-[calc(100%-2rem)] sm:rounded-3xl">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id={titleId} className="text-xl font-semibold tracking-tight sm:text-2xl">Porosi e shpejtë</h2>
          <button type="button" disabled={saving} onClick={close} aria-label="Mbyll porosinë e shpejtë"
            className="grid size-10 shrink-0 place-items-center rounded-full text-2xl leading-none text-slate-600 hover:bg-slate-100 disabled:opacity-40">×</button>
        </header>
        {submissionId && (
          <QuickOrdersForm {...props} submissionId={submissionId} onCancel={close} onSaved={complete} onPendingChange={setSaving} />
        )}
      </dialog>
    </>
  );
}
