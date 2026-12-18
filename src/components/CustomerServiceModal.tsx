import React from 'react';
import { Headphones, Send, Copy, X, ShieldCheck, MessageCircle, ExternalLink } from 'lucide-react';
import { DEFAULT_WHATSAPP_CHANNEL_URL, type AppSettings } from '../types';
import { BrandLogo } from './BrandLogo';

interface CustomerServiceModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function CustomerServiceModal({
  open,
  settings,
  onClose,
  onNotify,
}: CustomerServiceModalProps) {
  if (!open) return null;

  const handle = settings.customerServiceContact || '@Aalia211';
  const link = settings.customerServiceLink || 'https://t.me/Aalia211';
  const whatsappUrl =
    (settings.whatsappChannelLink || '').trim() || DEFAULT_WHATSAPP_CHANNEL_URL;
  const greeting =
    settings.contentFolders?.warningsSupportTexts?.supportGreeting ||
    'Need help with deposits, orders, or wallet verification? Contact support directly.';

  const copyHandle = () => {
    try {
      void navigator.clipboard.writeText(handle);
      onNotify(`Copied ${handle}`);
    } catch {
      onNotify(`Support Telegram: ${handle}`, 'info');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop-enter"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[#f2e4e7] shadow-2xl p-5 sm:p-6 sheet-slide-up">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo src={settings.heroImage} sizeClass="w-10 h-10" alt={settings.appName} />
            <div>
              <h3 className="text-base font-display font-bold text-[#1f1216]">
                {settings.appName} Support
              </h3>
              <p className="text-xs text-[#7d5c65]">Official Customer Desk</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close support dialog"
            className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-[#fbf5f6] flex items-center justify-center text-[#7d5c65]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <Headphones className="w-4 h-4 text-[#c81e3a] shrink-0 mt-0.5" />
            <p className="text-xs text-[#4b3138] leading-relaxed">{greeting}</p>
          </div>

          <div className="flex items-center justify-between gap-3 bg-white border border-[#ebd7dc] rounded-xl px-3.5 py-2.5">
            <div>
              <span className="text-[11px] text-[#7d5c65] block">Official Telegram</span>
              <span className="text-sm font-bold font-mono-num text-[#c81e3a]">
                {handle}
              </span>
            </div>
            <button
              type="button"
              onClick={copyHandle}
              className="h-9 px-3 rounded-lg bg-[#fbf5f6] hover:bg-[#f2e4e7] text-xs font-semibold text-[#1f1216] flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 rounded-xl px-3.5 py-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs font-bold text-emerald-950 block">
                  Join Official WhatsApp Channel
                </span>
                <span className="text-[11px] text-emerald-800 block truncate">
                  Official announcements &amp; updates
                </span>
              </div>
            </div>
            <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0" />
          </a>
        </div>

        <div className="mt-3 flex items-start gap-2 text-[11px] text-[#7d5c65]">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            Never share your password with anyone. Always include your UID and payment screenshot when messaging {handle}.
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl border border-[#ebd7dc] text-xs sm:text-sm font-semibold text-[#1f1216] hover:bg-[#fbf5f6]"
          >
            Close
          </button>
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="h-11 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            <span>Open {handle}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
