import { Icons } from "./AdminIcons";
import { formatStatus } from "./formatters";

const STATUS_STYLES = {
  SUBMITTED: "bg-slate-100 text-slate-700 ring-slate-200",
  HUMAN_REVIEW: "bg-amber-50 text-amber-800 ring-amber-200",
  PENDING: "bg-amber-50 text-amber-700 ring-amber-200",
  UNDER_REVIEW: "bg-blue-50 text-blue-700 ring-blue-200",
  IN_PROGRESS: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  ESCALATED: "bg-rose-50 text-rose-700 ring-rose-200",
  RESOLVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-zinc-100 text-zinc-700 ring-zinc-300",
};

const PRIORITY_STYLES = {
  LOW: "bg-slate-50 text-slate-600 ring-slate-200",
  MEDIUM: "bg-sky-50 text-sky-700 ring-sky-200",
  HIGH: "bg-orange-50 text-orange-700 ring-orange-200",
  URGENT: "bg-red-50 text-red-700 ring-red-200",
};

const CATEGORY_STYLES = {
  SCHOLARSHIP: "bg-indigo-50 text-indigo-700",
  ELECTRICITY: "bg-amber-50 text-amber-800",
  HARASSMENT: "bg-rose-50 text-rose-700",
  OTHER: "bg-slate-100 text-slate-700",
};

export function StatusBadge({ status }) {
  const cls = STATUS_STYLES[status] || STATUS_STYLES.SUBMITTED;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ring-1 ring-inset whitespace-nowrap ${cls}`}
    >
      {formatStatus(status)}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const normalized = priority || "MEDIUM";
  const cls = PRIORITY_STYLES[normalized] || PRIORITY_STYLES.MEDIUM;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide ring-1 ring-inset whitespace-nowrap ${cls}`}
    >
      {normalized}
    </span>
  );
}

export function CategoryBadge({ category }) {
  const normalized = category || "OTHER";
  const cls = CATEGORY_STYLES[normalized] || CATEGORY_STYLES.OTHER;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${cls}`}
    >
      {formatStatus(normalized)}
    </span>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
        {icon || <Icons.fileText className="w-6 h-6" />}
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {description && (
        <p className="text-sm text-slate-500 mt-1 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingSpinner({ label = "Loading..." }) {
  return (
    <div className="flex items-center justify-center py-16 text-slate-500 gap-3" role="status">
      <span className="w-5 h-5 border-2 border-slate-300 border-t-slate-800 rounded-full animate-spin" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style =
          toast.type === "success"
            ? "bg-emerald-900 text-white border-emerald-700"
            : toast.type === "error"
              ? "bg-rose-900 text-white border-rose-700"
              : "bg-slate-900 text-white border-slate-700";
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-lg border shadow-lg text-sm ${style}`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="opacity-70 hover:opacity-100 shrink-0"
              aria-label="Dismiss notification"
            >
              <Icons.x className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  loading = false,
  onCancel,
  onConfirm,
  children,
}) {
  if (!open) return null;

  const btnStyle =
    confirmVariant === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : "bg-slate-900 hover:bg-slate-800 text-white";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h3 id="confirm-modal-title" className="text-base font-semibold text-slate-900">
              {title}
            </h3>
            {description && (
              <p className="text-sm text-slate-500 mt-1">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="text-slate-400 hover:text-slate-600"
            aria-label="Close modal"
          >
            <Icons.x className="w-5 h-5" />
          </button>
        </div>

        {children && <div className="px-6 py-4">{children}</div>}

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition disabled:opacity-50 ${btnStyle}`}
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
