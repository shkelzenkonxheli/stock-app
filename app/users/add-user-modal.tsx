"use client";

import { useEffect, useRef } from "react";
import { STAFF_EMAIL_DOMAIN } from "@/lib/account-login";
import { useRouter } from "next/navigation";

type AddUserModalProps = {
  action: (formData: FormData) => void | Promise<void>;
  open: boolean;
  message?: {
    type: "error" | "success";
    text: string;
  } | null;
};

export function AddUserModal({ action, open, message }: AddUserModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    }

    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const closeModal = () => {
    dialogRef.current?.close();
    router.replace("/users");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => router.replace("/users?add=1")}
        className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_25px_rgba(15,23,42,0.18)] transition hover:bg-slate-800"
      >
        + Add User
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(560px,calc(100%-1.5rem))] rounded-[28px] border border-slate-200 bg-white p-0 text-left shadow-[0_28px_90px_rgba(15,23,42,0.24)] backdrop:bg-slate-950/45"
        onClose={() => router.replace("/users")}
      >
        <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                User Setup
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                Shto user te ri
              </h2>
            </div>

            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
            >
              Mbyll
            </button>
          </div>
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6">
          {message ? (
            <div
              className={`rounded-2xl px-4 py-3 text-sm ${
                message.type === "error"
                  ? "border border-rose-200 bg-rose-50 text-rose-700"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              {message.text}
            </div>
          ) : null}

          <form action={action} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="name" className="block text-sm font-medium text-slate-800">
                Emri
              </label>
              <input
                id="name"
                name="name"
                type="text"
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                placeholder="p.sh. Ardit"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="username" className="block text-sm font-medium text-slate-800">
                Përdoruesi
              </label>
              <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-slate-400">
                <input id="username" name="username" type="text" required maxLength={63}
                  autoCapitalize="none" spellCheck={false} pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{0,62}"
                  className="min-w-0 flex-1 px-3 py-2.5 outline-none" placeholder="ardit" />
                <span className="shrink-0 border-l border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">@{STAFF_EMAIL_DOMAIN}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-slate-800"
                >
                  Fjalëkalimi i përkohshëm
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                  required minLength={8} maxLength={128} autoComplete="new-password"
                  placeholder="Të paktën 8 karaktere"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="role" className="block text-sm font-medium text-slate-800">
                  Roli
                </label>
                <select
                  id="role"
                  name="role"
                  defaultValue="SELLER"
                  className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                >
                  <option value="SELLER">SELLER</option>
                  <option value="WAREHOUSE">WAREHOUSE</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_25px_rgba(15,23,42,0.18)] transition hover:bg-slate-800"
            >
              Krijo userin
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
