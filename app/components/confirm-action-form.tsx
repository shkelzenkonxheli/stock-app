"use client";

import type { ReactNode } from "react";

type ConfirmActionFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  hiddenFields: Array<{
    name: string;
    value: string | number;
  }>;
  confirmMessage: string;
  buttonLabel: string;
  accessibleLabel?: string;
  className: string;
  disabled?: boolean;
  children?: ReactNode;
};

export function ConfirmActionForm({
  action,
  hiddenFields,
  confirmMessage,
  buttonLabel,
  accessibleLabel,
  className,
  disabled = false,
  children,
}: ConfirmActionFormProps) {
  return (
    <form action={action}>
      {hiddenFields.map((field) => (
        <input
          key={field.name}
          type="hidden"
          name={field.name}
          value={field.value}
        />
      ))}
      <button
        type="submit"
        aria-label={accessibleLabel ?? buttonLabel}
        className={className}
        disabled={disabled}
        onClick={(event) => {
          if (disabled) {
            event.preventDefault();
            return;
          }

          if (!window.confirm(confirmMessage)) {
            event.preventDefault();
          }
        }}
      >
        {children ?? buttonLabel}
      </button>
    </form>
  );
}
