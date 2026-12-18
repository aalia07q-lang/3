import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Power,
  LogOut,
  Headphones,
  Wallet,
  History,
  FileText,
  Users,
  X,
  Eye,
  Pencil,
  Check,
  Gift,
  MessageCircle,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import {
  DEFAULT_WHATSAPP_CHANNEL_URL,
  type AppSettings,
  type AutoSellOrder,
  type BalanceRecord,
  type CustomerTab,
  type DepositRequest,
  type TeamMemberProgress,
  type TradeOrder,
  type UserProfile,
} from '../types';
import {
  cancelPendingDeposit,
  computeTodaysIncome,
  computeTodaysWithdrawal,
  formatTimestamp,
  hasCompletedFirstDeposit,
  sanitizePhoneKey,
  toTimestampMs,
  updateUserOnlineStatus,
  USER_START_SELLING_THRESHOLD_PKR,
  userUpdateProfileDetails,
} from '../lib/database';
import { BrandLogo } from './BrandLogo';
import { ActionConfirmModal } from './ActionConfirmModal';

interface MineTabProps {
  user: UserProfile;
  settings: AppSettings;
  orders: TradeOrder[];
  autoSellOrders: AutoSellOrder[];
  deposits: DepositRequest[];
  balanceRecords: BalanceRecord[];
  teamMembers: TeamMemberProgress[];
  onNavigate: (tab: CustomerTab) => void;
  onOpenSupport: () => void;
  onOpenAdminConsole?: () => void;
  onLogout: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const ACTIVITY_PAGE_SIZE = 25;

const LedgerRecordRow = React.memo(function LedgerRecordRow({
  rec,
  linkedAutoSellReason,
  autoSellStatus,
}: {
  rec: BalanceRecord;
  linkedAutoSellReason?: string;
  autoSellStatus: 'Success' | 'Cancelled' | 'Processing';
}) {
  const isPos = rec.amount >= 0;
  const isDailySalary = rec.type === 'daily_salary' || rec.category === 'Daily Salary';
  const isAutoSellRow = rec.type === 'auto_sell_deduct';
  const resolvedReason = rec.cancelReason || linkedAutoSellReason || '';

  return (
    <div className="rounded-2xl bg-[#fbf5f6]/70 border border-[#f2e4e7] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-xs sm:text-sm font-bold text-[#1f1216] truncate">
            {isDailySalary ? 'Daily Salary' : isAutoSellRow ? 'Auto Selling' : rec.title}
          </p>
          {isDailySalary && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
              Daily Salary
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
              autoSellStatus === 'Success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : autoSellStatus === 'Cancelled'
                ? 'bg-rose-50 border-rose-200 text-[#c81e3a]'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {autoSellStatus === 'Processing' ? 'Pending / Processing' : autoSellStatus}
          </span>
        </div>
        {rec.note && <p className="text-xs text-[#4b3138] truncate">{rec.note}</p>}
        {resolvedReason && (
          <p className="text-[11px] font-semibold text-[#c81e3a] truncate">
            Cancel Reason: {resolvedReason}
          </p>
        )}
        <p className="text-[11px] text-[#7d5c65] font-mono-num">
          {formatTimestamp(rec.createdAt)}
          {rec.ratePercent ? ` · ${rec.ratePercent.toFixed(2)}%` : ''}
        </p>
      </div>
      <div className="shrink-0 flex items-center sm:justify-end">
        <div
          className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-extrabold font-mono-num ${
            isPos
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-[#c81e3a]'
          }`}
        >
          {isPos ? '+' : ''}
          {Number(rec.amount || 0).toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}{' '}
          PKR
        </div>
      </div>
    </div>
  );
});

const DepositActivityRow = React.memo(function DepositActivityRow({
  dep,
  onPreviewProof,
  onCancelPending,
}: {
  dep: DepositRequest;
  onPreviewProof: (url: string) => void;
  onCancelPending: (dep: DepositRequest) => void;
}) {
  const displayStatus =
    dep.status === 'approved'
      ? 'Success'
      : dep.status === 'pending'
      ? 'Processing'
      : 'Cancelled';
  const awaitingProof = dep.status === 'pending' && dep.proofSubmitted === false;

  return (
    <div className="rounded-2xl bg-[#fbf5f6]/70 border border-[#f2e4e7] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2.5 py-1 rounded-xl bg-white border border-[#ebd7dc] text-xs sm:text-sm font-extrabold font-mono-num text-[#1f1216]">
            {dep.amountPkr.toLocaleString()} PKR · {dep.mode}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-mono-num text-emerald-700 font-bold">
            +{dep.rewardPercent.toFixed(2)}% (+{dep.rewardPkr.toFixed(2)} PKR)
          </span>
          {dep.extraBonusPkr && dep.extraBonusPkr > 0 ? (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 font-mono-num">
              +${dep.extraBonusUsdt || 4} ({dep.extraBonusPkr.toLocaleString()} PKR) Bonus
            </span>
          ) : null}
          {awaitingProof && (
            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
              Awaiting Proof &amp; TxID
            </span>
          )}
        </div>
        <p className="text-[11px] text-[#7d5c65] font-mono-num">
          TxID: {dep.tid || 'Pending TxID'} · {formatTimestamp(dep.createdAt)}
        </p>
        {dep.cancelReason && (
          <p className="text-[11px] font-semibold text-[#c81e3a] mt-0.5">
            Cancel Reason: {dep.cancelReason}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {dep.screenshotUrl && (
          <button
            type="button"
            onClick={() => onPreviewProof(dep.screenshotUrl!)}
            className="h-8 px-2.5 rounded-lg bg-white border border-[#ebd7dc] text-[11px] font-semibold text-[#1f1216] flex items-center gap-1"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Proof</span>
          </button>
        )}
        <span
          className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold ${
            dep.status === 'approved'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : dep.status === 'pending'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-rose-50 border-rose-200 text-[#c81e3a]'
          }`}
        >
          {displayStatus}
        </span>
        {dep.status === 'pending' && (
          <button
            type="button"
            onClick={() => onCancelPending(dep)}
            className="h-8 px-2.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-[#c81e3a] hover:bg-rose-50"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
});

export const MineTab = React.memo(function MineTab({
  user,
  settings,
  autoSellOrders,
  deposits,
  balanceRecords,
  teamMembers,
  onNavigate,
  onOpenSupport,
  onOpenAdminConsole,
  onLogout,
  onNotify,
}: MineTabProps) {
  const [historyTab, setHistoryTab] = useState<'ledger' | 'orders'>('ledger');
  const [activityStatusFilter, setActivityStatusFilter] = useState<
    'pending' | 'success' | 'cancelled' | 'all'
  >('all');
  const [activityLimit, setActivityLimit] = useState(ACTIVITY_PAGE_SIZE);
  const [onlineModalOpen, setOnlineModalOpen] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);
  const [cancelDepTarget, setCancelDepTarget] = useState<DepositRequest | null>(null);
  const [cancellingDep, setCancellingDep] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(user.fullName || user.username || '');
  const [savingName, setSavingName] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    setActivityLimit(ACTIVITY_PAGE_SIZE);
  }, [historyTab, activityStatusFilter]);

  const isOnline = user.isOnline !== false;
  const userKey = useMemo(() => sanitizePhoneKey(user.phone), [user.phone]);
  const hasFirstDeposit = useMemo(
    () => hasCompletedFirstDeposit(user, deposits, settings),
    [user, deposits, settings]
  );
  const autoSellById = useMemo(() => {
    const map = new Map<string, AutoSellOrder>();
    for (const o of autoSellOrders) {
      map.set(o.id, o);
    }
    return map;
  }, [autoSellOrders]);
  const incomeSummary = useMemo(
    () => computeTodaysIncome(user, balanceRecords),
    [user, balanceRecords]
  );
  const withdrawalSummary = useMemo(
    () => computeTodaysWithdrawal(user, autoSellOrders, balanceRecords),
    [user, autoSellOrders, balanceRecords]
  );

  const myDeposits = useMemo(
    () =>
      deposits
        .filter((d) => sanitizePhoneKey(d.userPhone) === userKey)
        .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)),
    [deposits, userKey]
  );

  const resolveLedgerStatus = useCallback(
    (rec: BalanceRecord): 'Success' | 'Cancelled' | 'Processing' => {
      const linkedAutoSell = rec.orderId ? autoSellById.get(rec.orderId) : undefined;
      if (rec.type === 'auto_sell_deduct') {
        if (
          rec.status === 'Success' ||
          linkedAutoSell?.status === 'Success' ||
          linkedAutoSell?.status === 'completed'
        ) {
          return 'Success';
        }
        if (
          rec.status === 'Cancelled' ||
          linkedAutoSell?.status === 'cancelled' ||
          linkedAutoSell?.status === 'rejected'
        ) {
          return 'Cancelled';
        }
        return 'Processing';
      }
      if (rec.status === 'Cancelled' || rec.type === 'auto_sell_refund') return 'Cancelled';
      if (rec.status === 'Processing') return 'Processing';
      return 'Success';
    },
    [autoSellById]
  );

  const filteredLedgerRecords = useMemo(() => {
    if (activityStatusFilter === 'all') return balanceRecords;
    return balanceRecords.filter((rec) => {
      const st = resolveLedgerStatus(rec);
      if (activityStatusFilter === 'pending') return st === 'Processing';
      if (activityStatusFilter === 'success') return st === 'Success';
      return st === 'Cancelled';
    });
  }, [activityStatusFilter, balanceRecords, resolveLedgerStatus]);

  const filteredDeposits = useMemo(() => {
    if (activityStatusFilter === 'all') return myDeposits;
    return myDeposits.filter((dep) => {
      if (activityStatusFilter === 'pending') return dep.status === 'pending';
      if (activityStatusFilter === 'success') return dep.status === 'approved';
      return dep.status === 'cancelled' || dep.status === 'rejected';
    });
  }, [activityStatusFilter, myDeposits]);

  const visibleLedgerRecords = useMemo(
    () => filteredLedgerRecords.slice(0, activityLimit),
    [activityLimit, filteredLedgerRecords]
  );

  const visibleDeposits = useMemo(
    () => filteredDeposits.slice(0, activityLimit),
    [activityLimit, filteredDeposits]
  );

  const handleSaveName = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!nameInput.trim() || savingName) return;
      setSavingName(true);
      try {
        await userUpdateProfileDetails(user.phone, { fullName: nameInput.trim() });
        setEditingName(false);
        onNotify('Profile name updated.');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Could not update name.', 'error');
      } finally {
        setSavingName(false);
      }
    },
    [nameInput, onNotify, savingName, user.phone]
  );

  const handleConfirmOnlineToggle = useCallback(async () => {
    setTogglingOnline(true);
    try {
      await updateUserOnlineStatus(user.phone, !isOnline);
      setOnlineModalOpen(false);
      onNotify(`Status updated to ${!isOnline ? 'Online' : 'Offline'}.`);
    } finally {
      setTogglingOnline(false);
    }
  }, [isOnline, onNotify, user.phone]);

  const handleConfirmCancelDep = useCallback(async () => {
    if (!cancelDepTarget || cancellingDep) return;
    setCancellingDep(true);
    try {
      await cancelPendingDeposit(cancelDepTarget.id, user.phone, false);
      setCancelDepTarget(null);
      onNotify('Pending order cancelled.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not cancel request.', 'error');
    } finally {
      setCancellingDep(false);
    }
  }, [cancelDepTarget, cancellingDep, onNotify, user.phone]);

  const onlineDetails = useMemo(
    () => [
      { label: 'UID', value: user.uid, mono: true },
      {
        label: 'Target Status',
        value: isOnline ? 'Offline' : 'Online',
        accent: true,
      },
    ],
    [isOnline, user.uid]
  );

  const cancelDepDetails = useMemo(
    () =>
      cancelDepTarget
        ? [
            {
              label: 'Amount',
              value: `${cancelDepTarget.amountPkr.toLocaleString()} PKR`,
              mono: true,
              accent: true,
            },
            { label: 'TxID', value: cancelDepTarget.tid, mono: true },
          ]
        : [],
    [cancelDepTarget]
  );

  const logoutDetails = useMemo(
    () => [
      { label: 'UID', value: user.uid, mono: true },
      { label: 'Phone', value: user.phone, mono: true },
    ],
    [user.phone, user.uid]
  );

  const closeOnlineModal = useCallback(() => {
    if (!togglingOnline) setOnlineModalOpen(false);
  }, [togglingOnline]);

  const closeCancelDepModal = useCallback(() => {
    if (!cancellingDep) setCancelDepTarget(null);
  }, [cancellingDep]);

  const closeLogoutModal = useCallback(() => {
    setLogoutConfirmOpen(false);
  }, []);

  const handleConfirmLogout = useCallback(() => {
    setLogoutConfirmOpen(false);
    onLogout();
  }, [onLogout]);

  const handleConfirmOnlineClick = useCallback(() => {
    void handleConfirmOnlineToggle();
  }, [handleConfirmOnlineToggle]);

  const handleConfirmCancelDepClick = useCallback(() => {
    void handleConfirmCancelDep();
  }, [handleConfirmCancelDep]);

  return (
    <div className="space-y-5">
      {/* Profile Header Card */}
      <div className="fintech-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <BrandLogo
            src={settings.heroImage}
            sizeClass="w-14 h-14 shadow-sm ring-2 ring-[#f2e4e7]"
            alt={settings.appName}
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-display font-bold text-[#1f1216] font-mono-num">
                {user.uid}
              </h1>
              <span className="text-xs font-semibold text-[#7d5c65] font-mono-num">
                · {user.phone}
              </span>
              {onOpenAdminConsole && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Admin · Maintenance Bypass</span>
                </span>
              )}
            </div>
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-1.5 mt-1">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter Full Name"
                  className="h-8 px-2.5 rounded-lg bg-[#fbf5f6] border border-[#ebd7dc] text-xs text-[#1f1216]"
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="h-8 px-2.5 rounded-lg bg-[#c81e3a] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingName ? '...' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="h-8 px-2 rounded-lg border border-[#ebd7dc] text-xs text-[#7d5c65]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-xs font-semibold text-[#1f1216]">
                  {user.fullName || user.username || 'Member'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(user.fullName || user.username || '');
                    setEditingName(true);
                  }}
                  className="text-[11px] font-semibold text-[#c81e3a] hover:underline flex items-center gap-1"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit Name</span>
                </button>
              </div>
            )}
            <p className="text-xs text-[#7d5c65] mt-0.5">
              Invite Code:{' '}
              <strong className="font-mono-num text-[#c81e3a]">{user.myInviteCode}</strong> ·
              Team Members: <strong className="font-mono-num">{teamMembers.length}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlineModalOpen(true)}
            className={`h-10 px-3.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 ${
              isOnline
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSupport}
            className="h-10 px-3.5 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a] flex items-center gap-1.5"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>{settings.customerServiceContact || '@Aalia211'}</span>
          </button>

          {onOpenAdminConsole && (
            <button
              type="button"
              onClick={onOpenAdminConsole}
              className="h-10 px-3.5 rounded-xl bg-[#1f1216] hover:bg-[#352026] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
              <span>Admin Console</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="h-10 px-3.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-xs font-semibold text-[#c81e3a] flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* 4 Financial Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="fintech-card rounded-2xl p-4">
          <span className="text-xs text-[#7d5c65] block">Available Wallet</span>
          <span className="text-lg sm:text-xl font-display font-extrabold font-mono-num text-[#c81e3a] mt-1 block">
            {Number(user.balance || 0).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{' '}
            PKR
          </span>
        </div>

        <div className="fintech-card rounded-2xl p-4">
          <span className="text-xs text-[#7d5c65] block">Purchase (Principal)</span>
          <span className="text-lg sm:text-xl font-display font-extrabold font-mono-num text-[#1f1216] mt-1 block">
            {Number(user.purchaseAmount || 0).toLocaleString()} PKR
          </span>
          <span className="text-[11px] text-[#7d5c65] font-mono-num">
            {user.buyCount || 0} completed buys
          </span>
        </div>

        <div className="fintech-card rounded-2xl p-4">
          <span className="text-xs text-[#7d5c65] block">Sale Amount</span>
          <span className="text-lg sm:text-xl font-display font-extrabold font-mono-num text-[#1f1216] mt-1 block">
            {Number(user.saleAmount || 0).toLocaleString()} PKR
          </span>
          <span className="text-[11px] font-mono-num text-[#4b3138] block mt-0.5">
            Today Withdrawals:{' '}
            <strong className="text-[#c81e3a]">
              {withdrawalSummary.todayWithdrawalCount} ({withdrawalSummary.todayWithdrawal.toLocaleString()} PKR)
            </strong>
          </span>
          <button
            type="button"
            onClick={() => onNavigate('sell')}
            className="text-[11px] font-semibold text-[#c81e3a] hover:underline mt-0.5"
          >
            Open PKR Selling
          </button>
        </div>

        <div className="fintech-card rounded-2xl p-4">
          <span className="text-xs text-[#7d5c65] block">Today&apos;s Income</span>
          <span className="text-lg sm:text-xl font-display font-extrabold font-mono-num text-emerald-700 mt-1 block">
            +{incomeSummary.totalToday.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{' '}
            PKR
          </span>
          <span className="text-[11px] text-[#7d5c65] font-mono-num">
            Bonus +{incomeSummary.buyBonusToday.toFixed(2)} · Ref +
            {incomeSummary.referralToday.toFixed(2)}
          </span>
        </div>
      </div>

      {/* PKR Wallet, Team, Daily Tasks & Official WhatsApp Channel Shortcuts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="fintech-card rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#fbf5f6] border border-[#f2e4e7] text-[#c81e3a] flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-[#7d5c65]">PKR Receiving Wallet</p>
              <p className="text-sm font-bold text-[#1f1216]">
                {user.pkrWallet
                  ? `${user.pkrWallet.walletType} · ${user.pkrWallet.accountNumber}`
                  : 'Not connected yet'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sell')}
            className="h-9 px-3 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] text-xs font-semibold text-[#c81e3a]"
          >
            {user.pkrWallet ? 'Manage' : 'Connect'}
          </button>
        </div>

        <div className="fintech-card rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#fbf5f6] border border-[#f2e4e7] text-[#c81e3a] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-[#7d5c65]">3-Level Referral Team</p>
              <p className="text-sm font-bold text-[#1f1216] font-mono-num">
                {teamMembers.length} Members · +
                {Number(user.referralEarnings || 0).toFixed(2)} PKR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('invite')}
            className="h-9 px-3 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] text-xs font-semibold text-[#c81e3a]"
          >
            View Tree
          </button>
        </div>

        <div className="fintech-card rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-[#c81e3a] flex items-center justify-center">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-[#7d5c65]">Daily Tasks / Task Bonus</p>
              <p className="text-sm font-bold text-[#1f1216]">
                Claim USDT &amp; Buy Order Rewards
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="h-9 px-3 rounded-xl bg-[#c81e3a] hover:bg-[#a9162f] text-xs font-bold text-white"
          >
            Open Tasks
          </button>
        </div>

        <a
          href={(settings.whatsappChannelLink || '').trim() || DEFAULT_WHATSAPP_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100/80 p-4 flex items-center justify-between gap-3 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-950">Join Official WhatsApp Channel</p>
              <p className="text-[11px] text-emerald-800 truncate">
                Official announcements &amp; updates
              </p>
            </div>
          </div>
          <span className="h-9 px-3 rounded-xl bg-emerald-600 text-xs font-bold text-white flex items-center gap-1 shrink-0">
            <span>Join</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </a>
      </div>

      {/* Balance Records & Deposit/Order History */}
      <div className="fintech-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#c81e3a]" />
            <h2 className="text-base font-display font-bold text-[#1f1216]">
              Account Activity
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl">
            <button
              type="button"
              onClick={() => setHistoryTab('ledger')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                historyTab === 'ledger'
                  ? 'bg-white text-[#c81e3a] shadow-xs'
                  : 'text-[#7d5c65]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Balance Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('orders')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                historyTab === 'orders'
                  ? 'bg-white text-[#c81e3a] shadow-xs'
                  : 'text-[#7d5c65]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Buy &amp; Deposit Requests</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-[#fbf5f6] border border-[#f2e4e7] rounded-xl overflow-x-auto no-scrollbar w-fit">
          {(
            [
              { id: 'pending', label: 'Pending' },
              { id: 'success', label: 'Success' },
              { id: 'cancelled', label: 'Cancelled' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setActivityStatusFilter(st.id)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap ${
                activityStatusFilter === st.id
                  ? 'bg-[#c81e3a] text-white shadow-xs'
                  : 'text-[#7d5c65] hover:text-[#1f1216]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {historyTab === 'ledger' ? (
          filteredLedgerRecords.length === 0 ? (
            <p className="text-xs text-[#7d5c65] py-6 text-center">
              No {activityStatusFilter === 'all' ? '' : `${activityStatusFilter} `}balance records found.
            </p>
          ) : (
            <>
              <div className="space-y-2.5">
                {visibleLedgerRecords.map((rec) => (
                  <LedgerRecordRow
                    key={rec.id}
                    rec={rec}
                    linkedAutoSellReason={
                      rec.orderId ? autoSellById.get(rec.orderId)?.cancelReason : undefined
                    }
                    autoSellStatus={resolveLedgerStatus(rec)}
                  />
                ))}
              </div>
              {activityLimit < filteredLedgerRecords.length && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setActivityLimit((c) => c + ACTIVITY_PAGE_SIZE)}
                    className="h-10 px-5 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                  >
                    Load More ({filteredLedgerRecords.length - activityLimit} remaining)
                  </button>
                </div>
              )}
            </>
          )
        ) : filteredDeposits.length === 0 ? (
          <p className="text-xs text-[#7d5c65] py-6 text-center">
            No {activityStatusFilter === 'all' ? '' : `${activityStatusFilter} `}buy or deposit requests found.
          </p>
        ) : (
          <>
            <div className="space-y-2.5">
              {visibleDeposits.map((dep) => (
                <DepositActivityRow
                  key={dep.id}
                  dep={dep}
                  onPreviewProof={setPreviewProofUrl}
                  onCancelPending={setCancelDepTarget}
                />
              ))}
            </div>
            {activityLimit < filteredDeposits.length && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setActivityLimit((c) => c + ACTIVITY_PAGE_SIZE)}
                  className="h-10 px-5 rounded-xl bg-[#fbf5f6] hover:bg-[#f4e6e9] border border-[#ebd7dc] text-xs font-semibold text-[#c81e3a]"
                >
                  Load More ({filteredDeposits.length - activityLimit} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Online/Offline Confirmation Modal */}
      <ActionConfirmModal
        open={onlineModalOpen}
        tone="primary"
        badgeText="Availability Status"
        title={isOnline ? 'Switch to Offline?' : 'Switch to Online?'}
        subtitle={
          isOnline
            ? 'You can return Online anytime from Home or Mine.'
            : !hasFirstDeposit || Number(user.balance || 0) <= USER_START_SELLING_THRESHOLD_PKR
            ? `Switching Online activates general status, while Start Selling & Collection require a completed first deposit (Success), balance above ${USER_START_SELLING_THRESHOLD_PKR.toLocaleString()} PKR, and a connected payout wallet.`
            : 'Switching Online activates your account for live settlements.'
        }
        details={onlineDetails}
        confirmLabel={isOnline ? 'Yes, Go Offline' : 'Yes, Go Online'}
        cancelLabel="Cancel"
        busy={togglingOnline}
        onConfirm={handleConfirmOnlineClick}
        onCancel={closeOnlineModal}
      />

      {/* Cancel Pending Deposit Modal */}
      <ActionConfirmModal
        open={Boolean(cancelDepTarget)}
        title="Cancel pending request?"
        subtitle="Cancelling removes your pending order hold."
        badgeText="Cancel Pending"
        details={cancelDepDetails}
        confirmLabel="Yes, Cancel"
        cancelLabel="Keep Pending"
        busy={cancellingDep}
        onConfirm={handleConfirmCancelDepClick}
        onCancel={closeCancelDepModal}
      />

      {/* Sign Out Confirmation Modal */}
      <ActionConfirmModal
        open={logoutConfirmOpen}
        badgeText="Session Exit"
        title="Sign out of Unlimited Pay?"
        subtitle="You will return to the Sign In screen and can sign back in anytime."
        details={logoutDetails}
        confirmLabel="Yes, Sign Out"
        cancelLabel="Stay Signed In"
        onConfirm={handleConfirmLogout}
        onCancel={closeLogoutModal}
      />

      {/* Screenshot Preview Modal */}
      {previewProofUrl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewProofUrl(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1f1216]">Payment Screenshot</h3>
              <button
                type="button"
                onClick={() => setPreviewProofUrl(null)}
                className="p-1.5 rounded-lg hover:bg-[#fbf5f6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewProofUrl}
              alt="Payment screenshot proof"
              className="w-full max-h-[70vh] object-contain rounded-2xl border border-[#f2e4e7]"
            />
          </div>
        </div>
      )}
    </div>
  );
});
