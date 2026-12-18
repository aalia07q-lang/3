import React, { useCallback, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Repeat,
  Users,
  TrendingUp,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Power,
  Send,
  BookOpen,
  Gift,
  Sparkles,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import {
  BUY_REWARD_TIERS,
  DEFAULT_WHATSAPP_CHANNEL_URL,
  type AppSettings,
  type BalanceRecord,
  type CustomerTab,
  type DepositRequest,
  type Tutorial,
  type UserProfile,
} from '../types';
import {
  computeTodaysIncome,
  hasCompletedFirstDeposit,
  updateUserOnlineStatus,
  USER_START_SELLING_THRESHOLD_PKR,
} from '../lib/database';
import { BrandLogo } from './BrandLogo';
import { ActionConfirmModal } from './ActionConfirmModal';

interface HomeTabProps {
  user: UserProfile;
  settings: AppSettings;
  tutorials: Tutorial[];
  balanceRecords?: BalanceRecord[];
  deposits?: DepositRequest[];
  onNavigate: (tab: CustomerTab) => void;
  onOpenInviteEarn?: () => void;
}

export const HomeTab = React.memo(function HomeTab({
  user,
  settings,
  tutorials,
  balanceRecords = [],
  deposits = [],
  onNavigate,
  onOpenInviteEarn,
}: HomeTabProps) {
  const [onlineConfirmOpen, setOnlineConfirmOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [openTutorialId, setOpenTutorialId] = useState<string | null>(
    tutorials[0]?.id || null
  );

  const isOnline = user.isOnline !== false;
  const hasFirstDeposit = useMemo(
    () => hasCompletedFirstDeposit(user, deposits, settings),
    [user, deposits, settings]
  );
  const incomeSummary = useMemo(
    () => computeTodaysIncome(user, balanceRecords),
    [user, balanceRecords]
  );

  const warnings = settings.contentFolders?.warningsSupportTexts;
  const rewardHeading =
    settings.contentFolders?.referralRewardsTexts?.rewardTiersHeading ||
    'Tiered Buy & Deposit Reward Rates';

  const handleConfirmOnlineToggle = useCallback(async () => {
    setUpdatingStatus(true);
    try {
      await updateUserOnlineStatus(user.phone, !isOnline);
      setOnlineConfirmOpen(false);
    } finally {
      setUpdatingStatus(false);
    }
  }, [isOnline, user.phone]);

  return (
    <div className="space-y-5">
      {/* Top 2-Column Hero Balance + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Hero Wallet Card */}
        <div className="lg:col-span-7 rounded-3xl bg-gradient-to-br from-[#c81e3a] via-[#a3142c] to-[#4c0815] text-white p-5 sm:p-6 shadow-lg shadow-[#c81e3a]/20 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo
                src={settings.heroImage}
                sizeClass="w-12 h-12 ring-2 ring-white/25"
                alt={settings.appName}
              />
              <div className="min-w-0">
                <p className="text-xs text-rose-100/90 font-medium truncate">
                  {settings.appName} Wallet
                </p>
                <p className="text-sm font-mono-num font-bold text-white tracking-wide">
                  {user.uid}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOnlineConfirmOpen(true)}
              className={`h-10 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border transition-colors shrink-0 ${
                isOnline
                  ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-50 hover:bg-emerald-500/30'
                  : 'bg-white/10 border-white/20 text-rose-100 hover:bg-white/20'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </button>
          </div>

          <div>
            <p className="text-xs text-rose-100/85">Available Wallet Balance</p>
            <div className="mt-1 flex items-baseline gap-2 flex-wrap">
              <span className="text-3xl sm:text-4xl font-display font-extrabold font-mono-num tracking-tight">
                {Number(user.balance || 0).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-sm font-semibold text-rose-100">PKR</span>
            </div>
            <p className="text-xs text-rose-100/80 mt-1 font-mono-num">
              ≈{' '}
              {(
                Number(user.balance || 0) / Math.max(1, Number(settings.usdtRate || 299))
              ).toFixed(2)}{' '}
              USDT · Rate 1 USDT = {settings.usdtRate || 299} PKR
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-white/15">
            <div>
              <span className="text-[11px] text-rose-100/80 block">Purchase (Principal)</span>
              <span className="text-sm sm:text-base font-bold font-mono-num">
                {Number(user.purchaseAmount || 0).toLocaleString()} PKR
              </span>
            </div>
            <div>
              <span className="text-[11px] text-rose-100/80 block">Sale Amount</span>
              <span className="text-sm sm:text-base font-bold font-mono-num">
                {Number(user.saleAmount || 0).toLocaleString()} PKR
              </span>
            </div>
            <div>
              <span className="text-[11px] text-rose-100/80 block">Today&apos;s Income</span>
              <span className="text-sm sm:text-base font-bold font-mono-num text-amber-200">
                +{incomeSummary.totalToday.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                PKR
              </span>
            </div>
          </div>
        </div>

        {/* Right Quick Action Grid */}
        <div className="lg:col-span-5 fintech-card rounded-3xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Quick Settlement Actions
            </h2>
            <p className="text-xs text-[#7d5c65] mt-0.5">
              Buy PKR or BEP-20 USDT orders, auto-sell PKR, or track 3-level team commissions.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('buy')}
              className="tap-card p-3.5 rounded-2xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#f2e4e7] text-left space-y-2"
            >
              <div className="w-9 h-9 rounded-xl bg-[#c81e3a] text-white flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#1f1216]">Buy Orders</p>
                <p className="text-[11px] text-[#7d5c65]">PKR First · USDT (BEP-20)</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('sell')}
              className="tap-card p-3.5 rounded-2xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#f2e4e7] text-left space-y-2"
            >
              <div className="w-9 h-9 rounded-xl bg-[#1f1216] text-white flex items-center justify-center">
                <Repeat className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#1f1216]">PKR Collection</p>
                <p className="text-[11px] text-[#7d5c65]">Add Wallet &amp; Go Online</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('invite')}
              className="tap-card p-3.5 rounded-2xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#f2e4e7] text-left space-y-2"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#1f1216]">3-Level Team</p>
                <p className="text-[11px] text-[#7d5c65]">
                  L1 {settings.referralL1Percent}% · L2 {settings.referralL2Percent}% · L3{' '}
                  {settings.referralL3Percent}%
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="tap-card p-3.5 rounded-2xl bg-gradient-to-br from-rose-50 to-amber-50 hover:from-rose-100 hover:to-amber-100 border border-[#f2d4da] text-left space-y-2"
            >
              <div className="w-9 h-9 rounded-xl bg-[#c81e3a] text-white flex items-center justify-center">
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#1f1216]">Daily Tasks Bonus</p>
                <p className="text-[11px] text-[#c81e3a] font-semibold">
                  Earn up to +8,500 PKR
                </p>
              </div>
            </button>

            <a
              href={settings.customerServiceLink || 'https://t.me/Aalia211'}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-card p-3.5 rounded-2xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#f2e4e7] text-left space-y-2 block"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
                <Send className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#1f1216]">Telegram Desk</p>
                <p className="text-[11px] text-[#c81e3a] font-mono-num font-semibold">
                  {settings.customerServiceContact || '@Aalia211'}
                </p>
              </div>
            </a>
          </div>

          {onOpenInviteEarn && (
            <button
              type="button"
              onClick={onOpenInviteEarn}
              className="w-full h-10 rounded-2xl bg-[#1f1216] hover:bg-[#352026] text-white text-xs font-bold flex items-center justify-center gap-2 transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Open Invite &amp; Earn Rewards Guide</span>
            </button>
          )}
        </div>
      </div>

      {/* Official WhatsApp Channel CTA Banner */}
      <a
        href={(settings.whatsappChannelLink || '').trim() || DEFAULT_WHATSAPP_CHANNEL_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/95 hover:bg-emerald-100/80 px-4 py-3.5 shadow-sm transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-emerald-950">
              Join Official WhatsApp Channel
            </p>
            <p className="text-xs text-emerald-800 truncate">
              Official Unlimited Pay updates, bonus alerts &amp; settlement announcements
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shrink-0">
          <span>Join Channel</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </span>
      </a>

      {/* Tiered Buy Reward Rates & Today's Income Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 fintech-card rounded-3xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#c81e3a]" />
              <h3 className="text-sm sm:text-base font-display font-bold text-[#1f1216]">
                {rewardHeading}
              </h3>
            </div>
            <span className="text-xs font-semibold text-[#c81e3a] font-mono-num">
              Up to 4.00%
            </span>
          </div>

          <div className="divide-y divide-[#f2e4e7] border border-[#f2e4e7] rounded-2xl overflow-hidden">
            {BUY_REWARD_TIERS.map((tier) => (
              <div
                key={tier.label}
                className="flex items-center justify-between px-4 py-2.5 bg-white text-xs sm:text-sm"
              >
                <span className="text-[#4b3138] font-medium">{tier.label}</span>
                <span className="font-mono-num font-bold text-[#c81e3a]">
                  +{tier.ratePercent.toFixed(2)}%
                </span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#7d5c65]">
            Principal amounts stay under <strong>Purchase</strong>, while percentage buy bonuses and 3-level referral commissions credit to <strong>Today&apos;s Income</strong>.
          </p>
        </div>

        {/* Wrong-Transfer Warning Card */}
        <div className="lg:col-span-5 bg-rose-50/80 border border-rose-200 rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-[#c81e3a]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h3 className="text-sm sm:text-base font-display font-bold">
              Transfer Safety Warning
            </h3>
          </div>
          <p className="text-xs text-[#4b3138] leading-relaxed">
            {warnings?.wrongTransferWarningEn}
          </p>
          <p className="text-xs text-[#4b3138] font-urdu border-t border-rose-200 pt-2.5">
            {warnings?.wrongTransferWarningUr}
          </p>
        </div>
      </div>

      {/* Tutorials & Guides */}
      {tutorials.filter((t) => t.active !== false).length > 0 && (
        <div className="fintech-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#c81e3a]" />
            <h3 className="text-sm sm:text-base font-display font-bold text-[#1f1216]">
              Platform Guides
            </h3>
          </div>

          <div className="divide-y divide-[#f2e4e7]">
            {tutorials
              .filter((t) => t.active !== false)
              .map((tut) => {
                const expanded = openTutorialId === tut.id;
                return (
                  <div key={tut.id} className="py-3 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => setOpenTutorialId(expanded ? null : tut.id)}
                      className="w-full flex items-center justify-between gap-3 text-left"
                    >
                      <div>
                        <span className="text-[11px] text-[#c81e3a] font-semibold">
                          {tut.category}
                        </span>
                        <p className="text-sm font-bold text-[#1f1216]">{tut.title}</p>
                        <p className="text-xs text-[#7d5c65] mt-0.5">{tut.summary}</p>
                      </div>
                      {expanded ? (
                        <ChevronUp className="w-4 h-4 text-[#7d5c65] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#7d5c65] shrink-0" />
                      )}
                    </button>

                    {expanded && tut.steps?.length > 0 && (
                      <ol className="mt-3 pl-4 space-y-1.5 list-decimal text-xs text-[#4b3138]">
                        {tut.steps.map((step, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {step}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Online / Offline Confirmation Modal */}
      <ActionConfirmModal
        open={onlineConfirmOpen}
        tone="primary"
        badgeText="Availability Status"
        title={isOnline ? 'Go Offline?' : 'Switch to Online?'}
        subtitle={
          isOnline
            ? 'Switching Offline pauses active desk visibility until you switch back Online.'
            : !hasFirstDeposit || Number(user.balance || 0) <= USER_START_SELLING_THRESHOLD_PKR
            ? `Switching Online activates general status, but Start Selling & Auto Collection stay paused until your first deposit succeeds, balance is above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR, and a payout wallet with account number is connected.`
            : 'Switching Online marks your account active for live PKR & USDT settlements.'
        }
        details={[
          { label: 'Account UID', value: user.uid, mono: true },
          {
            label: 'New Status',
            value: isOnline ? 'Offline' : 'Online',
            accent: true,
          },
        ]}
        confirmLabel={isOnline ? 'Confirm Offline' : 'Confirm Online'}
        cancelLabel="Cancel"
        busy={updatingStatus}
        onConfirm={() => void handleConfirmOnlineToggle()}
        onCancel={() => {
          if (!updatingStatus) setOnlineConfirmOpen(false);
        }}
      />
    </div>
  );
});
