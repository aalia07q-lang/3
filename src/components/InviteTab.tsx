import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Share2,
  Users,
  Award,
  TrendingUp,
  CheckCircle2,
  Clock,
  Gift,
  Sparkles,
  MessageCircle,
  ExternalLink,
  X,
  Send,
} from 'lucide-react';
import {
  BUY_REWARD_TIERS,
  DEFAULT_WHATSAPP_CHANNEL_URL,
  REFERRAL_MILESTONE_PKR,
  REFERRAL_TARGET_ORDERS,
  type AppSettings,
  type TeamMemberProgress,
  type UserProfile,
} from '../types';
import { formatTimestamp } from '../lib/database';

interface InviteTabProps {
  user: UserProfile;
  settings: AppSettings;
  teamMembers: TeamMemberProgress[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onOpenInviteEarn?: () => void;
}

function formatRemainingWindow(ms?: number): string {
  if (!ms || ms <= 0) return '0h remaining';
  const totalHours = Math.floor(ms / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

const MEMBERS_PAGE_SIZE = 25;

const InviteMemberRow = React.memo(function InviteMemberRow({
  m,
}: {
  m: TeamMemberProgress;
}) {
  const isValid = m.qualificationStatus === 'valid';
  const showMilestoneProgress = m.milestoneEligible && !m.milestoneExpired;
  const orderProgressPct = Math.min(
    100,
    Math.round((Number(m.buyCount || 0) / REFERRAL_TARGET_ORDERS) * 100)
  );

  return (
    <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-[#c81e3a] font-mono-num">
            L{m.level} ({m.commissionRate}%)
          </span>
          <span className="text-sm font-bold font-mono-num text-[#1f1216]">
            {m.uid}
          </span>
          {m.fullName && (
            <span className="text-xs font-semibold text-[#4b3138]">
              · {m.fullName}
            </span>
          )}
          <span className="text-[11px] text-[#7d5c65] font-mono-num">
            · {m.phone.slice(0, 4)}••••{m.phone.slice(-3)}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
              isValid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            {isValid ? 'Valid' : 'Invalid'}
          </span>
        </div>

        <p className="text-[11px] text-[#7d5c65] font-mono-num">
          Joined {formatTimestamp(m.joinedAt, 'date')} · Completed Orders: {m.buyCount}
        </p>

        {showMilestoneProgress && (
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            {isValid ? (
              <span className="text-[11px] font-semibold text-emerald-700">
                {REFERRAL_TARGET_ORDERS}-Order Milestone Qualified (+{m.milestoneRewardPkr.toLocaleString()} PKR)
              </span>
            ) : (
              <>
                <div className="w-28 h-1.5 bg-[#f2e4e7] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#c81e3a]"
                    style={{ width: `${orderProgressPct}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono-num text-[#4b3138]">
                  {Math.min(m.buyCount, REFERRAL_TARGET_ORDERS)}/{REFERRAL_TARGET_ORDERS} orders ·{' '}
                  {formatRemainingWindow(m.remainingMsToQualify)} for +{m.milestoneRewardPkr.toLocaleString()} PKR
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-5 sm:text-right shrink-0">
        <div>
          <span className="text-[11px] text-[#7d5c65] block">
            Order / Collection
          </span>
          <span className="text-xs sm:text-sm font-bold font-mono-num text-[#1f1216]">
            {m.collectionAmount.toLocaleString()} PKR
          </span>
        </div>
        <div>
          <span className="text-[11px] text-[#7d5c65] block">
            Earned
          </span>
          <span className="text-xs sm:text-sm font-bold font-mono-num text-emerald-700">
            +{m.commissionEarned.toFixed(2)} PKR
          </span>
        </div>
      </div>
    </div>
  );
});

export const InviteTab = React.memo(function InviteTab({
  user,
  settings,
  teamMembers,
  onNotify,
  onOpenInviteEarn,
}: InviteTabProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | 1 | 2 | 3>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [membersLimit, setMembersLimit] = useState(MEMBERS_PAGE_SIZE);
  const [salaryGroupOpen, setSalaryGroupOpen] = useState(false);

  useEffect(() => {
    setMembersLimit(MEMBERS_PAGE_SIZE);
  }, [levelFilter, statusFilter]);

  const texts = settings.contentFolders?.referralRewardsTexts;
  const whatsappUrl =
    (settings.whatsappChannelLink || '').trim() || DEFAULT_WHATSAPP_CHANNEL_URL;
  const inviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${user.myInviteCode}`
      : `https://unlimitedpay.app/?ref=${user.myInviteCode}`;

  const copyValue = useCallback(
    (value: string, label: string) => {
      try {
        void navigator.clipboard.writeText(value);
        onNotify(`${label} copied!`);
      } catch {
        onNotify(value, 'info');
      }
    },
    [onNotify]
  );

  const { levelStats, validCount, invalidCount } = useMemo(() => {
    const summary = {
      1: { count: 0, valid: 0, invalid: 0, volume: 0, commission: 0, rate: settings.referralL1Percent },
      2: { count: 0, valid: 0, invalid: 0, volume: 0, commission: 0, rate: settings.referralL2Percent },
      3: { count: 0, valid: 0, invalid: 0, volume: 0, commission: 0, rate: settings.referralL3Percent },
    };
    let vCount = 0;
    let iCount = 0;
    for (const m of teamMembers) {
      const bucket = summary[m.level];
      if (!bucket) continue;
      bucket.count += 1;
      if (m.qualificationStatus === 'valid') {
        bucket.valid += 1;
        vCount += 1;
      } else {
        bucket.invalid += 1;
        iCount += 1;
      }
      bucket.volume += Number(m.collectionAmount || m.purchaseAmount || 0);
      bucket.commission += Number(m.commissionEarned || 0);
    }
    return { levelStats: summary, validCount: vCount, invalidCount: iCount };
  }, [teamMembers, settings]);

  const totalDownlineVolume =
    levelStats[1].volume + levelStats[2].volume + levelStats[3].volume;
  const totalDownlineCommission =
    levelStats[1].commission + levelStats[2].commission + levelStats[3].commission;

  const filteredMembers = useMemo(() => {
    return teamMembers.filter((m) => {
      if (levelFilter !== 'all' && m.level !== levelFilter) return false;
      if (statusFilter !== 'all' && m.qualificationStatus !== statusFilter) return false;
      return true;
    });
  }, [teamMembers, levelFilter, statusFilter]);

  const visibleMembers = useMemo(
    () => filteredMembers.slice(0, membersLimit),
    [filteredMembers, membersLimit]
  );

  return (
    <div className="space-y-5">
      {/* Invite Banner Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#c81e3a] via-[#a3142c] to-[#4c0815] text-white p-5 sm:p-6 shadow-lg shadow-[#c81e3a]/20 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-display font-extrabold">
              {texts?.inviteTitle || '3-Level Referral Team'}
            </h1>
            <p className="text-xs text-rose-100/90 mt-0.5">
              {texts?.inviteSubtitle ||
                `Invite friends to complete ${REFERRAL_TARGET_ORDERS} orders within 3 days & earn instant L1, L2 & L3 commissions + milestone bonuses.`}
            </p>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <span className="text-[11px] text-rose-100/80 block">
              Total Referral Earnings
            </span>
            <span className="text-xl font-display font-extrabold font-mono-num text-amber-200">
              +{Math.max(Number(user.referralEarnings || 0), totalDownlineCommission).toLocaleString(
                undefined,
                { minimumFractionDigits: 2, maximumFractionDigits: 2 }
              )}{' '}
              PKR
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-white/10 border border-white/20 rounded-2xl p-3.5 flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] text-rose-100/80 block">Your Invite Code</span>
              <span className="text-base font-mono-num font-extrabold tracking-wider">
                {user.myInviteCode}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyValue(user.myInviteCode, 'Invite Code')}
              className="h-9 px-3 rounded-xl bg-white text-[#c81e3a] text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-2xl p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] text-rose-100/80 block">Referral Link</span>
              <span className="text-xs font-mono-num truncate block">{inviteLink}</span>
            </div>
            <button
              type="button"
              onClick={() => copyValue(inviteLink, 'Invite Link')}
              className="h-9 px-3 rounded-xl bg-white text-[#c81e3a] text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <p className="text-xs text-rose-100/90 font-medium">
            L1 Direct: <strong className="font-mono-num">{settings.referralL1Percent}%</strong> · L2 Indirect:{' '}
            <strong className="font-mono-num">{settings.referralL2Percent}%</strong> · L3 Extended:{' '}
            <strong className="font-mono-num">{settings.referralL3Percent}%</strong>
          </p>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenInviteEarn && (
              <button
                type="button"
                onClick={onOpenInviteEarn}
                className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Invite &amp; Earn Guide</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSalaryGroupOpen(true)}
              className="h-9 px-3 rounded-xl bg-amber-300 hover:bg-amber-200 text-[#1f1216] text-xs font-extrabold flex items-center gap-1.5"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Salary Group</span>
            </button>
          </div>
        </div>
      </div>

      {/* Official WhatsApp Channel CTA Banner */}
      <a
        href={whatsappUrl}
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
              Official salary updates, referral promos &amp; community news
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shrink-0">
          <span>Join Channel</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </span>
      </a>

      {/* Live Valid & Invalid Members Counting + 3-Day 10-Order Milestone Summary */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
        <div className="md:col-span-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'valid' ? 'all' : 'valid'))}
            className={`fintech-card rounded-2xl p-4 text-left border transition-colors ${
              statusFilter === 'valid'
                ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/40'
                : 'border-[#f2e4e7]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-700">Valid Members</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-display font-extrabold font-mono-num text-[#1f1216] mt-1">
              {validCount}
            </p>
            <p className="text-[11px] text-[#7d5c65] mt-0.5">
              {REFERRAL_TARGET_ORDERS} completed orders within 3 days
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === 'invalid' ? 'all' : 'invalid'))}
            className={`fintech-card rounded-2xl p-4 text-left border transition-colors ${
              statusFilter === 'invalid'
                ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/40'
                : 'border-[#f2e4e7]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-800">Invalid Members</span>
              <Clock className="w-4 h-4 text-amber-700" />
            </div>
            <p className="text-2xl font-display font-extrabold font-mono-num text-[#1f1216] mt-1">
              {invalidCount}
            </p>
            <p className="text-[11px] text-[#7d5c65] mt-0.5">
              Under {REFERRAL_TARGET_ORDERS} orders or 3-day expired
            </p>
          </button>
        </div>

        <div className="md:col-span-7 fintech-card rounded-2xl p-4 flex flex-col justify-between gap-2.5 bg-[#fbf5f6]">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-[#c81e3a]" />
            <h2 className="text-xs sm:text-sm font-display font-bold text-[#1f1216]">
              3-Day (72 Hours) {REFERRAL_TARGET_ORDERS}-Order Valid Qualification Milestones
            </h2>
          </div>
          <p className="text-[11px] text-[#4b3138] leading-relaxed">
            Every new referral starts as <strong>Invalid</strong>. When a member completes{' '}
            <strong>{REFERRAL_TARGET_ORDERS} verified orders (Success)</strong> within{' '}
            <strong>3 days</strong> of joining, they become <strong>Valid</strong> and unlock instant milestone bonuses:
          </p>
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white border border-[#f2e4e7] rounded-xl px-3 py-2">
              <span className="text-[10px] text-[#7d5c65] block">Level 1 Milestone</span>
              <span className="text-xs sm:text-sm font-bold font-mono-num text-emerald-700">
                +{REFERRAL_MILESTONE_PKR[1].toLocaleString()} PKR
              </span>
            </div>
            <div className="bg-white border border-[#f2e4e7] rounded-xl px-3 py-2">
              <span className="text-[10px] text-[#7d5c65] block">Level 2 Milestone</span>
              <span className="text-xs sm:text-sm font-bold font-mono-num text-emerald-700">
                +{REFERRAL_MILESTONE_PKR[2].toLocaleString()} PKR
              </span>
            </div>
            <div className="bg-white border border-[#f2e4e7] rounded-xl px-3 py-2">
              <span className="text-[10px] text-[#7d5c65] block">Level 3 Milestone</span>
              <span className="text-xs sm:text-sm font-bold font-mono-num text-emerald-700">
                +{REFERRAL_MILESTONE_PKR[3].toLocaleString()} PKR
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3-Level Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {([1, 2, 3] as const).map((lvl) => {
          const s = levelStats[lvl];
          return (
            <div key={lvl} className="fintech-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#c81e3a]">
                  Level {lvl} ({s.rate}%)
                </span>
                <span className="text-xs font-mono-num text-[#7d5c65]">
                  {s.valid} Valid · {s.invalid} Invalid
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#f2e4e7]">
                <div>
                  <span className="text-[11px] text-[#7d5c65] block">Orders / Collection</span>
                  <span className="text-sm font-bold font-mono-num text-[#1f1216]">
                    {s.volume.toLocaleString()} PKR
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-[#7d5c65] block">Commission + Bonus</span>
                  <span className="text-sm font-bold font-mono-num text-emerald-700">
                    +{s.commission.toFixed(2)} PKR
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Full 3-Level Downline Table with Valid / Invalid + Level Filters */}
      <div className="fintech-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#c81e3a]" />
              <div>
                <h2 className="text-base font-display font-bold text-[#1f1216]">
                  Referral Team ({teamMembers.length}) · Valid {validCount} / Invalid {invalidCount}
                </h2>
                <p className="text-[11px] text-[#7d5c65] font-mono-num">
                  Team Volume: {totalDownlineVolume.toLocaleString()} PKR · Total Earnings: +
                  {totalDownlineCommission.toFixed(2)} PKR
                </p>
              </div>
            </div>

            {/* Valid / Invalid Filter Options */}
            <div className="flex items-center gap-1 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: `All (${teamMembers.length})` },
                  { id: 'valid', label: `Valid (${validCount})` },
                  { id: 'invalid', label: `Invalid (${invalidCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-[#c81e3a] text-white shadow-xs'
                      : 'text-[#7d5c65] hover:text-[#1f1216]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl overflow-x-auto no-scrollbar w-fit">
            {(
              [
                { id: 'all', label: `All Levels (${teamMembers.length})` },
                { id: 1, label: `L1 (${levelStats[1].count})` },
                { id: 2, label: `L2 (${levelStats[2].count})` },
                { id: 3, label: `L3 (${levelStats[3].count})` },
              ] as const
            ).map((tab) => (
              <button
                key={String(tab.id)}
                type="button"
                onClick={() => setLevelFilter(tab.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  levelFilter === tab.id
                    ? 'bg-white text-[#c81e3a] shadow-xs border border-[#f2e4e7]'
                    : 'text-[#7d5c65] hover:text-[#1f1216]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredMembers.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <Award className="w-8 h-8 text-[#c81e3a]/50 mx-auto" />
            <p className="text-xs sm:text-sm text-[#7d5c65]">
              No {statusFilter === 'all' ? '' : `${statusFilter} `}team members in this filter yet.
              Share your invite code{' '}
              <strong className="font-mono-num text-[#c81e3a]">{user.myInviteCode}</strong> to
              grow your L1–L3 network.
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-[#f2e4e7]">
              {visibleMembers.map((m) => (
                <InviteMemberRow key={`${m.level}-${m.phone}`} m={m} />
              ))}
            </div>
            {membersLimit < filteredMembers.length && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setMembersLimit((c) => c + MEMBERS_PAGE_SIZE)}
                  className="h-10 px-5 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                >
                  Load More ({filteredMembers.length - membersLimit} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Tiered Buy Reward Rates Reference */}
      <div className="fintech-card rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#c81e3a]" />
          <h3 className="text-sm font-display font-bold text-[#1f1216]">
            {texts?.rewardTiersHeading || 'Tiered Buy & Deposit Reward Rates'}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {BUY_REWARD_TIERS.map((tier) => (
            <div
              key={tier.label}
              className="bg-[#fbf5f6] border border-[#f2e4e7] rounded-2xl p-3"
            >
              <span className="text-[11px] text-[#7d5c65] block">{tier.label}</span>
              <span className="text-base font-bold font-mono-num text-[#c81e3a]">
                +{tier.ratePercent.toFixed(2)}%
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Salary Group Pop-Up Modal */}
      {salaryGroupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSalaryGroupOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-[#f2e4e7] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-br from-[#c81e3a] to-[#7e0e21] text-white p-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                  Team Leader Rewards
                </p>
                <h3 className="text-lg font-extrabold mt-0.5">Unlimited Pay Salary Group</h3>
                <p className="text-xs text-white/85 mt-1">
                  Build valid L1–L3 team members (30 orders within 3 days) to qualify for daily
                  team salary &amp; leader bonuses.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSalaryGroupOpen(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="rounded-2xl bg-[#fbf5f6] border border-[#f2e4e7] p-3.5 space-y-1.5">
                <p className="font-bold text-[#1f1216]">How to Join Salary Group</p>
                <p className="text-[#6d545c] leading-relaxed">
                  Grow active Valid referrals across L1 ({settings.referralL1Percent}%), L2 (
                  {settings.referralL2Percent}%), and L3 ({settings.referralL3Percent}%). Contact{' '}
                  <strong className="text-[#c81e3a]">
                    {settings.customerServiceContact || '@Aalia211'}
                  </strong>{' '}
                  with your UID (<span className="font-mono-num font-bold">{user.uid}</span>) and
                  join our Official WhatsApp Channel for daily salary updates.
                </p>
              </div>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100/80 px-3.5 py-2.5 font-bold text-emerald-900"
              >
                <span className="inline-flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  Join Official WhatsApp Channel
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
              </a>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSalaryGroupOpen(false)}
                  className="h-10 rounded-xl border border-[#ebd7dc] font-semibold text-[#6d545c] hover:bg-[#fbf5f6]"
                >
                  Close
                </button>
                <a
                  href={settings.customerServiceLink || 'https://t.me/Aalia211'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-white font-bold flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Contact {settings.customerServiceContact || '@Aalia211'}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
