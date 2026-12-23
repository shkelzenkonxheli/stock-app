"use client";

import { useActionState, useState } from "react";

export type LoginError = { message: string; field?: "email" | "password" };

export function LoginForm({ action }: {
  action: (previous: LoginError | null, formData: FormData) => Promise<LoginError | null>;
}) {
  const [loginName, setLoginName] = useState("");
  const [state, submit, pending] = useActionState(action, null);

  return (
    <form action={submit} className="mt-8 space-y-5">
      <div className="space-y-2">
        <label
          htmlFor="email"
          className="block text-sm font-medium text-slate-800"
        >
          Përdoruesi ose emaili
        </label>
        <input
          id="email"
          name="email"
          type="text" required autoComplete="username" autoCapitalize="none" value={loginName} onChange={(event) => setLoginName(event.target.value)} aria-invalid={state?.field === "email"} aria-describedby={state?.field === "email" ? "login-error" : undefined}
          className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
          placeholder="admin@stockapp.com"
        />
      </div>

      <div className="space-y-2">
        <label
          htmlFor="password"
          className="block text-sm font-medium text-slate-800"
        >
          Fjalëkalimi
        </label>
        <input
          id="password"
          name="password"
          type="password" required autoComplete="current-password" aria-invalid={state?.field === "password"} aria-describedby={state?.field !== "email" && state ? "login-error" : undefined}
          className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
          placeholder="********"
        />
      </div>

      {state && (
        <p id="login-error" role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
          {state.message}
        </p>
      )}

      <button
        type="submit" disabled={pending}
        className="inline-flex w-full items-center justify-center rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_25px_rgba(15,23,42,0.18)] transition hover:bg-slate-800 disabled:opacity-60"
      >
        {pending ? "Po kyçesh…" : "Hyr në panel"}
      </button>
    </form>
  );
}
