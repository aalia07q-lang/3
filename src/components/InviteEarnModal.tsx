import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Gift,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_WHATSAPP_CHANNEL_URL,
  REFERRAL_MILESTONE_PKR,
  REFERRAL_TARGET_ORDERS,
  type AppSettings,
  type UserProfile,
} from '../types';
import { BrandLogo } from './BrandLogo';

interface InviteEarnModalProps {
  open: boolean;
  user: UserProfile;
  settings: AppSettings;
  onClose: () => void;
  onConfirmInvite: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const InviteEarnModal: React.FC<InviteEarnModalProps> = ({
  open,
  user,
  settings,
  onClose,
  onConfirmInvite,
  onToast,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const inviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${encodeURIComponent(user.myInviteCode)}`
      : `https://unlimitedpay.app/?invite=${user.myInviteCode}`;

  const whatsappUrl =
    (settings.whatsappChannelLink || '').trim() || DEFAULT_WHATSAPP_CHANNEL_URL;

  const copyInviteLink = async (notify = true) => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      if (notify) {
        onToast('success', 'Unlimited Pay invite link copied!');
      }
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('error', 'Could not copy link automatically. Please copy manually.');
    }
  };

  const handleConfirm = async () => {
    await copyInviteLink(false);
    onToast('success', 'Invite link copied! Share it with your team.');
    onConfirmInvite();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white border border-[#f2e4e7] shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="relative bg-gradient-to-br from-[#c81e3a] via-[#b01630] to-[#7e0e21] px-5 pt-5 pb-4 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3.5 top-3.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="w-11 h-11 rounded-2xl bg-white p-1.5 shadow-sm shrink-0 flex items-center justify-center">
              <BrandLogo src={settings.heroImage} sizeClass="w-8 h-8" alt={settings.appName} />
            </div>
            <div>
              <div className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                <Sparkles className="w-3 h-3" />
                Unlimited Pay Rewards
              </div>
              <h2 className="mt-1 text-lg font-extrabold leading-tight">
                Invite &amp; Earn Team Bonus
              </h2>
            </div>
          </div>

          <p className="mt-2.5 text-xs text-white/90 leading-relaxed">
            Build your 3-level Unlimited Pay network and earn instant trading commissions plus
            cash milestone bonuses.
          </p>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Mandatory 30-order 3-day qualification rule */}
          <div className="rounded-2xl border border-[#f2d4da] bg-[#fbf5f6] p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#c81e3a] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-extrabold text-[#1f1216]">
                  Valid Referral Qualification Rule
                </p>
                <p className="mt-0.5 text-xs font-bold text-[#c81e3a]">
                  Complete at least {REFERRAL_TARGET_ORDERS} orders within 3 days (72 hours)
                </p>
                <p className="mt-1 text-[11px] text-[#6d545c] leading-relaxed">
                  Every invited member starts as Invalid and becomes Valid once they complete{' '}
                  {REFERRAL_TARGET_ORDERS} verified Buy orders (Success) within 72 hours of
                  joining.
                </p>
              </div>
            </div>
          </div>

          {/* 3-Level Tiered Bonus Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-[#f2e4e7] bg-white p-2.5 text-center shadow-xs">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#c81e3a]">
                <Users className="w-3 h-3" /> Level 1
              </span>
              <p className="mt-1 text-base font-extrabold text-[#1f1216]">
                {settings.referralL1Percent}%
              </p>
              <p className="text-[10px] font-semibold text-emerald-700">
                +{REFERRAL_MILESTONE_PKR[1].toLocaleString()} PKR
              </p>
            </div>
            <div className="rounded-2xl border border-[#f2e4e7] bg-white p-2.5 text-center shadow-xs">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#c81e3a]">
                <Gift className="w-3 h-3" /> Level 2
              </span>
              <p className="mt-1 text-base font-extrabold text-[#1f1216]">
                {settings.referralL2Percent}%
              </p>
              <p className="text-[10px] font-semibold text-emerald-700">
                +{REFERRAL_MILESTONE_PKR[2].toLocaleString()} PKR
              </p>
            </div>
            <div className="rounded-2xl border border-[#f2e4e7] bg-white p-2.5 text-center shadow-xs">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#c81e3a]">
                <Gift className="w-3 h-3" /> Level 3
              </span>
              <p className="mt-1 text-base font-extrabold text-[#1f1216]">
                {settings.referralL3Percent}%
              </p>
              <p className="text-[10px] font-semibold text-emerald-700">
                +{REFERRAL_MILESTONE_PKR[3].toLocaleString()} PKR
              </p>
            </div>
          </div>

          {/* Invite Code & Link Preview */}
          <div className="rounded-2xl border border-[#f2e4e7] bg-[#fbf5f6]/70 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#6d545c] font-medium">Your Invite Code</span>
              <span className="font-mono font-extrabold text-[#c81e3a]">{user.myInviteCode}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white border border-[#f2e4e7] px-3 py-2">
              <span className="text-[11px] font-mono text-[#1f1216] truncate flex-1">
                {inviteLink}
              </span>
              <button
                type="button"
                onClick={() => void copyInviteLink(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#fbf5f6] hover:bg-[#f4e5e8] px-2 py-1 text-[11px] font-bold text-[#c81e3a] shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Official WhatsApp Channel Shortcut */}
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100/80 px-3.5 py-2.5 text-xs font-bold text-emerald-900 transition"
          >
            <span className="inline-flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              Join Official WhatsApp Channel
            </span>
            <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
          </a>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-[#e6cdd2] bg-white hover:bg-[#fbf5f6] py-2.5 text-xs font-bold text-[#6d545c] transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              className="rounded-2xl bg-[#c81e3a] hover:bg-[#a6162e] py-2.5 text-xs font-extrabold text-white shadow-sm transition cursor-pointer"
            >
              Confirm · INVITE NOW
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
