import React, { useEffect, useRef, useState } from 'react';
import { X, ShieldAlert } from 'lucide-react';

export interface ConfirmDetailRow {
  label: string;
  value: string;
  mono?: boolean;
  accent?: boolean;
}

interface ActionConfirmModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  badgeText?: string;
  details?: ConfirmDetailRow[];
  note?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ActionConfirmModal = React.memo(function ActionConfirmModal({
  open,
  title,
  subtitle,
  badgeText,
  details = [],
  note,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  busy = false,
  tone = 'danger',
  onConfirm,
  onCancel,
}: ActionConfirmModalProps) {
  const submitLockRef = useRef(false);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !busy) {
      submitLockRef.current = false;
      setLocalSubmitting(false);
    }
  }, [open, busy]);

  if (!open) return null;

  const isBusy = busy || localSubmitting;

  const handleConfirmClick = () => {
    if (busy || submitLockRef.current) return;
    submitLockRef.current = true;
    setLocalSubmitting(true);
    try {
      onConfirm();
    } catch {
      submitLockRef.current = false;
      setLocalSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop-enter"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[#f2e4e7] shadow-2xl p-5 sm:p-6 sheet-slide-up">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 text-[#c81e3a] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              {badgeText && (
                <p className="text-[11px] font-semibold text-[#c81e3a] mb-0.5">
                  {badgeText}
                </p>
              )}
              <h3 className="text-base font-display font-bold text-[#1f1216] leading-snug">
                {title}
              </h3>
              {subtitle && (
                <p className="text-xs text-[#7d5c65] mt-1 leading-relaxed">{subtitle}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-[#fbf5f6] flex items-center justify-center text-[#7d5c65] disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {details.length > 0 && (
          <div className="mt-4 bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-3.5 space-y-2">
            {details.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-[#7d5c65]">{row.label}</span>
                <span
                  className={`text-right break-all ${
                    row.mono ? 'font-mono-num' : ''
                  } ${
                    row.accent
                      ? 'font-bold text-[#c81e3a]'
                      : 'font-semibold text-[#1f1216]'
                  }`}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {note && (
          <p className="mt-3 text-xs text-[#7d5c65] leading-relaxed">{note}</p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="h-11 rounded-xl border border-[#ebd7dc] bg-white hover:bg-[#fbf5f6] text-xs sm:text-sm font-semibold text-[#1f1216] whitespace-nowrap disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleConfirmClick}
            className={`h-11 rounded-xl text-xs sm:text-sm font-semibold text-white whitespace-nowrap disabled:opacity-60 transition-opacity ${
              tone === 'primary'
                ? 'bg-[#1f1216] hover:bg-[#352026]'
                : 'bg-[#c81e3a] hover:bg-[#a9162f]'
            }`}
          >
            {isBusy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
});
