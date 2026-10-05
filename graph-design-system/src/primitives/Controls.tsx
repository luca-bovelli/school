import { useEffect, useId, useRef, type ReactNode } from "react";
import { GlassTextButton } from "./GlassTextButton";

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="ds-switch"
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
export function SegmentedControl({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="ds-segments" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
export function Field({
  label,
  children,
  value,
}: {
  label: string;
  children: ReactNode;
  value?: ReactNode;
}) {
  return (
    <label className="ds-field">
      <span>
        {label}
        {value !== undefined && <output>{value}</output>}
      </span>
      {children}
    </label>
  );
}
export function ConfirmationDialog({
  open,
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    else if (!open) ref.current?.close();
  }, [open]);
  return (
    <dialog
      className="ds-dialog"
      ref={ref}
      aria-labelledby={id}
      aria-describedby={id + "-copy"}
      onCancel={onCancel}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onCancel();
        }
      }}
    >
      <h2 id={id}>{title}</h2>
      <p id={id + "-copy"}>{message}</p>
      <div className="ds-dialog-actions">
        <GlassTextButton label={cancelLabel} onClick={onCancel} />
        <GlassTextButton label={confirmLabel} color="red" onClick={onConfirm} />
      </div>
    </dialog>
  );
}
