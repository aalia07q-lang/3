import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface ToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const toneStyle =
    toast.tone === 'error'
      ? 'bg-rose-950 text-white border-rose-800'
      : toast.tone === 'info'
      ? 'bg-[#1f1216] text-white border-[#3e262d]'
      : 'bg-emerald-950 text-white border-emerald-800';

  const Icon =
    toast.tone === 'error'
      ? AlertCircle
      : toast.tone === 'info'
      ? Info
      : CheckCircle2;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md pointer-events-none">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto pop-in flex items-center gap-2.5 px-4 py-3 rounded-2xl border shadow-xl ${toneStyle}`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <p className="text-xs sm:text-sm font-medium flex-1 leading-snug">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 rounded-lg opacity-75 hover:opacity-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
