import { useEffect, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { t, useLanguage } from '../i18n';

/** How long a notification stays (ms) */
const TOAST_MS = 4000;
/** At most this many at once: a newer one pushes the oldest out */
const MAX_TOASTS = 3;

interface Toast {
  id: number;
  lines: string[];
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Shows a short notification (one line or several) at the bottom of the screen */
export function showToast(lines: string | string[]) {
  const toast = { id: nextId++, lines: Array.isArray(lines) ? lines : [lines] };
  toasts = [...toasts, toast].slice(-MAX_TOASTS);
  emit();
}

export function dismissToast(id: number) {
  toasts = toasts.filter((toast) => toast.id !== id);
  emit();
}

function useToasts(): Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts
  );
}

function ToastItem({ toast }: { toast: Toast }) {
  useEffect(() => {
    const timer = setTimeout(() => dismissToast(toast.id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast.id]);
  return (
    <li className="toast-in pointer-events-auto w-full max-w-md flex items-start gap-3 rounded-lg border border-gray-600 bg-gray-800 px-4 py-3 text-sm text-gray-100 shadow-lg shadow-black/40">
      <div className="flex-1 flex flex-col gap-0.5">
        {toast.lines.map((line, i) => (
          <p key={i} className={i === 0 ? 'font-semibold' : 'text-gray-300'}>
            {line}
          </p>
        ))}
      </div>
      <button onClick={() => dismissToast(toast.id)} className="-mr-1 p-0.5 rounded text-gray-400 hover:text-white" aria-label={t('toast.close')} title={t('toast.close')}>
        <X className="w-4 h-4" aria-hidden />
      </button>
    </li>
  );
}

/** The notifications, fixed at the bottom center; read out by screen readers */
export function Toasts() {
  useLanguage();
  const list = useToasts();
  return (
    <ul role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {list.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ul>
  );
}
