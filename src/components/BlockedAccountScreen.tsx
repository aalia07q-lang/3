import React from 'react';
import { ShieldBan, Send, LogOut } from 'lucide-react';
import type { UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

interface BlockedAccountScreenProps {
  user: UserProfile;
  appName: string;
  heroImage: string;
  supportLink: string;
  supportHandle: string;
  onLogout: () => void;
}

export function BlockedAccountScreen({
  user,
  appName,
  heroImage,
  supportLink,
  supportHandle,
  onLogout,
}: BlockedAccountScreenProps) {
  return (
    <div className="min-h-screen bg-[#fbf5f6] flex items-center justify-center p-4">
      <div className="fintech-card rounded-3xl max-w-md w-full p-6 space-y-5 text-center">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogo src={heroImage} sizeClass="w-10 h-10" alt={appName} />
          <span className="text-lg font-display font-bold text-[#1f1216]">{appName}</span>
        </div>

        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-[#c81e3a] flex items-center justify-center mx-auto">
          <ShieldBan className="w-7 h-7" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-display font-bold text-[#1f1216]">
            Account Suspended
          </h1>
          <p className="text-xs sm:text-sm text-[#7d5c65] leading-relaxed">
            Your account (<span className="font-mono-num font-semibold text-[#1f1216]">{user.uid}</span>) is currently restricted. Please contact official customer support for review.
          </p>
        </div>

        <div className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-3.5 text-xs text-[#4b3138] space-y-1">
          <div>
            Support Handle:{' '}
            <span className="font-mono-num font-bold text-[#c81e3a]">{supportHandle}</span>
          </div>
          <div>
            Registered Phone: <span className="font-mono-num">{user.phone}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onLogout}
            className="h-11 rounded-xl border border-[#ebd7dc] bg-white hover:bg-[#fbf5f6] text-xs sm:text-sm font-semibold text-[#1f1216] flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
          <a
            href={supportLink}
            target="_blank"
            rel="noopener noreferrer"
            className="h-11 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            <span>Contact {supportHandle}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
